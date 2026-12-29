# Actual guarded ordinary clipboard/preference and selection entry-point
# tests. Reuse the actual HLT restore/embedded sidecar fixture but extend
# its Text model to canonical line.column positions with source newlines
# and embedded one-character cells. No native display or OS clipboard.
source [file join [file dirname [info script]] test_tk_clipboard_embedded.tcl]
foreach name {multi_paste clipboardIsMultiLine contentIsMultiline spectralOrdinaryClipboardReference spectralOrdinaryRichEvidence spectralOrdinaryDecode spectralOrdinaryPlain spectralOrdinaryRead spectralOrdinaryTargets spectralOrdinarySameContent spectralOrdinaryVerifyInsertion spectralCopyLastOrdinaryPasteRecovery pasteSingleSelection hlt:resolveReference} {loadActual $name}
set initialCount $count

# Real Tk terminal sentinel is a final newline beyond source. Build a
# canonical position for each logical cell boundary including that newline.
proc positions {w} {
    set row 1;set col 0;set out [list 1.0]
    foreach cell [concat $::cells($w) [list [list T "\n"]]] {
        if {$cell eq [list T "\n"]} {incr row;set col 0} else {incr col}
        lappend out "$row.$col"
    }
    return $out
}
rename offset flatOffset
proc offset {w index} {
    set all [positions $w]
    set n [expr {[llength $all]-1}]
    if {$index eq "insert"} {return [offset $w $::caret]}
    if {$index eq "end"} {return $n}
    if {[regexp {^(.*) ([+-]) ([0-9]+) chars?$} $index -> base op amount]} {
        set at [offset $w $base]
        if {$op eq "-"} {set amount [expr {-$amount}]}
        return [expr {max(0,min($n,$at+$amount))}]
    }
    if {![regexp {^([0-9]+)\.(end|[0-9]+)$} $index -> row col]} {error "Unsupported multiline model index $index"}
    set start [lsearch -exact $all "$row.0"]
    if {$start<0} {return $n}
    set finish [expr {$start}]
    while {$finish<$n && [lindex [split [lindex $all [expr {$finish+1}]] .] 0] eq $row} {incr finish}
    if {$col eq "end"} {return $finish}
    return [expr {min($finish,$start+$col)}]
}
rename widget flatWidget
proc widget {w command args} {
    if {$command eq "index"} {return [lindex [positions $w] [offset $w [lindex $args 0]]]}
    if {$command eq "mark" && [lrange $args 0 1] eq {set insert}} {set ::caret [$w index [lindex $args 2]];return}
    if {$command in {insert fastinsert}} {
        # Insertion shifts later selection ranges in Tk; model their
        # logical boundaries independently of line-number formatting.
        set p [offset $w [lindex $args 0]]
        set old {}
        foreach {a b} $::selections($w) {lappend old [offset $w $a] [offset $w $b]}
        set before [llength $::cells($w)]
        set r [flatWidget $w $command {*}$args]
        set delta [expr {[llength $::cells($w)]-$before}]
        set a {}
        foreach i $old {
            if {$i>=$p} {incr i $delta}
            lappend a [lindex [positions $w] $i]
        }
        set ::selections($w) $a
        if {$delta && $::failAfterInsert>0 && [incr ::insertCount]==$::failAfterInsert} {error "fixture failure after insertion"}
        return $r
    }
    return [flatWidget $w $command {*}$args]
}
rename setup flatSetup
proc setup {{s "abc\ndef\nghi"} {ranges {}}} {
    flatSetup $s $ranges
    set ::caret 1.0;set ::answer yes;set ::dialogHook {};set ::lineHook {};set ::failAfterInsert 0;set ::insertCount 0
    unset -nocomplain ::spectral_last_ordinary_paste_recovery
}
proc tk_messageBox {args} {
    if {$::dialogHook ne ""} {uplevel #0 $::dialogHook;set ::dialogHook {}}
    return $::answer
}
rename ctext::linemapUpdate ctext::oldLinemapUpdate
proc ctext::linemapUpdate {args} {
    ctext::oldLinemapUpdate {*}$args
    if {$::lineHook ne ""} {set hook $::lineHook;set ::lineHook {};uplevel #0 $hook}
}
proc requests {} {lmap x [lsearch -all -inline -index 0 $::events get] {lindex $x 2}}

set temp [file normalize [file join [file dirname [info script]] .ordinary-paste-test-[pid]]]
file mkdir $temp
try {
    # Retain every original plain-precedence acceptance case.
    foreach text [list {plain text} "first\nsecond" { } {-option} {M {T fake HLT}}] {
        setup;set clip(STRING) $text;set clip(HLT) {M {T rich} {T content}}
        check {[dict get [multi_paste 1] status] eq "pasted"}
        check {[sourceText .t] eq "${text}abc\ndef\nghi" && [requests] eq {STRING}}
        check {[clipboardIsMultiLine 1] == ([string first "\n" $text]>=0)}
    }
    foreach available {0 1} {
        setup
        if {$available} {set clip(STRING) ""}
        set clip(HLT) {T rich}
        check {[dict get [multi_paste 1] status] eq "pasted" && [sourceText .t] eq "richabc\ndef\nghi"}
    }
    setup;set clip(STRING) "";set clip(HLT) {M {T first} {T second}}
    check {[dict get [multi_paste 1] status] eq "pasted" && [sourceText .t] eq "firstabc\nseconddef\nghi"}
    setup;set clip(STRING) plain
    check {[dict get [multi_paste] status] eq "pasted" && [sourceText .t] eq "plainabc\ndef\nghi" && [requests] eq {HLT STRING}}
    setup;set clip(STRING) plain;set clip(HLT) ""
    check {[dict get [multi_paste] status] eq "pasted" && [sourceText .t] eq "plainabc\ndef\nghi" && [requests] eq {HLT STRING}}
    setup;set clip(STRING) plain;set clip(HLT) {T rich}
    check {[dict get [multi_paste] status] eq "pasted" && [sourceText .t] eq "richabc\ndef\nghi" && [requests] eq "HLT"}
    foreach answer {yes no} {
        setup "abc\ndef\nghi" {1.0 1.2 2.0 2.2}
        set ::answer $answer;set clip(STRING) Q;set clip(HLT) {T rich}
        check {[dict get [multi_paste 1] status] eq "pasted" && [requests] eq {STRING}}
        check {[sourceText .t] eq [expr {$answer eq "yes" ? "Qabc\nQdef\nghi" : "Qabc\ndef\nghi"}]}
        check {[deletes] eq {} && $update_frozen==9}
    }

    # Actual prior error duplicated Z from fallback after rich restore
    # had inserted source. Trigger real HLT restore sidecar failure.
    setup;set clip(HLT) {T Z EN YQ==};set clip(STRING) Z;set failAttachment 1
    check {[dict get [pasteSingleSelection] status] eq "incomplete"}
    check {[sourceText .t] eq "Zabc\ndef\nghi" && [requests] eq {HLT} && [deletes] eq {} && $update_frozen==9}
    check {[dict get [spectralCopyLastOrdinaryPasteRecovery] status] eq "copied" && $clip(HLT) eq {T Z EN YQ==} && $clip(STRING) eq "Z"}
    foreach bad [list {T Z EN !!!!} {T Z N //server/share/file} {T Z N relative.txt} {M {T valid} {T Z EN !!!!}} {T Z S sel} {T Z EV {name tag YQ==}}] {
        setup;set clip(HLT) $bad;set clip(STRING) Z
        check {[dict get [pasteSingleSelection] status] eq "refused" && [sourceText .t] eq "abc\ndef\nghi" && [insertions] eq {} && [requests] eq "HLT"}
    }
    setup;set clip(HLT) {T Z EN !!!!};set clip(STRING) Z
    check {[dict get [pasteSingleSelection 1] status] eq "pasted" && [sourceText .t] eq "Zabc\ndef\nghi" && [requests] eq "STRING"}

    # Genuine single M media is not a multi-selection wrapper.
    set audio [file join $temp sample.wav];set f [open $audio wb];puts -nonewline $f PCM;close $f
    setup;set clip(HLT) [list M $audio]
    check {![clipboardIsMultiLine]}
    set events {}
    check {[dict get [pasteSingleSelection] status] eq "pasted" && [sourceText .t] eq "abc\ndef\nghi" && [llength $created]==1 && [lindex $created 0 1] eq $audio}
    setup;set clip(HLT) {M {T one} {T two}};set caret 2.2
    check {[dict get [pasteSingleSelection] status] eq "pasted" && [sourceText .t] eq "abc\ndeonef\nghtwoi"}
    setup "abc\nx";set caret 1.2;set clip(HLT) {M {T one} {T two}}
    check {[dict get [pasteSingleSelection] status] eq "refused" && [sourceText .t] eq "abc\nx" && [insertions] eq {}}
    setup;set clip(HLT) [list M [list P [list tag -foreground red] S tag T one /S tag] [list S tag T two /S tag]]
    check {[dict get [pasteSingleSelection] status] eq "refused" && [insertions] eq {}}
    setup;set clip(HLT) [list M [list T "x\ny"] [list T two]]
    check {[dict get [pasteSingleSelection] status] eq "refused" && [insertions] eq {}}

    # Whole selection workflow: one captured clipboard read, reverse
    # native ranges, no reread if clipboard changes during the prompt.
    setup "abcd\nefgh" {1.1 1.2 1.3 1.4 2.1 2.2}
    set clip(STRING) "Q\nR";set dialogHook {set ::clip(STRING) WRONG}
    check {[dict get [multi_paste 1] status] eq "pasted"}
    check {[requests] eq {STRING} && [sourceText .t] eq "aQ\nRbcQ\nRd\neQ\nRfgh" && [deletes] eq {} && $update_frozen==9}
    setup "abcd\nefgh" {1.1 1.2 2.1 2.2}
    set clip(STRING) Q;set dialogHook {set ::selections(.t) {1.2 1.3}}
    check {[dict get [multi_paste 1] status] eq "refused" && [insertions] eq {}}
    setup "abcd\nefgh" {1.1 1.2 2.1 2.2}
    set clip(STRING) Q;set failAfterInsert 1
    check {[dict get [multi_paste 1] status] eq "incomplete" && [sourceText .t] eq "abcd\neQfgh" && [requests] eq "STRING" && $update_frozen==9}
    setup;set clip(STRING) Z;set readHook {set ::caret 2.0}
    check {[dict get [pasteSingleSelection 1] status] eq "refused" && [insertions] eq {}}
    setup "abcd\nefgh" {1.1 1.2 2.1 2.2}
    set clip(STRING) Q;set lineHook {set ::cells(.t) [linsert $::cells(.t) 0 [list T X]]}
    check {[dict get [multi_paste 1] status] eq "incomplete" && [sourceText .t] eq "Xabcd\neQfgh" && $update_frozen==9 && [requests] eq "STRING"}
    setup;set clip(STRING) Z;set insertNoop 1
    check {[dict get [pasteSingleSelection 1] status] eq "incomplete" && [sourceText .t] eq "abc\ndef\nghi" && $update_frozen==9}
} finally {file delete -force $temp}
puts "Plain-text paste precedence and ordinary clipboard safety: [expr {$count-$initialCount}] new assertions (actual HLT, independent multiline Text model)."
