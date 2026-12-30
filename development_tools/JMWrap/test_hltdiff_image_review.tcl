# Actual HLT review projection and guarded commit, with headless Text
# model and independently canonicalized disposable local image bytes.
source [file join [file dirname [info script]] test_hltdiff_semantic_view.tcl]
source [file join [file dirname [info script]] spectral_hlt_image_review.tcl]
set baseChecks $checks
set dir [file normalize [file join [pwd] "hlt-semantic-image-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set a64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==
    set png [binary decode base64 $a64]
    set digest [::spectral_sip_digest::hashBytes $png]
    set asset [list object [dict create kind [list string inline] mime [list string image/png] base64 [list string $a64] sha256 [list string $digest]]]
    set payload [list object [dict create kind [list string media] presentation [list string image] alt [list string {original label}] asset $asset]]
    set prepared [::spectral_tk_png_preflight::prepare $payload chart]
    set sha [dict get $prepared canonicalSha256]
    set tag [::spectral_tk_image_alt::encode chart {original label} $sha]
    set updated [::spectral_tk_image_alt::encode chart {new & precise label} $sha]
    set stale [::spectral_tk_image_alt::encode chart {stale label} [string repeat 0 64]]
    set path [file join $dir chart.png];writeBytes $path $png
    set f [file join $dir original.hlt]
    set original [list P [list $tag] T {left } S $tag I chart.png /S $tag T right]
    set renamed [list P [list $updated] T {left } S $updated I chart.png /S $updated T right]
    set embedded [list P [list $tag] T {left } S $tag EI $a64 /S $tag T right]
    set bad [list P [list $stale] T {left } S $stale I chart.png /S $stale T right]
    set p [::spectral_hlt_image_review::proof $original $f]
    set q [::spectral_hlt_image_review::proof $renamed $f]
    check {[dict size [dict get $p images]]==1 && [llength [dict get $p dependencies]]==1} {referenced canonical pixels independently bound}
    check {[dict size [dict get [::spectral_hlt_image_review::proof $embedded $f] images]]==1} {embedded canonical pixels independently bound}
    check {[hlt:to_plain_for_diff $original $f] eq [hlt:to_plain_for_diff $renamed $f]} {alt-only edit never changes legacy plain projection}
    set left [hlt:to_review_projection $original $f $p]
    set right [hlt:to_review_projection $renamed $f $q]
    check {$left ne $right && [string first {IMAGE-ALT chart: original label} $left]>=0 && [string first {IMAGE-ALT chart: new & precise label} $right]>=0} {actual review projection exposes human-readable changed label and exact token identity}
    set inspector [::spectral_hlt_image_review::inspectorText [::spectral_hlt_image_review::summary $q]]
    check {[string first {new & precise label} $inspector]>=0 && [string first $sha $inspector]>=0 && [string first $updated $inspector]<0} {read-only native inspector exposes literal alt and full digest}
    check {[string first $tag $left]<0 && [string first "\n" $left]<0} {opaque encoded tag hidden; no fabricated lines}
    check {[catch {::spectral_hlt_image_review::proof $bad $f}]} {stale digest refused}
    foreach badSpan [list [list S $tag T x I chart.png /S $tag] [list S $tag I chart.png] [list S $tag I chart.png I chart.png /S $tag] [list S $tag N chart.png /S $tag] [list S $tag I chart.png /S $updated] [list S $tag I chart.png /S $tag S $updated I chart.png /S $updated] [list P [list $tag -foreground red] S $tag I chart.png /S $tag] [list S spectral_media_v99.abc.def.bar I chart.png /S spectral_media_v99.abc.def.bar]] {
        check {[catch {::spectral_tk_image_alt::planHlt $badSpan}]} {invalid or ambiguous semantic span refused}
    }
    check {[dict size [dict get [::spectral_tk_image_alt::planHlt [list P [list $tag] T source]] images]]==0} {unused valid no-style palette entry is not an image claim}
    check {[getBytes $path] eq $png} {image proof never writes local asset}
    writeBytes $path z
    check {[catch {::spectral_hlt_image_review::verifyDependencies [dict get $p dependencies]}]} {late image modification invalidates exact asset snapshot}
    writeBytes $path $png
    # Exercise actual native-shaped render and review guard.
    set finfo(pth,1) $f;set finfo(pth,2) [file join $dir second.hlt]
    writeBytes $f [encoding convertto utf-8 $original];writeBytes $finfo(pth,2) [encoding convertto utf-8 $original]
    unset -nocomplain finfo(revision,1) finfo(revision,2) w(LeftText) w(RightText) w(mergeRenderedText) g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
    set finfo(tmp,1) 0;set finfo(tmp,2) 0
    set opts(tmpdir) $dir;set g(tempfiles) {};set uniq 0
    set g(ancfileset) 0;set g(mergefileset) 0;set g(count) 0
    set g(mergefile) [file join $dir output.hlt];set w(mergeText) .mergeRaw
    set ::fixture::cells {};set ::fixture::tags {};set ::fixture::tagConfigs {}
    hlt:beginReview
    set result [hlt:prepare_side_for_diff .review $f]
    check {[lindex $result 2] eq "" && [dict size $g(hltReviewImageDeps)]==1 && [dict size $g(hltReviewImageSummaries)]==1} {actual review captures verified image dependency}
    hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    set ::rawPane $renamed
    check {[merge-write-file] && [getBytes $g(mergefile)] eq [encoding convertto utf-8 $renamed]} {actual guarded merge may retain pixels and update valid literal alt}
    set prior [getBytes $g(mergefile)]
    set ::rawPane $bad
    check {![merge-write-file] && [getBytes $g(mergefile)] eq $prior} {actual guarded merge refuses stale pixel-binding metadata without overwriting}
    set w(mergeRenderedText) .review
    check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "fallback"} {actual merge preview refuses to present stale semantic image as verified}
    check {[string match {*unverified semantic image omitted*} $g(mergeRenderedStatus)] && ![llength [lsearch -all -inline -index 0 $::fixture::cells image]] && $::rawPane eq $bad && ![merge-write-file]} {recovered text-only view never loads stale pixels or permits Save}

    unset -nocomplain w(mergeRenderedText) g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)

    writeBytes $path z
    check {[catch {hlt:verifyReviewInputs}] && [getBytes $g(mergefile)] eq $prior} {actual review revision guard detects late external image edit}
    writeBytes $path $png
    set deps [dict get [::spectral_hlt_image_review::proof $original $f] dependencies]
    check {[catch {::spectral_hlt_image_review::verifyOutputDistinct [::spectral_tk_source_guard::rawSnapshot $path 0 393216] $deps}]} {output alias to selected image refuses}
    check {[getBytes $f] eq [encoding convertto utf-8 $original] && [getBytes $finfo(pth,2)] eq [encoding convertto utf-8 $original] && [getBytes $path] eq $png} {all original HLT and asset bytes untouched}
    puts "HLT semantic image review and guarded commit: [expr {$checks-$baseChecks}] assertions."
} finally {file delete -force $dir}
