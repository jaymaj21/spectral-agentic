# Actual Tk Text indices and actual shipped modal callbacks. Only the
# modal wrapper/message box is replaced to drive disposable test files.
package require Tk
wm withdraw .
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
set f [open [file join $here spectral_on_barebones.tk] r];fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "incomplete $name"
}
foreach name {editNoteFile actually_edit_note spectral_note_edit_precommit spectral_submit_text_input} {loadActual $name}
proc check {condition label} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"};incr ::checks}
proc putBytes {file bytes} {set f [open $file wb];puts -nonewline $f $bytes;close $f}
proc getBytes {file} {set f [open $file rb];set bytes [read $f];close $f;return $bytes}
rename tk_messageBox realTkMessageBox
proc tk_messageBox args {set ::warning $args;return ok}
proc show_text_input {base value title fn width height checks token} {
    set w .noteTest
    set ::warning {}
    toplevel $w
    text $w.input
    pack $w.input
    $w.input insert 1.0 $value
    set ::displayed [$w.input get 1.0 end-1c]
    if {$::mode eq "edit"} {
        $w.input delete 1.0 end
        $w.input insert 1.0 "\ufeffchanged\nlast"
    } elseif {$::mode eq "stale"} {
        $w.input insert end " draft"
        putBytes $::noteFile {external correction}
    }
    spectral_submit_text_input $w $fn $token
    set ::remains [winfo exists $w]
    if {$::remains} {
        set ::retained [$w.input get 1.0 end-1c]
        destroy $w
    }
}
set checks 0
set dir [file normalize [file join [pwd] "native-note-guard-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set noteFile [file join $dir note.txt]
    set bytes [encoding convertto utf-8 "\ufefforiginal\r\nlast"]
    putBytes $noteFile $bytes
    set identity [dict get [::spectral_tk_source_guard::snapshot $noteFile] identity]
    set mode noop
    editNoteFile $noteFile
    check {!$remains && $displayed eq "\ufefforiginal\nlast" && [getBytes $noteFile] eq $bytes && [dict get [::spectral_tk_source_guard::snapshot $noteFile] identity] eq $identity} {native no-op preserves exact original and closes dialog}
    set mode edit
    editNoteFile $noteFile
    check {!$remains && [getBytes $noteFile] eq [encoding convertto utf-8 "\ufeffchanged\r\nlast"]} {native intentional edit excludes Tk sentinel}
    set mode stale
    editNoteFile $noteFile
    check {$remains && [string match "* draft" $retained] && [getBytes $noteFile] eq "external correction" && [string first "outside Spectral" [join $warning]]>=0} {native stale note refusal leaves native text draft and external edit}
    puts "Native Tk local note guard: $checks assertions."
} finally {
    catch {destroy .noteTest}
    file delete -force $dir
}
exit 0
