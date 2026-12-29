#!/usr/bin/env wish
# Actual native image/window tokens and raw HLT review projection.
set ::hltdiff_skip_main 1
set base [file dirname [info script]]
source [file join $base .. hltdiff.tcl]
proc checkSemantic {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $message"}
    incr ::semanticChecks
}
set semanticChecks 0
wm withdraw .
set dir [file normalize [file join [pwd] "native-hltdiff-semantic-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set sourceFile [file join $dir side.hlt]
    set p [image create photo -width 2 -height 2]
    $p put #ff0000 -to 0 0 2 2
    set png [binary encode base64 [$p data -format png]]
    image delete $p
    set stream [list T a EI $png T b EN "Y Q= =\n" T c UNKNOWN {literal [error MUST_NOT_EVAL] %W} T d EXT [list file.js target] T e EN YR== T f I missing.png T g]
    text .semantic -font {Courier 10} -background white
    hlt:restore .semantic $stream loadingFromFile $sourceFile
    checkSemantic {[.semantic get 1.0 end-1c] eq "abcdefg"} {native compiler-visible projection unchanged}
    checkSemantic {[hlt:segment_hlt .semantic 1.0 end-1c] eq $stream} {native exact material segment roundtrip}
    checkSemantic {[hlt:segment_plain .semantic 1.0 end-1c] eq [hlt:to_plain_for_diff $stream $sourceFile]} {native rendered projection parity}
    set saved [hlt:save .semantic 1.0 end savingToFile $sourceFile]
    checkSemantic {[lrange $saved 4 end] eq $stream} {native exact full roundtrip excludes sentinel and review image tag}
    checkSemantic {[llength [.semantic image names]]==1 && [llength [.semantic window names]]==5} {native image and distinct opaque materialized windows}
    checkSemantic {[hlt:to_plain_for_diff [list T a EN YQ==]] ne [hlt:to_plain_for_diff [list T a EN Yg==]]} {native review rich-only payload change distinguishable}
    # Native overlapping Text ranges and a literal tag name should
    # survive actual style restore/save without an evaluator or HTML
    # stack approximation. Style-only changes must show in review.
    set tag {literal [tag] "$name" %W}
    set crossing [list P [list $tag -foreground blue] P {other -underline 1} S $tag T A S other T B /S $tag T C /S other]
    text .styled -font {Courier 10} -background white
    hlt:restore .styled $crossing loadingFromFile $sourceFile
    checkSemantic {[.styled get 1.0 end-1c] eq "ABC" && [.styled tag cget $tag -foreground] eq "blue"} {native literal style and source}
    checkSemantic {[.styled tag ranges $tag] eq {1.0 1.2} && [.styled tag ranges other] eq {1.1 1.3}} {native crossing ranges preserved}
    set styleSave [hlt:save .styled 1.0 end savingToFile $sourceFile]
    checkSemantic {[lindex [hlt:validate_span_structure $styleSave] 0]} {native overlapping style save valid}
    set newStyle [lreplace $crossing 1 1 [list $tag -foreground red]]
    checkSemantic {[hlt:to_plain_for_diff $crossing] eq [hlt:to_plain_for_diff $newStyle] && [hlt:to_review_projection $crossing] ne [hlt:to_review_projection $newStyle]} {native source-identical style review differs}
    # Actual manual raw and editable native rendered merge.
    set finfo(pth,1) $sourceFile
    set finfo(pth,2) [file join $dir right.hlt]
    set g(mergefile) [file join $dir merged.hlt]
    text .rawMerge
    text .renderMerge
    set w(mergeText) .rawMerge
    set w(mergeRenderedText) .renderMerge
    hlt:write_utf8_file $finfo(pth,1) [list T left]
    hlt:write_utf8_file $finfo(pth,2) [list T right]
    set g(ancfileset) 0
    hlt:beginReview
    hlt:sealReview
    hlt:bindMergeTarget $g(mergefile)
    set g(mergeRawAutomatic) [list T automatic]
    .rawMerge insert 1.0 [list T reviewed UNKNOWN opaque]
    rename do-error do-error-native
    proc do-error {message} {set ::mergeError $message}
    rename tk_messageBox tk_messageBox-native
    proc tk_messageBox args {return no}
    checkSemantic {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "verified"} {native verified raw review}
    checkSemantic {[merge-write-file] && [hlt:read_utf8_file $g(mergefile)] eq [.rawMerge get 1.0 end-1c]} {native reviewed raw writes exact, no automatic rebuild}
    .renderMerge insert 1.0 X
    checkSemantic {![merge-write-file] && ![merge-rendered-refresh] && [.renderMerge get 1.0 end-1c] eq "Xreviewed"} {native dirty rendered view blocks save and refresh}
    checkSemantic {[merge-sync-rendered-to-raw] && [merge-write-file] && [lindex [merge-rendered-live] 0] eq "clean"} {native explicit sync then save}
    .rawMerge delete 1.0 end
    .rawMerge insert 1.0 [list S invalid T x /S wrong]
    checkSemantic {[merge-rendered-refresh] && [.renderMerge cget -state] eq "disabled" && ![merge-write-file]} {native invalid fallback read-only and unsavable}
    # Actual native output stale guard plus same-file/no-op side save.
    set target $g(mergefile)
    hlt:write_utf8_file $target [list T external]
    .rawMerge delete 1.0 end
    .rawMerge insert 1.0 [list T corrected]
    checkSemantic {[merge-rendered-refresh] && ![merge-write-file] && [hlt:read_utf8_file $target] eq [list T external]} {native target drift refuses actual write}
    text .sideLeft
    text .sideRight
    set w(LeftText) .sideLeft
    set w(RightText) .sideRight
    set finfo(tmp,1) 0;set finfo(tmp,2) 0
    hlt:restore .sideLeft [hlt:read_utf8_file $finfo(pth,1)] loadingFromFile $finfo(pth,1)
    hlt:restore .sideRight [hlt:read_utf8_file $finfo(pth,2)] loadingFromFile $finfo(pth,2)
    hlt:beginReview;hlt:sealReview
    set before [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 10000]
    checkSemantic {[save-panel left] && [::spectral_tk_source_guard::same $before [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 10000]]} {native unchanged HLT side exact no-op}
    .sideLeft insert 1.0 Z
    checkSemantic {[save-panel left] && !$g(hltReviewReady) && [hlt:to_plain_for_diff [hlt:read_utf8_file $finfo(pth,1)]] eq "Zleft"} {native verified side edit invalidates prior diff}
    rename do-error {}
    rename do-error-native do-error
    rename tk_messageBox {}
    rename tk_messageBox-native tk_messageBox
    puts "Native HLT diff semantic view: $semanticChecks assertions."
} finally {
    catch {destroy .semantic}
    catch {destroy .styled}
    catch {destroy .rawMerge}
    catch {destroy .renderMerge}
    catch {destroy .sideLeft}
    catch {destroy .sideRight}
    file delete -force $dir
}
exit 0
