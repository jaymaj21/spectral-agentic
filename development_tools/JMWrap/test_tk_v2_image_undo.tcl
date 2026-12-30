# Actual local transaction + one-shot undo. Independent native model,
# no SIP command or user files.
set ::spectral_tk_v2_image_transaction_fixture_only 1
source [file join [file dirname [info script]] test_tk_v2_image_transaction.tcl]
unset ::spectral_tk_v2_image_transaction_fixture_only
source [file join [file dirname [info script]] spectral_tk_v2_image_undo.tcl]
set checks 0
set dir [file normalize [file join [pwd] "native-v2-undo-[pid]-[clock clicks]"]];file mkdir $dir
set lease {};set hooks {};set undo {}
try {
    lassign [::fixtureV2Variants] a b changed
    set current_file [file join $dir source.js]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}b\n";set sourceBytes [encoding convertto utf-8 "a${owl}b\r\n"]
    proc ::nativeImageFixture::currentPath {} {return $::current_file}
    foreach action {valid stale invalidate} {
        ::nativeTxnReset $logical $sourceBytes $current_file
        set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::nativeImageFixture::currentPath]
        set hooks [::spectral_tk_native_image::Images new .t.t ::image_filenames ::image_shrunk]
        set snap [::spectral_tk_anchor::capture .t.t $current_file];set base [$lease inspect {}];set overview [::spectral_tk_image_overview::capture ::image_shrunk]
        set nonce [string repeat [expr {$action eq "valid"?"d":$action eq "stale"?"e":"f"}] 32]
        set item [::nativeTxnItem 1.2 "$action-id" $a]
        set result [::spectral_tk_v2_image_transaction::execute .t.t $lease $hooks ::image_shrunk $snap $base $overview [list $item] $nonce]
        check {[::nativeTxnScopeClean]} {independent image execute closes exact digest scope}
        set undo [::spectral_tk_v2_image_undo::Undo new .t.t $lease $hooks ::image_shrunk $snap $base $overview $result]
        check {[::nativeTxnScopeClean]} {independent undo receipt binding closes exact digest scope}
        set rec [lindex [dict get $result applied] 0];set path [dict get $rec file path]
        switch -- $action {
            valid {
                check {[$undo undo] eq {status undone count 1 retainedSidecars 1}} {actual one-shot exact owned native undo}
                check {[$lease inspect {}] eq $base && [::spectral_tk_image_overview::capture ::image_shrunk] eq $overview} {undo restores full protected state and overview}
                check {[$undo undo] eq {status none}} {receipt consumed once}
            }
            stale {
                ::styleModel::addTag later {-foreground red} {0 1}
                check {[$undo undo] eq {status stale} && [dict get $rec name] in [.t.t image names]} {later rich edit makes undo stale without removing image}
                check {[$undo undo] eq {status none}} {stale attempt cannot retry automatically}
            }
            invalidate {
                $undo invalidate
                check {[$undo undo] eq {status none} && [dict get $rec name] in [.t.t image names]} {explicit observed edit/save invalidates receipt}
            }
        }
        check {[::nativeTxnScopeClean]} {one-shot undo and stale/refused paths close exact digest scope}
        check {[file exists $path] && [read_file_contents $current_file] eq $sourceBytes} {committed stage and compiler source never deleted}
        $undo destroy;set undo {};$hooks destroy;set hooks {};$lease destroy;set lease {}
    }
    puts "Tk local v2 image undo: $checks assertions, no wire grant or stage deletion."
} finally {
    if {$undo ne ""} {$undo destroy}
    if {$hooks ne ""} {$hooks destroy}
    if {$lease ne ""} {$lease destroy}
    file delete -force $dir
}
