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
foreach name {checkForSave edit:close openFile saveFile saveFileAs saveAll loadFromTextFile loadFromHltFile confirmAndExit doSaveWhileExiting relativizeFileName get_current_folder absolutizeFileNameAux absolutizeFileName} {loadActual $name}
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
    # Main standalone HLT must honor save/cancel and never be
    # implicitly saved as plain source.
    answer {Save Modifications?} cancel
    check {![loadFromHltFile .t $popup] && $current_file eq $f && $modified} {cancel standalone HLT load preserves main draft}
    answer {Save Modifications?} no
    check {[loadFromHltFile .t $popup]} {standalone HLT opens as rich-only after explicit discard}
    check {[catch {::spectral_tk_source_guard::bindingGeneration $f}] && [catch {::spectral_tk_source_guard::bindingGeneration $popup}]} {standalone HLT revokes named source generation}
    set modified 1;check {![saveFile .t] && [bytes $popup] eq [binary encode hex {popup content}]} {ordinary save refuses unbound standalone HLT}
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
