# Integrate the real shipped ordinary open/save/Save As/close procedures
# with a headless trusted widget/dialog/HLT fixture and real files.
# No full Windows application startup or user files.
source [file join [file dirname [info script]] spectral_tk_source_guard.tcl]
set f [open [file join [file dirname [info script]] spectral_on_barebones.tk] r]
fconfigure $f -encoding utf-8;set editorCode [read $f];close $f
proc loadActual {name} {
    set pattern [format {(?m)^[ \t]*proc %s \{} $name]
    if {![regexp -indices -- $pattern $::editorCode index]} {error "Actual proc $name unavailable."}
    set body ""
    foreach line [split [string range $::editorCode [lindex $index 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "Actual proc $name incomplete."
}
foreach name {checkForSave edit:close openFile saveFile saveFileAs saveAll loadFromTextFile hlt:preflightSelectedFile loadFromHltFile confirmAndExit doSaveWhileExiting relativizeFileName get_current_folder absolutizeFileNameAux absolutizeFileName} {loadActual $name}
namespace eval ::fixture {
    variable content "";variable hltSource "";variable rich {Rich draft};variable fault {};variable dialogs {}
    variable answer {};variable choose "";variable closes 0;variable exits 0;variable secondary ""
    variable overviewFault 0;variable serializationPath "";variable popupFolder "";variable popupMedia ""
}
set current_file "";set saving 0;set cmd_to_editor 0;set title_prefix Test
set menu .menu;set recentfiles {};set new_recentfiles {};set file_lastmod ""
set modified 0;set suppress_modified_events 0;set suppress_clean_modified_events 0
set checks 0
set tmpdir [pwd]
proc check {condition label} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"};incr ::checks}
proc .t {op args} {
    switch -- $op {
        get {
            if {[lindex $args 1] eq "end-1c"} {return $::fixture::content}
            if {[lindex $args 1] eq "end"} {return "$::fixture::content\n"}
            error {Unexpected get}
        }
        fastdelete - delete {set ::fixture::content ""}
        insert {append ::fixture::content [lindex $args 1]}
        configure {}
        edit {if {[lindex $args 0] eq "modified"} {return $::modified}}
        default {error "Unexpected widget $op"}
    }
}
proc .popup {op args} {
    if {$op eq "configure"} {return}
    error "Unexpected popup $op"
}
proc focus args {}
proc wm args {}
proc .menu.recent args {}
namespace eval ctext {}
proc ctext::linemapUpdate args {}
proc loadOverview {} {
    if {$::fixture::overviewFault} {writeText $::current_file "external during open"}
}
proc markTextClean {w} {if {$w eq ".t"} {set ::modified 0}}
proc markTextModified {w} {if {$w eq ".t"} {set ::modified 1}}
proc beginProgrammaticTextChange {} {}
proc endProgrammaticTextChange {w clean} {if {$clean} {markTextClean $w}}
proc trimMergeConflict {c} {return $c}
# Old dispatcher fixtures use deliberately synthetic rich payloads.
# Actual preflight is loaded for literal grammar checks below; this stub
# simulates its refusal to exercise the real pre-close control flow.
proc hlt:preflight {content resolve} {
    if {!$resolve || ![info exists ::spectral_hlt_restore_path]} {error {Preflight must use selected document context}}
    if {$content eq {reject-preflight}} {set ::finalLine changed;error {synthetic preflight refusal}}
}

proc hlt:restore {w content mode args} {
    if {$w eq ".t" && "strictRestore" ni $args} {error {main HLT restore must be strict}}
    if {$w ne ".t" && "strictRestore" in $args} {error {popup restore must not change main safety policy}}
    if {$w eq ".t" && $::fixture::fault eq "restore"} {error {synthetic incomplete strict HLT restore}}
    if {$w eq ".t"} {set ::fixture::content $::fixture::hltSource} else {
        set ::fixture::secondary $content
        set ::fixture::popupFolder [get_current_folder]
        set ::fixture::popupMedia [absolutizeFileName note.txt]
    }
}
proc mergeWithFile {fname} {
    set ch [open $fname r];fconfigure $ch -encoding utf-8
    set ::fixture::content [read $ch];close $ch
}
proc hlt:save {w mode} {
    set ::fixture::serializationPath $::current_file
    switch -- $::fixture::fault {
        serialize {error {synthetic HLT serialization failure}}
        late-source {writeText $::current_file {externally updated during HLT generation}}
        late-companion {writeText "$::current_file.hlt" {externally updated HLT}}
    }
    return $::fixture::rich
}
proc tk_messageBox {args} {
    lappend ::fixture::dialogs $args
    set pos [lsearch -exact $args -title]
    set title [expr {$pos>=0?[lindex $args [expr {$pos+1}]]:""}]
    if {[dict exists $::fixture::answer $title]} {return [dict get $::fixture::answer $title]}
    return ok
}
proc tk_getSaveFile args {return $::fixture::choose}
proc tk_getOpenFile args {return $::fixture::choose}
proc edit:closeNoAsk {args} {
    incr ::fixture::closes
    ::spectral_tk_source_guard::clear
    set ::current_file "";set ::fixture::content "";set ::modified 0;set ::file_lastmod ""
}
proc jaao {} {incr ::fixture::exits}
# Registry persistence isn't exercised unless exit succeeds. No real
# OS registry or DB access in this test.
proc registry args {error {Unexpected settings write on canceled exit}}
proc writeHex {path hex} {set ch [open $path wb];fconfigure $ch -translation binary -encoding binary;puts -nonewline $ch [binary decode hex $hex];close $ch}
proc writeText {path text} {writeHex $path [binary encode hex [encoding convertto utf-8 $text]]}
proc bytes {path} {set ch [open $path rb];fconfigure $ch -translation binary -encoding binary;set b [binary encode hex [read $ch]];close $ch;return $b}
proc savedHltHex {content} {
    set raw "$content\n"
    if {$::tcl_platform(platform) eq "windows"} {set raw [string map [list "\n" "\r\n"] $raw]}
    return [binary encode hex [encoding convertto utf-8 $raw]]
}
proc answer {title value} {dict set ::fixture::answer $title $value}
proc resetAnswers {} {set ::fixture::answer {};set ::fixture::dialogs {}}
proc saw {needle} {expr {[string first $needle $::fixture::dialogs]>=0}}
set dir [file normalize [file join [pwd] "source-guard-app-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set f [file join $dir source.js];set h "$f.hlt";set other [file join $dir other.js]
    writeHex $f efbbbf610d0a620a630d;writeText $other "other source"
    check {[openFile .t $f]} {actual open binds source and declares clean}
    check {[::spectral_tk_source_guard::boundPath] eq $f && !$modified} {bound exact original path}
    set firstGen [::spectral_tk_source_guard::bindingGeneration $f]
    set m [expr {[clock seconds]-90}];file mtime $f $m
    set modified 1;set ::fixture::rich {New note}
    # Reproduce Tcl platforms that disregard the file tempfile directory
    # hint, as in the Windows Save-not-completed report. The ordinary
    # real Save dispatcher must not call this API for either file.
    set ::fixture::wrongTempDir [file join $dir system-temp];file mkdir $::fixture::wrongTempDir
    set ::fixture::tempCalls 0
    rename file ::fixture::real_file
    proc file {sub args} {
        if {$sub eq "tempfile"} {
            incr ::fixture::tempCalls
            upvar 1 [lindex $args 0] returned
            set channel [::fixture::real_file tempfile name [::fixture::real_file join $::fixture::wrongTempDir .wrong-XXXXXX]]
            set returned $name;return $channel
        }
        tailcall ::fixture::real_file $sub {*}$args
    }
    try {
        set saved [saveFile .t]
        check {$saved && !$modified && !$saving} {ordinary rich-only first save succeeds even with wrong-directory tempfile behavior}
        check {$::fixture::tempCalls==0 && ![saw "Cannot stage file in its original local directory"]} {ordinary save never uses the platform tempfile hint}
        check {[file exists $h] && ![llength [glob -nocomplain -directory $::fixture::wrongTempDir .wrong-*]]} {rich companion created in selected document directory only}
        set modified 1;set ::fixture::rich {Updated note}
        check {[saveFile .t] && !$modified && $::fixture::tempCalls==0} {normal subsequent rich save succeeds without platform tempfile}
    } finally {rename file {};rename ::fixture::real_file file}
    check {![llength [glob -nocomplain -directory $dir .spectral-save-*]]} {successful app save has no local stages left}
    check {[::spectral_tk_source_guard::bindingGeneration $f] eq $firstGen} {same-name ordinary save keeps document generation}
    check {[bytes $f] eq "efbbbf610d0a620a630d" && [file mtime $f]==$m && !$modified && !$saving} {source bytes and mtime unchanged}
    set oldRich [bytes $h]
    # Same-mtime external source replacement cannot be written by the
    # actual ordinary save or close/open/exit path after a failed Save.
    writeHex $f efbbbf610d0a580a630d;file mtime $f $m
    set modified 1;set ::fixture::rich {recoverable new note}
    check {![saveFile .t] && $modified && !$saving} {actual save refuses and preserves dirty draft}
    check {[saw "Source changed outside Spectral"]} {specific source warning shown}
    check {[bytes $f] eq "efbbbf610d0a580a630d" && [bytes $h] eq $oldRich} {stale source and HLT untouched}
    set saving 1
    check {![saveFile .t] && ![edit:close] && $modified} {save-in-progress cannot open/close or start nested Save}
    set saving 0

    answer {Save Modifications?} yes
    set beforeClose $::fixture::closes
    check {![edit:close] && $::fixture::closes==$beforeClose && $modified} {failed save cannot close draft}
    check {![openFile .t $other] && $::fixture::closes==$beforeClose && $current_file eq $f} {failed save cannot open another source}
    check {[::spectral_tk_source_guard::bindingGeneration $f] eq $firstGen} {refused open does not change document binding generation}
    answer {Confirm exit} yes
    confirmAndExit
    check {$::fixture::exits==0 && $modified} {failed save cannot exit}
    answer {Save Modifications?} cancel
    check {![edit:close] && $modified} {Cancel preserves draft}
    set ::fixture::choose "";check {![saveFileAs .t] && $modified && !$saving} {Save As cancel leaves draft dirty}
    set ::fixture::choose $f
    check {![saveFileAs .t] && $modified && [bytes $h] eq $oldRich} {same stale path cannot bypass via Save As}
    set draft [file join $dir recovered.js];set ::fixture::choose $draft
    check {[saveFileAs .t] && $current_file eq $draft && !$modified} {different-name Save As recovery}
    set draftGen [::spectral_tk_source_guard::bindingGeneration $draft]
    check {$draftGen>$firstGen && [catch {::spectral_tk_source_guard::bindingGeneration $f}]} {different-name Save As invalidates old document lease}
    check {$::fixture::serializationPath eq $draft} {HLT relative path base is confirmed new source after Save As}
    check {[bytes $draft] eq "efbbbf610d0a620a630d" && [bytes $f] eq "efbbbf610d0a580a630d"} {recovery keeps original draft and external source}
    # Named folder prefix must be a full path component, not just
    # a lexical prefix, especially when Save As relocates the HLT.
    set savedPath $current_file
    set current_file [file join $dir project source.js]
    set inside [file join $dir project .spectral note.txt]
    set sibling [file join $dir project2 .spectral note.txt]
    check {[relativizeFileName $inside] eq ".spectral/note.txt"} {inside media path remains relative}
    check {[relativizeFileName $sibling] eq $sibling} {sibling prefix path remains absolute}
    set current_file $savedPath
    # Companion changed after open, even with matching source bytes.
    set ::fixture::hltSource "\ufeffa\nX\nc\n"
    resetAnswers
    check {[openFile .t $f]} {reopen with current exact projection}
    check {[::spectral_tk_source_guard::boundPath] eq $f} {rebinding after reopen}
    check {[::spectral_tk_source_guard::bindingGeneration $f]>$draftGen} {actual reopen advances generation}
    set mt [file mtime $h];writeText $h {external HLT};file mtime $h $mt
    set ::fixture::content "\ufeffa\nY\nc\n";set modified 1
    check {![saveFile .t] && [saw "Rich companion changed outside Spectral"]} {companion drift refuses before source write}
    check {[bytes $f] eq "efbbbf610d0a580a630d" && [bytes $h] eq [binary encode hex {external HLT}]} {external companion and source unchanged}
    # Successfully reopen; exact deliberate edit preserves original mixed EOL and BOM.
    answer {Save Modifications?} no
    set ::fixture::hltSource "\ufeffa\nX\nc\n";check {[openFile .t $f]} {discard after explicit no and reopen}
    set ::fixture::content "\ufeffa\nZ\nc\n";set modified 1;set ::fixture::rich {New exact rich content}
    check {[saveFile .t] && [bytes $f] eq "efbbbf610d0a5a0a630d"} {actual Save preserves mixed surrounding EOL and BOM}
    set beforeRich [bytes $h]
    set ::fixture::content "\ufeffa\nW\nc\n";set modified 1;set ::fixture::fault serialize
    check {![saveFile .t] && $modified && !$saving} {partial source save, serialization failure remains dirty}
    check {[bytes $f] eq "efbbbf610d0a570a630d" && [bytes $h] eq $beforeRich && [saw "rich companion save not confirmed"]} {source commit verified, old rich companion retained}
    set ::fixture::fault {};set ::fixture::rich {Retried rich content}
    check {[saveFile .t] && !$modified} {retry uses new source baseline and saves rich}
    # Source changes during HLT generation. Source candidate is unchanged
    # on this annotation-only save; no stale rich write allowed.
    set beforeRich [bytes $h];set ::fixture::fault late-source;set modified 1
    check {![saveFile .t] && $modified && !$saving} {late source drift detected}
    check {[bytes $f] eq [binary encode hex {externally updated during HLT generation}] && [bytes $h] eq $beforeRich} {late external source preserved, old HLT untouched}
    set ::fixture::fault {};answer {Save Modifications?} no
    set ::fixture::hltSource [encoding convertfrom utf-8 [binary decode hex [bytes $f]]]
    check {[openFile .t $f]} {open externally changed source}
    set modified 1;set boundBefore [::spectral_tk_source_guard::boundPath]
    set popupDir [file join $dir popup-folder];file mkdir $popupDir
    set popup [file join $popupDir popup.hlt];writeText $popup {popup content}
    set popupNote [file join $popupDir note.txt];writeText $popupNote {popup annotation}
    set beforePopupGen [::spectral_tk_source_guard::bindingGeneration $f]
    check {[loadFromHltFile .popup $popup]} {popup HLT loaded}
    check {[::spectral_tk_source_guard::bindingGeneration $f] eq $beforePopupGen} {popup HLT leaves main generation unchanged}
    check {$current_file eq $f && [::spectral_tk_source_guard::boundPath] eq $boundBefore && $modified} {popup cannot rebind or clear main dirty state}
    check {$::fixture::popupFolder eq $popupDir && $::fixture::popupMedia eq $popupNote && ![info exists ::spectral_hlt_restore_path]} {popup relative paths resolve locally and context is restored}
    # Save As must disclose a separately existing rich companion.
    set dest [file join $dir existing.js];writeText $dest {original destination};writeText "$dest.hlt" {original destination HLT}
    set ::fixture::choose $dest;answer {Existing rich companion} no
    check {![saveFileAs .t] && $modified && $current_file eq $f} {declining companion replacement keeps current draft}
    check {[bytes $dest] eq [binary encode hex {original destination}] && [bytes "$dest.hlt"] eq [binary encode hex {original destination HLT}]} {declined overwrite preserves both destination files}
    # Main standalone HLT must honor save/cancel; its explicitly
    # selected rich content can create the suffixless source.
    answer {Save Modifications?} cancel
    check {![loadFromHltFile .t $popup] && $current_file eq $f && $modified} {cancel standalone HLT load preserves main draft}
    answer {Save Modifications?} no
    check {[loadFromHltFile .t $popup]} {standalone HLT opens as rich-only after explicit discard}
    check {[catch {::spectral_tk_source_guard::bindingGeneration $f}] && [catch {::spectral_tk_source_guard::bindingGeneration $popup}]} {standalone HLT revokes named source generation}
    set suffixless [file rootname $popup]
    check {$current_file eq $suffixless && ![file exists $suffixless] && $modified} {standalone HLT binds derived plain name as a pending local rich commit}
    check {[catch {::spectral_tk_source_guard::requireBound $suffixless}]} {standalone pending source is not remotely source-bound}
    set ::fixture::content "  actual rich source\n\tlast  ";set ::fixture::rich {standalone rich draft}
    check {[saveFile .t] && !$modified && $current_file eq $suffixless} {explicit human Save creates both views for standalone HLT}
    check {[bytes $suffixless] eq [binary encode hex [encoding convertto utf-8 $::fixture::content]] && [bytes $popup] eq [savedHltHex {standalone rich draft}]} {new source is exact rich text including whitespace, HLT retained}
    check {![file exists "$popup.hlt"] && [::spectral_tk_source_guard::boundPath] eq $suffixless} {no .hlt.hlt, now pair verified}
    check {[::spectral_tk_source_guard::bindingGeneration $suffixless]>$beforePopupGen} {successful create obtains a new generation}
    # Direct .hlt open even when a plain file exists is authoritative,
    # not an implicit merge-from-source. A competing version is recovered.
    set direct [file join $dir direct.js]
    writeHex $direct 6f6c640d0a202062;writeText "$direct.hlt" {original rich}
    resetAnswers
    set ::fixture::hltSource "new rich\n";set ::fixture::rich {new rich layer}
    check {[openFile .t "$direct.hlt"] && $current_file eq $direct && $::fixture::content eq "new rich\n" && $modified} {direct HLT selection retains rich instead of merging plain}
    check {[catch {::spectral_tk_source_guard::bindingGeneration $direct}] && [catch {::spectral_tk_source_guard::requireBound $direct}]} {mismatched direct open has no remote grant}
    set before [glob -nocomplain -directory $dir .spectral-source-recovery-*]
    answer {Rich source takes precedence} no
    check {![saveFile .t] && [bytes $direct] eq "6f6c640d0a202062" && [bytes "$direct.hlt"] eq [binary encode hex {original rich}] && [glob -nocomplain -directory $dir .spectral-source-recovery-*] eq $before} {declined takeover changes neither file nor stages}
    answer {Rich source takes precedence} yes
    check {[saveFile .t] && !$modified && [::spectral_tk_source_guard::boundPath] eq $direct} {approved rich source takes precedence}
    update idletasks
    set all [glob -nocomplain -directory $dir .spectral-source-recovery-*]
    set newRecovery {};foreach item $all {if {$item ni $before} {lappend newRecovery $item}}
    check {[llength $newRecovery]==1 && [bytes [lindex $newRecovery 0]] eq "6f6c640d0a202062" && [saw [lindex $newRecovery 0]]} {competing exact old bytes safely recovered and path disclosed}
    check {[bytes $direct] eq "6e657720726963680d0a" && [bytes "$direct.hlt"] eq [savedHltHex {new rich layer}]} {rich text and HLT committed, previous uniform CRLF preserved}
    # External source drift after a verified pair is normally refused;
    # explicit local Rich Save can confirm and recover it without typed
    # grant widening. Reopen exact source first.
    set ::fixture::hltSource "new rich\n"
    check {[openFile .t $direct]} {pair reopen before external edit}
    set oldGen [::spectral_tk_source_guard::bindingGeneration $direct]
    writeHex $direct 65787465726e616c0a
    set ::fixture::content "editor rich";set ::fixture::rich {editor rich layer};set modified 1
    check {[catch {::spectral_tk_source_guard::requireBound $direct}]} {typed verified guard refuses external source}
    check {[saveFile .t] && [bytes $direct] eq [binary encode hex {editor rich}] && [::spectral_tk_source_guard::bindingGeneration $direct]>$oldGen} {human rich commit recovers stale source, advances generation}
    set latestGen [::spectral_tk_source_guard::bindingGeneration $direct]
    file delete $direct
    set ::fixture::content "rich after deletion";set ::fixture::rich {rich after deletion layer};set modified 1
    check {[saveFile .t] && [bytes $direct] eq [binary encode hex {rich after deletion}] && [::spectral_tk_source_guard::bindingGeneration $direct]>$latestGen} {missing plain source recreated from verified rich without a conflicting original}

    # Race between human approval and exact commit: later source
    # changes must never be overwritten, even after affirmative yes.
    set race [file join $dir race.js];writeText $race {competing source};writeText "$race.hlt" {race rich}
    set ::fixture::hltSource {editor race draft};set ::fixture::rich {new race HLT}
    check {[openFile .t "$race.hlt"]} {fresh conflicting direct HLT}
    set before [glob -nocomplain -directory $dir .spectral-source-recovery-*]
    rename tk_messageBox ::fixture::real_messageBox
    proc tk_messageBox args {
        set pos [lsearch -exact $args -title]
        if {$pos>=0 && [lindex $args [expr {$pos+1}]] eq "Rich source takes precedence"} {
            writeText $::current_file {new version during confirmation}
            return yes
        }
        tailcall ::fixture::real_messageBox {*}$args
    }
    try {
        check {![saveFile .t] && [bytes $race] eq [binary encode hex {new version during confirmation}] && [bytes "$race.hlt"] eq [binary encode hex {race rich}] && $modified} {source drift during modal refuses even after approval}
        check {[glob -nocomplain -directory $dir .spectral-source-recovery-*] eq $before} {no recovery incorrectly attributed to new unapproved version}
    } finally {rename tk_messageBox {};rename ::fixture::real_messageBox tk_messageBox}
    # Recovery failure must not write either original file.
    set beforeSource [bytes $race];set beforeRich [bytes "$race.hlt"]
    rename ::spectral_tk_source_guard::openLocalStage ::spectral_tk_source_guard::original_openLocalStage
    proc ::spectral_tk_source_guard::openLocalStage {path parent} {
        if {[string match .spectral-source-recovery-* [file tail $path]]} {error {synthetic recovery filesystem refusal}}
        tailcall ::spectral_tk_source_guard::original_openLocalStage $path $parent
    }
    try {
        check {![saveFile .t] && [bytes $race] eq $beforeSource && [bytes "$race.hlt"] eq $beforeRich && $modified} {recovery filesystem failure refuses both original writes}
    } finally {rename ::spectral_tk_source_guard::openLocalStage {};rename ::spectral_tk_source_guard::original_openLocalStage ::spectral_tk_source_guard::openLocalStage}
    # Once recovery is written, recheck original before committing; a
    # newly competing revision must remain untouched.
    rename ::spectral_tk_source_guard::recoverLocalRichSource ::spectral_tk_source_guard::original_recoverLocalRichSource
    proc ::spectral_tk_source_guard::recoverLocalRichSource {w plan} {
        set recovery [::spectral_tk_source_guard::original_recoverLocalRichSource $w $plan]
        writeText [dict get $plan path] {changed after recovery}
        return $recovery
    }
    try {
        check {![saveFile .t] && [bytes $race] eq [binary encode hex {changed after recovery}] && [bytes "$race.hlt"] eq $beforeRich && $modified} {late source drift after recovery refuses source and rich commit}
        set found 0
        foreach item [glob -nocomplain -directory $dir .spectral-source-recovery-*] {if {$item ni $before && [bytes $item] eq $beforeSource} {set found 1}}
        check {$found && [saw "Competing source recovery:"]} {exact recovered competing bytes retained and disclosed after refusal}
    } finally {rename ::spectral_tk_source_guard::recoverLocalRichSource {};rename ::spectral_tk_source_guard::original_recoverLocalRichSource ::spectral_tk_source_guard::recoverLocalRichSource}
    # A binary/non-UTF-8 competing plain file is recoverable exactly;
    # the explicit rich authoring intent is still UTF-8 output.
    answer {Save Modifications?} no
    set invalid [file join $dir invalid.js];writeHex $invalid ff000d0a;writeText "$invalid.hlt" {rich valid}
    set ::fixture::hltSource "valid rich\n";set ::fixture::rich {new valid rich}
    check {[openFile .t "$invalid.hlt"] && $::fixture::content eq "valid rich\n"} {direct HLT opens even when competing source is non-UTF-8}
    set before [glob -nocomplain -directory $dir .spectral-source-recovery-*]
    check {[saveFile .t] && [bytes $invalid] eq "76616c696420726963680a"} {explicit rich commit writes verified UTF-8 plain text}
    set found 0
    foreach item [glob -nocomplain -directory $dir .spectral-source-recovery-*] {if {$item ni $before && [bytes $item] eq "ff000d0a"} {set found 1}}
    check {$found} {non-UTF-8 competing original recovered byte-for-byte}
    # A changed external rich companion is different from competing
    # plain source; still fail closed before any source write.
    set ::fixture::content {modified rich};set modified 1
    set oldSource [bytes $invalid];writeText "$invalid.hlt" {unexpected different HLT}
    check {![saveFile .t] && [bytes $invalid] eq $oldSource && [bytes "$invalid.hlt"] eq [binary encode hex {unexpected different HLT}]} {independent rich companion change still refuses}
    # External change while overview loads invalidates opened snapshot.
    answer {Save Modifications?} no
    writeText $other "open this"
    set ::fixture::overviewFault 1
    check {[openFile .t $other]} {new draft remains viewable}
    update idletasks
    check {$modified && [::spectral_tk_source_guard::boundPath] eq ""} {source drift during actual open refuses future save}
    check {![saveFile .t] && [bytes $other] eq [binary encode hex {external during open}]} {external source protected after open failure}
    # Explicit distinct Save As may normalize ambiguous changed EOL
    # count only after affirmative local modal. Original never touched.
    set ::fixture::overviewFault 0;answer {Save Modifications?} no
    set mixed [file join $dir mixed.js];writeHex $mixed 610d0a620a630d0a64
    check {[openFile .t $mixed]} {open mixed EOL source}
    set ::fixture::content "X\nY\nZ\nW\nQ";set modified 1
    check {![saveFile .t] && [bytes $mixed] eq "610d0a620a630d0a64"} {ordinary mixed ambiguity refuses original}
    set new [file join $dir normalized-copy.js];set ::fixture::choose $new
    answer {Mixed line endings} no
    check {![saveFileAs .t] && ![file exists $new] && $modified} {declined normalization no write}
    answer {Mixed line endings} yes
    check {[saveFileAs .t] && [bytes $new] eq "580a590a5a0a570a51" && [bytes $mixed] eq "610d0a620a630d0a64" && !$modified} {affirmative normalization only to distinct target}
    set sameFileGen [::spectral_tk_source_guard::bindingGeneration $new]
    set ::fixture::hltSource $::fixture::content
    check {[openFile .t $new] && [::spectral_tk_source_guard::bindingGeneration $new]>$sameFileGen} {identical same-file actual reopen invalidates previous generation}
    set reopenedGen [::spectral_tk_source_guard::bindingGeneration $new]
    set ::fixture::choose $new
    check {[saveFileAs .t] && [::spectral_tk_source_guard::bindingGeneration $new] eq $reopenedGen} {same-name Save As does not change generation}
    # Missing/unreadable source and malformed HLT preflight must not
    # clear the previous draft, even after the user approved discarding
    # it for an otherwise successful open.
    set ::fixture::content {unsaved previous rich};set modified 1
    set oldCurrent $current_file;set oldGeneration [::spectral_tk_source_guard::bindingGeneration $new];set beforeClose $::fixture::closes
    answer {Save Modifications?} no
    set invalidSource [file join $dir absent.js]
    check {![openFile .t $invalidSource] && $::fixture::closes==$beforeClose && $current_file eq $oldCurrent && $modified && $::fixture::content eq {unsaved previous rich}} {missing source preflight retains current editor}
    writeHex $invalidSource 80
    check {![openFile .t $invalidSource] && $::fixture::closes==$beforeClose && $current_file eq $oldCurrent && $modified} {invalid UTF8 preflight retains current editor}
    set badPair [file join $dir bad.js];writeText $badPair {raw new};writeText "$badPair.hlt" {reject-preflight}
    set ::finalLine previous;set ::spectral_hlt_restore_path existing
    check {![openFile .t $badPair] && $::fixture::closes==$beforeClose && $current_file eq $oldCurrent && $modified && $::fixture::content eq {unsaved previous rich}} {malformed paired HLT preflight retains old rich draft}
    check {![openFile .t "$badPair.hlt"] && $::fixture::closes==$beforeClose && $current_file eq $oldCurrent && $modified && $::fixture::content eq {unsaved previous rich}} {malformed standalone HLT retains old rich draft}
    check {$::finalLine eq {previous} && $::spectral_hlt_restore_path eq {existing}} {failed prospective validation restores prior document context}
    check {[::spectral_tk_source_guard::bindingGeneration $new]==$oldGeneration} {preflight refusal does not retire current binding generation}
    # Actual HLT grammar and relative reference resolution (no widget).
    rename hlt:preflight fixturePreflight
    foreach name {hlt:preflight hlt:strictScalarCount hlt:resolveReference hlt:tagOptions hlt:parseTagSpec} {loadActual $name}
    writeText [file join $dir note-local.txt] {local note}
    check {[hlt:preflightSelectedFile "$badPair.hlt" [list T abc N note-local.txt]] eq [list T abc N note-local.txt]} {actual literal HLT grammar and selected-context relative file accepted}
    foreach bad [list [list X unknown] [list T] [list N absent-reference.txt] [list P [list t -unknown value]]] {
        check {[catch {hlt:preflightSelectedFile "$badPair.hlt" $bad}]} {actual malformed or missing reference rejected before widget}
    }
    check {$::spectral_hlt_restore_path eq {existing} && $::finalLine eq {previous}} {actual preflight restores context}
    rename hlt:preflight {}
    rename fixturePreflight hlt:preflight
    unset ::spectral_hlt_restore_path ::finalLine
    set ::fixture::fault restore
    set oldPair [bytes "$new.hlt"]
    check {[openFile .t $new] && $modified && [::spectral_tk_source_guard::boundPath] eq ""} {incomplete strict HLT restore keeps main draft unverified}
    check {![saveFile .t] && [bytes "$new.hlt"] eq $oldPair} {ordinary Save cannot overwrite incomplete rich companion}
    set ::fixture::fault {}
    puts "Tk actual application save integration: $checks assertions passed (headless real dispatcher and files; no native GUI claim)."
} finally {
    ::spectral_tk_source_guard::clear
    update idletasks
    file delete -force $dir
}
