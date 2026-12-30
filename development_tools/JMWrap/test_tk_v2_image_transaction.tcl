# Actual local stage/anchor/native hook/overview/ownership orchestration
# on independent native Text/photo model. No listener, Save or grant.
set ::spectral_tk_native_image_hooks_fixture_only 1
source [file join [file dirname [info script]] test_tk_native_image_hooks.tcl]
unset ::spectral_tk_native_image_hooks_fixture_only
source [file join [file dirname [info script]] spectral_tk_v2_image_transaction.tcl]
proc ::nativeTxnItem {index id bytes} {
    o target [o kind [s index] index [s $index] space [s source] affinity [s after-rich]] payload [
        o kind [s media] id [s $id] presentation [s image] alt [s "literal $id"] asset [
            o kind [s inline] mime [s image/png] base64 [s [binary encode base64 -maxlen 0 $bytes]] sha256 [s [::spectral_sip_digest::hashBytes $bytes]]
        ]
    ]
}
# Trusted local fault wrapper denies second call before any mutation.
oo::class create ::nativeTxnCleanFailure {
    variable hooks count
    constructor {h} {set hooks $h;set count 0}
    method place {rec at} {incr count;if {$count==2} {error {injected clean refusal}};return [$hooks place $rec $at]}
    method owns {rec} {$hooks owns $rec}
    method remove {rec} {$hooks remove $rec}
}
proc ::nativeTxnReset {logical sourceBytes path} {
    ::bridge::reset $logical;::styleModel::reset
    array unset ::image_shrunk;array set ::image_shrunk {}
    writeBytes $path $sourceBytes
    set b [::spectral_tk_source_guard::openSnapshot $path]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $b source] [dict get $b companion]
}
# Exact scope cleanup is observable but no hashed bytes are retained or logged.
proc ::nativeTxnScopeClean {} {
    namespace eval ::spectral_sip_digest {expr {$scope eq {} && $values eq {} && $charged==0}}
}
if {[info exists ::spectral_tk_v2_image_transaction_fixture_only] && $::spectral_tk_v2_image_transaction_fixture_only} {return}
set checks 0
set dir [file normalize [file join [pwd] "native-v2-txn-[pid]-[clock clicks]"]];file mkdir $dir
set lease {};set hooks {};set fault {}
try {
    lassign [::fixtureV2Variants] a b changed
    set current_file [file join $dir source.js]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}b\n";set sourceBytes [encoding convertto utf-8 "a${owl}b\r\n"]
    proc ::nativeImageFixture::currentPath {} {return $::current_file}
    # Both same-anchor images preserve request order and all old evidence.
    ::nativeTxnReset $logical $sourceBytes $current_file
    set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::nativeImageFixture::currentPath]
    set hooks [::spectral_tk_native_image::Images new .t.t ::image_filenames ::image_shrunk]
    set snap [::spectral_tk_anchor::capture .t.t $current_file]
    set base [$lease inspect {}];set overview [::spectral_tk_image_overview::capture ::image_shrunk]
    set items [list [::nativeTxnItem 1.2 first-id $a] [::nativeTxnItem 1.2 second-id $b]]
    set nonce [string repeat a 32]
    check {[catch {::spectral_tk_v2_image_transaction::execute .t.t $lease $hooks ::image_shrunk $snap $base $overview {} $nonce} reason options] && [dict get $options -errorcode] eq {SIPTK IMAGE_TRANSACTION_REFUSED} && [::nativeTxnScopeClean]} {invalid batch refuses before mutation and closes digest scope}
    set result [::spectral_tk_v2_image_transaction::execute .t.t $lease $hooks ::image_shrunk $snap $base $overview $items $nonce]
    check {[::nativeTxnScopeClean]} {successful transaction closes exact digest scope}
    check {[dict get $result insertedIds] eq {first-id second-id} && [llength [dict get $result applied]]==2} {complete local image transaction receipt}
    set now [::spectral_tk_anchor::capture .t.t $current_file]
    set media [::spectral_tk_image_placement::actualMedia $now]
    check {[lmap m $media {lindex $m 2}] eq [list "spectral_sip_image_${nonce}_1" "spectral_sip_image_${nonce}_2"]} {same-anchor placement in request order}
    check {[read_file_contents $current_file] eq $sourceBytes && [.t.t get 1.0 end-1c] eq $logical} {source exact after local transaction}
    foreach rec [lreverse [dict get $result applied]] {$hooks remove $rec}
    check {[$lease inspect {}] eq $base && [::spectral_tk_image_overview::capture ::image_shrunk] eq $overview} {explicit local reverse owned removal restores all prior evidence}
    $hooks destroy;set hooks {};$lease destroy;set lease {}
    # Clean refusal second placement: transaction proves prior state,
    # reverse-removes owned first image and exact staged files only.
    ::nativeTxnReset $logical $sourceBytes $current_file
    set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::nativeImageFixture::currentPath]
    set hooks [::spectral_tk_native_image::Images new .t.t ::image_filenames ::image_shrunk]
    set fault [::nativeTxnCleanFailure new $hooks]
    set snap [::spectral_tk_anchor::capture .t.t $current_file];set base [$lease inspect {}];set overview [::spectral_tk_image_overview::capture ::image_shrunk]
    set nonce [string repeat b 32]
    check {[catch {::spectral_tk_v2_image_transaction::execute .t.t $lease $fault ::image_shrunk $snap $base $overview $items $nonce} err opts] &&
        [dict get $opts -errorcode] eq {SIPTK IMAGE_TRANSACTION_REFUSED}} {clean refusal exact rollback}
    check {[::nativeTxnScopeClean]} {clean refusal closes exact digest scope}
    check {[$lease inspect {}] eq $base && [::spectral_tk_image_overview::capture ::image_shrunk] eq $overview} {clean rollback restores both complete evidence snapshots}
    if {$::tcl_platform(platform) eq "unix"} {
        check {![llength [glob -nocomplain -directory [file join $dir .spectral] "sip-$nonce-*.png"]]} {only own complete stage removed}
    }
    $fault destroy;set fault {};$hooks destroy;set hooks {};$lease destroy;set lease {}
    # Partial photo state caused by actual bad-thumbnail fault, before a
    # Text cell: cannot claim clean rollback; preserve stage.
    ::nativeTxnReset $logical $sourceBytes $current_file
    set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::nativeImageFixture::currentPath]
    set hooks [::spectral_tk_native_image::Images new .t.t ::image_filenames ::image_shrunk]
    set snap [::spectral_tk_anchor::capture .t.t $current_file];set base [$lease inspect {}];set overview [::spectral_tk_image_overview::capture ::image_shrunk]
    set nonce [string repeat c 32];set ::nativeImageFixture::badThumb 1
    check {[catch {::spectral_tk_v2_image_transaction::execute .t.t $lease $hooks ::image_shrunk $snap $base $overview [lrange $items 0 0] $nonce} err opts] &&
        [dict get $opts -errorcode] eq {SIPTK IMAGE_TRANSACTION_UNCERTAIN}} {partial native photos produce explicit uncertainty}
    check {[::nativeTxnScopeClean]} {uncertain fault closes exact digest scope}
    check {[file exists [file join $dir .spectral "sip-$nonce-0001.png"]] && [read_file_contents $current_file] eq $sourceBytes && [.t.t get 1.0 end-1c] eq $logical} {uncertain stage retained without source write}
    puts "Tk local v2 image transaction: $checks assertions (actual trusted hooks, exact rollback and uncertainty, headless model, no grant)."
} finally {
    set ::nativeImageFixture::badThumb 0
    if {$fault ne ""} {$fault destroy}
    if {$hooks ne ""} {$hooks destroy}
    if {$lease ne ""} {$lease destroy}
    file delete -force $dir
}
