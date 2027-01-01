# Actual plain comparison, alignment, merge and save procedures.
# A headless Text model separates tagged visual padding from actual
# logical characters; real local files and normal diff when available.
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
source [file join [file dirname [info script]] spectral_hlt_reference_review.tcl]
set f [open [file join $here hltdiff.tcl] r];fconfigure $f -encoding utf-8;set code [read $f];close $f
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
foreach name {tmpfile hlt:validateArgv hlt:ownedCapture hlt:readCapture hlt:releaseCapture hlt:run-command-argv
    hlt:diffArgv hlt:diffLineCount hlt:normalDiffHeaders hlt:runNormalDiff hlt:recordAncestorHeaders hlt:revisionContext hlt:historicalPathTokens hlt:historicalReviewBlocked hlt:is_file
    merge-is-hlt-mode hlt:reviewPaths hlt:documentMetadata hlt:captureMetadata hlt:metadataReviewPlan hlt:metadataChanged hlt:metadataPending hlt:metadataStatus hlt:verifyMetadataEvidence hlt:metadataRequireResolution hlt:chosenMetadata hlt:attachMetadata hlt:stylePriorities hlt:effectiveActiveStyle hlt:mergeStyledMaterial hlt:wholeMaterial merge-select-document-metadata hlt:beginReview hlt:verifyReviewInputs hlt:reviewSnapshot hlt:readReviewInput
    hlt:reviewTempInput hlt:materializeReviewBytes hlt:verifyEffectiveInputs hlt:paddingCount hlt:paddingRanges hlt:plainSideProjection hlt:sealReview hlt:bindMergeTarget
    hlt:verifySideDrafts hlt:capturedReferenceDeps hlt:verifyMergePrecommit hlt:sideData hlt:verifySidePrecommit hlt:commitSide save-panel
    merge-raw-reset-history merge-confirm-raw-replace merge-confirm-abandon merge-confirm-exit merge-write-file merge-read-file merge-add-marks
    merge-select-version popup-merge plain:records plain:chunk plain:appendChunk plain:buildMerge plain:refreshMerge
    plain:commitMerge diff-size merge-text-linecount hlt:resetRenderedStyles hlt:materialTokens hlt:renderedSerialization hlt:nativeStyleSpec hlt:reconcileRenderedMetadata hlt:prepare_side_for_diff rediff extract add-lines mark-diffs} {
    loadActual $name
}
set checks 0
proc check {condition label} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"}
    incr ::checks
}
proc putBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
proc putText {path text} {putBytes $path [encoding convertto utf-8 $text]}
proc getBytes {path} {set f [open $path rb];set b [read $f];close $f;return $b}
proc getText {path} {encoding convertfrom utf-8 [getBytes $path]}
proc show-info args {set ::lastInfo $args}
proc do-error args {set ::lastError $args}
proc debug-info args {}
proc hltdiff_tag {name} {return hltdiff_$name}
proc hltdiff_is_internal_tag {tag} {expr {[string first hltdiff_ $tag]==0}}
proc buttons args {}
proc draw-line-numbers args {}
proc remark-diffs args {}
proc move args {}
proc after args {}
proc update args {}
proc schedule-sync-line-heights args {}
proc merge-rendered-refresh args {return 1}
proc destroy args {}
proc merge-create-window args {}
proc tk_messageBox args {incr ::confirmations;return $::answer}
proc tk_getSaveFile args {return $::chosenPath}
set answer no;set confirmations 0;set chosenPath ""
array set w {LeftText .left RightText .right mergeText .mergeText LeftInfo .li RightInfo .ri LeftCB .lc RightCB .rc combo .combo}
proc winfo {op widget} {expr {$op eq "exists" && $widget in {.left .right .mergeText .li .ri .lc .rc .combo}}}
# Text model: content excludes Tk's implicit terminal LF. Indices
# clamp to actual source extent, matching inserted source vs sentinel.
proc resetWidget {widget {text ""}} {
    set ::data($widget) $text
    set ::tags($widget) [lrepeat [string length $text] 0]
    set ::marks($widget) {}
}
proc offset {widget index} {
    set text $::data($widget);set n [string length $text]
    if {$index in {end end-1c}} {return $n}
    if {[dict exists $::marks($widget) $index]} {return [dict get $::marks($widget) $index]}
    if {[regexp {^1\.0 \+ ([0-9]+) chars$} $index -> off]} {return [expr {min($off,$n)}]}
    if {![regexp {^([0-9]+)\.([0-9]+)$} $index -> line col]} {error "unsupported model index $index"}
    set pos 0
    for {set i 1} {$i<$line} {incr i} {
        set next [string first "\n" $text $pos]
        if {$next<0} {return $n}
        set pos [expr {$next+1}]
    }
    set next [string first "\n" $text $pos]
    if {$next<0} {set next $n}
    return [expr {min($pos+$col,$next)}]
}
proc canonical {widget off} {
    set pre [string range $::data($widget) 0 [expr {$off-1}]]
    return "[expr {[regexp -all {\n} $pre]+1}].[expr {[string length $pre]-[string last "\n" $pre]-1}]"
}
proc widget {name op args} {
    switch -- $op {
        get {
            lassign $args a b
            return [string range $::data($name) [offset $name $a] [expr {[offset $name $b]-1}]]
        }
        compare {
            lassign $args a cmp b
            set x [offset $name $a];set y [offset $name $b]
            switch -- $cmp {< {return [expr {$x<$y}]} > {return [expr {$x>$y}]} default {error "comparison $cmp"}}
        }
        insert {
            lassign $args index text tags
            set at [offset $name $index]
            set old $::data($name)
            set ::data($name) "[string range $old 0 [expr {$at-1}]]$text[string range $old $at end]"
            set flag [expr {"hltdiff_padding" in $tags}]
            if {$flag} {incr ::paddingInsertCalls}
            set ::tags($name) [concat [lrange $::tags($name) 0 [expr {$at-1}]] [lrepeat [string length $text] $flag] [lrange $::tags($name) $at end]]
        }
        delete {
            lassign $args a b;set x [offset $name $a];set y [offset $name $b]
            set ::data($name) "[string range $::data($name) 0 [expr {$x-1}]][string range $::data($name) $y end]"
            set ::tags($name) [concat [lrange $::tags($name) 0 [expr {$x-1}]] [lrange $::tags($name) $y end]]
        }
        cget {return [expr {[lindex $args 0] eq "-background" ? "white" : "Courier 10"}]}
        tag {
            if {[lindex $args 0] eq "names"} {return [expr {1 in $::tags($name) ? "hltdiff_padding" : ""}]}
            if {[lindex $args 0] eq "delete"} {return}
            if {[lindex $args 0] eq "ranges"} {
                set runs {};set first -1;set bits $::tags($name)
                for {set i 0} {$i<=[llength $bits]} {incr i} {
                    if {$i<[llength $bits] && [lindex $bits $i]} {
                        if {$first<0} {set first $i}
                    } elseif {$first>=0} {
                        lappend runs [canonical $name $first] [canonical $name $i]
                        set first -1
                    }
                }
                return $runs
            }
            if {[lindex $args 0] eq "add"} {return}
            error "unsupported tag operation $args"
        }
        mark {
            lassign $args sub mark index
            if {$sub eq "set"} {dict set ::marks($name) $mark [offset $name $index]}
            return
        }
        configure - list {return}
        default {error "unsupported model widget operation $name $op $args"}
    }
}
foreach name [array names w] {interp alias {} $w($name) {} widget $w($name);resetWidget $w($name)}
proc resetSides {} {
    foreach n {LeftText RightText LeftInfo RightInfo LeftCB RightCB combo} {resetWidget $::w($n)}
    set ::g(delta,1) 0;set ::g(delta,2) 0;set ::paddingInsertCalls 0
}
proc captureReview {left right {headers {}}} {
    putText $::finfo(pth,1) $left
    putText $::finfo(pth,2) $right
    resetSides
    hlt:beginReview
    set ::g(diff) $headers;set ::g(pos) 0;set ::g(count) 0
    foreach {i label} [list 1 LeftText 2 RightText] {
        hlt:prepare_side_for_diff $::w($label) $::finfo(pth,$i)
    }
    mark-diffs
    if {$::g(count)} {set ::g(pos) 1}
    hlt:sealReview
    resetWidget $::w(mergeText)
    merge-read-file
    if {![merge-add-marks]} {error "actual preview failed: $::lastError"}
}
set dir [file normalize [file join [pwd] "plain-guard-[pid]-[clock clicks]"]]
file mkdir $dir
set opts(tmpdir) $dir;set uniq 0;set g(tempfiles) {}
set opts(showinline1) 0;set opts(showinline2) 0
set opts(ignoreblanks) 0;set opts(ignoreblanksopt) [list -b]
set opts(diffcmd) [list diff];set opts(filetypes) {}
set finfo(pth,1) [file join $dir left.txt];set finfo(pth,2) [file join $dir right.txt]
set finfo(tmp,1) 0;set finfo(tmp,2) 0
set g(ancfileset) 0;set g(mergefileset) 0
set dest [file join $dir result.txt];set g(mergefile) $dest
try {
    # Physical records and explicit boundary separators.
    foreach raw [list "" "\n" "\r" "\r\n" "a\r\nb\rc\n" "last" "\ufeffa\n\nlast" "a\r\r\nb\r"] {
        check {[join [plain:records $raw] ""] eq $raw} {exact physical records}
    }
    check {[plain:records "a\r\n\rb\nlast"] eq [list "a\r\n" "\r" "b\n" last]} {CRLF/LF/CR and unterminated lines distinct}
    set raw "";set len 0;plain:appendChunk raw len "a\r";plain:appendChunk raw len "\n"
    check {$raw eq "a\r\n\n" && $len==3} {adjacent separate CR and LF records do not collapse}
    set raw "";set len 0;plain:appendChunk raw len last;plain:appendChunk raw len next
    check {$raw eq "last\nnext" && $len==9} {compound choice separates unterminated records, no trailing LF}

    # Actual alignment insertion from 1a2 and raw side projection,
    # includes Unicode, BOM, actual blank line and absent final LF.
    set l "\ufeff\u03b8\r\nlast";set r "\ufeff\u03b8\r\nadded\nlast"
    captureReview $l $r {1a2}
    check {$g(hltReviewReady) && [hlt:paddingCount .left]==1 && [hlt:plainSideProjection .left] eq "\ufeff\u03b8\nlast"} {actual add-lines tag and exact projection}
    check {$data(.left) ne [hlt:plainSideProjection .left] && [dict exists $g(hltReviewSideRendered) left]} {visual padding excluded from side baseline}
    set pre [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 9999]
    check {[save-panel left] && [getText $finfo(pth,1)] eq $l && [::spectral_tk_source_guard::same $pre [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 9999]]} {no-op save exact BOM CRLF no LF with padding}
    check {$data(.mergeText) eq "\ufeff\u03b8\nlast" && [dict get $g(mergePlainAutomatic) raw] eq $l} {no synthetic newline or padding in automatic merge}
    check {[merge-select-version 1 1 2] && [dict get $g(mergePlainAutomatic) raw] eq $r && $data(.mergeText) eq "\ufeff\u03b8\nadded\nlast"} {select right insertion uses original physical record}
    check {[hlt:bindMergeTarget $dest] eq $dest && [merge-write-file] && [getText $dest] eq $r} {actual plain merge saves exact physical mixed EOL and no LF}
    set pre [::spectral_tk_source_guard::rawSnapshot $dest 0 9999]
    check {[merge-write-file] && [::spectral_tk_source_guard::same $pre [::spectral_tk_source_guard::rawSnapshot $dest 0 9999]]} {unchanged output no-op identity exact}
    set answer no;.mergeText insert 1.0 "manual "
    check {![merge-select-version 1 2 1] && $g(merge1)==2 && [string match "manual *" $data(.mergeText)]} {manual raw draft preserved when choice replacement denied}
    check {![merge-confirm-exit]} {plain unsaved draft prompts at exit}
    check {[merge-write-file] && [getText $dest] eq "manual $r" && [merge-confirm-exit]} {explicit manual logical edit retains automatic physical EOL and no LF}
    putText $dest "new external target"
    check {![merge-write-file] && [getText $dest] eq "new external target"} {actual stale plain target not overwritten}
    check {[catch {hlt:bindMergeTarget $dest}] && [catch {hlt:bindMergeTarget $finfo(pth,1)}] && [catch {hlt:bindMergeTarget [file join $dir forbidden.hlt]}]} {stale/alias/HLT outputs refused}
    if {![catch {file link -hard [file join $dir hard.txt] $finfo(pth,1)}]} {
        check {[catch {hlt:bindMergeTarget [file join $dir hard.txt]}]} {hardlink input alias refused}
    }
    set chosenPath [file join $dir chosen.txt]
    check {[popup-merge] && [getText $chosenPath] eq "manual $r"} {actual Save chooser binds distinct output}
    set chosenPath "";check {![popup-merge]} {cancelled chooser not reported as save}
    # External edit to opposite side, and edited tagged padding.
    putText $finfo(pth,2) outside
    check {![save-panel left] && [getText $finfo(pth,1)] eq $l && ![merge-write-file]} {stale opposite input blocks both saves}
    captureReview $l $r {1a2}
    .left insert 2.0 X hltdiff_padding
    check {![save-panel left] && [getText $finfo(pth,1)] eq $l} {non-LF edit inside alignment refused}
    captureReview $l $r {1a2}
    .left delete 2.0 3.0
    check {![save-panel left] && [getText $finfo(pth,1)] eq $l} {deleted alignment placeholder refuses}
    captureReview $l $r {1a2}
    .left insert 1.1 "new "
    check {[save-panel left] && [getText $finfo(pth,1)] eq "\ufeffnew \u03b8\r\nlast" && !$g(hltReviewReady) && !$g(diffReviewReady)} {real plain side edit across padded baseline exact and review invalidated}
    check {![merge-write-file]} {stale comparison after side save cannot write merge}
    captureReview $l $r {1a2}
    putText $finfo(pth,1) "newer outside\r\nlast"
    check {![save-panel left] && [getText $finfo(pth,1)] eq "newer outside\r\nlast"} {actual stale source not overwritten}
    # A large contiguous insert uses bounded padding batches while
    # retaining the actual merge and original physical source exactly.
    set wideL "first\r\nlast";set wideR "first\r\n[string repeat "added\n" 1200]last"
    captureReview $wideL $wideR {1a2,1201}
    check {$paddingInsertCalls==3 && [hlt:paddingCount .left]==1200 &&
        [hlt:plainSideProjection .left] eq "first\nlast" && $g(delta,1)==1200} {1200 visual placeholders use just three bounded actual insert calls}
    check {[save-panel left] && [getText $finfo(pth,1)] eq $wideL && [dict get $g(mergePlainAutomatic) raw] eq $wideL} {large padding never enters raw source or automatic merge}
    check {[merge-select-version 1 1 2] && [dict get $g(mergePlainAutomatic) raw] eq $wideR} {large aligned right choice retains all physical records}
    # Fixed preselected target is captured before preview.
    set g(mergefileset) 1;set g(mergefile) $dest;putText $dest before
    captureReview "old" "new" {1c1}
    putText $dest after
    check {![merge-write-file] && [getText $dest] eq "after"} {fixed target external replacement refused}
    set g(mergefileset) 0
    check {[merge-select-version 1 1 12] && $data(.mergeText) eq "old\nnew" && [dict get $g(mergePlainAutomatic) raw] eq "old\nnew"} {both order no synthetic space or trailing LF}
    check {[merge-select-version 1 12 21] && $data(.mergeText) eq "new\nold"} {reverse compound order}
    set absent [file join $dir absent.txt];set g(mergefile) $absent
    check {![merge-write-file] && ![file exists $absent]} {unbound missing output refused}
    hlt:bindMergeTarget $absent;putText $absent external
    check {![merge-write-file] && [getText $absent] eq "external"} {absent-to-created stale target refused}
    set target2 [file join $dir target2.txt];set g(mergefile) $target2;hlt:bindMergeTarget $target2
    .mergeText delete 1.0 end;check {[merge-write-file] && [getBytes $target2] eq ""} {intentional empty output, not regenerated from choices}
    # Actual staged callback must recheck other input and raw draft.
    captureReview "a\r\n" "b\r\n" {1c1}
    set target3 [file join $dir target3.txt];putText $target3 sentinel
    set g(mergefile) $target3;hlt:bindMergeTarget $target3
    rename hlt:verifyMergePrecommit hlt:verifyMergePrecommitReal
    proc hlt:verifyMergePrecommit {target raw} {
        .mergeText insert 1.0 "changed during staging"
        hlt:verifyMergePrecommitReal $target $raw
    }
    check {![merge-write-file] && [getText $target3] eq "sentinel"} {mutated live draft during staging refuses target change}
    rename hlt:verifyMergePrecommit {};rename hlt:verifyMergePrecommitReal hlt:verifyMergePrecommit

    # Effective comparison temp bytes are an evidence boundary too.
    putText $finfo(pth,1) "a\rb"
    putText $finfo(pth,2) "a\rb\rc"
    resetSides;hlt:beginReview
    set prepared [hlt:prepare_side_for_diff .left $finfo(pth,1)]
    set temp [lindex $prepared 0]
    check {[getText $temp] eq "a\nb" && [hlt:verifyEffectiveInputs]} {effective captured logical operand exact}
    putText $temp "changed temp"
    check {[catch {hlt:sealReview}] && !$g(hltReviewReady) && !$g(diffReviewReady)} {effective operand drift prevents sealed review}
    hlt:beginReview
    putText $finfo(pth,1) "new external input"
    check {[hlt:readReviewInput $finfo(pth,1)] eq "a\nb" && [catch {hlt:sealReview}]} {captured input read stays immutable while live drift refuses review}
    # Actual rediff captures logical temp inputs, native GNU normal
    # diff optional on Windows; rest of exact model runs everywhere.
    set nativeDiff [auto_execok diff]
    if {$nativeDiff ne ""} {
        set opts(diffcmd) $nativeDiff
        set g(mergefileset) 0
        putText $finfo(pth,1) "a\rb\r"
        putText $finfo(pth,2) "a\rb\rc"
        resetSides
        check {[rediff] && $g(diff) eq "2a3" && [hlt:plainSideProjection .left] eq "a\nb\n" && [hlt:plainSideProjection .right] eq "a\nb\nc"} {actual rediff bare CR compared on logical LF, padding exact}
        set g(merge1) 2
        check {[dict get [plain:buildMerge] raw] eq "a\rb\rc"} {actual CR-only source selection exact}
        putText $finfo(pth,1) "x\r\ny\nz"
        putText $finfo(pth,2) "x\r\ny\nz"
        resetSides
        check {[rediff] && !$g(count) && [dict get [plain:buildMerge] raw] eq "x\r\ny\nz"} {actual identical mixed source stays byte-exact}
        # 3-way actual comparison dispatch uses the same captured logical
        # temp for plain ancestor. Ancestor drift invalidates review.
        set g(ancfileset) 1;set g(ancfile) [file join $dir base.txt]
        putText $g(ancfile) "x\ry\rz"
        putText $finfo(pth,2) "x\r\ny\nnew"
        resetSides
        check {[rediff] && $g(count)==1 && [dict get [plain:buildMerge] logical] eq "x\ny\nz"} {actual three-way plain comparison with mixed physical EOL}
        putText $g(ancfile) changed
        check {[catch {plain:buildMerge}] && ![save-panel left]} {ancestor drift blocks choices and side save}
        set g(ancfileset) 0
    } else {puts "SKIPPED native GNU diff fixture; headless physical model still verified."}
    check {![llength [glob -nocomplain -directory $dir .spectral-save-*]]} {all guarded save temp files cleaned}
} finally {file delete -force $dir}
puts "HLT diff plain source/merge guards: $checks assertions (actual procedures, disposable files, headless Text model)."
