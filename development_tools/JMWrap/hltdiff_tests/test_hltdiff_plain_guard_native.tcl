#!/usr/bin/env wish
# Native Text sentinel, alignment-tag and exact guarded plain merge
# exercise. All files are disposable; no production source access.
set ::hltdiff_skip_main 1
source [file join [file dirname [info script]] .. hltdiff.tcl]
wm withdraw .
set checks 0
proc checkNative {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $message"}
    incr ::checks
}
proc putNative {path raw} {
    set f [open $path wb]
    puts -nonewline $f [encoding convertto utf-8 $raw]
    close $f
}
proc getNative {path} {
    set f [open $path rb];set data [read $f];close $f
    return [encoding convertfrom utf-8 $data]
}
rename do-error do-error-NativeOriginal
proc do-error args {set ::lastError $args}
rename show-info show-info-NativeOriginal
proc show-info args {}
rename tk_messageBox tk_messageBox-NativeOriginal
proc tk_messageBox args {return no}
set dir [file normalize [file join [pwd] "plain-native-[pid]-[clock clicks]"]]
file mkdir $dir
set opts(tmpdir) $dir;set g(tempfiles) {};set uniq 0
set opts(showinline1) 0;set opts(showinline2) 0
set finfo(pth,1) [file join $dir left.txt]
set finfo(pth,2) [file join $dir right.txt]
set finfo(tmp,1) 0;set finfo(tmp,2) 0
set g(ancfileset) 0;set g(mergefileset) 0
set g(mergefile) [file join $dir merged.txt]
foreach key {LeftText RightText LeftInfo RightInfo LeftCB RightCB mergeText} {
    set w($key) [text .native$key -undo 1]
}
proc nativeReview {left right hunk} {
    global w finfo g
    putNative $finfo(pth,1) $left;putNative $finfo(pth,2) $right
    foreach role {LeftText RightText LeftInfo RightInfo LeftCB RightCB mergeText} {
        $w($role) configure -state normal
        $w($role) delete 1.0 end
    }
    set g(delta,1) 0;set g(delta,2) 0
    set g(count) 1;set g(pos) 1;set g(merge1) 1
    set g(pdiff,1) [extract $hunk]
    hlt:beginReview
    hlt:prepare_side_for_diff $w(LeftText) $finfo(pth,1)
    hlt:prepare_side_for_diff $w(RightText) $finfo(pth,2)
    add-lines 1
    hlt:sealReview
    unset -nocomplain g(mergeRawAutomatic) g(mergeRawSaved) g(mergeChoiceTouched) g(mergePlainAutomatic)
    if {![plain:refreshMerge]} {error "native plain preview failed: $::lastError"}
}
try {
    set l "\ufeff\u03b8\r\nlast";set r "\ufeff\u03b8\r\nadded\nlast"
    nativeReview $l $r 1a2
    checkNative {[$w(LeftText) get 1.0 end-1c] eq "\ufeff\u03b8\n\nlast"} {actual Tk alignment pad at proper position}
    checkNative {[$w(LeftText) tag ranges hltdiff_padding] eq {2.0 3.0} && [hlt:plainSideProjection $w(LeftText)] eq "\ufeff\u03b8\nlast"} {native exact tagged LF exclusion}
    set expected [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 9999]
    checkNative {[save-panel left] && [::spectral_tk_source_guard::same $expected [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 9999]]} {native padding no-op source file exact}
    checkNative {[$w(mergeText) get 1.0 end-1c] eq "\ufeff\u03b8\nlast"} {native preview excludes mandatory sentinel}
    checkNative {[merge-select-version 1 1 2] && [$w(mergeText) get 1.0 end-1c] eq "\ufeff\u03b8\nadded\nlast"} {native chosen hunk rendered without padding}
    hlt:bindMergeTarget $g(mergefile)
    checkNative {[merge-write-file] && [getNative $g(mergefile)] eq $r} {native exact physical chosen merge}
    $w(mergeText) insert 1.1 Z
    checkNative {![merge-select-version 1 2 1] && $g(merge1)==2 && [string first Z [$w(mergeText) get 1.0 end-1c]]>=0} {native manual draft preserved when choice cancelled}
    checkNative {[merge-write-file] && [getNative $g(mergefile)] eq "\ufeffZ\u03b8\r\nadded\nlast"} {native manual save preserves mixed physical separators}
    putNative $g(mergefile) external
    checkNative {![merge-write-file] && [getNative $g(mergefile)] eq "external"} {native stale output refused}
    nativeReview $l $r 1a2
    $w(LeftText) insert 2.0 X hltdiff_padding
    checkNative {![save-panel left] && [getNative $finfo(pth,1)] eq $l} {native edited visual padding refused}
    nativeReview $l $r 1a2
    $w(LeftText) insert 1.1 Z {}
    checkNative {[save-panel left] && [getNative $finfo(pth,1)] eq "\ufeffZ\u03b8\r\nlast" && !$g(hltReviewReady)} {native source change with layout padding exact}
    nativeReview "a" "a\nb" 1c1,2
    checkNative {[hlt:plainSideProjection $w(LeftText)] eq "a" && [save-panel left] && [getNative $finfo(pth,1)] eq "a"} {native EOF-clamped padding never creates terminal newline}
    puts "Native HLT plain comparison guard: $checks assertions."
} finally {
    foreach widget [winfo children .] {catch {destroy $widget}}
    file delete -force $dir
}
exit 0
