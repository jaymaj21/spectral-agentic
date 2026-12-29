#!/usr/bin/env wish

# Regression test for HLT merge choice combinations (L/R/LR/RL)
# across multiple diff chunks.
# Run:
#   wish test_hltdiff_merge_choice_matrix.tcl

set ::hltdiff_skip_main 1
source [file join [file dirname [info script]] .. hltdiff.tcl]

set ::logPath [file join [file dirname [info script]] "test_hltdiff_merge_choice_matrix.log"]
catch {file delete -force $::logPath}
proc log_msg {msg} {
    set h [open $::logPath a]
    puts $h $msg
    close $h
}
proc bgerror {m} {
    log_msg "BGERROR: $m"
    if {[info exists ::errorInfo]} {
        log_msg $::errorInfo
    }
    exit 1
}
proc tkerror {m} {
    bgerror $m
}

proc fail {msg} {
    log_msg "FAIL: $msg"
    puts stderr "FAIL: $msg"
    puts "FAIL: $msg"
    exit 1
}

proc assert_true {cond msg} {
    if {!$cond} {
        fail $msg
    }
}

proc assert_contains {hay needle msg} {
    if {[string first $needle $hay] < 0} {
        fail "$msg; expected substring '$needle'; got '$hay'"
    }
}

proc write_text_file {path text} {
    set h [open $path w]
    fconfigure $h -encoding utf-8 -translation binary
    puts -nonewline $h $text
    close $h
}

# Build deterministic HLT samples (one token stream per line).
set baseDir [file dirname [info script]]
set tmpDir [file join $baseDir "tmp_hltdiff_tests"]
file mkdir $tmpDir

set leftPath [file join $tmpDir "choice_left.hlt"]
set rightPath [file join $tmpDir "choice_right.hlt"]
set mergeOut [file join $tmpDir "choice_merge_out.hlt"]

set leftLine1  "S hl_left T {Alpha left} /S hl_left N {left_note}"
set leftLine2  "S em T {Beta left} /S em"
set leftLine3  "T {Tail common}"
set rightLine1 "S hl_right T {Alpha right} /S hl_right N {right_note}"
set rightLine2 "S em T {Beta right} /S em"
set rightLine3 "T {Tail common}"

set leftContent [join [list $leftLine1 $leftLine2 $leftLine3 ""] "\n"]
set rightContent [join [list $rightLine1 $rightLine2 $rightLine3 ""] "\n"]
write_text_file $leftPath $leftContent
write_text_file $rightPath $rightContent

wm withdraw .
set w(LeftText) .left_choice_test
set w(RightText) .right_choice_test
if {[winfo exists $w(LeftText)]} {
    destroy $w(LeftText)
}
if {[winfo exists $w(RightText)]} {
    destroy $w(RightText)
}
text $w(LeftText)
text $w(RightText)
hlt:restore $w(LeftText) $leftContent loadingFromFile $leftPath
hlt:restore $w(RightText) $rightContent loadingFromFile $rightPath
set w(mergeText) .merge_choice_test
if {[winfo exists $w(mergeText)]} {
    destroy $w(mergeText)
}
text $w(mergeText)

set finfo(pth,1) $leftPath
set finfo(pth,2) $rightPath
set g(mergefile) $mergeOut
set g(showmerge) 0
set g(count) 1
set g(pos) 1
set opts(autocenter) 0
set ::captured_do_error ""

if {[info commands do-error__orig] ne ""} {
    rename do-error__orig {}
}
rename do-error do-error__orig
proc do-error {m} {
    set ::captured_do_error $m
}

# One change hunk: line 1 differs between left and right.
set g(pdiff,1) [list d1 1 1 1 1 c]
set g(scrdiff,1) $g(pdiff,1)

proc verify_notes_for_choice {text c1} {
    switch -- $c1 {
    1 {
            assert_contains $text "left_note" "choice 1 should keep left note"
        }
    2 {
            assert_contains $text "right_note" "choice 2 should keep right note"
        }
    12 {
            assert_contains $text "left_note" "choice 12 should include left note"
            assert_contains $text "right_note" "choice 12 should include right note"
        }
    21 {
            assert_contains $text "left_note" "choice 21 should include left note"
            assert_contains $text "right_note" "choice 21 should include right note"
        }
    }
}

set choices {1 2 12 21}
foreach c1 $choices {
    set e [catch {
        log_msg "combo ($c1): start"
        # Reset merge text to pure left file for each run.
        $w(mergeText) configure -state normal
        $w(mergeText) delete 1.0 end
        $w(mergeText) insert 1.0 [hlt:read_utf8_file $leftPath]
        $w(mergeText) configure -state disabled

        # Each matrix combination starts a new independent review.
        unset -nocomplain g(mergeRawAutomatic) g(mergeRawSaved) g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
        set g(merge1) 1

        hlt:beginReview
        hlt:sealReview
        hlt:bindMergeTarget $g(mergefile)
        merge-add-marks

        set g(pos) 1
        do-merge-choice $c1

        set ::captured_do_error ""
        set rc [catch {merge-write-file} emsg]
        assert_true [expr {$rc == 0}] "merge-write-file failed for combo ($c1): $emsg"
        assert_true [expr {$::captured_do_error eq ""}] "merge-write-file reported error for combo ($c1): $::captured_do_error"

        set merged [hlt:read_utf8_file $mergeOut]
        lassign [hlt:validate_span_structure $merged] ok msg
        assert_true $ok "invalid merged HLT for combo ($c1): $msg"

        verify_notes_for_choice $merged $c1
        log_msg "combo ($c1): pass"
        puts "PASS combo ($c1)"
    } em eo]
    if {$e} {
        log_msg "combo ($c1): Tcl error: $em"
        if {[dict exists $eo -errorinfo]} {
            log_msg [dict get $eo -errorinfo]
        }
        exit 1
    }
}

catch {destroy $w(mergeText)}
catch {destroy $w(LeftText)}
catch {destroy $w(RightText)}
rename do-error {}
rename do-error__orig do-error
catch {file delete -force $leftPath}
catch {file delete -force $rightPath}
catch {file delete -force $mergeOut}
catch {file delete -force $tmpDir}

puts "PASS: hltdiff merge choice matrix regression"
log_msg "PASS: all combos"
after 50 {exit 0}
vwait forever

