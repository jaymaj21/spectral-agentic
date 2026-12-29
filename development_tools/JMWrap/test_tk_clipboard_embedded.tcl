# Actual explicit clipboard entry points, HLT preflight and restore.
# The independent flat widget model includes ordered image/window cells,
# native operation faults, literal clipboard and real disposable sidecars.
source [file join [file dirname [info script]] test_tk_clipboard_cut.tcl]
proc loadActual {name} {
    set pattern [format {(?m)^[ \t]*proc %s \{} $name]
    if {![regexp -indices -- $pattern $::app index]} {error "Actual proc $name unavailable."}
    set body ""
    foreach line [split [string range $::app [lindex $index 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "Actual proc $name incomplete."
}
foreach name {K spectralEmbeddedClipboardEvidence spectralEmbeddedClipboardWrite copyToSpectral spectralEmbeddedClipboardDecode spectralEmbeddedPasteSnapshot spectralEmbeddedCheckStyle spectralCopyLastPasteRecovery pasteFromSpectral hlt:preflight hlt:strictScalarCount hlt:validExtension hlt:decodeEmbedded hlt:parseTagSpec hlt:tagOptions hlt:configureTag hlt:strictAdvanceText hlt:strictAdvanceAtom hlt:restorePosition hlt:restore hlt:bindHyperref hlt:writeEmbeddedFile hlt:embeddedExtension read_file_contents lremove} {loadActual $name}
namespace eval base64 {}
proc base64::encode {value} {binary encode base64 $value}
proc base64::decode {value} {binary decode base64 $value}
namespace eval ctext {}
proc ctext::linemapUpdate args {incr ::lineUpdates}
proc update {} {incr ::updates}
proc get_current_folder {} {return $::temp}
proc randString {} {return test[incr ::seq]}
proc addToStatus {msg} {lappend ::messages $msg}
proc insertGeneralFile {w pos path symbol} {
    if {$::failAttachment} {error "fixture embedded attachment failure"}
    set name .p[incr ::seq];lappend ::created [list $name $path $symbol]
    set i [offset $w $pos]
    set ::cells($w) [linsert $::cells($w) $i [list W $name]]
    return $name
}
proc insertMediaFile {w pos path} {insertGeneralFile $w $pos $path M}
rename setup cutSetup
proc setup {{s ABCDEFGHIJ} {ranges {}}} {
    cutSetup $s $ranges
    set ::caret 1.2
    set ::updates 0;set ::lineUpdates 0;set ::update_frozen 9
    set ::global_tagsonly 0;set ::all_tags {};set ::failAttachment 0
    set ::insertNoop 0;set ::readHook {};set ::created {}
    set ::tags {};set ::tagChanges {};set ::spectral_subfolder attachments
    unset -nocomplain ::spectral_last_paste_recovery
}
rename offset cutOffset
proc offset {w index} {
    if {$index eq "insert"} {return [offset $w $::caret]}
    if {[regexp {^(.*) \+ ([0-9]+) chars?$} $index -> base amount]} {
        return [expr {min([llength $::cells($w)]+1,[offset $w $base]+$amount)}]
    }
    return [cutOffset $w $index]
}
rename widget cutWidget
proc widget {w command args} {
    if {$command in {insert fastinsert}} {
        lassign $args pos value
        lappend ::events [list $command $w $pos $value]
        if {!$::insertNoop && $value ne ""} {
            set i [offset $w $pos]
            set ::cells($w) [linsert $::cells($w) $i {*}[chars $value]]
        }
        return
    }
    if {$command eq "tag"} {
        switch -- [lindex $args 0] {
            names {return [dict keys $::tags]}
            configure {lappend ::tagChanges $args;dict set ::tags [lindex $args 1] [dict create {*}[lrange $args 2 end]];return}
            add {lappend ::tagChanges $args;return}
            bind {return}
        }
    }
    return [cutWidget $w $command {*}$args]
}
proc hlt:tagSpecification {w tag} {
    if {[dict exists $::tags $tag]} {return [list $tag {*}[dict get $::tags $tag]]}
    return [list $tag -foreground red]
}
rename clipboard cutClipboard
proc clipboard {args} {
    set result [cutClipboard {*}$args]
    if {[lindex $args 0] eq "get" && $::readHook ne ""} {
        set hook $::readHook;set ::readHook {};uplevel #0 $hook
    }
    return $result
}
proc insertions {} {concat [lsearch -all -inline -index 0 $::events insert] [lsearch -all -inline -index 0 $::events fastinsert]}
set temp [file join [file dirname [info script]] .embedded-clipboard-test-[pid]]
file mkdir $temp
set seq 0
try {
    setup ABCDEFGHIJ {1.2 1.5}
    set clip(STRING) ""
    check {[dict get [pasteFromSpectral] status] eq "none"}
    check {[sourceText .t] eq "ABCDEFGHIJ" && [deletes] eq {} && [insertions] eq {} && $selections(.t) eq {1.2 1.5}}
    setup;set clip(STRING) [list T ""]
    check {[dict get [pasteFromSpectral] status] eq "none" && [insertions] eq {}}
    setup ABCDEFGHIJ {1.2 1.5};set clip(STRING) [list T Z]
    check {[dict get [pasteFromSpectral] status] eq "refused" && [deletes] eq {} && [insertions] eq {}}
    setup
    check {[dict get [pasteFromSpectral] status] eq "refused" && [deletes] eq {}}
    setup; set states(.t) disabled;set clip(STRING) [list T Z]
    check {[dict get [pasteFromSpectral] status] eq "refused" && [insertions] eq {}}

    # Raw plain text with unbalanced braces and data resembling scripts
    # is inserted literally, never through a constructed HLT script.
    setup
    set payload [format " \u03bb\t%s\n " "x \{\[set ::injected 1\]\} \$var \{"]
    set clip(STRING) $payload
    unset -nocomplain injected
    check {[dict get [pasteFromSpectral] status] eq "pasted"}
    check {[sourceText .t] eq "AB${payload}CDEFGHIJ" && ![info exists injected] && [deletes] eq {} && $update_frozen==9}
    foreach bad [list "T \{" {T before EN !!!!} {T before X unknown} {N //server/share/secret} {T before BG white} {T before EV {name tag YQ==}} {T before EXT {https://example.invalid tag}} {T before S sel} {T before P {sel -foreground red}} {T before P {bad -bgstipple @//server/share/a.xbm}} {T before S unknown} {P {tag -foreground red}}] {
        setup;set clip(STRING) $bad
        check {[dict get [pasteFromSpectral] status] eq "refused" && [insertions] eq {} && [deletes] eq {} && [sourceText .t] eq "ABCDEFGHIJ"}
    }
    setup;set clip(STRING) {T literal};set readHook {set ::caret 1.3}
    check {[dict get [pasteFromSpectral] status] eq "refused" && [insertions] eq {}}
    setup;set clip(STRING) {T literal};set readHook {set ::ids(.t) 123}
    check {[dict get [pasteFromSpectral] status] eq "refused" && [insertions] eq {}}
    setup;set clip(STRING) {T literal};set readHook {set ::cells(.t) [chars XBCDEFGHIJ]}
    check {[dict get [pasteFromSpectral] status] eq "refused" && [insertions] eq {}}

    # Real strict HLT restore, exact source, ordered new note and media
    # nodes, preserved existing nodes, no final update event pump.
    setup "";set cells(.t) {{W .left} {T A} {T B} {W .right}}
    set payload [list T "u\u03bb" EN [binary encode base64 "\x00note\xff"] T "\n" EM [list M wav [binary encode base64 abc]] T v]
    set clip(STRING) $payload
    check {[dict get [pasteFromSpectral] status] eq "pasted"}
    check {[sourceText .t] eq "Au\u03bb\nvB" && [llength $created]==2 && $updates==0 && $update_frozen==9 && [deletes] eq {}}
    check {[spectralClipboardGlyphIdentity .t 1.0 "end - 1 chars"] eq [list {window .left} [list window [lindex $created 0 0]] [list window [lindex $created 1 0]] {window .right}]}
    check {[read_file_contents [lindex $created 0 1]] eq "\x00note\xff" && [read_file_contents [lindex $created 1 1]] eq "abc"}

    setup;set clip(STRING) {P {known -foreground blue} S known T red /S known}
    set tags [dict create known [dict create -foreground red]]
    check {[dict get [pasteFromSpectral] status] eq "refused" && $tagChanges eq {} && [insertions] eq {}}
    setup;set clip(STRING) {P {known -foreground red} S known T red /S known}
    set tags [dict create known [dict create -foreground red]]
    check {[dict get [pasteFromSpectral] status] eq "pasted" && [sourceText .t] eq "ABredCDEFGHIJ"}
    setup;set clip(STRING) {T Z};set global_tagsonly 1
    check {[dict get [pasteFromSpectral] status] eq "refused" && [insertions] eq {}}

    # Real restore inserts T in its second pass before a failing note.
    # No plain retry, no deletion, original clipboard kept independently.
    setup;set payload [list T Z EN YQ==];set clip(STRING) $payload;set failAttachment 1
    check {[dict get [pasteFromSpectral] status] eq "incomplete" && [sourceText .t] eq "ABZCDEFGHIJ"}
    check {[llength [insertions]]==2 && [deletes] eq {} && $updates==0 && $update_frozen==9 && $spectral_last_paste_recovery eq $payload}
    set clip(STRING) other
    check {[dict get [spectralCopyLastPasteRecovery] status] eq "copied" && $clip(STRING) eq $payload}
    setup;set clip(STRING) {T Z};set insertNoop 1
    check {[dict get [pasteFromSpectral] status] eq "incomplete" && [sourceText .t] eq "ABCDEFGHIJ" && $update_frozen==9}

    # Explicit Copy To Spectral uses one legacy STRING and correct
    # embedded HLT projection; no selection mutation or state leak.
    setup ABCDEFGHIJ {1.0 1.2 1.4 1.6}
    set do_embed_images 7
    check {[dict get [copyToSpectral] status] eq "copied"}
    check {[dict get [spectralEmbeddedClipboardEvidence $clip(STRING)] plain] eq "AB\nEF" && $do_embed_images==7 && $selections(.t) eq {1.0 1.2 1.4 1.6} && [deletes] eq {}}
    setup "A" {1.0 end}
    check {[dict get [copyToSpectral] status] eq "copied" && $clip(STRING) eq {T A}}
    setup ABC {};set clip(STRING) original
    check {[dict get [copyToSpectral] status] eq "none" && $clip(STRING) eq "original"}
    setup "" {1.0 1.2};set cells(.t) {{W .note} {T A}}
    set path [file join $temp source-note.txt]
    set ch [open $path wb];puts -nonewline $ch "note\x00bytes";close $ch
    set general_filenames(.note) $path
    check {[dict get [copyToSpectral] status] eq "copied"}
    check {$clip(STRING) eq [list EN [binary encode base64 "note\x00bytes"] T A] && $do_embed_images==0}
    setup "" {1.0 1.2};set cells(.t) {{W .unknown} {T A}}
    set clip(STRING) original;set do_embed_images 7
    check {[dict get [copyToSpectral] status] eq "refused" && $clip(STRING) eq "original" && $do_embed_images==7 && $selections(.t) eq {1.0 1.2}}
    setup ABC {1.0 end};set failFormat STRING;set do_embed_images 7
    check {[dict get [copyToSpectral] status] eq "refused" && $do_embed_images==7 && [sourceText .t] eq "ABC"}
    setup ABC {1.0 end};set badRead STRING
    check {[dict get [copyToSpectral] status] eq "refused" && $do_embed_images==0}
} finally {file delete -force $temp}
puts "Tk explicit embedded clipboard: $count total assertions (includes base cut; actual strict HLT restore and real disposable sidecars, flat widget model)."
