# Headless integration of exact local source/companion guard using actual
# temp file writes and a trusted text-widget model. Actual native Tk
# widgets optional via --native; no user files or evaluator.
source [file join [file dirname [info script]] spectral_tk_source_guard.tcl]
set native [expr {"--native" in $argv}]
if {$native} {package require Tk;wm withdraw .;text .guard;set widget .guard} else {
    proc modelWidget {op first last} {if {$op ne "get" || $first ne "1.0" || $last ne "end-1c"} {error {Unexpected source projection}};return $::text}
    set widget modelWidget
}
proc arrange {text} {
    set ::text $text
    if {$::native} {
        catch {destroy .guard.note}
        .guard delete 1.0 end;.guard insert 1.0 $text
        button .guard.note -text N;.guard window create end-1c -window .guard.note
    }
}
proc check {condition label} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"};incr ::checks}
proc hexRead {f} {
    set ch [open $f rb];fconfigure $ch -translation binary -encoding binary
    set h [binary encode hex [read $ch]];close $ch;return $h
}
proc writeHex {f h} {
    set ch [open $f wb];fconfigure $ch -translation binary -encoding binary
    puts -nonewline $ch [binary decode hex $h];close $ch
}
proc writeRaw {f s} {writeHex $f [binary encode hex [encoding convertto utf-8 $s]]}
proc planned {o text} {binary encode hex [::spectral_tk_source_guard::planBytes $o $text]}
proc bind {f} {
    set p [::spectral_tk_source_guard::openSnapshot $f]
    arrange [dict get $p source logical]
    ::spectral_tk_source_guard::bindOpened $::widget [dict get $p source] [dict get $p companion]
    return $p
}
proc refuse {script pattern} {
    set code [catch {uplevel 1 $script} msg]
    check {$code && [string match $pattern $msg]} "expected refusal $pattern, got $msg"
}
set dir [file normalize [file join [pwd] "source-guard-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
set checks 0
try {
    set f [file join $dir source.js]
    set h "$f.hlt"
    foreach {raw intended expected} {
        efbbbf610d0a620a630d {﻿a
B
c
} efbbbf610d0a420a630d
        610d0a620d0a {a
new
b
} 610d0a6e65770d0a620d0a
        610d620d {a
B
} 610d420d
        610a620a {a
b} 610a62
        610a62 {a
b
} 610a620a
        f09fa6890d0a78 {🚀
x} f09f9a800d0a78
        3130 01 3031
        616263 {} {}
        {} {New line
} 4e6577206c696e650a
    } {
        writeHex $f $raw
        set p [::spectral_tk_source_guard::snapshot $f]
        check {[planned $p $intended] eq $expected} "plan exact language-independent source bytes $raw"
    }
    writeHex $f 610d0a620a630d0a64
    set p [::spectral_tk_source_guard::snapshot $f]
    refuse {::spectral_tk_source_guard::planBytes $p "X\nY\nZ\nW\nQ"} {*mixed line endings*}
    check {[hexRead $f] eq "610d0a620a630d0a64"} {ambiguous plan did not write}
    # No-op source + HLT preserved, including prior exact mtime.
    writeHex $f efbbbf610d0a620a630d
    writeRaw $h "existing HLT\n"
    file mtime $f [expr {[clock seconds]-180}]
    file mtime $h [expr {[clock seconds]-180}]
    set sa [file mtime $f];set ha [file mtime $h]
    bind $f
    check {[::spectral_tk_source_guard::saveBound $widget $f] eq "already-current"} {pure annotation save no source write}
    # HLT existing native translation for LF differs on Windows; use
    # the actual expected serialization in the fixture.
    if {$::tcl_platform(platform) eq "windows"} {writeRaw $h "existing HLT\r\n";bind $f;set ha [file mtime $h]}
    check {[::spectral_tk_source_guard::saveCompanion $widget $f {existing HLT}] eq "already-current"} {unchanged rich companion no write}
    check {[hexRead $f] eq "efbbbf610d0a620a630d" && [file mtime $f]==$sa && [file mtime $h]==$ha} {exact source bytes and mtimes intact}
    # Deliberate source edit with mixed existing EOLs and BOM.
    arrange "\ufeffa\nB\nc\n"
    check {[::spectral_tk_source_guard::saveBound $widget $f] eq "saved"} {intentional exact source edit}
    check {[hexRead $f] eq "efbbbf610d0a420a630d"} {unchanged raw surrounding separators retained}
    check {[::spectral_tk_source_guard::saveCompanion $widget $f {updated HLT}] eq "saved"} {rich save separately verified}
    # EXCL staging must never open or delete a sibling collision, even
    # when that name was explicitly reserved by someone else.
    set collision [file join $dir .spectral-save-existing]
    writeRaw $collision {do not touch};set ::fixtureCollision $collision;set ::stageAttempts 0
    rename ::spectral_tk_source_guard::nextStagePath ::spectral_tk_source_guard::nextStagePath_original
    proc ::spectral_tk_source_guard::nextStagePath {parent} {
        incr ::stageAttempts
        if {$::stageAttempts==1} {return $::fixtureCollision}
        nextStagePath_original $parent
    }
    bind $f;arrange "source edited"
    try {
        check {[::spectral_tk_source_guard::saveBound $widget $f] eq "saved" && $::stageAttempts>=2} {exclusive collision retries literal same-folder name}
        check {[hexRead $collision] eq [binary encode hex {do not touch}]} {pre-existing staging collision untouched}
    } finally {rename ::spectral_tk_source_guard::nextStagePath {};rename ::spectral_tk_source_guard::nextStagePath_original ::spectral_tk_source_guard::nextStagePath}
    file delete $collision
    # Late stage tamper, even with unchanged original source/HLT, must
    # not be substituted into the target or cleaned up as owned bytes.
    writeRaw $f {exact starting bytes};writeRaw $h {unchanged companion};bind $f
    set expected [::spectral_tk_source_guard::snapshot $f]
    proc tamperStage {dir} {
        set paths [glob -nocomplain -directory $dir .spectral-save-*]
        if {[llength $paths]!=1} {error {Expected one stage}}
        set ::tamperedStage [lindex $paths 0]
        writeRaw $::tamperedStage {foreign changed stage}
    }
    refuse {::spectral_tk_source_guard::replaceRaw $expected {intended replacement} 1048576 [list tamperStage $dir]} {*Staged file changed during preparation*}
    check {[hexRead $f] eq [binary encode hex {exact starting bytes}] && [hexRead $h] eq [binary encode hex {unchanged companion}]} {tampered stage cannot replace source or companion}
    check {[hexRead $::tamperedStage] eq [binary encode hex {foreign changed stage}]} {uncertain stage retained rather than deleted}
    file delete $::tamperedStage
    # New external bytes with same mtime/size are NOT an authorized copy.
    writeRaw $f "value=1;\n";writeRaw $h "old HLT\n";bind $f
    set m [file mtime $f];writeRaw $f "value=2;\n";file mtime $f $m
    refuse {::spectral_tk_source_guard::saveBound $widget $f} {*Source changed outside Spectral*}
    check {[hexRead $f] eq "76616c75653d323b0a" && [hexRead $h] eq "6f6c6420484c540a"} {external source and original companion exact}
    refuse {::spectral_tk_source_guard::saveAs $widget $f} {*Source changed outside Spectral*}
    set draft [file join $dir draft.js]
    check {[::spectral_tk_source_guard::saveAs $widget $draft] eq "saved"} {local explicit different path recovery}
    check {[hexRead $draft] eq "76616c75653d313b0a" && [hexRead $f] eq "76616c75653d323b0a"} {old buffer recovered without touching newer file}
    ::spectral_tk_source_guard::saveCompanion $widget $draft {draft HLT}
    # Companion drift also refused before any source write, even if user edited.
    writeRaw $f "value=1;\n";writeRaw $h "old HLT\n";bind $f
    arrange "value=3;\n";set m [file mtime $h];writeRaw $h "new HLT\n";file mtime $h $m
    refuse {::spectral_tk_source_guard::saveBound $widget $f} {*Rich companion changed outside Spectral*}
    check {[hexRead $f] eq "76616c75653d313b0a" && [hexRead $h] eq "6e657720484c540a"} {no source or companion overwrite}
    # Late companion modification after an intentional source commit:
    # preserve observed external rich data, keep unsaved local draft.
    bind $f;arrange "value=4;\n";::spectral_tk_source_guard::saveBound $widget $f
    writeRaw $h "later HLT\n"
    refuse {::spectral_tk_source_guard::saveCompanion $widget $f {draft HLT}} {*Rich companion changed outside Spectral*}
    check {[hexRead $f] eq "76616c75653d343b0a" && [hexRead $h] eq "6c6174657220484c540a"} {intentional source commit and external HLT retained}
    # A companion change in the trusted source precommit callback
    # after staged byte proof must prevent the source replacement.
    writeRaw $f {source-old};writeRaw $h {rich-old};bind $f;arrange {source-local}
    rename ::spectral_tk_source_guard::verifyCompanionExpected ::spectral_tk_source_guard::verifyCompanionExpected_original
    proc ::spectral_tk_source_guard::verifyCompanionExpected {path expected} {
        # First preflight permits staging; second simulates external
        # concurrent replacement during local source preparation.
        incr ::sourcePrecommitChecks
        if {$::sourcePrecommitChecks==2} {writeRaw "$path.hlt" {rich-external}}
        verifyCompanionExpected_original $path $expected
    }
    set ::sourcePrecommitChecks 0
    try {refuse {::spectral_tk_source_guard::saveBound $widget $f} {*Rich companion changed during preparation*}} finally {
        rename ::spectral_tk_source_guard::verifyCompanionExpected {}
        rename ::spectral_tk_source_guard::verifyCompanionExpected_original ::spectral_tk_source_guard::verifyCompanionExpected
    }
    check {[hexRead $f] eq [binary encode hex {source-old}] && [hexRead $h] eq [binary encode hex {rich-external}]} {late companion change refused, old source intact}
    bind $f
    # A source change during staged HLT preparation refuses rich write.
    rename ::spectral_tk_source_guard::verifyCompanionSource ::spectral_tk_source_guard::verifyCompanionSource_original
    proc ::spectral_tk_source_guard::verifyCompanionSource {w path} {
        incr ::richPrecommitChecks
        if {$::richPrecommitChecks==2} {writeRaw $path {source-external}}
        verifyCompanionSource_original $w $path
    }
    set ::richPrecommitChecks 0
    try {refuse {::spectral_tk_source_guard::saveCompanion $widget $f {rich-local}} {*Source changed outside Spectral*}} finally {
        rename ::spectral_tk_source_guard::verifyCompanionSource {}
        rename ::spectral_tk_source_guard::verifyCompanionSource_original ::spectral_tk_source_guard::verifyCompanionSource
    }
    check {[hexRead $f] eq [binary encode hex {source-external}] && [hexRead $h] eq [binary encode hex {rich-external}]} {late source change refused, external rich bytes intact}
    # A confirmed HLT rename followed by source replacement is honest
    # uncertainty, not a claim both files were saved consistently.
    bind $f
    rename ::spectral_tk_source_guard::replaceRaw ::spectral_tk_source_guard::replaceRaw_original
    proc ::spectral_tk_source_guard::replaceRaw {expected bytes limit {precommit {}}} {
        set result [replaceRaw_original $expected $bytes $limit $precommit]
        if {[string match *.hlt [dict get $expected path]]} {writeRaw [string range [dict get $expected path] 0 end-4] {external-after-rich}}
        return $result
    }
    try {refuse {::spectral_tk_source_guard::saveCompanion $widget $f {rich-confirmed}} {*Companion was written or confirmed, but the source revision changed during Save*}} finally {
        rename ::spectral_tk_source_guard::replaceRaw {}
        rename ::spectral_tk_source_guard::replaceRaw_original ::spectral_tk_source_guard::replaceRaw
    }
    check {[hexRead $f] eq [binary encode hex {external-after-rich}]} {external source after rich rename retained}
    # Open binding rejects mismatched widget or modified companion during load.
    writeRaw $f "value=1;\n";writeRaw $h "old HLT\n"
    set p [::spectral_tk_source_guard::openSnapshot $f];arrange "other;\n"
    refuse {::spectral_tk_source_guard::bindOpened $widget [dict get $p source] [dict get $p companion]} {*does not exactly match*}
    refuse {::spectral_tk_source_guard::saveBound $widget $f} {*not verified*}
    arrange "value=1;\n";writeRaw $h "new HLT\n"
    refuse {::spectral_tk_source_guard::bindOpened $widget [dict get $p source] [dict get $p companion]} {*changed while opening*}
    # Explicit Save As to a distinct file normalizes only after user approval.
    writeHex $f 610d0a620a630d0a64;bind $f
    arrange "X\nY\nZ\nW\nQ"
    set normalized [file join $dir normalized.js]
    refuse {::spectral_tk_source_guard::saveAs $widget $normalized} {*mixed line endings*}
    check {![file exists $normalized]} {ambiguous normalization no write}
    ::spectral_tk_source_guard::saveAs $widget $normalized 1
    check {[hexRead $normalized] eq "580a590a5a0a570a51" && [hexRead $f] eq "610d0a620a630d0a64"} {explicit normalized new copy only}
    # Real Text widget (when --native) embeds a button; source projection
    # ignores that window and excludes only the Tk terminal sentinel.
    set richSource [file join $dir standalone.js];set richFile "$richSource.hlt"
    writeRaw $richFile {fixture HLT}
    set richOpen [::spectral_tk_source_guard::richOpenSnapshot $richFile]
    arrange "  rich\nlast  "
    check {![::spectral_tk_source_guard::bindRichOpened $widget $richOpen]} {standalone HLT opens local-only pending source}
    refuse {::spectral_tk_source_guard::requireBound $richSource} {*not verified*}
    refuse {::spectral_tk_source_guard::saveAs $widget $richSource} {*same-name Save As*}
    check {![file exists $richSource]} {pending standalone cannot bypass explicit human Save}
    set plan [::spectral_tk_source_guard::localRichPlan $widget $richSource]
    check {![dict get $plan conflict] && [dict get [::spectral_tk_source_guard::saveLocalRich $widget $plan 0] status] eq "saved"} {missing file created by local rich save only}
    check {[hexRead $richSource] eq [binary encode hex [encoding convertto utf-8 "  rich\nlast  "]]} {exact native/headless source projection no note glyph or sentinel}
    ::spectral_tk_source_guard::saveCompanion $widget $richSource {saved standalone HLT}
    check {[::spectral_tk_source_guard::boundPath] eq $richSource && ![file exists "$richFile.hlt"]} {pair verified after explicit local save}
    # External source replacement while verified rich remains open.
    writeHex $richSource 636f6d706574696e670d0a
    set plan [::spectral_tk_source_guard::localRichPlan $widget $richSource]
    check {[dict get $plan conflict]} {external source detected as competing}
    refuse {::spectral_tk_source_guard::saveLocalRich $widget $plan 0} {*not approved*}
    set committed [::spectral_tk_source_guard::saveLocalRich $widget $plan 1]
    check {[dict get $committed recovery] ne "" && [hexRead [dict get $committed recovery]] eq "636f6d706574696e670d0a"} {exact competing bytes recovered before explicit source precedence}
    # Invalid UTF-8/NUL, missing or nonregular source fail closed.
    foreach hBad {c0af eda080 f4908080 610062} {
        writeHex $f $hBad
        refuse {::spectral_tk_source_guard::snapshot $f} {*UTF-8*}
    }
    refuse {::spectral_tk_source_guard::snapshot [file join $dir nonexistent.js]} {*unavailable*}
    if {$::tcl_platform(platform) eq "unix"} {
        writeRaw $f "x";set link [file join $dir source-link]
        file link -symbolic $link $f
        refuse {::spectral_tk_source_guard::snapshot $link} {*symlink*}
    }
    # Replaced directory with a same-path, same-byte, same-inode
    # source moved back in is not the opened parent revision.
    set stableParent [file join $dir original-parent];file mkdir $stableParent
    set existing [file join $stableParent existing.js];writeRaw $existing {exact source}
    bind $existing;set expected [::spectral_tk_source_guard::snapshot $existing]
    set retired [file join $dir retired-parent];file rename $stableParent $retired;file mkdir $stableParent
    file rename [file join $retired existing.js] $existing
    set observed [::spectral_tk_source_guard::snapshot $existing]
    check {[dict get $expected bytes] eq [dict get $observed bytes] && [lrange [dict get $expected identity] 0 1] eq [lrange [dict get $observed identity] 0 1]} {same source bytes/file inode, different folder}
    check {![::spectral_tk_source_guard::same $expected $observed]} {parent replacement rejected even when exact source moved back}
    arrange {edited source}
    refuse {::spectral_tk_source_guard::saveBound $widget $existing} {*Source changed outside Spectral*}
    check {[hexRead $existing] eq [binary encode hex {exact source}]} {replacement folder source untouched}
    # A missing Save As path also binds the original parent. Simulate
    # a directory replaced after staging but before creation, always
    # within this disposable fixture.
    set stagingParent [file join $dir staging-parent];file mkdir $stagingParent
    set absent [file join $stagingParent new.js]
    set expected [::spectral_tk_source_guard::snapshot $absent 1]
    set moved [file join $dir moved-staging-parent]
    proc swapParent {from to} {file rename $from $to;file mkdir $from}
    refuse {::spectral_tk_source_guard::replaceRaw $expected {draft source} 1048576 [list swapParent $stagingParent $moved]} {*File changed during preparation*}
    check {![file exists $absent] && [file isdirectory $moved]} {no newly named source in replaced directory}
    check {[llength [glob -nocomplain -directory $dir .spectral-save-*]]==0} {no staged artifacts left after confirmed transactions}
    puts "Tk source guard: $checks exact byte/revision/companion assertions passed ([expr {$native?{native Tk widget}:{headless widget model}}])."
} finally {
    ::spectral_tk_source_guard::clear
    file delete -force $dir
    if {$native} {destroy .}
}
