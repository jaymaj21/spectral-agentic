#!/usr/bin/env wish
# Optional actual Tk HLT document-level metadata review and rendering.
# No source paths beyond the disposable local fixture.
set ::hltdiff_skip_main 1
source [file join [file dirname [info script]] .. hltdiff.tcl]
wm withdraw .
set checks 0
proc checkNative {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $message"}
    incr ::checks
}
proc putNative {path text} {set f [open $path wb];puts -nonewline $f [encoding convertto utf-8 $text];close $f}
proc getNative {path} {set f [open $path rb];set b [read $f];close $f;return [encoding convertfrom utf-8 $b]}
rename do-error do-error-native-original
proc do-error args {set ::lastNativeError $args}
rename tk_messageBox tk_messageBox-native-original
proc tk_messageBox args {return yes}
set dir [file normalize [file join [pwd] "native-document-meta-[pid]-[clock clicks]"]]
file mkdir $dir
set opts(tmpdir) $dir;set g(tempfiles) {};set uniq 0
set finfo(pth,1) [file join $dir left.hlt];set finfo(pth,2) [file join $dir right.hlt]
set g(ancfile) [file join $dir base.hlt];set g(ancfileset) 1;set g(mergefileset) 0
set g(mergefile) [file join $dir result.hlt];set g(count) 0
set w(mergeText) [text .nativeMetaRaw]
set w(mergeRenderedText) [text .nativeMetaRendered]
set left [list BG red DF {Courier 11} P {unused -foreground blue} T "source\n"]
set right [list BG green DF {Courier 14} P {unused -foreground orange} T "source\n"]
set base [list BG white DF {Courier 10} P {unused -foreground black} T "source\n"]
try {
    putNative $finfo(pth,1) $left;putNative $finfo(pth,2) $right;putNative $g(ancfile) $base
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    checkNative {[merge-refresh-hlt-text] && [hlt:metadataPending] && $g(count)==0} {native metadata-only conflict visible, no synthetic line}
    checkNative {[$w(mergeText) get 1.0 end-1c] eq $left && [$w(mergeRenderedText) get 1.0 end-1c] eq "source\n"} {native raw and rendered material exact}
    checkNative {[$w(mergeRenderedText) cget -background] eq "red"} {native provisional left document background}
    checkNative {![merge-write-file] && ![file exists $g(mergefile)]} {native unresolved metadata cannot create output}
    checkNative {[merge-select-document-metadata right] && ![hlt:metadataPending] && [$w(mergeText) get 1.0 end-1c] eq $right} {native explicit right metadata choice}
    checkNative {[$w(mergeRenderedText) cget -background] eq "green" && [$w(mergeRenderedText) tag cget unused -foreground] eq "orange"} {native applied right document settings and unused style}
    checkNative {[merge-write-file] && [getNative $g(mergefile)] eq $right} {native exact guarded metadata output}
    $w(mergeRenderedText) insert 1.0 X
    set changedMaterial [list BG green DF {Courier 14} P {unused -foreground orange} T "Xsource\n"]
    checkNative {[lindex [merge-rendered-live] 0] eq "dirty" && ![merge-write-file]} {native material-only rendered edit is not auto-saved}
    checkNative {[merge-sync-rendered-to-raw] && [$w(mergeText) get 1.0 end-1c] eq $changedMaterial &&
        [merge-write-file] && [getNative $g(mergefile)] eq $changedMaterial} {native material-only sync retains unused document style}
    $w(mergeRenderedText) configure -background purple
    $w(mergeRenderedText) tag configure unused -underline 1
    set changedMetadata [list BG purple DF {Courier 14} P {unused -foreground orange -underline 1} T "Xsource\n"]
    checkNative {[merge-sync-rendered-to-raw] && [$w(mergeText) get 1.0 end-1c] eq $changedMetadata} {native intentional metadata-only update preserves untouched raw options}
    $w(mergeRenderedText) tag configure hltdiff_currtag -foreground black
    $w(mergeText) delete 1.0 end
    $w(mergeText) insert 1.0 [list T fresh]
    checkNative {[merge-rendered-refresh 1] && [$w(mergeRenderedText) cget -background] ne "purple" &&
        "unused" ni [$w(mergeRenderedText) tag names] && "hltdiff_currtag" in [$w(mergeRenderedText) tag names]} {native fresh render resets old doc metadata but retains UI styles}
    $w(mergeRenderedText) insert 1.0 Z
    checkNative {[merge-sync-rendered-to-raw] && [$w(mergeText) get 1.0 end-1c] eq [list T Zfresh]} {native material edit does not materialize absent defaults}
    merge-inspect-document-metadata
    checkNative {[winfo exists .mergeMetadata.text] && [.mergeMetadata.text cget -state] eq "disabled" &&
        [string first "Ancestor" [.mergeMetadata.text get 1.0 end-1c]]>=0} {native inspector shows captured read-only ancestor evidence}
    # A genuine native Text dump splits T at temporary internal tags and
    # marks. Verify exactly the same material before and after display-only
    # highlights, but still reject a real source edit.
    set w(LeftText) [text .nativeSideGuard]
    $w(LeftText) insert 1.0 "  alpha\nbeta\n"
    $w(LeftText) tag configure style -foreground blue
    $w(LeftText) tag add style 2.0 2.end
    set g(hltReviewSideRendered) [dict create left [hlt:renderedSerialization $w(LeftText) $finfo(pth,1)]]
    $w(LeftText) tag configure hltdiff_currtag -background yellow
    $w(LeftText) tag add hltdiff_currtag 1.2 2.2
    $w(LeftText) tag configure hltdiff_lpt_1 -spacing3 5
    $w(LeftText) tag add hltdiff_lpt_1 1.0 1.end
    $w(LeftText) mark set insert 1.4
    checkNative {[hlt:verifySideDrafts]} {native UI highlight, padding and mark segmentation do not fabricate an edit}
    $w(LeftText) insert 1.0 X
    checkNative {[catch {hlt:verifySideDrafts} sideError] && [string match {*left review side has unsaved edits*} $sideError]} {native actual side edit still blocked}
    puts "Native HLT document metadata: $checks assertions."
} finally {
    foreach widget [winfo children .] {catch {destroy $widget}}
    file delete -force $dir
}
exit 0
