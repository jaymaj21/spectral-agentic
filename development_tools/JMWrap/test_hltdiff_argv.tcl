# Actual HLT diff process boundary and rediff routing; real disposable
# operands and local executables only. No user PC, network or live GUI.
set here [file dirname [file normalize [info script]]]
source [file join [file dirname [info script]] spectral_hlt_reference_review.tcl]
set app [file join $here hltdiff.tcl]
if {[llength $argv]} {set app [lindex $argv 0]}
set f [open $app r];fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "incomplete actual $name"
}
foreach name {hlt:validateArgv hlt:ownedCapture hlt:readCapture hlt:releaseCapture
    hlt:run-command-argv hlt:diffArgv hlt:diffLineCount hlt:normalDiffHeaders
    hlt:runNormalDiff hlt:recordAncestorHeaders hlt:metadataChanged hlt:metadataPending rediff do-diff merge-write-file save-panel} {loadActual $name}
set checks 0
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc putBytes {file b} {set f [open $file wb];puts -nonewline $f $b;close $f}
proc getBytes {file} {set f [open $file rb];set b [read $f];close $f;return $b}
proc show-info args {set ::info $args}
proc debug-info args {}
proc do-error args {set ::lastError $args}
set dir [file normalize [file join [pwd] "hlt-argv-[pid]-[clock clicks]"]]
file mkdir $dir
set opts(tmpdir) $dir
set opts(diffcmd) [list diff]
set opts(ignoreblanks) 0
set opts(ignoreblanksopt) [list -b]
try {
    # Legal metacharacters on Windows and Unix; no Tcl scripts executed.
    set left [file join $dir {left}];append left "[format %c 125] \[literal\] ; dollar\$ file.txt"
    set right [file join $dir {right with spaces.txt}]
    putBytes $left "alpha\n"
    putBytes $right "beta\n"
    check {[hlt:diffArgv $left $right] eq [list diff [file normalize $left] [file normalize $right]]} {literal argv with unmatched brace, brackets, semicolon, dollar, spaces}
    # Real GNU or compatible normal diff in user/cloud PATH.
    set nativeDiff [auto_execok diff]
    if {$nativeDiff ne ""} {
    check {[hlt:runNormalDiff $left $right] eq [list 1 [list 1c1]]} {actual real diff accepts previously failing legal literal filename}
    check {[hlt:runNormalDiff $left $left] eq [list 0 {}]} {real identical status 0 and no hunks}
    putBytes $left "alpha\r\nsecond"
    putBytes $right "alpha\r\nthird"
    check {[hlt:runNormalDiff $left $right] eq [list 1 [list 2c2]]} {real CRLF and missing final LF normal diff}
    putBytes $left ""
    putBytes $right "x\ny"
    check {[hlt:runNormalDiff $left $right] eq [list 1 [list 0a1,2]] && [hlt:runNormalDiff $right $left] eq [list 1 [list 1,2d0]]} {real add/delete with zero coordinate and final unterminated line}
    putBytes $left "a b\n";putBytes $right "a    b\n"
    set opts(ignoreblanks) 1
    check {[hlt:runNormalDiff $left $right] eq [list 0 {}] && [lindex [hlt:diffArgv $left $right] 1] eq "-b"} {trusted ignore-whitespace option append as literal argv}
    set opts(ignoreblanks) 0
    } else {
        puts "SKIPPED real diff executable tests: diff unavailable in PATH; literal child and parser tests continue."
    }
    # Explicit child fixture verifies exact args, stdout/stderr binary bytes
    # and exit status, including empty argument, punctuation and no LF.
    set child [file join $dir {literal child script.tcl}]
    putBytes $child [encoding convertto utf-8 {
        fconfigure stdout -encoding binary -translation binary
        fconfigure stderr -encoding binary -translation binary
        puts -nonewline stdout [encoding convertto utf-8 [lrange $argv 1 end]]
        puts -nonewline stderr [binary format H* 00ff4142]
        exit [lindex $argv 0]
    }]
    set exe [info nameofexecutable]
    set literal [list "argument with space" {literal [error MUST_NOT_EXECUTE]; $name} "" "brace\} text"]
    foreach status {0 1 2 7} {
        lassign [hlt:run-command-argv [list $exe $child $status {*}$literal]] stdout stderr actual
        check {$actual==$status && $stdout eq [encoding convertto utf-8 $literal] && $stderr eq [binary format H* 00ff4142]} {actual process binary capture status and exact argv}
    }
    # Tcl Windows may ignore a tempfile template directory; actual
    # local child capture must use explicit exclusive paths instead.
    set ::wrongCaptureDir [file join $dir other-temp];file mkdir $::wrongCaptureDir
    set ::captureTempCalls 0
    rename file ::realCaptureFile
    proc file {sub args} {
        if {$sub eq "tempfile"} {
            incr ::captureTempCalls;upvar 1 [lindex $args 0] returned
            set ch [::realCaptureFile tempfile name [::realCaptureFile join $::wrongCaptureDir .wrong-XXXXXX]]
            set returned $name;return $ch
        }
        tailcall ::realCaptureFile $sub {*}$args
    }
    try {
        lassign [hlt:run-command-argv [list $exe $child 0 {*}$literal]] stdout stderr status
        check {$status==0 && $stdout eq [encoding convertto utf-8 $literal] && $stderr eq [binary format H* 00ff4142]} {real comparison capture with platform tempfile fallback simulated}
        check {$::captureTempCalls==0 && ![llength [glob -nocomplain -directory $::wrongCaptureDir .wrong-*]]} {never used tempfile hint or foreign directory}
    } finally {rename file {};rename ::realCaptureFile file}
    check {![llength [glob -nocomplain -directory $dir spectral-diff-*]]} {all owned comparison capture files cleaned up}
    lassign [hlt:run-command-argv [list [file join $dir not-an-executable]]] stdout stderr status
    check {$status==-1 && $stderr ne ""} {missing executable reports failure}
    check {[catch {hlt:run-command-argv [list $exe $child 0 {*}$literal] 1 100}]} {bounded stdout capture refusal}
    check {[catch {hlt:run-command-argv [list $exe $child 0 {*}$literal] 99999 2}]} {bounded stderr capture refusal}
    foreach bad [list | |& ">" ">>name" "<file" "2>@1" ">&" "&" "|child" "<<value"] {
        check {[catch {hlt:run-command-argv [list $exe $child 0 $bad]}]} {Tcl exec metachar argument refused}
    }
    set opts(diffcmd) [list $exe $child "literal option with spaces"]
    set opts(ignoreblanks) 1
    set opts(ignoreblanksopt) [list "ordinary option; literal"]
    check {[hlt:diffArgv $left $right] eq [list $exe $child "literal option with spaces" "ordinary option; literal" [file normalize $left] [file normalize $right]]} {configurable executable/path/argument lists preserve boundaries}
    set opts(ignoreblanksopt) [list "|&"]
    check {[catch {hlt:diffArgv $left $right}]} {unsafe ignore-blank operator refused}
    set opts(ignoreblanks) 0;set opts(ignoreblanksopt) [list -b];set opts(diffcmd) [list diff]
    # Strict actual protocol parser: normal format, order, operands and
    # complete body. Never accept a failed child as a hunk review.
    check {[hlt:normalDiffHeaders "1c1\r\n< a\r\n---\r\n> b\r\n" 1 1 1] eq {1c1}} {normal Windows protocol CRLF accepted}
    foreach item [list [list "Binary files differ\n" 1 1 1] [list "@@ -1 +1 @@\n" 1 1 1]         [list "1c1\n< a\n---\n" 1 1 1] [list "4c1\n< x\n---\n> y\n" 1 2 2]         [list "1c1\n< a\n> b\n" 1 1 1] [list "1,2c1\n< a\n---\n> b\n" 1 2 1]         [list "2c2\n< z\n---\n> y\n1c1\n< a\n---\n> b\n" 1 2 2] [list "1c1\n" 2 1 1]         [list "untrusted" 0 1 1] [list "" 1 1 1] [list "0c1\n< a\n---\n> b\n" 1 1 1]] {
        check {[catch {hlt:normalDiffHeaders {*}$item}]} {malformed/non-normal/failed hunk response refused}
    }
    # Actual production rediff sends all three comparisons to same
    # literal runner, and never seals a failed ancestor comparison.
    if {$nativeDiff eq ""} {
        set comparator [file join $dir comparator.tcl]
        putBytes $comparator [encoding convertto utf-8 {
            lassign $argv a b
            set fa [open $a r];set aa [read $fa];close $fa
            set fb [open $b r];set bb [read $fb];close $fb
            if {$aa eq $bb} {exit 0}
            puts "1c1"
            puts "< [string trimright $aa \n]"
            puts "---"
            puts "> [string trimright $bb \n]"
            exit 1
        }]
        set opts(diffcmd) [list $exe $comparator]
    }
    set ancestor [file join $dir {base [literal].txt}]
    putBytes $left "left\n";putBytes $right "right\n";putBytes $ancestor "base\n"
    set finfo(pth,1) $left;set finfo(pth,2) $right
    set g(ancfile) $ancestor;set g(ancfileset) 1
    foreach role {LeftText RightText LeftInfo RightInfo LeftCB RightCB} {set w($role) .$role}
    foreach widget [array names w] {interp alias {} $w($widget) {} fixtureWidget}
    proc fixtureWidget args {}
    proc merge-is-hlt-mode {} {return $::hltmode}
    set hltmode 1;set sealed 0;set compared {}
    proc buttons args {}
    proc hlt:beginReview {} {set ::g(hltReviewReady) 0}
    proc hlt:sealReview {} {incr ::sealed;set ::g(hltReviewReady) 1}
    proc hlt:prepare_side_for_diff {widget path} {return [list $path 0 ""]}
    proc hlt:is_file args {return 0}
    proc hlt:reviewTempInput {path {logical 0}} {return $path}
    proc draw-line-numbers {} {}
    proc mark-diffs {} {return 0}
    proc move args {}
    proc schedule-sync-line-heights {} {}
    proc after args {}
    rename hlt:run-command-argv hlt:run-command-argvReal
    proc hlt:run-command-argv {args} {
        lappend ::compared [lindex $args 0]
        if {[info exists ::failCall] && [llength $::compared]==$::failCall} {return [list "" "fake comparison failure" 2]}
        return [hlt:run-command-argvReal {*}$args]
    }
    set g(diff3l999) 1
    check {[rediff] && $sealed==1 && $g(hltReviewReady) && $g(diffReviewReady) && [llength $compared]==3 &&
        [lrange [lindex $compared 0] end-1 end] eq [list $left $right] &&
        [lrange [lindex $compared 1] end-1 end] eq [list $left $ancestor] &&
        [lrange [lindex $compared 2] end-1 end] eq [list $right $ancestor] &&
        $g(diff3l1) && $g(diff3r1) && ![info exists g(diff3l999)]} {actual rediff two/three-way argv routing and stale ancestor flag cleared}
    foreach failCall {1 2 3} {
        set compared {}
        check {[catch {rediff}] && !$g(hltReviewReady) && !$g(diffReviewReady) && $sealed==1 && $g(returnValue)==2} {actual rediff fails closed for any child failure}
    }
    unset failCall
    set compared {}
    rename hlt:prepare_side_for_diff hlt:prepare_side_for_diffClean
    proc hlt:prepare_side_for_diff {widget path} {return [list $path 0 "unverified source rendering"]}
    check {[rediff] && !$g(hltReviewReady) && !$g(diffReviewReady) && $sealed==1 && [llength $g(hltReviewWarnings)]==2} {valid diff stdout over unverified raw rendering does not seal review}
    rename hlt:prepare_side_for_diff {};rename hlt:prepare_side_for_diffClean hlt:prepare_side_for_diff
    rename hlt:run-command-argv {}
    rename hlt:run-command-argvReal hlt:run-command-argv
    # Actual dispatcher prevents read/mark/merge work after error and
    # plain writes cannot be authorized by a failed comparison.
    set hltmode 0;set compared {};set sealedBefore $sealed
    check {[rediff] && $sealed==$sealedBefore+1 && $g(hltReviewReady) && $g(diffReviewReady)} {actual plain successful rediff now seals exact review}
    # Document-only change uses no artificial material hunks but
    # actual dispatcher returns differences and opens Merge Preview.
    set g(ancfileset) 0
    putBytes $right "left\n"
    set g(hltDocumentMetadata) [dict create different 1 conflict 0]
    set g(hltMetadataExplicit) 0
    rename after afterOriginal
    proc after {kind script} {set ::idleStatus $script}
    check {[rediff] && $g(count)==0 && $g(returnValue)==1 && [string first "metadata differs" $::idleStatus]>=0} {actual metadata-only change status and diff exit code, no synthetic hunk}
    rename after {};rename afterOriginal after
    set g(mapheight) 0;set opts(showmap) 0
    set g(mergefileset) 0;set merged 0;set opened 0
    proc wipe-window {} {}
    proc update args {}
    proc merge-read-file {} {incr ::merged}
    proc merge-add-marks {} {incr ::merged}
    proc do-show-merge args {incr ::opened}
    check {[do-diff 1] && $opened==1 && $merged==2 && $g(returnValue)==1} {actual dispatcher opens document metadata-only merge preview}
    unset g(hltDocumentMetadata)
    set merged 0
    rename rediff rediffReal
    proc rediff {} {set ::g(diffReviewReady) 0;error "simulated bad diff"}
    check {![do-diff 1] && !$g(diffReviewReady) && !$g(hltReviewReady) && $merged==0 && [string first "No review" [join $::lastError]]>=0} {actual dispatcher refuses failed comparison before merge creation}
    set g(mergefile) [file join $dir target.txt];putBytes $g(mergefile) sentinel
    set finfo(tmp,1) 0
    check {![merge-write-file] && ![save-panel left] && [getBytes $g(mergefile)] eq "sentinel" && [getBytes $left] eq "left\n"} {failed plain comparison cannot write merge or side}
    rename rediff {};rename rediffReal rediff
    check {![llength [glob -nocomplain -directory $dir spectral-diff-*]]} {all owned process captures cleaned including failures}
} finally {file delete -force $dir}
puts "HLT diff literal argv: $checks assertions (actual normal diff, local subprocesses, actual headless rediff dispatcher)."
