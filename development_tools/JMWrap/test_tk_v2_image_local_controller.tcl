# Actual fixed application dirty/uncertain hooks in local-only
# controller, independent native widget model. No SIP session or grant.
set ::spectral_tk_v2_image_transaction_fixture_only 1
source [file join [file dirname [info script]] test_tk_v2_image_transaction.tcl]
unset ::spectral_tk_v2_image_transaction_fixture_only
source [file join [file dirname [info script]] spectral_tk_v2_image_local_controller.tcl]
proc ::nativeLocalFixturePath {} {return $::current_file}
proc ::nativeLocalController {{forcedDirty 0}} {
    set path $::current_file;set generation [::spectral_tk_source_guard::bindingGeneration $path]
    set dirty [list spectralMarkSipNoteDirty .t.t $path $generation]
    if {$forcedDirty} {set dirty [list apply {{} {return 0}}]}
    ::spectral_tk_v2_image_local::Controller new .t.t $path {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::image_shrunk nativeLocalFixturePath         [list spectralSipNoteDirtyEligible .t.t $path $generation] $dirty [list spectralMarkSipSaveUncertain .t.t $path $generation]
}
set checks 0;set dir [file normalize [file join [pwd] "native-v2-controller-[pid]-[clock clicks]"]];file mkdir $dir
set ctrl {}
try {
    lassign [::fixtureV2Variants] a b changed
    set current_file [file join $dir source.js]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}b\n";set sourceBytes [encoding convertto utf-8 "a${owl}b\r\n"]
    set modified 0;set saving 0;set suppress_modified_events 0;set suppress_clean_modified_events 0
    set ::bridge::refusePump 1;set baselinePumps $::bridge::pumps
    ::nativeTxnReset $logical $sourceBytes $current_file
    set ctrl [::nativeLocalController]
    set item [::nativeTxnItem 1.2 chart-id $a]
    set result [$ctrl insertLocal [list $item]]
    check {[::nativeTxnScopeClean]} {local insert closes outer digest scope}
    check {$result eq {status inserted ids chart-id count 1} && $modified==1 && $::bridge::pumps==$baselinePumps} {actual fixed no-pump application dirty hook after local insertion}
    check {[llength [.t.t image names]]==1 && [read_file_contents $current_file] eq $sourceBytes && [string first $dir $result]<0} {local high-level result no paths; exact source}
    set result [$ctrl undoLocal]
    check {[::nativeTxnScopeClean]} {local undo closes outer digest scope}
    check {[dict get $result status] eq "undone" && [llength [.t.t image names]]==0 && $modified==1 && $::bridge::pumps==$baselinePumps} {actual local undo dirty hook and no event pump}
    check {[llength [glob -nocomplain -directory [file join $dir .spectral] *.png]]==1 && [$ctrl undoLocal] eq {status none}} {committed asset retained and one-shot undo}
    set modified 0;set saving 1
    check {[$ctrl insertLocal [list [::nativeTxnItem 1.2 denied $a]]] eq {status source-conflict} && ![llength [.t.t image names]]} {current Save in progress refuses local insertion}
    set saving 0
    check {[dict get [$ctrl insertLocal [list [::nativeTxnItem 1.2 another $a]]] status] eq "inserted"} {second local image operation}
    $ctrl invalidateLocal
    check {[$ctrl undoLocal] eq {status none} && [llength [.t.t image names]]==1} {observed editor change invalidates local undo}
    $ctrl destroy;set ctrl {}
    # Actual source guard and fixed uncertain hook: simulate failure
    # of trusted dirty marking after already proved local placement.
    ::nativeTxnReset $logical $sourceBytes $current_file;set modified 0
    set ctrl [::nativeLocalController 1]
    set result [$ctrl insertLocal [list [::nativeTxnItem 1.2 uncertain $b]]]
    check {[::nativeTxnScopeClean]} {uncertain local controller closes scope}
    check {$result eq {status uncertain} && $modified==1 && [llength [.t.t image names]]==1} {dirty failure explicitly uncertain, draft retained and marked dirty}
    check {[$ctrl insertLocal [list $item]] eq {status unavailable} && [read_file_contents $current_file] eq $sourceBytes} {uncertain revokes controller, actual source untouched}
    check {$::bridge::pumps==$baselinePumps && ![file exists "$current_file.hlt"]} {no event pump or implicit companion Save}
    puts "Tk local v2 image controller: $checks assertions, local-only actual dirty and undo proof, no remote grant."
} finally {
    if {$ctrl ne ""} {$ctrl destroy}
    file delete -force $dir
}
