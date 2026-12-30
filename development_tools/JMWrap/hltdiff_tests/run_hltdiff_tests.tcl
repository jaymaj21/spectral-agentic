#!/usr/bin/env tclsh

# hltdiff-focused test runner.
# Run:
#   wish run_hltdiff_tests.tcl

set base [file dirname [info script]]
set tests [list \
    test_hltdiff_alignment.tcl \
    test_hltdiff_merge_span_integrity.tcl \
    test_hltdiff_merge_choice_matrix.tcl \
    test_hltdiff_render_note_button.tcl \
    test_hltdiff_token_passthrough.tcl \
    test_hltdiff_embedded_token_passthrough.tcl \
    test_hltdiff_semantic_view_native.tcl \
    test_hltdiff_plain_guard_native.tcl \
    test_hltdiff_document_metadata_native.tcl \
    test_hltdiff_merge_dock_native.tcl \
    test_hltdiff_current_outline_native.tcl \
    test_hltdiff_find_native.tcl \
    test_hltdiff_passive_reference_native.tcl \
]

set wishExe ""
foreach exeName {wish wish86 wish8.6} {
    set p [auto_execok $exeName]
    if {$p ne ""} {
        set wishExe $p
        break
    }
}
if {$wishExe eq ""} {
    puts stderr "ERROR: could not locate wish in PATH"
    exit 2
}
set pass 0
set fail 0

proc line {} {
    puts [string repeat "=" 72]
}

line
puts "hltdiff test runner"
puts "wish executable: $wishExe"
puts "base dir: $base"
line

foreach t $tests {
    set path [file join $base $t]
    puts "RUN  $t"

    set rc [catch {exec $wishExe $path 2>@1} out opts]
    if {$rc == 0} {
        incr pass
        puts "PASS $t"
        if {[string trim $out] ne ""} {
            puts [string trim $out]
        }
    } else {
        incr fail
        puts "FAIL $t"
        if {[dict exists $opts -errorcode]} {
            puts "errorcode: [dict get $opts -errorcode]"
        }
        if {[string trim $out] ne ""} {
            puts "output:"
            puts [string trim $out]
        }
        if {[dict exists $opts -errorinfo]} {
            puts "errorinfo:"
            puts [dict get $opts -errorinfo]
        }
    }
    line
}

puts "Summary: pass=$pass fail=$fail total=[llength $tests]"
if {$fail > 0} {
    exit 1
}
exit 0

