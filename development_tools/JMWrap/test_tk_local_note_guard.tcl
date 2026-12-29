# Actual shipped note-edit dialog callback, headless Text/modal model,
# real disposable files and actual shared local revision guard.
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
set app [file join $here spectral_on_barebones.tk]
if {[llength $argv]} {set app [lindex $argv 0]}
set fp [open $app r];fconfigure $fp -encoding utf-8;set code [read $fp];close $fp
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
set checks 0
proc check {condition label} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"};incr ::checks}
proc putBytes {file b} {set f [open $file wb];puts -nonewline $f $b;close $f}
proc getBytes {file} {set f [open $file rb];set b [read $f];close $f;return $b}
proc tk_messageBox args {set ::warning $args;return ok}
proc destroy {widget} {incr ::closed}
proc .noteDialog.input {op first last} {
    if {$op ne "get" || $first ne "1.0"} {error "unexpected Text operation"}
    if {$last eq "end"} {return "$::draft\n"}
    if {$last eq "end-1c"} {return $::draft}
    error "unsafe Text index $last"
}
proc show_text_input {base text title fn width height checks token} {
    incr ::opened
    set ::draft $text
    set ::token $token
    set ::shown $text
    # The real modal call waits for the local callback to return.
    # This fixture calls the chosen test action while the token is active.
    {*}$::action $token $fn
}
proc submit {token fn} {
    set ::closed 0
    spectral_submit_text_input .noteDialog $fn $token
    set ::result $::closed
}
proc testOpen {file action} {
    set ::action $action
    set ::warning {}
    set ::opened 0
    set ::closed 0
    set ::result -1
    editNoteFile $file
}
proc submitEdit {replacement token fn} {set ::draft $replacement;submit $token $fn}
proc externalEdit {file bytes token fn} {putBytes $file $bytes;set ::draft "unsaved user draft";submit $token $fn}
proc deleted {file token fn} {file delete $file;set ::draft "draft";submit $token $fn}
proc replacement {file token fn} {
    set bytes [getBytes $file]
    putBytes "$file.new" $bytes
    file rename -force "$file.new" $file
    set ::draft "draft"
    submit $token $fn
}
proc acquiredCompanion {file token fn} {putBytes "$file.hlt" {T rich};set ::draft "local draft";submit $token $fn}
proc cancelNote {token fn} {set ::result 0}
proc independentNote {file token fn} {set ::cancelledToken $token;set ::draft "literal";submit $token $fn}
proc injectAtPrecommit {kind file token fn} {
    set ::draft "changed draft"
    set ::injected 0
    rename spectral_note_edit_precommit spectral_note_edit_precommitReal
    proc spectral_note_edit_precommit {token w intended} {
        incr ::injected
        if {$::injected==2} {
            switch -- $::injectionKind {
                target {putBytes $::injectionPath {external during stage}}
                companion {putBytes "$::injectionPath.hlt" {T external}}
                draft {set ::draft "newer unsaved text"}
            }
        }
        spectral_note_edit_precommitReal $token $w $intended
    }
    set ::injectionKind $kind;set ::injectionPath $file
    try {submit $token $fn} finally {
        rename spectral_note_edit_precommit {}
        rename spectral_note_edit_precommitReal spectral_note_edit_precommit
    }
}
proc uncertain {token fn} {
    set ::draft "uncertain draft"
    rename ::spectral_tk_source_guard::replaceRaw ::spectral_tk_source_guard::replaceRawReal
    proc ::spectral_tk_source_guard::replaceRaw args {return -code error -errorcode {SPECTRAL SAVE_UNCONFIRMED} "Simulated uncertain note receipt"}
    try {
        submit $token $fn
        check {$::closed==0 && [string first "unconfirmed" [join $::warning]]>=0 && ![info exists ::spectral_note_edit_sessions($token)]} {uncertainty revokes token and keeps draft open}
        set ::warning {}
        submit $token $fn
        check {$::closed==0 && [string first "No verified" [join $::warning]]>=0} {uncertain token cannot be blindly retried}
    } finally {
        rename ::spectral_tk_source_guard::replaceRaw {}
        rename ::spectral_tk_source_guard::replaceRawReal ::spectral_tk_source_guard::replaceRaw
    }
}
set dir [file normalize [file join [pwd] "note-guard-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set file [file join $dir {note [error MUST_NOT_EVAL] %W.txt}]
    set original [encoding convertto utf-8 "\ufeffbefore\r\nlast"]
    putBytes $file $original
    set before [::spectral_tk_source_guard::snapshot $file]
    testOpen $file submit
    check {$::opened==1 && $::result==1 && $::shown eq "\ufeffbefore\nlast" && [getBytes $file] eq $original} {unchanged local note no-op excludes Tk sentinel and retains BOM/CRLF/no final newline}
    check {[dict get [::spectral_tk_source_guard::snapshot $file] identity] eq [dict get $before identity]} {unchanged note untouched physical file}
    check {![info exists ::spectral_note_edit_sessions($::token)]} {successful modal token retired}
    testOpen $file [list submitEdit "\ufeffAFTER\nlast"]
    check {$::result==1 && [getBytes $file] eq [encoding convertto utf-8 "\ufeffAFTER\r\nlast"]} {exact edited CRLF and BOM retained without sentinel}
    testOpen $file [list submitEdit "\ufeffAFTER\nlast\n"]
    check {$::result==1 && [getBytes $file] eq [encoding convertto utf-8 "\ufeffAFTER\r\nlast\r\n"]} {intentional terminal newline retained}
    putBytes $file ""
    testOpen $file submit
    check {$::result==1 && [getBytes $file] eq ""} {empty note stays empty}
    testOpen $file [list submitEdit {literal [error MUST_NOT_EVAL] $name %W \backslash}]
    check {$::result==1 && [getBytes $file] eq [encoding convertto utf-8 {literal [error MUST_NOT_EVAL] $name %W \backslash}]} {literal note content and filename never evaluated}
    putBytes $file $original
    testOpen $file [list externalEdit $file {external edit}]
    check {$::result==0 && [getBytes $file] eq "external edit" && $::draft eq "unsaved user draft" && [string first "outside Spectral" [join $::warning]]>=0} {external edit kept; unsaved draft kept open}
    putBytes $file $original
    testOpen $file [list deleted $file]
    check {$::result==0 && ![file exists $file] && $::draft eq "draft"} {deleted note not recreated}
    putBytes $file $original
    testOpen $file [list replacement $file]
    check {$::result==0 && [getBytes $file] eq $original} {replacement with same bytes but different file identity refused}
    testOpen $file [list acquiredCompanion $file]
    check {$::result==0 && [getBytes $file] eq $original && [getBytes "$file.hlt"] eq {T rich}} {companion appearing while dialog open blocks note Save}
    testOpen $file submit
    check {$::opened==0 && [string first "Open Note on Spectral" [join $::warning]]>=0} {existing rich note opens no plain dialog}
    file delete "$file.hlt"
    testOpen $file cancelNote
    check {$::result==0 && ![info exists ::spectral_note_edit_sessions($::token)] && [getBytes $file] eq $original} {cancel retires local proof without write}
    check {![actually_edit_note .noteDialog $::token] && ![actually_edit_note .noteDialog $file]} {expired and raw filename callbacks cannot write}
    set malformed [file join $dir malformed.txt]
    putBytes $malformed [binary format H* ff00]
    testOpen $malformed submit
    check {$::opened==0 && [getBytes $malformed] eq [binary format H* ff00]} {non-UTF8/NUL note refused before dialog}
    if {$::tcl_platform(platform) eq "unix"} {
        set link [file join $dir link.txt]
        file link -symbolic $link $file
        testOpen $link submit
        check {$::opened==0 && [getBytes $file] eq $original} {symlink note refused before editing}
        set child [file join $dir parent note.txt];file mkdir [file dirname $child]
        putBytes $child {old}
        proc replaceParent {child token fn} {
            set parent [file dirname $child];file rename $parent "$parent.old"
            file mkdir $parent;putBytes $child {new parent}
            set ::draft "draft";submit $token $fn
        }
        testOpen $child [list replaceParent $child]
        check {$::result==0 && [getBytes $child] eq "new parent" && [getBytes [file join [file dirname $child].old note.txt]] eq "old"} {parent replacement cannot redirect note edit}
    }
    putBytes $file [encoding convertto utf-8 "a\r\nb\rc"]
    testOpen $file [list submitEdit "X\nY\nZ\nW"]
    check {$::result==0 && [getBytes $file] eq [encoding convertto utf-8 "a\r\nb\rc"]} {ambiguous mixed EOL change refused}
    putBytes $file $original
    testOpen $file [list injectAtPrecommit target $file]
    check {$::result==0 && [getBytes $file] eq "external during stage" && $::injected==2} {external target changed after staging, retained}
    putBytes $file $original
    testOpen $file [list injectAtPrecommit companion $file]
    check {$::result==0 && [getBytes $file] eq $original && [getBytes "$file.hlt"] eq {T external}} {companion created while staging, original note retained}
    file delete "$file.hlt"
    testOpen $file [list injectAtPrecommit draft $file]
    check {$::result==0 && [getBytes $file] eq $original && $::draft eq "newer unsaved text"} {draft changes during staging prevent overwrite}
    testOpen $file uncertain
    check {$::closed==0 && [getBytes $file] eq $original && $::draft eq "uncertain draft"} {uncertain receipt preserves draft}
    check {![llength [glob -nocomplain -directory $dir .spectral-save-*]]} {no sibling temp leaked}
} finally {file delete -force $dir}
puts "Tk local note guard: $checks assertions (actual modal callback and actual guarded local files)."
