# Actual direct deletion commands, common verified reverse-delete helper,
# multiline source/glyph fixture, no native clipboard or display.
source [file join [file dirname [info script]] test_tk_quick_clipboard.tcl]
foreach name {spectralCopyLastDirectDeleteRecovery spectralDirectDelete spectralDirectSelectedRows spectralDirectRows spectralDirectLastRow spectralDirectLineRanges del delline dellines keeplines delete_empty_lines} {loadActual $name}
set baseCount $count
rename setup quickSetup
proc setup {{s "abc\ndef\nghi"} {ranges {}}} {
    quickSetup $s $ranges
    set ::clip(STRING) original
    set ::clip(HLT) {T original}
    set ::spectral_last_cut_recovery [dict create plain older rich {T older} linewise 0]
    unset -nocomplain ::spectral_last_direct_delete_recovery ::directHookCount ::directHook ::separatorHook
}
proc unchangedClipboard {} {
    expr {$::clip(STRING) eq "original" && $::clip(HLT) eq {T original} &&
        [requests] eq {} && [keysWritten] eq {} && [dict get $::spectral_last_cut_recovery plain] eq "older"}
}
rename widget quickWidget
proc widget {w command args} {
    set result [quickWidget $w $command {*}$args]
    if {$command eq "dump" && [info exists ::directHookCount] && $::directHookCount>0} {
        if {[incr ::directHookCount -1]==0} {uplevel #0 $::directHook}
    }
    if {$command eq "edit" && [lindex $args 0] eq "separator" && [info exists ::separatorHook]} {
        set hook $::separatorHook;unset ::separatorHook;uplevel #0 $hook
    }
    return $result
}

# The nested quick fixture has removed its own folder. Use an owned
# local disposable folder for any subsequent HLT bookkeeping.
set temp [file normalize [file join [file dirname [info script]] .direct-delete-test-[pid]]]
if {[file exists $temp]} {error {Direct delete fixture folder already exists.}}
file mkdir $temp
try {
setup ABCDEFGHIJ {1.0 1.2 1.4 1.6}
check {[dict get [del] status] eq "deleted" && [sourceText .t] eq "CDGHIJ" && [unchangedClipboard]}
check {[deletes] eq {{delete .t 1.4 1.6} {delete .t 1.0 1.2}}}
check {[dict get $spectral_last_direct_delete_recovery plain] eq "AB\nEF" && [dict get $spectral_last_direct_delete_recovery rich] eq {M {T A T B} {T E T F}}}
check {[dict get [spectralCopyLastDirectDeleteRecovery] status] eq "copied" && $clip(STRING) eq "AB\nEF" && $clip(HLT) eq {M {T A T B} {T E T F}}}
check {[dict get [spectralCopyLastCutRecovery] status] eq "copied" && $clip(STRING) eq "older"}

setup "one\ntwo\nthree\nfour" {1.0 1.1 1.2 1.3}
check {[dict get [delline one] status] eq "deleted" && [sourceText .t] eq "two\nthree\nfour" && [unchangedClipboard] && [llength [deletes]]==1}
setup "one\ntwo\nthree\nfour" {1.0 2.0}
check {[dict get [delline .*] status] eq "deleted" && [sourceText .t] eq "two\nthree\nfour" && [unchangedClipboard]}
setup "one\ntwo\nthree\nfour"
check {[dict get [dellines 3 1 3] status] eq "deleted" && [sourceText .t] eq "two\nfour" && [unchangedClipboard]}
check {[deletes] eq {{delete .t 3.0 4.0} {delete .t 1.0 2.0}}}
setup "one\ntwo\nthree\nfour"
check {[dict get [keeplines 2] status] eq "deleted" && [sourceText .t] eq "two\n" && [unchangedClipboard]}
check {[dict get $spectral_last_direct_delete_recovery plain] eq "one\nthree\nfour" && [dict get $spectral_last_direct_delete_recovery linewise]}
setup "one\ntwo\nthree\nfour" {2.0 3.0 4.0 4.2}
check {[dict get [keeplines] status] eq "deleted" && [sourceText .t] eq "two\nfour" && [unchangedClipboard]}
setup "one\ntwo\nthree\nfour"
check {[dict get [keeplines] status] eq "refused" && [deletes] eq {} && [unchangedClipboard]}
setup "one\ntwo\nthree\nfour" {2.0 2.1 2.2 2.3}
check {[dict get [dellines] status] eq "deleted" && [sourceText .t] eq "one\nthree\nfour" && [unchangedClipboard]}
setup;set caret 2.1
check {[dict get [del 2] status] eq "deleted" && [sourceText .t] eq "abc\n" && [unchangedClipboard]}
setup;set caret 2.1
check {[dict get [del 0] status] eq "none" && [deletes] eq {} && [unchangedClipboard]}
setup;set caret 2.1
check {[dict get [del -1] status] eq "refused" && [deletes] eq {} && [unchangedClipboard]}
setup "one\ntwo\nthree"
check {[dict get [del 1.1 1.2 3.1 3.2] status] eq "deleted" && [sourceText .t] eq "oe\ntwo\ntree" && [unchangedClipboard]}

# All malformed/all-or-nothing planning failures: no clipboard or edit.
foreach command [list {del 3 3 1 1} {del 0x2} {del 1.9 2.0} {dellines 1 99} {dellines 0} {keeplines 1 99} {keeplines 1.1} [list delline "\["] [list delline ""]] {
    setup "one\ntwo\nthree" {1.0 2.0}
    check {[dict get [{*}$command] status] eq "refused" && [sourceText .t] eq "one\ntwo\nthree" && [deletes] eq {} && [unchangedClipboard]}
}
setup;set separatorHook {set ::selections(.t) {2.0 2.2}}
set spectral_last_direct_delete_recovery [dict create plain prior rich {T prior} linewise 0]
check {[dict get [dellines 1 3] status] eq "refused" && [deletes] eq {} && [unchangedClipboard] && [dict get $spectral_last_direct_delete_recovery plain] eq "prior"}
setup;set states(.t) disabled
check {[dict get [del] status] eq "refused" && [deletes] eq {} && [unchangedClipboard]}
setup;set directHookCount 2;set directHook {set ::selections(.t) {2.0 2.1}}
check {[dict get [dellines 1 3] status] eq "refused" && [deletes] eq {} && [unchangedClipboard]}
setup;set directHookCount 2;set directHook {set ::cells(.t) [chars "Xbc\ndef\nghi"]}
check {[dict get [dellines 1 3] status] eq "refused" && [deletes] eq {} && [unchangedClipboard]}

# A rich-only empty-looking line is not empty. Real whitespace and
# blank lines can be removed while retaining the human note.
setup "a\n \n\nb\n"
set cells(.t) [linsert $cells(.t) 4 [list W .note]]
set result [delete_empty_lines]
check {[dict get $result status] eq "deleted" && [dict get $result skipped]==1 && [sourceText .t] eq "a\n\nb\n" && [unchangedClipboard]}
check {[spectralClipboardGlyphIdentity .t 1.0 "end - 1 chars"] eq {{window .note}} && [dict get $spectral_last_direct_delete_recovery plain] eq " \n"}
setup "a\n\nb";set cells(.t) [linsert $cells(.t) 2 [list W .note]]
check {[dict get [dellines 2] status] eq "deleted" && [sourceText .t] eq "a\nb" && [unchangedClipboard]}
check {[lsearch -exact [dict get $spectral_last_direct_delete_recovery rich] N]>=0}
check {[dict get [spectralCopyLastDirectDeleteRecovery] status] eq "copied" && [linewiseProof "\n"]}

setup;set deleteFail 1.0
set result [dellines 1 3]
check {[dict get $result status] eq "incomplete" && [dict get $result deleted]==1 && [sourceText .t] eq "abc\ndef\n" && [unchangedClipboard]}
check {[dict get $spectral_last_direct_delete_recovery plain] eq "abc\nghi"}
check {[dict get [spectralCopyLastDirectDeleteRecovery] status] eq "copied" && [linewiseProof "abc\nghi"]}
setup;set deleteNoop 1
check {[dict get [dellines 1] status] eq "incomplete" && [sourceText .t] eq "abc\ndef\nghi" && [unchangedClipboard]}
setup "one\n"
check {[dict get [dellines 2] status] eq "none" && [sourceText .t] eq "one\n" && [deletes] eq {} && [unchangedClipboard]}
} finally {file delete -force $temp}
puts "Tk direct delete: [expr {$count-$baseCount}] new assertions (actual shared range commands, independent multiline Text model)."
