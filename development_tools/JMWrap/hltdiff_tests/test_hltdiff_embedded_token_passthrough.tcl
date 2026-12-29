#!/usr/bin/env wish

# Ensure merge output preserves embedded token subtype/extension payloads.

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

set leftPath [file join $tmpDir "embedded_left.hlt"]
set rightPath [file join $tmpDir "embedded_right.hlt"]
set mergeOut [file join $tmpDir "embedded_merge_out.hlt"]

set leftEmData [binary encode base64 "left-media"]
set leftEfData [binary encode base64 "left-extra"]
set rightEmData [binary encode base64 "right-media"]
set rightEfData [binary encode base64 "right-extra"]

# Keep as one logical stream line; rendered lines come from T payload.
set leftContent [list \
    EM [list M mp3 $leftEmData] \
    EF [list X dat $leftEfData] \
    T "\nBody left\nTail\n"]
set rightContent [list \
    EM [list M wav $rightEmData] \
    EF [list X bin $rightEfData] \
    T "\nBody right\nTail\n"]

write_text_file $leftPath $leftContent
write_text_file $rightPath $rightContent

set w(LeftText) .left_embedded_test
set w(RightText) .right_embedded_test
set w(mergeText) .merge_embedded_test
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

# One hunk spanning embedded tokens + first body line.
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

# Right-side embedded token extension/encoding must survive as-is.
assert_true [expr {[string first "EM {M wav $rightEmData}" $merged] >= 0}] \
    "right EM token extension/data was not preserved"
assert_true [expr {[string first "EF {X bin $rightEfData}" $merged] >= 0}] \
    "right EF token extension/data was not preserved"
assert_true [expr {[string first "EM {M mp3 $leftEmData}" $merged] < 0}] \
    "left EM token unexpectedly remained after choosing right hunk"
assert_true [expr {[string first "EF {X dat $leftEfData}" $merged] < 0}] \
    "left EF token unexpectedly remained after choosing right hunk"

catch {destroy $w(mergeText)}
catch {destroy $w(LeftText)}
catch {destroy $w(RightText)}
catch {file delete -force $leftPath}
catch {file delete -force $rightPath}
catch {file delete -force $mergeOut}
catch {file delete -force $tmpDir}

puts "PASS: hltdiff embedded token passthrough merge regression"
after 50 {exit 0}
vwait forever
