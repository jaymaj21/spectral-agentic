# Ordinary local named-source save guard. No Tk loading, no server,
# received script evaluation or remote grant. All paths are chosen by
# trusted editor open/Save As code; raw disk bytes are authoritative.
namespace eval ::spectral_tk_source_guard {
    variable opened {}
    variable generation
    if {![info exists generation]} {set generation 0}
    variable stageSerial
    if {![info exists stageSerial]} {set stageSerial 0}
    variable MAX_BYTES [expr {16*1024*1024}]
    variable MAX_HLT_BYTES [expr {64*1024*1024}]
}
proc ::spectral_tk_source_guard::fail {msg} {
    return -code error -errorcode {SPECTRAL SOURCE_SAVE_REFUSED} $msg
}
proc ::spectral_tk_source_guard::clear {} {
    variable opened;variable generation
    incr generation;set opened {}
}
proc ::spectral_tk_source_guard::invalidate {path reason} {
    variable opened;variable generation
    incr generation;set opened [dict create path [file normalize $path] verified 0 reason $reason]
}
proc ::spectral_tk_source_guard::boundPath {} {
    variable opened
    if {[dict exists $opened path] && [dict get $opened verified]} {return [dict get $opened path]}
    return ""
}
proc ::spectral_tk_source_guard::bindingGeneration {trustedPath} {
    # A process-local document-open identity, NOT a source hash or a
    # credential. Same-file reopens get different generations even
    # when every stored byte and annotation is identical.
    variable opened;variable generation
    if {![dict exists $opened verified] || ![dict get $opened verified] ||
        [dict get $opened path] ne [file normalize $trustedPath]} {
        fail {No verified current document generation.}
    }
    return $generation
}
proc ::spectral_tk_source_guard::parentIdentity {path} {
    file lstat [file dirname $path] st
    if {$st(type) ne "directory"} {fail {Protected save requires a regular local parent directory.}}
    # Directory mtime changes during temp staging; identity is dev/ino.
    list $st(dev) $st(ino)
}
proc ::spectral_tk_source_guard::stat {path limit} {
    file lstat $path st
    if {$st(type) ne "file" || $st(size)>$limit} {fail {Protected save requires a bounded regular local file.}}
    list $st(dev) $st(ino) $st(size) $st(mtime) $st(ctime)
}
proc ::spectral_tk_source_guard::decode {bytes} {
    # Strict original UTF-8, allowing a source BOM (unlike JSON).
    # No NUL or arbitrary invalid encodings interpreted as text.
    set utf8 {\A(?:[\x01-\x7f]|[\xc2-\xdf][\x80-\xbf]|\xe0[\xa0-\xbf][\x80-\xbf]|[\xe1-\xec\xee-\xef][\x80-\xbf]{2}|\xed[\x80-\x9f][\x80-\xbf]|\xf0[\x90-\xbf][\x80-\xbf]{2}|[\xf1-\xf3][\x80-\xbf]{3}|\xf4[\x80-\x8f][\x80-\xbf]{2})*\Z}
    if {![regexp -- $utf8 $bytes]} {fail {Source must be exact UTF-8 text without NUL.}}
    set raw [encoding convertfrom utf-8 $bytes]
    if {[encoding convertto utf-8 $raw] ne $bytes} {fail {Source UTF-8 roundtrip did not verify.}}
    return $raw
}
proc ::spectral_tk_source_guard::logical {raw} {
    # Same logical EOL projection as the ordinary Tcl text loader.
    # Keep any BOM character: Tcl's current local loader retains it.
    string map [list "\r\n" "\n" "\r" "\n"] $raw
}
proc ::spectral_tk_source_guard::rawSnapshot {trustedPath allowMissing limit} {
    if {$trustedPath eq ""} {fail {Choose a named local source file.}}
    set ch {}
    try {
        set path [file normalize $trustedPath]
        set parent [parentIdentity $path]
        # Check the supplied final component before normalization too;
        # a dangling link is not a missing ordinary file.
        if {[catch {file lstat $trustedPath original} message opts]} {
            if {$allowMissing && [lindex [dict get $opts -errorcode] 1] eq "ENOENT" &&
                [file isdirectory [file dirname $path]]} {return [dict create path $path parentIdentity $parent exists 0]}
            fail {Source file is unavailable.}
        }
        if {$original(type) ne "file"} {fail {Protected source save refuses a symlink or nonregular file.}}
        set identity [stat $path $limit]
        if {[stat $trustedPath $limit] ne $identity} {fail {Source path changed before reading.}}
        if {$::tcl_platform(platform) eq "unix"} {
            set ch [open $path {RDONLY NONBLOCK}]
        } else {set ch [open $path rb]}
        fconfigure $ch -translation binary -encoding binary
        set bytes [read $ch [expr {$limit+1}]]
        if {![eof $ch] || [string length $bytes]>$limit} {fail {Source file is too large or read incomplete.}}
        close $ch;set ch {}
        if {[stat $path $limit] ne $identity || [stat $trustedPath $limit] ne $identity ||
            [parentIdentity $path] ne $parent || [string length $bytes]!=[lindex $identity 2]} {fail {Source or parent changed while reading.}}
        return [dict create path $path parentIdentity $parent exists 1 identity $identity bytes $bytes]
    } finally {if {$ch ne ""} {catch {close $ch}}}
}
proc ::spectral_tk_source_guard::snapshot {trustedPath {allowMissing 0}} {
    variable MAX_BYTES
    set d [rawSnapshot $trustedPath $allowMissing $MAX_BYTES]
    if {![dict get $d exists]} {return $d}
    set raw [decode [dict get $d bytes]]
    return [dict merge $d [dict create raw $raw logical [logical $raw]]]
}
proc ::spectral_tk_source_guard::companionSnapshot {sourcePath} {
    variable MAX_HLT_BYTES
    rawSnapshot "$sourcePath.hlt" 1 $MAX_HLT_BYTES
}
proc ::spectral_tk_source_guard::openSnapshot {trustedPath} {
    set src [snapshot $trustedPath]
    dict create source $src companion [companionSnapshot [dict get $src path]]
}
proc ::spectral_tk_source_guard::same {a b} {
    if {[dict get $a path] ne [dict get $b path] || [dict get $a parentIdentity] ne [dict get $b parentIdentity] ||
        [dict get $a exists]!=[dict get $b exists]} {return 0}
    if {![dict get $a exists]} {return 1}
    # Exact bytes, independently of mtime. Require same file identity
    # where available; a pure timestamp touch is not a source edit.
    expr {[lrange [dict get $a identity] 0 1] eq [lrange [dict get $b identity] 0 1] &&
        [dict get $a bytes] eq [dict get $b bytes]}
}
proc ::spectral_tk_source_guard::widgetText {w} {
    # Only trusted application code supplies widget.
    $w get 1.0 end-1c
}
proc ::spectral_tk_source_guard::bindOpened {w original {companionOriginal {}}} {
    variable opened
    set path [dict get $original path]
    invalidate $path {Opened source could not be verified.}
    set now [snapshot $path]
    if {![same $original $now]} {fail {Source changed while opening. Reopen before saving.}}
    if {[widgetText $w] ne [dict get $now logical]} {fail {Editor source does not exactly match the opened file. Save As to a different file or reopen; original files preserved.}}
    set companion [companionSnapshot $path]
    if {$companionOriginal ne {} && ![same $companionOriginal $companion]} {fail {Rich companion changed while opening. Reopen before saving.}}
    set opened [dict merge $now [dict create verified 1 companion $companion]]
    return 1
}
proc ::spectral_tk_source_guard::requireBound {trustedPath} {
    variable opened
    set path [file normalize $trustedPath]
    if {![dict exists $opened verified] || ![dict get $opened verified] || [dict get $opened path] ne $path} {
        fail {Opened source revision is not verified. Reopen or choose Save As to a different file; no original files written.}
    }
    set now [snapshot $trustedPath]
    if {![same $opened $now]} {
        fail {Source changed outside Spectral. Original source and rich companion left unchanged. Keep this draft, reopen after review, or Save As to a different file.}
    }
    if {![dict exists $opened companion] || ![same [dict get $opened companion] [companionSnapshot $path]]} {
        fail {Rich companion changed outside Spectral. Original files left unchanged. Keep this draft or Save As to a different file.}
    }
    return $now
}
# Map a logical UTF-16/Tcl source boundary to the decoded raw text;
# only CRLF affects the length. No actual source scalar is split.
proc ::spectral_tk_source_guard::rawOffset {raw offset} {
    set skipped 0;set start 0
    while {[set p [string first "\r\n" $raw $start]]>=0} {
        if {$offset <= $p-$skipped} {break}
        incr skipped;set start [expr {$p+2}]
    }
    expr {$offset+$skipped}
}
proc ::spectral_tk_source_guard::splitScalar {s offset} {
    if {$offset<1 || $offset>=[string length $s]} {return 0}
    scan [string index $s [expr {$offset-1}]] %c high
    scan [string index $s $offset] %c low
    expr {$high>=0xd800 && $high<=0xdbff && $low>=0xdc00 && $low<=0xdfff}
}
proc ::spectral_tk_source_guard::prefixLength {a b} {
    set lo 0;set hi [expr {min([string length $a],[string length $b])}]
    while {$lo<$hi} {
        set mid [expr {($lo+$hi+1)/2}]
        if {[string range $a 0 [expr {$mid-1}]] eq [string range $b 0 [expr {$mid-1}]]} {set lo $mid} else {set hi [expr {$mid-1}]}
    }
    if {[splitScalar $a $lo] || [splitScalar $b $lo]} {incr lo -1}
    return $lo
}
proc ::spectral_tk_source_guard::suffixLength {a b prefix} {
    set al [string length $a];set bl [string length $b]
    set lo 0;set hi [expr {min($al-$prefix,$bl-$prefix)}]
    while {$lo<$hi} {
        set mid [expr {($lo+$hi+1)/2}]
        if {[string range $a [expr {$al-$mid}] end] eq [string range $b [expr {$bl-$mid}] end]} {set lo $mid} else {set hi [expr {$mid-1}]}
    }
    if {[splitScalar $a [expr {$al-$lo}]] || [splitScalar $b [expr {$bl-$lo}]]} {incr lo -1}
    return $lo
}
proc ::spectral_tk_source_guard::encode {raw} {
    variable MAX_BYTES
    set bytes [encoding convertto utf-8 $raw]
    if {[string length $bytes]>$MAX_BYTES || [decode $bytes] ne $raw} {fail {Cannot verify intended UTF-8 source bytes.}}
    return $bytes
}
proc ::spectral_tk_source_guard::planBytes {original intended} {
    # Single exact changed logical interval; preserve raw prefix/suffix
    # byte-for-byte, including each existing newline/BOM. Within changed
    # middle, same number of LFs reuse the exact old separator sequence;
    # if count differs, a uniform old middle EOL is reused. Mixed
    # changed-middle EOL count change is refused instead of guessed.
    if {[string first "\r" $intended]>=0} {fail {Intentional source text must use logical LF line breaks.}}
    if {![dict get $original exists]} {return [encode $intended]}
    set old [dict get $original logical];set raw [dict get $original raw]
    if {$old eq $intended} {return [dict get $original bytes]}
    set p [prefixLength $old $intended];set s [suffixLength $old $intended $p]
    set oend [expr {[string length $old]-$s}];set nend [expr {[string length $intended]-$s}]
    set a [rawOffset $raw $p];set z [rawOffset $raw $oend]
    set left [string range $raw 0 [expr {$a-1}]];set right [string range $raw $z end]
    set oldMiddle [string range $raw $a [expr {$z-1}]]
    set newMiddle [string range $intended $p [expr {$nend-1}]]
    set oldEols [regexp -all -inline {\r\n|\r|\n} $oldMiddle]
    set newCount [regexp -all {\n} $newMiddle]
    if {$newCount==[llength $oldEols]} {
        set eols $oldEols
    } elseif {$newCount==0} {
        set eols {}
    } elseif {[llength $oldEols]} {
        set kinds [lsort -unique $oldEols]
        if {[llength $kinds]!=1} {return -code error -errorcode {SPECTRAL MIXED_EOL_AMBIGUOUS} {Edit changes the count of mixed line endings inside the changed region. Save As to a different file if you intend normalization.}}
        set eols [lrepeat $newCount [lindex $kinds 0]]
    } else {
        set before [regexp -all -inline {\r\n|\r|\n} $left]
        set after [regexp -all -inline {\r\n|\r|\n} $right]
        # Only newly introduced separators have no old byte to retain.
        # Use the nearest preceding separator, else following, else LF.
        if {[llength $before]} {set kind [lindex $before end]} elseif {[llength $after]} {set kind [lindex $after 0]} else {set kind "\n"}
        set eols [lrepeat $newCount $kind]
    }
    set parts [split $newMiddle "\n"]
    set middle [lindex $parts 0]
    for {set i 0} {$i<$newCount} {incr i} {append middle [lindex $eols $i] [lindex $parts [expr {$i+1}]]}
    set candidate "$left$middle$right"
    if {[logical $candidate] ne $intended} {fail {Exact source projection did not verify; no original write.}}
    return [encode $candidate]
}
# Tcl file tempfile treats its template directory as a hint: documented
# platform implementations can ignore it. On Windows ordinary HLT saves
# then refuse because the temporary file is not beside the document.
# Create a literal sibling with EXCL instead. Never fall back to TEMP,
# overwrite a collision, or relax the opened parent/source/HLT guards.
proc ::spectral_tk_source_guard::nextStagePath {parent} {
    variable stageSerial
    file join $parent ".spectral-save-[pid]-[clock clicks]-[incr stageSerial]"
}
proc ::spectral_tk_source_guard::openLocalStage {path expectedParent} {
    set parent [file dirname $path]
    for {set attempt 0} {$attempt<64} {incr attempt} {
        if {[parentIdentity $path] ne $expectedParent} {fail {Original local directory changed before staging; no original files written.}}
        set candidate [nextStagePath $parent]
        if {[file dirname [file normalize $candidate]] ne $parent || ![string match .spectral-save-* [file tail $candidate]]} {
            fail {Invalid local save staging path.}
        }
        if {[catch {set handle [open $candidate {RDWR CREAT EXCL} 0600]} msg opts]} {
            set ec [dict get $opts -errorcode]
            if {[lindex $ec 0] eq "POSIX" && [lindex $ec 1] eq "EEXIST"} {continue}
            # Report the local filesystem refusal without guessing another
            # directory or attempting an unsafe replacement.
            fail "Cannot create a staging file in the document's original directory: $msg"
        }
        return [list $handle $candidate]
    }
    fail {Could not reserve a unique local save staging file; no original files written.}
}
proc ::spectral_tk_source_guard::replaceRaw {expected bytes limit {precommit {}}} {
    set path [dict get $expected path]
    if {[string length $bytes]>$limit} {fail {Save data exceeds the protected file size limit.}}
    set now [rawSnapshot $path 1 $limit]
    if {![same $expected $now]} {fail {File changed before save; original files left unchanged.}}
    if {[dict get $now exists] && [dict get $now bytes] eq $bytes} {
        if {[llength $precommit]} {{*}$precommit}
        return [list already-current $now]
    }
    if {[dict get $now exists] && ![file writable $path]} {fail {Selected file is not writable.}}
    set ch {};set temp {};set tempId {}
    try {
        lassign [openLocalStage $path [dict get $expected parentIdentity]] ch temp
        set tempId [lrange [stat $temp $limit] 0 1]
        if {[file dirname [file normalize $temp]] ne [file dirname $path] ||
            [parentIdentity $temp] ne [dict get $expected parentIdentity]} {fail {Cannot stage file in its original local directory.}}
        fconfigure $ch -encoding binary -translation binary
        puts -nonewline $ch $bytes;flush $ch;close $ch;set ch {}
        set staged [rawSnapshot $temp 0 $limit]
        if {[dict get $staged bytes] ne $bytes ||
            [lrange [dict get $staged identity] 0 1] ne $tempId ||
            [dict get $staged parentIdentity] ne [dict get $expected parentIdentity]} {fail {Staged exact byte proof failed.}}
        if {[dict get $now exists] && $::tcl_platform(platform) eq "unix"} {
            file attributes $temp -permissions [file attributes $path -permissions]
        }
        # Recheck the other bound file and source widget through a
        # fixed trusted local precommit callback. Never received data.
        if {[llength $precommit]} {{*}$precommit}
        # Portable Tcl rename is not an atomic compare-and-swap; a
        # concurrent replacement in the final interval is not proven.
        if {![same $expected [rawSnapshot $path 1 $limit]]} {fail {File changed during preparation; original file left unchanged.}}
        if {[catch {set stagedNow [rawSnapshot $temp 0 $limit]}] || ![same $staged $stagedNow]} {
            set tempId {}; # Preserve a possibly replaced/tampered stage.
            fail {Staged file changed during preparation; original file left unchanged.}
        }
        if {[catch {
            if {[dict get $expected exists]} {file rename -force $temp $path} else {file rename $temp $path}
        } msg]} {
            if {![catch {set observed [rawSnapshot $path 1 $limit]}] && [same $expected $observed]} {
                fail {Local replacement failed; original byte version verified unchanged.}
            }
            return -code error -errorcode {SPECTRAL SAVE_UNCONFIRMED} {Local replacement outcome unconfirmed; keep the editor open and inspect files.}
        }
        set temp {}
        if {[catch {set final [rawSnapshot $path 0 $limit]}] || [dict get $final bytes] ne $bytes} {
            return -code error -errorcode {SPECTRAL SAVE_UNCONFIRMED} {File save result unconfirmed; keep the editor open and inspect files.}
        }
        return [list saved $final]
    } finally {
        if {$ch ne ""} {catch {close $ch}}
        if {$temp ne "" && $tempId ne {} &&
            ![catch {set cleanup [rawSnapshot $temp 0 $limit]}] &&
            [dict get $cleanup parentIdentity] eq [dict get $expected parentIdentity] &&
            [lrange [dict get $cleanup identity] 0 1] eq $tempId} {
            # Delete only an observed owned exact written prefix (including
            # an empty or complete stage). Preserve unexpected contents.
            set actual [dict get $cleanup bytes]
            if {[string length $actual]<=[string length $bytes] &&
                $actual eq [string range $bytes 0 [expr {[string length $actual]-1}]]} {catch {file delete $temp}}
        }
    }
}
proc ::spectral_tk_source_guard::verifyCompanionExpected {path expected} {
    if {![same $expected [companionSnapshot $path]]} {
        fail {Rich companion changed during preparation; no source write.}
    }
}
proc ::spectral_tk_source_guard::verifyCompanionSource {w trustedPath} {
    set now [requireBound $trustedPath]
    if {[widgetText $w] ne [dict get $now logical]} {fail {Editor source changed during Save; rich companion not written.}}
}
proc ::spectral_tk_source_guard::verifyCommitSource {path companion precommit} {
    verifyCompanionExpected $path $companion
    if {[llength $precommit]} {{*}$precommit}
}
proc ::spectral_tk_source_guard::commitSource {expected companion intended bytes {precommit {}}} {
    variable opened;variable MAX_BYTES;variable generation
    set path [dict get $expected path]
    set newBinding [expr {![dict exists $opened verified] || ![dict get $opened verified] || [dict get $opened path] ne $path}]
    if {[logical [decode $bytes]] ne $intended} {fail {Source candidate does not reproduce the current editor text.}}
    # Preflight both files before writing source, even for Save As.
    verifyCompanionExpected $path $companion
    try {
        lassign [replaceRaw $expected $bytes $MAX_BYTES [list ::spectral_tk_source_guard::verifyCommitSource $path $companion $precommit]] status result
        set raw [decode [dict get $result bytes]]
        if {[logical $raw] ne $intended} {return -code error -errorcode {SPECTRAL SAVE_UNCONFIRMED} {Source save projection unconfirmed.}}
        if {$newBinding} {incr generation}
        set opened [dict merge $result [dict create raw $raw logical $intended verified 1 companion $companion]]
        return $status
    } trap {SPECTRAL SAVE_UNCONFIRMED} {msg opts} {
        invalidate $path {Source save result unconfirmed.}
        return -options $opts $msg
    }
}
# Direct HLT load is a distinct, trusted human workflow. Before any
# restore, capture exactly the selected HLT and its derived source name.
# This may be a missing or mismatched plain file. Do not give a remote
# source-bound session an authority until a verified pair actually exists.
proc ::spectral_tk_source_guard::richOpenSnapshot {hltPath} {
    variable MAX_BYTES;variable MAX_HLT_BYTES
    if {![regexp -nocase {\.hlt$} $hltPath]} {fail {Choose a named .hlt file.}}
    set sourcePath [string range $hltPath 0 end-4]
    if {[file tail $sourcePath] in {{} . ..}} {fail {The selected HLT has no valid suffixless source name.}}
    set source [rawSnapshot $sourcePath 1 $MAX_BYTES]
    set companion [rawSnapshot $hltPath 0 $MAX_HLT_BYTES]
    # Ordinary paired save uses the exact canonical companion .hlt path.
    # On case-insensitive Windows this also accepts .HLT.
    set canonical [companionSnapshot [dict get $source path]]
    if {![dict get $canonical exists] ||
        [lrange [dict get $companion identity] 0 1] ne [lrange [dict get $canonical identity] 0 1] ||
        [dict get $companion bytes] ne [dict get $canonical bytes]} {
        fail {The selected HLT must be the exact suffixless source's .hlt companion.}
    }
    if {[dict get $source exists] && [lrange [dict get $source identity] 0 1] eq [lrange [dict get $canonical identity] 0 1]} {
        fail {Source and HLT alias the same file; no paired save is safe.}
    }
    dict create source $source companion $canonical
}
proc ::spectral_tk_source_guard::bindRichOpened {w proof} {
    variable opened;variable MAX_BYTES
    set source [dict get $proof source];set companion [dict get $proof companion]
    set path [dict get $source path]
    invalidate $path {Opened rich file could not be verified.}
    if {![same $source [rawSnapshot $path 1 $MAX_BYTES]] ||
        ![same $companion [companionSnapshot $path]]} {
        fail {Source or rich companion changed while opening. Reopen before saving.}
    }
    set text [widgetText $w]
    if {[dict get $source exists] && ![catch {set decoded [decode [dict get $source bytes]]}] && [logical $decoded] eq $text} {
        set opened [dict merge $source [dict create raw $decoded logical $text verified 1 companion $companion]]
        return 1
    }
    # Only explicit local rich Save may create/replace this source.
    # boundPath, bindingGeneration and requireBound remain unavailable.
    set opened [dict create path $path verified 0 richLocal 1 source $source companion $companion reason {Loaded standalone rich file; local rich Save will create/reconcile its source.}]
    return 0
}
proc ::spectral_tk_source_guard::localRichPlan {w trustedPath} {
    variable opened;variable generation;variable MAX_BYTES
    set path [file normalize $trustedPath]
    if {![dict exists $opened path] || [dict get $opened path] ne $path ||
        ![dict exists $opened verified] ||
        (![dict get $opened verified] && ![dict exists $opened richLocal])} {
        fail {Opened source or rich revision is not verified. Reopen or choose Save As to a different file; no original files written.}
    }
    set companion [dict get $opened companion]
    if {![same $companion [companionSnapshot $path]]} {
        fail {Rich companion changed outside Spectral. Original files left unchanged. Keep this draft or Save As to a different file.}
    }
    set observed [rawSnapshot $trustedPath 1 $MAX_BYTES]
    if {[dict get $observed exists] && [dict get $companion exists] &&
        [lrange [dict get $observed identity] 0 1] eq [lrange [dict get $companion identity] 0 1]} {
        fail {Source and rich companion alias the same file.}
    }
    set intended [widgetText $w]
    set baseline [expr {[dict get $opened verified] ? $opened : [dict get $opened source]}]
    set drift [expr {![same $baseline $observed]}]
    set richOnly [expr {![dict get $opened verified]}]
    set existing [dict get $observed exists]
    set decodedOk [expr {$existing && ![catch {set raw [decode [dict get $observed bytes]]}]}]
    if {$decodedOk} {set observed [dict merge $observed [dict create raw $raw logical [logical $raw]]]}
    set conflict [expr {$existing && ($drift || $richOnly) && (!$decodedOk || [dict get $observed logical] ne $intended)}]
    # Non-conflicting normal local edits retain exact original source
    # bytes and mixed-EOL refusal. In an explicitly confirmed conflict
    # the competing raw version is preserved even if normalization is
    # necessary (e.g. a non-UTF-8 file or ambiguous mixed endings).
    set normalized 0
    if {!$existing} {
        set bytes [planBytes $observed $intended]
    } elseif {!$decodedOk} {
        if {!$conflict} {fail {Source UTF-8 proof failed.}}
        set bytes [planBytes [dict create exists 0] $intended];set normalized 1
    } elseif {[catch {set bytes [planBytes $observed $intended]} msg opts]} {
        if {!$conflict || [dict get $opts -errorcode] ne {SPECTRAL MIXED_EOL_AMBIGUOUS}} {return -options $opts $msg}
        set bytes [planBytes [dict create exists 0] $intended];set normalized 1
    }
    dict create generation $generation path $path source $observed companion $companion intended $intended bytes $bytes conflict $conflict drift $drift normalized $normalized
}
proc ::spectral_tk_source_guard::verifyLocalRichPlan {w plan {recovery {}}} {
    variable opened;variable generation;variable MAX_BYTES
    set path [dict get $plan path]
    if {$generation ne [dict get $plan generation] || ![dict exists $opened path] || [dict get $opened path] ne $path ||
        ![dict exists $opened companion] || ![same [dict get $opened companion] [dict get $plan companion]] ||
        [widgetText $w] ne [dict get $plan intended]} {
        fail {Editor or rich draft changed during preparation. No source write.}
    }
    if {![same [dict get $plan source] [rawSnapshot $path 1 $MAX_BYTES]]} {
        fail {Source changed during preparation. No source write.}
    }
    verifyCompanionExpected $path [dict get $plan companion]
    if {$recovery ne {} && ![same $recovery [rawSnapshot [dict get $recovery path] 0 $MAX_BYTES]]} {
        fail {Recovery changed during preparation. No source write.}
    }
}
# Unique private sibling; never overwrite an existing recovery. Exact
# bytes (not decoded text), even if the competing source is not UTF-8.
proc ::spectral_tk_source_guard::recoverLocalRichSource {w plan} {
    variable MAX_BYTES;variable stageSerial
    verifyLocalRichPlan $w $plan
    set source [dict get $plan source];set path [dict get $plan path]
    if {![dict get $plan conflict] || ![dict get $source exists]} {fail {No competing source to recover.}}
    for {set attempt 0} {$attempt<64} {incr attempt} {
        set target [file join [file dirname $path] ".spectral-source-recovery-[pid]-[clock clicks]-[incr stageSerial]"]
        set expected [rawSnapshot $target 1 $MAX_BYTES]
        if {[dict get $expected exists]} continue
        if {[dict get $expected parentIdentity] ne [dict get $source parentIdentity]} {fail {Source directory changed before recovery.}}
        lassign [replaceRaw $expected [dict get $source bytes] $MAX_BYTES [list ::spectral_tk_source_guard::verifyLocalRichPlan $w $plan]] status recovery
        if {$status ne "saved" || [dict get $recovery bytes] ne [dict get $source bytes]} {fail {Exact source recovery not confirmed. No source write.}}
        return $recovery
    }
    fail {Cannot reserve a unique recovery file. No source write.}
}
proc ::spectral_tk_source_guard::saveLocalRich {w plan approved} {
    variable generation
    set originalGeneration $generation
    set recovery {}
    if {[dict get $plan conflict]} {
        if {!$approved} {fail {Competing source was not approved for replacement.}}
        set recovery [recoverLocalRichSource $w $plan]
    }
    try {
        verifyLocalRichPlan $w $plan $recovery
        set status [commitSource [dict get $plan source] [dict get $plan companion] [dict get $plan intended] [dict get $plan bytes] \
            [list ::spectral_tk_source_guard::verifyLocalRichPlan $w $plan $recovery]]
    } on error {msg opts} {
        if {$recovery ne {}} {append msg "\nCompeting source recovery: [dict get $recovery path]"}
        return -options $opts $msg
    }
    # Deliberate takeover of a changed external source invalidates any
    # old source-document generation, even at the same filename.
    if {[dict get $plan drift] && $generation eq $originalGeneration} {incr generation}
    dict create status $status recovery [expr {$recovery eq {} ? "" : [dict get $recovery path]}]
}

proc ::spectral_tk_source_guard::saveBound {w path} {
    variable opened
    set observed [requireBound $path];set companion [dict get $opened companion];set text [widgetText $w]
    return [commitSource $observed $companion $text [planBytes $observed $text]]
}
proc ::spectral_tk_source_guard::saveAs {w trustedDestination {normalize 0}} {
    variable opened
    set path [file normalize $trustedDestination]
    set sameOpened [expr {[dict exists $opened path] && [dict get $opened path] eq $path}]
    if {$sameOpened && [dict get $opened verified]} {
        # Selecting the same name cannot bypass the stale source proof.
        return [saveBound $w $trustedDestination]
    }
    # Same-name Save As must not bypass the trusted local rich Save
    # confirmation/recovery or permit an incomplete/unverified restore.
    if {$sameOpened} {fail {Unverified original source cannot be replaced by same-name Save As. Use local rich Save if the HLT loaded successfully, or choose a different file.}}
    # Trusted local Save As dialog selected and approved this path.
    set target [snapshot $trustedDestination 1];set companion [companionSnapshot $path]
    set text [widgetText $w]
    if {[dict get $target exists] && [dict get $target logical] eq $text} {
        set bytes [dict get $target bytes]
    } elseif {[dict exists $opened verified] && [dict get $opened verified] && !$normalize} {
        set bytes [planBytes $opened $text]
    } else {set bytes [planBytes [dict create exists 0] $text]}
    return [commitSource $target $companion $text $bytes]
}
proc ::spectral_tk_source_guard::saveCompanion {w trustedPath content} {
    variable opened;variable MAX_HLT_BYTES
    # After any intentional source commit, verify again before writing
    # the rich companion. Content is the trusted local hlt:save result.
    verifyCompanionSource $w $trustedPath
    set expected [dict get $opened companion]
    # Match the existing text channel's UTF-8 and terminal puts newline
    # semantics on the local platform. No input interpreted as code.
    set raw "$content\n"
    if {$::tcl_platform(platform) eq "windows"} {set raw [string map [list "\n" "\r\n"] $raw]}
    set bytes [encoding convertto utf-8 $raw]
    lassign [replaceRaw $expected $bytes $MAX_HLT_BYTES [list ::spectral_tk_source_guard::verifyCompanionSource $w $trustedPath]] status final
    dict set opened companion $final
    if {[catch {verifyCompanionSource $w $trustedPath}]} {
        fail {Companion was written or confirmed, but the source revision changed during Save. Keep this editor open; inspect the pair before retrying.}
    }
    return $status
}
