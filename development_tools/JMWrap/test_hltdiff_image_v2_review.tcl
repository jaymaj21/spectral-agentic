source [file join [file dirname [info script]] test_hltdiff_image_review.tcl]
source [file join [file dirname [info script]] spectral_tk_image_alt_versioned.tcl]
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
set base $checks
foreach n {hlt:mergeLineShape hlt:mergedInventoryLabel hlt:mergedInventoryFileLabel hlt:mergedAnnotationRows hlt:annotationExactMaterial hlt:verifiedAnnotationAtomIndex hlt:currentMergedAnnotationInventory merge-clear-annotation-marker merge-close-annotation-inspector merge-locate-annotation-row} {loadActual $n}
set dir [file normalize [file join [pwd] "hlt-image-v2-review-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    lassign [::fixtureV2Variants] a b changed
    set sha [dict get [::spectral_tk_png_pixels::prepare $a] pixelSha256]
    set tag [::spectral_tk_image_alt_versioned::encodeV2 chart {decoded image label} $sha]
    set path [file join $dir chart.png];writeBytes $path $b
    set file [file join $dir a.hlt]
    set raw [list P [list $tag] T {left } S $tag I chart.png /S $tag T right]
    set plan [::spectral_hlt_image_review::proof $raw $file]
    set inspector [::spectral_hlt_image_review::inspectorText [::spectral_hlt_image_review::summary $plan]]
    check {[string first {decoded RGBA SHA-256} $inspector]>=0 && [string first $sha $inspector]>=0} {actual review inspector distinguishes decoded sample identity}
    check {[string first {decoded image label} [hlt:to_review_projection $raw $file $plan]]>=0} {actual review projection retains useful alt}
    check {[dict size [dict get [::spectral_hlt_image_review::proof [list S $tag EI [binary encode base64 -maxlen 0 $a] /S $tag] $file] images]]==1} {embedded identical sample proof}
    # Pure bounded annotation inventory is literal, ordered and counts
    # all records even when detail is truncated. Captured labels use pair
    # ordinals, not filename lookup or decoded arbitrary payloads.
    set invRaw [list P {tag} T "head
" S tag I chart.png /S tag N {C:\notes\literal [not eval].txt} T "
" EN {NEVER_DECODE_ME} C {hook tag C:/x/safe.exe} "odd‮" {NEVER_READ_ME}]
    set imageRows [list [dict create pair 4 id i1 alt "图像
label" digestKind pixel]]
    set refPlan [dict create records [dict create 6 [dict create verified 1 id ref1 label "passive‮ title" target {https://example.invalid/a}]] omitted 0]
    set inv [hlt:mergedAnnotationRows $invRaw $imageRows $refPlan]
    check {[dict get $inv total]==5 && [dict get $inv counts Image]==1 && [dict get $inv counts {Passive reference}]==1 &&
        [lmap x [dict get $inv rows] {dict get $x line}] eq {2 2 3 3 3} &&
        [lmap x [dict get $inv rows] {dict get $x offset}] eq {5 6 8 9 10} && [dict get $inv indices]==11} {inventory logical material rows and type counts}
    set labels [join [lmap x [dict get $inv rows] {dict get $x label}] "\n"]
    check {[string first {图像\u000Alabel} $labels]>=0 && [string first {https://example.invalid/a} $labels]>=0 &&
        [string first {\u202E} $labels]>=0 && [string first NEVER_DECODE_ME $labels]<0 &&
        [string first NEVER_READ_ME $labels]<0} {literal escaped labels and passive target shown, embedded payload not decoded}
    check {[hlt:mergedInventoryFileLabel {C:\notes\literal [not eval].txt}] eq {literal [not eval].txt}} {filename display is lexical and never evaluated}
    set many {};for {set k 0} {$k<300} {incr k} {lappend many EN {PAYLOAD}}
    set bounded [hlt:mergedAnnotationRows $many {} [dict create records {} omitted 0]]
    check {[dict get $bounded total]==300 && [dict get $bounded omitted]==44 && [llength [dict get $bounded rows]]==256 &&
        [dict get $bounded counts Note]==300} {bounded visible annotation inventory counts later records too}
    check {[catch {hlt:mergedAnnotationRows {T missing N} {} [dict create records {}]}]} {malformed raw inventory refuses}
    check {[hlt:annotationExactMaterial [list T a P {style} S style T b /S style EN YQ== T c]] eq
        [hlt:annotationExactMaterial [list T ab EN YQ== T c]] &&
        [hlt:annotationExactMaterial [list T ab EN YQ== T c]] ne [hlt:annotationExactMaterial [list T ab EN Yg== T c]]} {exact material normalizes nonmaterial style segmentation but not same-row atom identity}

    # Actual guarded merge with two same-pixel representations in a
    # captured reference; exact tag version is retained, not rewritten.
    set finfo(pth,1) $file;set finfo(pth,2) [file join $dir b.hlt]
    writeBytes $file [encoding convertto utf-8 $raw];writeBytes $finfo(pth,2) [encoding convertto utf-8 $raw]
    unset -nocomplain finfo(revision,1) finfo(revision,2) w(LeftText) w(RightText) w(mergeRenderedText) g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
    set finfo(tmp,1) 0;set finfo(tmp,2) 0
    set opts(tmpdir) $dir;set g(tempfiles) {};set uniq 0
    set g(ancfileset) 0;set g(mergefileset) 0;set g(count) 0
    set g(mergefile) [file join $dir output.hlt];set w(mergeText) .mergeRaw
    set ::fixture::cells {};set ::fixture::tags {};set ::fixture::tagConfigs {}
    hlt:beginReview
    set prepared [hlt:prepare_side_for_diff .review $file]
    check {[lindex $prepared 2] eq ""} {actual v2 source review captures valid recoded pixels}
    hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    set ::rawPane $raw
    check {[merge-write-file] && [getBytes $g(mergefile)] eq [encoding convertto utf-8 $raw]} {actual guarded v2 merge preserves exact tag and source}
    set prior [getBytes $g(mergefile)]
    writeBytes $path $changed
    check {![merge-write-file] && [getBytes $g(mergefile)] eq $prior} {actual guarded v2 merge refuses late changed image}
    check {[catch {::spectral_hlt_image_review::verifyDependencies [dict get $plan dependencies]}] && [catch {::spectral_hlt_image_review::proof $raw $file}]} {late dependency and changed sample both refused}
    # A semantic image added in a manually reviewed raw draft may not
    # be a dependency of either comparison side. Retain the exact
    # displayed asset snapshot (not just the v2 decoded-pixel identity).
    set plain [list T {unchanged plain source}]
    writeBytes $file [encoding convertto utf-8 $plain]
    writeBytes $finfo(pth,2) [encoding convertto utf-8 $plain]
    writeBytes $path $a
    set g(mergefile) [file join $dir manual-output.hlt]
    set w(mergeRenderedText) .review
    hlt:beginReview
    hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    set ::rawPane $raw
    check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "verified" &&
        [llength $g(mergeRenderedImageDeps)]==1 && !$g(mergeRenderedImageStale)} {manual raw semantic image retains verified current displayed asset snapshot}
    set current [hlt:currentMergedAnnotationInventory]
    check {[dict get $current total]==1 && [dict get $current counts Image]==1 && [dict get $current canLocate] &&
        [dict get [lindex [dict get $current rows] 0] line]==1 &&
        [string first {decoded image label} [dict get [lindex [dict get $current rows] 0] label]]>=0} {actual current verified manual merge exposes captured image label without fresh asset reads}
    # Exact row navigation is inert, does not alter the actual Text cells,
    # raw draft or material serializer. It is refused after a raw edit.
    rename .review .review_inventory_actual
    set ::annotationSees {};set ::annotationMarkers {};set ::wrongAtomDump 0;set ::wrongPrefixCount 0;set ::wrongAtomIdentity ""
    proc .review {op args} {
        if {$op eq "see"} {lappend ::annotationSees $args;return}
        if {$op eq "tag" && [lindex $args 1] eq "hltdiff_mergeannotationflash"} {
            if {[lindex $args 0] eq "remove"} {return}
            if {[lindex $args 0] eq "add"} {lappend ::annotationMarkers [lrange $args 2 end]}
        }
        if {$op eq "count" && [llength $args]==3 && [lindex $args 0] eq "-indices"} {
            set a [lindex [split [.review_inventory_actual index [lindex $args 1]] .] 1]
            set b [lindex [split [.review_inventory_actual index [lindex $args 2]] .] 1]
            set count [expr {$b-$a}]
            if {$::wrongPrefixCount && [lindex $args 2] ne "end-1c"} {incr count}
            return $count
        }
        if {$op eq "dump" && [lrange $args 0 1] eq {-image -window} && [llength $args]==4} {
            set a [lindex [split [.review_inventory_actual index [lindex $args 2]] .] 1]
            set b [lindex [split [.review_inventory_actual index [lindex $args 3]] .] 1]
            if {$::wrongAtomDump} {return {}}
            if {$::wrongAtomIdentity ne ""} {return [list window $::wrongAtomIdentity "1.$a"]}
            set out {}
            for {set j $a} {$j<$b} {incr j} {
                lassign [lindex $::fixture::cells $j] kind val
                if {$kind in {image window}} {lappend out $kind $val "1.$j"}
            }
            return $out
        }
        tailcall .review_inventory_actual $op {*}$args
    }
    try {
        set g(mergeAnnotationSession) [dict create id 99 inventory $current]
        set pair [dict get [lindex [dict get $current rows] 0] pair]
        set cellsBefore $::fixture::cells
        check {[dict get $current canLocateAtom] && [dict get $current indices]==11 &&
            [merge-locate-annotation-row 99 $pair] && $::annotationSees eq {1.5} &&
            [lindex $::annotationMarkers end] eq {1.5 1.6} &&
            [string match {Exact native atom verified*} $g(mergeAnnotationLocationStatus)] &&
            $::fixture::cells eq $cellsBefore && $::rawPane eq $raw && [lindex [merge-rendered-live] 0] eq "clean"} {exact image cell independently verified and blue internal marker only}
        set ::wrongAtomDump 1
        check {[merge-locate-annotation-row 99 $pair] && [lindex $::annotationSees end] eq "1.0" &&
            [lindex $::annotationMarkers end] eq {1.0 2.0} &&
            [string match {Verified logical row*only*} $g(mergeAnnotationLocationStatus)]} {missing one-index atom dump falls back to verified row, not guessed cell}
        set ::wrongAtomDump 0;set ::wrongPrefixCount 1
        check {[merge-locate-annotation-row 99 $pair] && [lindex $::annotationSees end] eq "1.0" &&
            [string match {Verified logical row*only*} $g(mergeAnnotationLocationStatus)]} {native prefix count mismatch refuses exact atom position}
        set ::wrongPrefixCount 0;set ::annotationSees {}
        append ::rawPane " [list T edited]"
        check {[catch {hlt:currentMergedAnnotationInventory}] && ![merge-locate-annotation-row 99 $pair] &&
            $::annotationSees eq {} && ![info exists g(mergeAnnotationSession)]} {raw edit retires stale inventory row action}
        set ::rawPane $raw
        check {![merge-locate-annotation-row 99 $pair] && $::annotationSees eq {}} {restoring raw cannot revive retired inspector action}
        set g(mergeAnnotationSession) [dict create id 100 inventory $current]
        check {![merge-locate-annotation-row 100 99999] && $::annotationSees eq {} && ![info exists g(mergeAnnotationSession)]} {unknown pair cannot manufacture a native row marker}
        # Multiple identical note atoms on one row: exact ordered offset
        # and one-index dump, not repeated label/first occurrence lookup.
        set multi [concat $raw [list T " α " EN YQ== T " " EN YQ==]]
        set ::rawPane $multi
        check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "verified"} {actual same-row repeated note atoms render}
        set currentMulti [hlt:currentMergedAnnotationInventory]
        set items [dict get $currentMulti rows]
        check {[dict get $currentMulti canLocateAtom] && [lmap item $items {dict get $item offset}] eq {5 14 16}} {three actual same-row image and repeated-note offsets independently proven}
        set g(mergeAnnotationSession) [dict create id 101 inventory $currentMulti]
        foreach item [lrange $items 1 2] {check {[merge-locate-annotation-row 101 [dict get $item pair]]} {exact duplicate note row action}}
        check {$::annotationSees eq {1.14 1.16} && [lrange $::annotationMarkers end-1 end] eq {{1.14 1.15} {1.16 1.17}} &&
            $::rawPane eq $multi && [lindex [merge-rendered-live] 0] eq "clean"} {same-row duplicate atoms locate different exact native cells without material edits}
        set ::wrongAtomIdentity [lindex [lindex [lsearch -all -inline -index 0 $::fixture::cells window] 0] 1]
        check {[merge-locate-annotation-row 101 [dict get [lindex $items 0] pair]] &&
            [lindex $::annotationSees end] eq "1.0" && [string match {Verified logical row*only*} $g(mergeAnnotationLocationStatus)]} {same-row different retained atom identity must not be identified as selected image}
        set ::wrongAtomIdentity "unknownNativeCommand"
        check {[merge-locate-annotation-row 101 [dict get [lindex $items 0] pair]] &&
            [lindex $::annotationSees end] eq "1.0"} {unmapped native token refuses exact location without payload activation}
        set ::wrongAtomIdentity ""

        set ::rawPane $raw;check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "verified"} {original manual raw restored for remaining freshness checks}

    } finally {rename .review {};rename .review_inventory_actual .review}
    check {[merge-write-file]} {verified manual image merge saves exact new output}
    set manualPrior [getBytes $g(mergefile)]
    writeBytes $path $b
    check {![catch {hlt:verifyReviewInputs}] && [dict size [dict get [::spectral_hlt_image_review::proof $raw $file] images]]==1} {re-encoded same pixels still semantically valid but not captured display revision}
    check {[catch {hlt:currentMergedAnnotationInventory}]} {stale exact asset forbids inventory label before refresh}
    check {![merge-write-file] && [getBytes $g(mergefile)] eq $manualPrior} {save before refresh refuses external change unrepresented by rendered preview}
    check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && $g(mergeRenderedImageStale) &&
        [string match {*captured semantic image changed*} $g(mergeRenderedStatus)] && $::rawPane eq $raw &&
        ![llength [lsearch -all -inline -index 0 $::fixture::cells image]]} {same raw ordinary refresh hides stale pixels, preserves exact raw as read-only}
    check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "provisional" && ![merge-write-file]} {same-raw explicit retry cannot silently adopt a changed asset revision}
    writeBytes $path $a
    check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && ![merge-write-file]} {returning to earlier bytes does not revive retired display authority}
    # Explicit fresh captured review reestablishes the same valid material.
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "verified" && !$g(mergeRenderedImageStale) && [merge-write-file]} {fresh review can verify and save corrected same-pixel asset}
    # The dependency can change between the first display guard and
    # candidate proof. A fresh proof of the same decoded pixels still
    # must not bless a stale displayed asset at final precommit.
    rename ::spectral_hlt_image_review::proof ::spectral_hlt_image_review::proof_actual
    set ::swapDuringCandidate 1
    proc ::spectral_hlt_image_review::proof {contents sourceFile} {
        if {$::swapDuringCandidate} {
            set ::swapDuringCandidate 0
            writeBytes $::path $::b
        }
        return [::spectral_hlt_image_review::proof_actual $contents $sourceFile]
    }
    try {
        check {![merge-write-file] && [getBytes $g(mergefile)] eq $manualPrior} {last precommit detects changed exact display snapshot after earlier guard despite valid candidate pixels}
    } finally {
        rename ::spectral_hlt_image_review::proof {};rename ::spectral_hlt_image_review::proof_actual ::spectral_hlt_image_review::proof
    }
    writeBytes $path $a
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "verified"} {fresh image review after precommit refusal}
    # A change during native rendering is detected after the restore as
    # well. The fallback must not retry the newly changed image pixels.
    rename hlt:restore hlt:restore_actual
    set ::swapImageDuringRestore 1
    proc hlt:restore {w contents args} {
        set result [hlt:restore_actual $w $contents {*}$args]
        if {$::swapImageDuringRestore} {
            set ::swapImageDuringRestore 0
            writeBytes $::path $::b
        }
        return $result
    }
    try {
        check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "provisional" && $g(mergeRenderedImageStale) &&
            ![llength [lsearch -all -inline -index 0 $::fixture::cells image]] && $::rawPane eq $raw} {native rendering race retires exact snapshot and never reopens recoded pixels}
        check {![merge-write-file] && [getBytes $g(mergefile)] eq $manualPrior} {stale render never commits after race}
    } finally {
        rename hlt:restore {};rename hlt:restore_actual hlt:restore
    }
    puts "Actual HLT v2 review: [expr {$checks-$base}] assertions."
} finally {file delete -force $dir}
