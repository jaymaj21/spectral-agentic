#!/usr/bin/env wish

# Ensure merge output preserves richer HLT token payloads (e.g. C/V/G metadata).

set ::hltdiff_skip_main 1
set base [file dirname [info script]]
source [file join $base .. hltdiff.tcl]

proc assert_true {cond msg} {
    if {!$cond} {
        puts stderr "FAIL: $msg"
        exit 1
    }
}

proc write_text_file {path text} {
    set h [open $path w]
    fconfigure $h -encoding utf-8 -translation binary
    puts -nonewline $h $text
    close $h
}

wm withdraw .

set tmpDir [file join $base tmp_hltdiff_tests]
file mkdir $tmpDir

set leftPath [file join $tmpDir "token_left.hlt"]
set rightPath [file join $tmpDir "token_right.hlt"]
set mergeOut [file join $tmpDir "token_merge_out.hlt"]

# Keep streams single-line to exercise rendered-line based chunk slicing.
set leftContent [list \
    E "tagC -foreground {#2244aa}" \
    S tagC \
    C [list leftName leftChecksum left_note.txt] \
    /S tagC \
    T "\nBody left\nTail\n"]
set rightContent [list \
    E "tagC -foreground {#aa4422}" \
    S tagC \
    C [list rightName rightChecksum right_note.txt] \
    /S tagC \
    T "\nBody right\nTail\n"]

write_text_file $leftPath $leftContent
write_text_file $rightPath $rightContent

set w(LeftText) .left_token_test
set w(RightText) .right_token_test
set w(mergeText) .merge_token_test
catch {destroy $w(LeftText)}
catch {destroy $w(RightText)}
catch {destroy $w(mergeText)}
text $w(LeftText)
text $w(RightText)
text $w(mergeText)

hlt:restore $w(LeftText) $leftContent loadingFromFile $leftPath
hlt:restore $w(RightText) $rightContent loadingFromFile $rightPath

set finfo(pth,1) $leftPath
set finfo(pth,2) $rightPath
set g(mergefile) $mergeOut
set g(showmerge) 0
set g(count) 1
set g(pos) 1
set g(merge1) 2
set opts(autocenter) 0

# One hunk spanning the token + body lines, where right side should be picked.
set g(pdiff,1) [list d1 1 2 1 2 c]
set g(scrdiff,1) $g(pdiff,1)

hlt:beginReview
hlt:sealReview
hlt:bindMergeTarget $g(mergefile)
merge-add-marks
do-merge-choice 2

set rc [catch {merge-write-file} emsg]
assert_true [expr {$rc == 0}] "merge-write-file failed: $emsg"

set merged [hlt:read_utf8_file $mergeOut]
lassign [hlt:validate_span_structure $merged] ok msg
assert_true $ok "merged stream invalid: $msg"

# Metadata from right C token should survive; old left metadata must not.
assert_true [expr {[string first "C {rightName rightChecksum right_note.txt}" $merged] >= 0}] \
    "right C token metadata/file was not preserved"
assert_true [expr {[string first "C {leftName leftChecksum left_note.txt}" $merged] < 0}] \
    "left C token unexpectedly remained after choosing right hunk"

catch {destroy $w(mergeText)}
catch {destroy $w(LeftText)}
catch {destroy $w(RightText)}
catch {file delete -force $leftPath}
catch {file delete -force $rightPath}
catch {file delete -force $mergeOut}
catch {file delete -force $tmpDir}

puts "PASS: hltdiff token passthrough merge regression"
after 50 {exit 0}
vwait forever
