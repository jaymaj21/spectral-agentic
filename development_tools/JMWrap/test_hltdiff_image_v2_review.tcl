source [file join [file dirname [info script]] test_hltdiff_image_review.tcl]
source [file join [file dirname [info script]] spectral_tk_image_alt_versioned.tcl]
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
set base $checks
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
    puts "Actual HLT v2 review: [expr {$checks-$base}] assertions."
} finally {file delete -force $dir}
