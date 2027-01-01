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
    # Actual native Tk index units include windows and images. Prove
    # different same-line atoms by exact selected index and token, not
    # by text-character arithmetic or the displayed label.
    set materialInventory [hlt:mergedAnnotationRows $stream {} [dict create records {} omitted 0]]
    set nativeRows [dict get $materialInventory rows]
    checkSemantic {[hlt:annotationExactMaterial $stream] eq [hlt:annotationExactMaterial $saved] &&
        [dict get $materialInventory indices]==[.semantic count -indices 1.0 end-1c]} {actual complete literal and atom material/index units agree}
    checkSemantic {[hlt:verifiedAnnotationAtomIndex .semantic $stream [lindex $nativeRows 0] $sourceFile [dict get $materialInventory indices]] eq {1.1 1.2} &&
        [hlt:verifiedAnnotationAtomIndex .semantic $stream [lindex $nativeRows 1] $sourceFile [dict get $materialInventory indices]] eq {1.3 1.4}} {actual same-row native image and note locate distinct single indices}
    set wrong [lreplace $stream 7 7 Yg==]
    checkSemantic {[hlt:verifiedAnnotationAtomIndex .semantic $wrong [lindex $nativeRows 1] $sourceFile [dict get $materialInventory indices]] eq {}} {actual same-position different token refuses exact native atom}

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
    # Native reproduction of the user's Lunar Data Pipeline style conflict.
    set demo [file normalize [file join $base .. hltdiff_demo_3way]]
    set finfo(pth,1) [file join $demo yours.hlt];set finfo(pth,2) [file join $demo theirs.hlt]
    set g(ancfileset) 0;set g(mergefileset) 0
    hlt:beginReview;hlt:sealReview
    set l [hlt:readReviewInput $finfo(pth,1)];set r [hlt:readReviewInput $finfo(pth,2)]
    set pre [dict get [hlt:documentMetadata $l] pairs]
    text .styleRaw
    text .styleRendered
    set w(mergeText) .styleRaw;set w(mergeRenderedText) .styleRendered
    set unresolved [hlt:attachMetadata $pre [hlt:wholeMaterial $r]]
    .styleRaw insert 1.0 $unresolved
    checkSemantic {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [.styleRendered cget -state] eq "disabled"} {native conflicting styles yield read-only rich preview}
    checkSemantic {[hlt:segment_plain .styleRendered 1.0 end-1c] eq [hlt:to_plain_for_diff $r $finfo(pth,2)] && [.styleRaw get 1.0 end-1c] eq $unresolved} {native recovered source and atom projection exact, original raw intact}
    set plan [hlt:mergeStyledMaterial $pre [dict create left $l right $r] [list [list right [hlt:wholeMaterial $r]]]]
    .styleRaw delete 1.0 end
    .styleRaw insert 1.0 [dict get $plan stream]
    checkSemantic {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "verified" && [.styleRendered cget -state] eq "normal"} {native repaired merge renders and is editable}
    checkSemantic {[.styleRendered tag cget todo__merge_right -background] eq "#f4cccc" && [.styleRendered tag cget code__merge_right -background] eq "#fff2cc" && [llength [.styleRendered tag ranges todo__merge_right]]>0} {native actual branch-specific ranges and palette}
    .styleRaw delete 1.0 end
    .styleRaw insert 1.0 [list P {bad -foreground not-a-real-tk-color-4821} S bad T early /S missing /S bad P {good -foreground green} S good T later /S good]
    checkSemantic {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [.styleRendered get 1.0 end-1c] eq "earlylater" && [.styleRendered tag cget good -foreground] eq "green"} {native invalid option/span isolated, next valid range rendered}
    rename hlt:insert_file_button hlt:insert_file_button_nativeOriginal
    proc hlt:insert_file_button {w pos ftype fname args} {
        if {[file tail $fname] eq "bad-before.txt"} {error "injected native failure before mutation"}
        if {[file tail $fname] eq "bad-after.txt"} {
            hlt:insert_file_button_nativeOriginal $w $pos $ftype $fname {*}$args
            error "injected native failure after one index"
        }
        hlt:insert_file_button_nativeOriginal $w $pos $ftype $fname {*}$args
    }
    try {
        .styleRaw delete 1.0 end
        set broken [list T a N bad-before.txt T b N bad-after.txt T c N good.txt P {green -foreground green} S green T after /S green]
        .styleRaw insert 1.0 $broken
        checkSemantic {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [.styleRendered get 1.0 end-1c] eq "abcafter" && [llength [.styleRendered window names]]==3} {native failures before/after one atom retain following native atom and text}
        checkSemantic {[.styleRendered tag cget green -foreground] eq "green" && [llength [.styleRendered tag ranges green]]==2 && [.styleRaw get 1.0 end-1c] eq $broken} {native later style range and original raw exact}
    } finally {rename hlt:insert_file_button {};rename hlt:insert_file_button_nativeOriginal hlt:insert_file_button}
    catch {destroy .styleRaw};catch {destroy .styleRendered}
    unset -nocomplain w(mergeText) w(mergeRenderedText) g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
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
    set inv [hlt:currentMergedAnnotationInventory]
    set selected [lindex [dict get $inv rows] 0]
    set g(mergeAnnotationSession) [dict create id 47 inventory $inv]
    checkSemantic {[dict get $inv canLocateAtom] && [merge-locate-annotation-row 47 [dict get $selected pair]] &&
        [.renderMerge tag ranges hltdiff_mergeannotationflash] eq {1.8 1.9} &&
        [string match {Exact native atom verified*} $g(mergeAnnotationLocationStatus)]} {actual merged annotation inspector marks exact native atom without modifying raw}
    checkSemantic {[lindex [merge-rendered-live] 0] eq "clean" && [.rawMerge get 1.0 end-1c] eq [list T reviewed UNKNOWN opaque]} {actual internal atom selection never dirties rich or raw}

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
    catch {destroy .styleRaw}
    catch {destroy .styleRendered}
    catch {destroy .rawMerge}
    catch {destroy .renderMerge}
    catch {destroy .sideLeft}
    catch {destroy .sideRight}
    file delete -force $dir
}
exit 0
