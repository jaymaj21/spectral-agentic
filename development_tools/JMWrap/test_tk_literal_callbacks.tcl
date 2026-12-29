# Actual shipped UI callback builders; independent headless Tk stubs.
# Treat every supplied filename/label as data, never execute legacy
# interpolated scripts. No native display or actual note execution.
source [file join [file dirname [info script]] spectral_tk_source_guard.tcl]
set app [file join [file dirname [info script]] spectral_on_barebones.tk]
if {[llength $argv]} {set app [lindex $argv 0]}
set fp [open $app r];fconfigure $fp -encoding utf-8;set code [read $fp];close $fp
proc loadActual {name {required 1}} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {
        if {$required} {error "Actual proc unavailable: $name"}
        return
    }
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "Incomplete actual proc: $name"
}
foreach name {setTooltip bind_note_button_context_menu heal_note_button_bindings showNoteMenu showMediaMenu note_button_text_index invoke_note_context_menu_callback insertGeneralFile insertMediaFile insertMedia insertFileReference add_file_at add_media_file_at create_note insert_note_button actually_add_note spectral_writeNewNoteFile hlt:validExtension hlt:writeEmbeddedFile get_current_folder read_file_contents} {loadActual $name}
namespace eval ::spectral_tooltip {}
foreach name {::spectral_tooltip::schedule ::spectral_tooltip::deliver ::spectral_tooltip::forget ::spectral_tooltip::hide spectral_note_menu_for_widget spectral_media_menu_for_widget bind_media_button_context_menu copyAttachmentPathToClipboard showNoteTypeMessage} {loadActual $name 0}
namespace eval ::fixture {
    variable bindings {}
    variable widgets {}
    variable menus {}
    variable calls {}
    variable timers {}
    variable nextTimer 0
    variable popup {}
    variable clipboard {}
    variable notes {}
    variable randomQueue {}
    variable windowFault 0
}
set checks 0
proc check {condition label} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"};incr ::checks}
proc winfo {op w args} {
    switch -- $op {
        exists {expr {$w eq ".t" || $w eq "." || [dict exists $::fixture::widgets $w] || [dict exists $::fixture::menus $w]}}
        pointerx {return 4}
        pointery {return 6}
        default {error "unexpected winfo $op"}
    }
}
proc bind {w event args} {
    if {![llength $args]} {
        if {[dict exists $::fixture::bindings $w $event]} {return [dict get $::fixture::bindings $w $event]}
        return ""
    }
    set script [lindex $args 0]
    if {[string index $script 0] eq "+"} {
        set prior [bind $w $event]
        set script [string trimleft "$prior\n[string range $script 1 end]" "\n"]
    }
    dict set ::fixture::bindings $w $event $script
}
rename after ::fixture::realAfter
proc after {arg args} {
    if {$arg eq "cancel"} {dict unset ::fixture::timers [lindex $args 0];return}
    set id after#[incr ::fixture::nextTimer]
    dict set ::fixture::timers $id [lindex $args 0]
    return $id
}
proc fireBinding {w event} {
    set script [bind $w $event]
    # Only fixed script shapes are accepted before invocation. The
    # test substitutes %W as Tk would, but does not evaluate data.
    foreach line [split $script "\n"] {
        if {$line eq ""} continue
        set cmd [string map [list %W $w] $line]
        check {[lindex $cmd 0] in {::spectral_tooltip::schedule ::spectral_tooltip::forget spectral_note_menu_for_widget spectral_media_menu_for_widget}} {binding dispatch is fixed, no filename}
        {*}$cmd
    }
}
proc fireTimer {id} {
    set cmd [dict get $::fixture::timers $id]
    dict unset ::fixture::timers $id
    check {[lindex $cmd 0] eq "::spectral_tooltip::deliver"} {fixed delayed tooltip callback}
    {*}$cmd
}
proc showTooltip {w text} {lappend ::fixture::calls [list tooltip $w $text]}
proc addToStatus args {}
proc destroy {w} {
    if {[dict exists $::fixture::widgets $w]} {
        if {[bind $w <Destroy>] ne ""} {fireBinding $w <Destroy>}
        dict unset ::fixture::widgets $w
        dict unset ::fixture::bindings $w
        rename $w {}
    }
    foreach p [dict keys $::fixture::menus] {
        if {$p eq $w || [string first "$w." $p]==0} {dict unset ::fixture::menus $p;rename $p {}}
    }
}
proc button {w args} {
    if {[winfo exists $w]} {error {fixture button collision}}
    dict set ::fixture::widgets $w $args
    interp alias {} $w {} ::fixture::button $w
    return $w
}
proc ::fixture::button {w op args} {
    if {$op eq "cget"} {return [dict get $::fixture::widgets $w [lindex $args 0]]}
    if {$op eq "invoke"} {return [{*}[dict get $::fixture::widgets $w -command]]}
    error "unexpected button $op"
}
proc menu {w args} {
    dict set ::fixture::menus $w {}
    interp alias {} $w {} ::fixture::menu $w
    return $w
}
proc ::fixture::menu {w op kind args} {
    if {$op ne "add"} {error {unexpected menu}}
    if {$kind eq "separator"} {return}
    dict set ::fixture::menus $w [dict get $args -label] $args
}
proc tk_popup {w x y} {set ::fixture::popup $w}
proc .t {op args} {
    switch -- $op {
        index {return 1.0}
        dump {return [list window .t.note 1.2]}
        tag {if {[lindex $args 0] eq "ranges"} {return {1.0 1.1}};return}
        window {
            if {[lindex $args 0] eq "names"} {return [dict keys $::fixture::notes]}
            lassign $args sub pos opt value
            if {$::fixture::windowFault} {error {synthetic placement fault}}
            if {$opt ne "-window" || ![winfo exists $value]} {error {expected fixed materialized window}}
            dict set ::fixture::notes $value $pos
        }
        default {error "unexpected text $op"}
    }
}
proc clipboard {op args} {
    if {$op eq "clear"} {set ::fixture::clipboard "";return}
    if {$op eq "append"} {set ::fixture::clipboard [lindex $args end];return}
    error "unexpected clipboard"
}
foreach cmd {editNoteFile openNoteFile showFileInExplorer copyContentToClipboard choose_note_file_to_compare_against compare_note_with_chosen_file convertToOrdinaryNote showCommentExtent convertNoteToComment checkSingleCommentChecksum updateCommentChecksum convertNoteToVerifier convertNoteToGenerator showFile playMedia} {
    proc $cmd {args} [format {lappend ::fixture::calls [list %s {*}$args]} $cmd]
}
proc getNoteType {btn} {return "type for $btn"}
proc tk_messageBox args {lappend ::fixture::calls [list message {*}$args]}
proc trustedExtra args {lappend ::fixture::calls [list extra {*}$args]}
proc randString {} {
    if {![llength $::fixture::randomQueue]} {error {fixture random name queue exhausted}}
    set result [lindex $::fixture::randomQueue 0]
    set ::fixture::randomQueue [lrange $::fixture::randomQueue 1 end]
    return $result
}
proc invokeMenu {w label expected} {
    set cmd [dict get $::fixture::menus $w $label -command]
    check {$cmd eq $expected} "literal command for $label"
    {*}$cmd
}
set fname [file join [pwd] {literal [set ::executed 1]; "$dollar" %W %% tooltip.txt}]
set changed [file join [pwd] {changed [set ::executed 2] %x.txt}]
set ::executed 0
array set general_filenames [list .t.note $fname]
array set sound_filenames [list .t.audio $fname]
array set comment_tags {}
array set comment_checksums {}
array set extra_note_context_menu_items [list {Extra action %W} trustedExtra]
array set global_all_verifiers [list {verify [set ::executed 3]; "$v" %W} localVerifier]
array set global_all_generators [list {generate [set ::executed 4]; "$g" %W} localGenerator]
set fileToCompareAgainst ""
set play_image play
button .t.note -text N -command [list showFile $fname]
button .t.audio -text M -command [list playMedia $fname]
setTooltip .t.note $fname
check {[bind .t.note <Any-Enter>] eq {::spectral_tooltip::schedule %W show}} {tooltip binding must not embed arbitrary path or text}
check {[string first $fname [bind .t.note <Any-Enter>]]<0} {no filename in Tk binding}
fireBinding .t.note <Any-Enter>
set t1 [lindex [dict keys $::fixture::timers] end]
set old [dict get $::fixture::timers $t1]
setTooltip .t.note $changed
check {![dict exists $::fixture::timers $t1]} {replacing tooltip cancels old timer}
{*}$old
check {![llength $::fixture::calls]} {queued old tooltip cannot show stale text}
fireBinding .t.note <Any-Enter>
set t2 [lindex [dict keys $::fixture::timers] end]
fireTimer $t2
check {[lindex $::fixture::calls end] eq [list tooltip .t.note $changed]} {exact literal tooltip after timer}
setTooltip .t.note $fname
fireBinding .t.note <Any-Enter>
set t3 [lindex [dict keys $::fixture::timers] end]
set queued [dict get $::fixture::timers $t3]
fireBinding .t.note <Any-Leave>
check {![dict exists $::fixture::timers $t3]} {leave cancels prior enter}
set count [llength $::fixture::calls]
{*}$queued
check {[llength $::fixture::calls]==$count} {cancelled timer cannot show tooltip}
destroy .t.note
check {![dict size $::fixture::timers]} {destroy cleans pending tooltip timer}
button .t.note -text N -command [list showFile $fname]
setTooltip .t.note $changed
{*}$queued
check {[llength $::fixture::calls]==$count} {recycled widget path cannot reuse old tooltip delivery}

# Binding uses current local canonical mapping, never Tk-substituted
# filename data. Downstream menu commands are fixed list forms.
bind_note_button_context_menu .t.note $fname 0
check {[bind .t.note <ButtonPress-3>] eq {spectral_note_menu_for_widget %W}} {note event script excludes filename}
set general_filenames(.t.note) $changed
fireBinding .t.note <ButtonPress-3>
check {$::fixture::popup eq ".menu4"} {real downstream note menu}
invokeMenu .menu4 {Edit Note} [list editNoteFile $changed]
invokeMenu .menu4 {Copy File Name} [list copyAttachmentPathToClipboard $changed]
check {$::fixture::clipboard eq $changed} {clipboard copies exact literal path}
invokeMenu .menu4 {Open Note on Spectral} [list openNoteFile $changed]
invokeMenu .menu4 {Show in Explorer} [list showFileInExplorer $changed]
invokeMenu .menu4 {Copy content to Clipboard} [list copyContentToClipboard $changed]
invokeMenu .menu4 {Choose File to Compare Against} [list choose_note_file_to_compare_against .t.note $changed]
invokeMenu .menu4 {Compare with file chosen for comparison} [list compare_note_with_chosen_file .t.note $changed line]
invokeMenu .menu4 {Show Note Type} [list showNoteTypeMessage .t.note]
invokeMenu .menu4 {Convert note to comment} [list convertNoteToComment .t.note]
set v [lindex [array names global_all_verifiers] 0]
set g [lindex [array names global_all_generators] 0]
invokeMenu .menu4.verifier $v [list convertNoteToVerifier $v .t.note]
invokeMenu .menu4.generator $g [list convertNoteToGenerator $g .t.note]
invokeMenu .menu4 {Extra action %W} [list invoke_note_context_menu_callback trustedExtra $changed 1.2 .t.note]
check {[lindex $::fixture::calls end] eq [list extra $changed 1.2 .t.note]} {trusted registered callback receives exact literal args}
button .t.comment -text C -command [list showFile $fname]
set general_filenames(.t.comment) $fname
set comment_tags(.t.comment) comment_tag
showNoteMenu .t.comment $fname
invokeMenu .menu4 {Convert back to Ordinary Note} [list convertToOrdinaryNote .t.comment]
invokeMenu .menu4 {Show comment Extent} [list showCommentExtent .t.comment]
invokeMenu .menu4 {Redefine comment applicability} [list convertNoteToComment .t.comment]
invokeMenu .menu4 {Check comment checksum} [list checkSingleCommentChecksum .t.comment]
invokeMenu .menu4 {Update comment checksum} [list updateCommentChecksum .t.comment]

# Existing stale interpolated note binding is replaced by healer.
bind .t.note <ButtonPress-3> [list showNoteMenu .t.note $fname]
heal_note_button_bindings 0
check {[bind .t.note <ButtonPress-3>] eq {spectral_note_menu_for_widget %W}} {legacy binding healed, not mistaken for safe}
bind_media_button_context_menu .t.audio $fname
check {[bind .t.audio <ButtonPress-2>] eq {spectral_media_menu_for_widget %W}} {media binding excludes arbitrary path}
set sound_filenames(.t.audio) $changed
fireBinding .t.audio <ButtonPress-2>
invokeMenu .menu5 {Copy File Name} [list copyAttachmentPathToClipboard $changed]
invokeMenu .menu5 {Show in Explorer} [list showFileInExplorer $changed]
check {$::fixture::clipboard eq $changed && !$::executed} {metacharacter data never evaluated}
# Actual local attachment entrypoints now use the same fixed
# direct materialized paths, including generated local text notes.
set dir [file normalize [file join [pwd] "literal-callback-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
set oldCwd [pwd]
try {
    set current_file [file join $dir source.js]
    set spectral_subfolder .spectral
    set modified 0
    set sourceBytes "unchanged source
"
    set fp [open $current_file wb];puts -nonewline $fp $sourceBytes;close $fp
    set localPath [file join $dir {file [set ::executed 5] $x %W ;.txt}]
    set fp [open $localPath wb];puts -nonewline $fp {literal local attachment};close $fp
    set ::fixture::randomQueue {note newref}
    set btn [insertGeneralFile .t 1.0 $localPath F]
    check {$btn eq ".t.newref" && $general_filenames($btn) eq $localPath && [$btn cget -command] eq [list showFile $localPath]} {materialized file reference collision-safe}
    $btn invoke
    check {[lindex $::fixture::calls end] eq [list showFile $localPath]} {direct file button passes literal path}
    set ::fixture::randomQueue {audio newaudio}
    set returned [insertMediaFile .t 1.1 $localPath]
    check {$returned eq $localPath && $sound_filenames(.t.newaudio) eq $localPath && [.t.newaudio cget -command] eq [list playMedia $localPath]} {materialized media path and fixed playback command}
    .t.newaudio invoke
    check {[lindex $::fixture::calls end] eq [list playMedia $localPath] && [bind .t.newaudio <ButtonPress-3>] eq {spectral_media_menu_for_widget %W}} {literal media callback and static menu binding}
    set ::fixture::windowFault 1;set ::fixture::randomQueue {failedmedia}
    check {[catch {insertMediaFile .t 1.1 $localPath}] && ![winfo exists .t.failedmedia] && ![info exists sound_filenames(.t.failedmedia)]} {failed media placement releases only new button}
    set ::fixture::windowFault 0
    proc tk_getOpenFile args {return $::localPath}
    set ::fixture::randomQueue {dialogref dialogmedia directref directmedia}
    insertFileReference .t;insertMedia .t;add_file_at 1.0 $localPath;add_media_file_at 1.0 $localPath
    check {$general_filenames(.t.dialogref) eq $localPath && $sound_filenames(.t.dialogmedia) eq $localPath && $general_filenames(.t.directref) eq $localPath && $sound_filenames(.t.directmedia) eq $localPath} {actual local file/media entrypoints reuse direct helpers}
    file mkdir [file join $dir .spectral]
    set collision [file join $dir .spectral existing.txt]
    set fp [open $collision wb];puts -nonewline $fp {do not overwrite};close $fp
    set literal {literal [set ::executed 6] $foo %W 🦉}
    set ::fixture::randomQueue {existing noteBytes noteButton secondBytes secondButton}
    create_note 1.0 $literal
    set generated [insert_note_button 1.0 $literal]
    check {$modified && [read_file_contents $collision] eq "do not overwrite" && [read_file_contents $general_filenames(.t.noteButton)] eq [encoding convertto utf-8 $literal] && [read_file_contents $generated] eq [encoding convertto utf-8 $literal]} {ordinary new notes preserve literal bytes and existing sidecar}
    proc .dialog.input {op args} {return $::literal}
    set named [file join $dir .spectral {dialog note [set ::executed 7] %W.txt}]
    set ::fixture::randomQueue {dialogNote}
    check {[actually_add_note .dialog $named] && [read_file_contents $named] eq [encoding convertto utf-8 $literal] && $general_filenames(.t.dialogNote) eq $named} {actual dialog filename with spaces is one literal argument}
    check {[catch {actually_add_note .dialog $named}] && [read_file_contents $named] eq [encoding convertto utf-8 $literal]} {reused new-note path refuses overwrite}
    # Confirm actual direct content-open callbacks normalize a
    # relative local filename starting with a Tcl-pipeline metachar.
    loadActual copyContentToClipboard
    loadActual editNoteFile
    proc show_text_input args {
        set ::shownInput $args
        set ::shownNotePath [dict get $::spectral_note_edit_sessions([lindex $args end]) source path]
    }
    cd $dir
    set pipeName {|literal [set ::executed 8].txt}
    set fp [open [file join $dir $pipeName] wb];puts -nonewline $fp {actual literal file};close $fp
    copyContentToClipboard $pipeName
    check {$::fixture::clipboard eq "actual literal file"} {actual content copy treats leading pipe pathname as file}
    editNoteFile $pipeName
    check {[lindex $::shownInput 1] eq "actual literal file" && [string match local-note-* [lindex $::shownInput end]] && $::shownNotePath eq [file join $dir $pipeName]} {actual note editor reads literal path}
    # Actual text-input OK command must not interpolate its
    # clientdata when the user edits or opens a note dialog.
    loadActual spectral_submit_text_input
    loadActual show_text_input
    check {[string first {button $w.ok -text OK -command [list spectral_submit_text_input $w $inputfn $clientdata]} [info body show_text_input]]>=0} {actual OK button uses fixed list command}
    proc fixtureSubmit args {set ::submission $args;return 0}
    spectral_submit_text_input .dialog fixtureSubmit $named
    check {$::submission eq [list .dialog $named]} {dialog preserves one special filename}
    spectral_submit_text_input .dialog fixtureSubmit {}
    check {$::submission eq {.dialog}} {empty dialog clientdata remains absent}
    loadActual actually_edit_note
    loadActual spectral_note_edit_precommit
    set literal "edited \[set ::executed 9\] \$foo %W"
    proc show_text_input args {set ::editResult [actually_edit_note .dialog [lindex $args end]]}
    editNoteFile $named
    check {$::editResult == 1 && [read_file_contents $named] eq [encoding convertto utf-8 $literal]} {actual bound note edit preserves literal spaced filename}
    check {[read_file_contents $named] eq [encoding convertto utf-8 $literal]} {actual edit callback writes literal spaced filename}
    # Explorer launcher is also a fixed argv vector, not a
    # filename-interpolated Tcl open-pipeline. Stub process launch.
    loadActual showFileInExplorer
    rename exec ::fixture::realExec
    proc exec args {set ::launch $args;return 0}
    showFileInExplorer $named
    check {$::launch eq [list -- explorer.exe "/select,[file nativename $named]" &]} {one literal explorer selection argument}
    rename exec {};rename ::fixture::realExec exec
    check {[read_file_contents $current_file] eq $sourceBytes && !$::executed} {local paths never execute, compiler source unchanged}
} finally {
    cd $oldCwd
    file delete -force $dir
}
puts "Tk literal UI callbacks: $checks assertions (actual tooltip, note/media menus, local dispatch)."
