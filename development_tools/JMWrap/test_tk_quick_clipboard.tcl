# Production quick commands, shared strict HLT and native-index multiline
# model. Source and rich glyph cells independent from clipboard contents.
source [file join [file dirname [info script]] test_plain_text_paste.tcl]
foreach name {spectralQuickIndex spectralQuickRangePlan spectralQuickYank yy dd spectralQuickRead spectralQuickCount spectralQuickPastePlan spectralQuickPaste p pn yp} {loadActual $name}
set baseCount $count
rename setup ordinarySetup
proc setup {{s "abc\ndef\nghi"} {ranges {}}} {
    ordinarySetup $s $ranges
    unset -nocomplain ::spectral_linewise_clipboard ::markerHookCount ::markerHook
}
proc projection {rich} {
    set out ""
    foreach {key value} $rich {if {$key eq "T"} {append out $value}}
    return $out
}
rename clipboard quickOldClipboard
proc clipboard {args} {
    set result [quickOldClipboard {*}$args]
    if {$args eq {get -type SPECTRAL_LINEWISE} && [info exists ::markerHookCount] && $::markerHookCount>0} {
        if {[incr ::markerHookCount -1]==0} {uplevel #0 $::markerHook}
    }
    return $result
}
proc keysWritten {} {lmap x [lsearch -all -inline -index 0 $::events append] {lindex $x 2}}
proc linewiseProof {plain} {
    expr {$::clip(STRING) eq $plain && [projection $::clip(HLT)] eq $plain &&
        $::clip(SPECTRAL_LINEWISE) eq [dict get $::spectral_linewise_clipboard marker]}
}

# Own the folder for the entire nested fixture lifetime; the sourced
# ordinary paste fixture has already cleaned its own folder.
set temp [file normalize [file join [file dirname [info script]] .quick-clipboard-test-[pid]]]
if {[file exists $temp]} {error {Quick clipboard fixture folder already exists.}}
file mkdir $temp
try {
# Default and count: actual selected source, not synthetic sentinel.
setup "abc\ndef\nghi" {1.1 1.2};set caret 2.1
check {[dict get [yy] status] eq "copied"}
check {[linewiseProof "def\n"] && $selections(.t) eq {1.1 1.2} && [sourceText .t] eq "abc\ndef\nghi" && [deletes] eq {}}
check {[keysWritten] eq {HLT STRING SPECTRAL_LINEWISE}}
set events {}
check {[dict get [p] status] eq "pasted" && [sourceText .t] eq "abc\ndef\ndef\nghi"}
check {[requests] eq {HLT SPECTRAL_LINEWISE STRING SPECTRAL_LINEWISE}}
setup;set caret 1.1
check {[dict get [yy 2] status] eq "copied" && [linewiseProof "abc\ndef\n"]}
check {[dict get [p] status] eq "pasted" && [sourceText .t] eq "abc\nabc\ndef\ndef\nghi"}
setup;set caret 2.1
check {[dict get [yy -1] status] eq "copied" && [linewiseProof "abc\ndef\n"]}
setup;set caret 3.1
check {[dict get [yy 0] status] eq "copied" && [linewiseProof "ghi"]}
check {[dict get [pn 3] status] eq "pasted" && [sourceText .t] eq "abc\ndef\nghi\nghi\nghi\nghi"}
setup;set caret 3.1
check {[dict get [yy] status] eq "copied" && [linewiseProof "ghi"]}
set caret 1.1
check {[dict get [pn 2] status] eq "pasted" && [sourceText .t] eq "abc\nghi\nghi\ndef\nghi"}
setup "ghi";set caret 1.1
check {[dict get [dd] status] eq "cut" && [sourceText .t] eq "" && [linewiseProof "ghi"]}
set caret 1.0
check {[dict get [p] status] eq "pasted" && [sourceText .t] eq "ghi"}
setup "ghi\n";set caret 1.0
check {[dict get [yy] status] eq "copied" && [linewiseProof "ghi\n"]}
check {[dict get [p] status] eq "pasted" && [sourceText .t] eq "ghi\nghi\n"}
setup;set caret 3.1
check {[dict get [yy] status] eq "copied" && [linewiseProof "ghi"]}
set caret 1.0
check {[dict get [pasteSingleSelection] status] eq "pasted" && [sourceText .t] eq "ghiabc\ndef\nghi"}

# Explicit whole-line pairs are all processed, exact reversed deletion.
setup;set caret 2.1
check {[dict get [dd 1 1 3 3] status] eq "cut" && [sourceText .t] eq "def\n" && [linewiseProof "abc\nghi"]}
check {[deletes] eq {{delete .t 3.0 3.3} {delete .t 1.0 2.0}}}
setup;set caret 2.1
check {[dict get [dd 1.1 1.2 3.1 3.2] status] eq "cut" && [sourceText .t] eq "ac\ndef\ngi"}
check {$clip(STRING) eq "b\nh" && [lindex $clip(HLT) 0] eq "M" && ![info exists clip(SPECTRAL_LINEWISE)]}
check {[deletes] eq {{delete .t 3.1 3.2} {delete .t 1.1 1.2}}}
setup;set caret 1.1
check {[dict get [yy 1.end 2.1] status] eq "copied" && $clip(STRING) eq "\nd" && ![info exists clip(SPECTRAL_LINEWISE)]}

# Before-fix dd explicit range deleted before HLT append. All failures
# now refuse prior to native mutation, including marker and readback.
foreach fmt {HLT STRING SPECTRAL_LINEWISE} {
    setup;set failFormat $fmt
    check {[dict get [dd 1 1] status] eq "refused" && [sourceText .t] eq "abc\ndef\nghi" && [deletes] eq {}}
    setup;set badRead $fmt
    check {[dict get [dd 1 1] status] eq "refused" && [sourceText .t] eq "abc\ndef\nghi" && [deletes] eq {}}
}
foreach args {{1 2 2 3} {3 3 1 1} {1.9 2.0} {2.2 1.1} {1 1 3.0 3.1} {-1} {99} {0x2} {1 {2;puts bad}}} {
    setup;set clip(STRING) original
    check {[dict get [dd {*}$args] status] eq "refused" && [deletes] eq {} && $clip(STRING) eq "original"}
}
foreach change {
    {set ::caret 2.0}
    {set ::cells(.t) [chars "Xbc\ndef\nghi"]}
    {set ::selections(.t) {2.0 2.1}}
    {set ::ids(.t) 987}
    {set ::states(.t) disabled}
} {
    setup;set hook $change
    check {[dict get [dd 1 1] status] eq "refused" && [deletes] eq {}}
}
foreach verb {dd yy} {
    setup;set markerHookCount 2;set markerHook {set ::selections(.t) {2.0 2.2}}
    check {[dict get [$verb] status] eq "refused" && [deletes] eq {} && [sourceText .t] eq "abc\ndef\nghi"}
}
setup;set states(.t) disabled
check {[dict get [dd] status] eq "refused" && [deletes] eq {}}
setup;set deleteFail 1.0
set result [dd 1 1 3 3]
check {[dict get $result status] eq "incomplete" && [dict get $result deleted]==1 && [sourceText .t] eq "abc\ndef\n"}
array unset clip
check {[dict get [spectralCopyLastCutRecovery] status] eq "copied" && [linewiseProof "abc\nghi"]}
setup;set deleteNoop 1
check {[dict get [dd] status] eq "incomplete" && [sourceText .t] eq "abc\ndef\nghi" && [dict get $spectral_last_cut_recovery linewise]}

# Marked and unmarked clipboard text are distinguished. No implicit
# second-last-character heuristic; local exact marker is required.
setup;set caret 1.1;set clip(STRING) "one\n";set clip(HLT) [list T "one\n"]
check {[dict get [p] status] eq "pasted" && [sourceText .t] eq "aone\nbc\ndef\nghi"}
setup;set caret 1.1;set clip(STRING) Z
check {[dict get [pn 3] status] eq "pasted" && [sourceText .t] eq "aZZZbc\ndef\nghi" && [requests] eq {HLT STRING SPECTRAL_LINEWISE}}
setup;set caret 1.1;set clip(STRING) Z
check {[dict get [pn 0] status] eq "refused" && [insertions] eq {} && [requests] eq {}}
setup;set caret 1.1
check {[dict get [yy] status] eq "copied"}
set clip(STRING) wrong
check {[dict get [p] status] eq "refused" && [sourceText .t] eq "abc\ndef\nghi" && [insertions] eq {}}
setup;set caret 1.1
check {[dict get [yy] status] eq "copied"}
unset clip(SPECTRAL_LINEWISE)
check {[dict get [p] status] eq "refused" && [insertions] eq {}}
setup;set clip(HLT) {T Z};set clip(STRING) Z;set clip(SPECTRAL_LINEWISE) bogus
check {[dict get [p] status] eq "refused" && [insertions] eq {}}
setup;set caret 1.1;set clip(HLT) {T Z EN invalid!};set clip(STRING) Z
check {[dict get [pn 2] status] eq "refused" && [insertions] eq {}}
setup;set caret 1.1;set readHook {set ::caret 2.0};set clip(STRING) Z
check {[dict get [p] status] eq "refused" && [insertions] eq {}}

# yp stops when copy cannot be verified, repeats one captured insertion.
setup;set caret 1.1;set failFormat SPECTRAL_LINEWISE
check {[dict get [yp 2] status] eq "refused" && [insertions] eq {}}
setup;set caret 1.1
check {[dict get [yp 2] status] eq "pasted" && [sourceText .t] eq "abc\nabc\nabc\ndef\nghi"}

# Real embedded data restore through quick paste, including failure
# after source insertion and exact original captured recovery.
    setup;set caret 1.1
    set note [file join $temp note.txt];set f [open $note wb];puts -nonewline $f note;close $f
    set general_filenames(.note) $note
    set cells(.t) [linsert $cells(.t) 1 [list W .note]]
    check {[dict get [yy] status] eq "copied" && [linewiseProof "abc\n"]}
    check {[dict get [pn 2] status] eq "pasted" && [sourceText .t] eq "abc\nabc\nabc\ndef\nghi" && [llength $created]==2}
    setup "";set caret 1.0;set cells(.t) {{W .note}}
    set general_filenames(.note) $note
    check {[dict get [dd] status] eq "cut" && [sourceText .t] eq "" && [linewiseProof ""] && [spectralClipboardGlyphIdentity .t 1.0 "end - 1 chars"] eq {}}
    check {[dict get [p] status] eq "pasted" && [sourceText .t] eq "" && [llength $created]==1}
    setup;set caret 1.1
    set rich [list T "one\n" EN YQ==]
    spectralClipboardWrite "one\n" $rich 1
    set failAttachment 1
    check {[dict get [pn 2] status] eq "incomplete" && [sourceText .t] eq "abc\none\none\ndef\nghi"}
    check {[dict get $spectral_last_ordinary_paste_recovery raw] eq $rich && [dict get $spectral_last_ordinary_paste_recovery linewise]}
    check {[dict get [spectralCopyLastOrdinaryPasteRecovery] status] eq "copied" && [linewiseProof "one\n"] && $clip(HLT) eq $rich}
} finally {file delete -force $temp}
puts "Tk quick clipboard: [expr {$count-$baseCount}] focused assertions, actual commands/HLT and independent multiline Text model."
