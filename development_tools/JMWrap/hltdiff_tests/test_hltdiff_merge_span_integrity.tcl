#!/usr/bin/env wish

# Regression tests for merge-related HLT span validation/healing.
# Run:
#   wish test_hltdiff_merge_span_integrity.tcl

set ::hltdiff_skip_main 1
source [file join [file dirname [info script]] .. hltdiff.tcl]

proc assert_true {cond msg} {
    if {!$cond} {
        puts stderr "FAIL: $msg"
        exit 1
    }
}

proc assert_contains {hay needle msg} {
    if {[string first $needle $hay] < 0} {
        puts stderr "FAIL: $msg"
        puts stderr "  expected substring: $needle"
        puts stderr "  got: $hay"
        exit 1
    }
}

# 1) malformed list input should not crash validator
set malformed "S a T {broken\n"
lassign [hlt:validate_span_structure $malformed] ok msg
assert_true [expr {!$ok}] "malformed stream should be invalid"
assert_contains $msg "parse error" "validator should report parse error for malformed list"

# 2) healing should repair crossing spans
set crossing [list S a S b T X /S a]
lassign [hlt:heal_span_structure $crossing] healed fixes
lassign [hlt:validate_span_structure $healed] ok2 msg2
assert_true $ok2 "healed crossing spans should validate"
assert_true [expr {[llength $fixes] > 0}] "healing should report at least one fix"

# 3) merge-write-file should not throw on malformed merged text
wm withdraw .
set w(mergeText) .merge_test_text
text $w(mergeText)
$w(mergeText) insert 1.0 $malformed

set g(mergefile) [file join [pwd] "tmp_hltdiff_merge_invalid.hlt"]
set finfo(pth,1) "left.hlt"
set finfo(pth,2) "right.hlt"

if {[info commands do-error__orig] ne ""} {
    rename do-error__orig {}
}
rename do-error do-error__orig
proc do-error {m} {
    set ::captured_do_error $m
}
set ::captured_do_error ""

set rc [catch {merge-write-file} emsg]
assert_true [expr {$rc == 0}] "merge-write-file should handle invalid stream gracefully"
assert_true [expr {$::captured_do_error ne ""}] "merge-write-file should surface a do-error message"
assert_contains $::captured_do_error "invalid HLT span structure" "expected span-structure error message"

# restore original do-error
rename do-error {}
rename do-error__orig do-error

catch {file delete -force $g(mergefile)}
catch {destroy $w(mergeText)}

puts "PASS: hltdiff merge span integrity regression"
after 50 {exit 0}
vwait forever
