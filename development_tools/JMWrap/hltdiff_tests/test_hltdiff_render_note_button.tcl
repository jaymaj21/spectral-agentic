#!/usr/bin/env wish

set ::hltdiff_skip_main 1
source [file join [file dirname [info script]] .. hltdiff.tcl]

proc assert_true {cond msg} {
    if {!$cond} {
        puts stderr "FAIL: $msg"
        exit 1
    }
}

wm withdraw .
set tw .note_render_test
if {[winfo exists $tw]} { destroy $tw }
text $tw

set hlt [list T "Doc: " N "dummy_note.txt" T "\n"]
hlt:restore $tw $hlt

set dump [$tw dump -window 1.0 end]
set hasWin 0
set hasNoteBtn 0
foreach {kind val idx} $dump {
    if {$kind eq "window"} {
        set hasWin 1
        if {[winfo exists $val]} {
            if {[$val cget -text] eq "N"} {
                set hasNoteBtn 1
            }
        }
    }
}

assert_true $hasWin "expected at least one embedded window from N token"
assert_true $hasNoteBtn "expected embedded note button text N"

catch {destroy $tw}
puts "PASS: hltdiff N token renders note button"
after 50 {exit 0}
vwait forever
