# Actual experimental local opt-in controller, local UI/clipboard model,
# actual protected candidate and real loopback TCP. No app startup,
# user paths, remote Save or received evaluation. No display.
set ::spectral_sip_bridge_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_persistence_bridge.tcl]
unset ::spectral_sip_bridge_fixture_only
set ::spectral_module_dir [file dirname [file normalize [info script]]]
loadActual spectralTkSipAction
loadActual spectralMarkSipSaved
loadActual spectralMarkSipSaveUncertain
source [file join $::spectral_module_dir spectral_sip_tk_local_control.tcl]
namespace eval ::ctlFixture {
    variable consent no;variable consentAction {};variable clip {original clipboard}
    variable clipFail 0;variable dialogs {};variable number 0
}
proc tk_messageBox {args} {
    lappend ::ctlFixture::dialogs $args
    set k [lsearch -exact $args -type]
    if {$k>=0 && [lindex $args [expr {$k+1}]] eq "yesno"} {
        switch -- $::ctlFixture::consentAction {
            change {set ::current_file [file join $::dir wrong.js]}
            stop {::spectral_tk_control::stop}
        }
        return $::ctlFixture::consent
    }
    return ok
}
proc clipboard {op args} {
    if {$op eq "clear"} {set ::ctlFixture::clip {};return}
    if {$op eq "append" && [lrange $args 0 2] eq {-type STRING --}} {
        if {$::ctlFixture::clipFail} {error {synthetic clipboard failure}}
        set ::ctlFixture::clip [lindex $args 3];return
    }
    error {unknown clipboard only fixed literal append}
}
proc ctlReadable {ch} {
    if {[catch {set chunk [read $ch 65536]}] || [eof $ch] && $chunk eq ""} {set ::ctlDone error;return}
    append ::ctlBuffer $chunk
    set at [string first \x00 $::ctlBuffer]
    if {$at>=0} {set ::ctlDone [expr {$at==[string length $::ctlBuffer]-1 ? "ok" : "error"}]}
}
proc ask {port tree} {
    set ch [socket 127.0.0.1 $port];set t {}
    try {
        fconfigure $ch -blocking 0 -translation binary -encoding binary -buffering none
        set ::ctlDone {};set ::ctlBuffer {}
        fileevent $ch readable [list ctlReadable $ch]
        set t [after 30000 {set ::ctlDone timeout}]
        puts -nonewline $ch "[encoding convertto utf-8 [::spectral_sip::canonical $tree]]\x00";flush $ch
        if {$::ctlDone eq ""} {vwait ::ctlDone}
        check {$::ctlDone eq "ok"} "actual loopback receipt $::ctlDone"
        set r [::spectral_sip::readJson [string range $::ctlBuffer 0 end-1]]
        check {[::spectral_sip::isResponse $r]} {strict response}
        set raw [::spectral_sip::canonical $r]
        check {[string first $::dir $raw]<0 && [string first [v $tree token] $raw]<0} {no credential or local path in response}
        return $r
    } finally {if {$t ne ""} {after cancel $t};catch {fileevent $ch readable {}};catch {close $ch}}
}
proc hello {token id} {o v [list integer 1] id [s $id] op [s hello] token [s $token]}
proc closed {port} {
    if {[catch {set c [socket 127.0.0.1 $port]}]} {return 1}
    close $c;return 0
}
proc openBinding {p} {
    set ::current_file $p
    set b [::spectral_tk_source_guard::openSnapshot $p]
    ::spectral_tk_source_guard::bindOpened .t [dict get $b source] [dict get $b companion]
}
set checks 0;set cwd [pwd];set dir [file normalize [file join [pwd] "sip-local-control-[pid]-[clock clicks]"]]
file mkdir $dir
set hadEnv [info exists ::env(SPECTRAL_EXPERIMENTAL_TK_SIP)]
if {$hadEnv} {set oldEnv $::env(SPECTRAL_EXPERIMENTAL_TK_SIP)}
try {
    unset -nocomplain ::env(SPECTRAL_EXPERIMENTAL_TK_SIP)
    set main [file join $dir {safe document.js}]
    set current_file $main
    set logical "alpha\nbeta;";set raw "alpha\r\nbeta;"
    writeBytes $main $raw;set sidecar [file join $dir {retained note.txt}];writeBytes $sidecar {existing note}
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;set spectral_subfolder .secure-notes
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    ::bridge::reset $logical
    set ::fixture::randQueue {prior}
    insertGeneralFile .t 1.2 $sidecar N
    set initial [hlt:save .t savingToFile];writeBytes "$main.hlt" [encoding convertto utf-8 "$initial\n"]
    openBinding $main
    set originalShape [::bridge::shape];set oldHlt [read_file_contents "$main.hlt"]
    check {[::spectral_command_mode::current] eq "none" && [dict get [::spectral_tk_control::status] status] eq "stopped"} {sourcing never starts a listener}
    check {[dict get [::spectral_tk_control::start] status] eq "disabled" && $::ctlFixture::clip eq "original clipboard" && ![llength $::ctlFixture::dialogs]} {default disabled, no clipboard or prompt}
    spectralTkSipAction start
    check {[string first "disabled" $::ctlFixture::dialogs]>=0 && [::spectral_command_mode::current] eq "none"} {actual app wrapper default off}
    set ::env(SPECTRAL_EXPERIMENTAL_TK_SIP) 1
    set ::ctlFixture::dialogs {}
    check {[dict get [::spectral_tk_control::start] status] eq "cancelled"} {explicit decline}
    check {[::spectral_command_mode::current] eq "none" && $::ctlFixture::clip eq "original clipboard" && ![file exists [file join $dir .secure-notes]]} {decline has no listener, token or sidecar}
    set ::ctlFixture::consent yes;set ::ctlFixture::consentAction change
    check {[dict get [::spectral_tk_control::start] status] eq "refused"} {changed document during confirmation refused}
    check {[::spectral_command_mode::current] eq "none" && $::ctlFixture::clip eq "original clipboard"} {modal change no listener or token}
    openBinding $main;set ::ctlFixture::consentAction stop
    check {[dict get [::spectral_tk_control::start] status] eq "refused" && [::spectral_command_mode::current] eq "none"} {stop during modal cancels the pending start}
    set ::ctlFixture::consentAction {}
    set legacy [::spectral_command_mode::acquire legacy]
    try {
        set before $::ctlFixture::dialogs
        check {[dict get [::spectral_tk_control::start] status] eq "refused" && $::ctlFixture::dialogs eq $before} {legacy mode excluded before consent}
    } finally {::spectral_command_mode::release $legacy legacy}
    set started [::spectral_tk_control::start]
    check {[dict get $started status] eq "active" && [::spectral_command_mode::current] eq "sip"} {approved actual local loopback activated}
    set port [dict get $started port];set token $::ctlFixture::clip
    check {[regexp {\A[A-Za-z0-9_-]{43}\Z} $token] && [string first $token $started]<0 && [string first $token $::ctlFixture::dialogs]<0} {token only to clipboard, not result or dialog}
    check {[dict get [::spectral_tk_control::start] port]==$port && $::ctlFixture::clip eq $token} {second start does not duplicate listener or grant}
    source [file join $::spectral_module_dir spectral_sip_tk_local_control.tcl]
    check {[dict get [::spectral_tk_control::status] port]==$port} {re-sourcing definitions does not orphan active listener}
    set h [ask $port [hello $token hello]]
    check {[v $h ok] && [v [f $h result] grants] eq {{string rich.insert}} && [v [f $h result] payloadKinds] eq {{string note}}} {note-only actual session}
    set doc [v [f $h result] doc];set rev [v [f $h result] revision]
    set literal {note [error MUST_NOT_EVAL] $literal %W 🦉}
    set ::bridge::refusePump 1
    set r [ask $port [o v [list integer 1] id [s put] op [s insert] token [s $token] doc [s $doc] baseRevision [s $rev] items [list array [list [noteItem 1.2 test-note $literal]]]]]
    set ::bridge::refusePump 0
    check {[v $r ok] && ![v [f $r result] sourceChanged] && $modified} {actual protected candidate inserted literal note and marked dirty}
    check {[::bridge::payloads] eq [list {existing note} [encoding convertto utf-8 $literal]] && [read_file_contents $main] eq $raw && [read_file_contents "$main.hlt"] eq $oldHlt} {source and HLT unchanged, literal sidecars}
    set newName [lindex [::bridge::windows] 1]
    check {[bind $newName <ButtonPress-3>] eq {spectral_note_menu_for_widget %W} && [$newName cget -text] eq "N"} {fixed native candidate note context binding}
    set noSave [ask $port [o v [list integer 1] id [s save] op [s save] token [s $token] doc [s $doc] baseRevision [s [v [f $r result] revision]]]]
    check {![v $noSave ok] && [v [f $noSave error] code] eq "FORBIDDEN"} {remote Save not granted}
    set staged [glob -nocomplain -directory [file join $dir .secure-notes] sip-*]
    check {[llength $staged]==1} {one actual sidecar}
    spectralTkSipAction stop
    check {[closed $port] && [::spectral_command_mode::current] eq "none"} {actual Stop closes port and legacy exclusion released}
    set result [::spectral_tk_control::undo]
    check {[dict get $result status] eq "undone" && [::bridge::shape] eq $originalShape && [file exists [lindex $staged 0]]} {retained exact local undo works even after network stopped}
    set next [::spectral_tk_control::start];set port2 [dict get $next port];set token2 $::ctlFixture::clip
    check {$token2 ne $token && [::spectral_command_mode::current] eq "sip"} {fresh local grant new credential}
    set old [ask $port2 [hello $token oldToken]]
    check {![v $old ok] && [v [f $old error] code] eq "UNAUTHORIZED"} {old token denied by new listener}
    # The same-path reopen is a new app generation even when bytes
    # unchanged. The monitor revokes and destroys retired local state.
    openBinding $main
    after cancel $::spectral_tk_control::watcher
    ::spectral_tk_control::monitor $::spectral_tk_control::watchSerial
    check {[closed $port2] && [::spectral_command_mode::current] eq "none" && $::spectral_tk_control::state eq {}} {same-path reopen stops actual transport and old local candidate}
    set ::ctlFixture::clipFail 1
    check {[dict get [::spectral_tk_control::start] status] eq "refused" && [::spectral_command_mode::current] eq "none"} {clipboard failure leaves no listener or transport lease}
    set ::ctlFixture::clipFail 0
    set third [::spectral_tk_control::start];set port3 [dict get $third port]
    [dict get $::spectral_tk_control::state session] revoke
    after cancel $::spectral_tk_control::watcher
    ::spectral_tk_control::monitor $::spectral_tk_control::watchSerial
    check {[closed $port3] && [::spectral_command_mode::current] eq "none"} {expired/revoked session monitored and stopped}
    ::spectral_tk_control::discard
    check {$::spectral_tk_control::state eq {} && $::spectral_tk_control::watcher eq "" && [read_file_contents $main] eq $raw && [read_file_contents "$main.hlt"] eq $oldHlt} {shutdown leaves no monitor or changed original}
    # A saved source with no companion is also a normal binding;
    # candidate creation and local Save must not fabricate/overwrite code.
    set fresh [file join $dir {fresh document.js}]
    writeBytes $fresh $raw;::bridge::reset $logical;openBinding $fresh
    set modified 0;set suppress_modified_events 0;set suppress_clean_modified_events 0
    set s [::spectral_tk_control::start];set port4 [dict get $s port];set token4 $::ctlFixture::clip
    set h [ask $port4 [hello $token4 freshHello]]
    set r [ask $port4 [o v [list integer 1] id [s freshNote] op [s insert] token [s $token4] doc [s [v [f $h result] doc]] baseRevision [s [v [f $h result] revision]] items [list array [list [noteItem 1.1 new-note {fresh literal}]]]]]
    check {[v $r ok] && ![file exists "$fresh.hlt"] && [read_file_contents $fresh] eq $raw} {fresh source no HLT until explicit ordinary Save}
    ::spectral_tk_control::stop
    check {[saveFile .t] && [file exists "$fresh.hlt"] && [read_file_contents $fresh] eq $raw} {actual local Save creates companion without modifying new source}
    check {[plain [readHltText "$fresh.hlt"]] eq $logical} {new HLT exact compiler-visible projection}
    ::spectral_tk_control::discard
    # Separate opt-in current-name Save grant, actual local hook and TCP.
    ::spectral_tk_control::discard
    set fresh [file join $dir {granted named document.js}]
    writeBytes $fresh $raw
    ::bridge::reset $logical
    set current_file $fresh
    set ::fixture::randQueue {save-retained}
    insertGeneralFile .t 1.2 $sidecar N
    set initial [hlt:save .t savingToFile]
    writeBytes "$fresh.hlt" [encoding convertto utf-8 "$initial\n"]
    openBinding $fresh
    set modified 0;set suppress_clean_modified_events 0;set suppress_modified_events 0
    set ::ctlFixture::consent no
    check {[dict get [::spectral_tk_control::start 1] status] eq "cancelled"} {separate Save grant decline}
    set ::ctlFixture::consent yes
    set active [::spectral_tk_control::start 1]
    check {[dict get $active status] eq "active" && [dict get $active saveGrant]} {explicit Save grant active}
    set gport [dict get $active port];set gtoken $::ctlFixture::clip
    check {[dict get [::spectral_tk_control::start] status] eq "refused" && $::ctlFixture::clip eq $gtoken} {cannot silently switch grant}
    set h [ask $gport [hello $gtoken grant]]
    check {[lmap g [v [f $h result] grants] {::spectral_sip::data $g}] eq {rich.insert document.save}} {actual TCP advertised independently granted Save}
    set gd [v [f $h result] doc];set gr [v [f $h result] revision]
    set before [::spectral_tk_source_guard::snapshot $fresh]
    set ::bridge::refusePump 1;set beforePumps $::bridge::pumps
    set insertion [o v [list integer 1] id [s ins] token [s $gtoken] op [s insert] doc [s $gd] baseRevision [s $gr] items [list array [list [noteItem 2.3 save_note {literal [exec] note}]]]]
    set r [ask $gport $insertion]
    check {[v $r ok] && $modified} {actual remote note dirty}
    set revision [v [f $r result] revision]
    set save [o v [list integer 1] id [s save] token [s $gtoken] op [s save] doc [s $gd] baseRevision [s $revision]]
    set res [ask $gport $save]
    check {[v $res ok] && [v [f $res result] rich] eq "saved" && [v [f $res result] source] eq "already-current" &&
        [v [f $res result] revision] eq $revision && !$modified && $::bridge::pumps==$beforePumps &&
        [::spectral_tk_source_guard::snapshot $fresh] eq $before} "actual current-name Save callback: [::spectral_sip::canonical $res]"
    set hlt [readHltText "$fresh.hlt"]
    check {[plain $hlt] eq $logical && [::bridge::payloads] eq [list {existing note} {literal [exec] note}]} {actual literal notes and source preserved}
    set saved [::spectral_tk_source_guard::companionSnapshot $fresh]
    check {[ask $gport $save] eq $res && [::spectral_tk_source_guard::companionSnapshot $fresh] eq $saved} {real TCP replay does not replace persisted companion}
    # Let only the event loop finish the clean-state idle bookkeeping.
    set ::grantIdle 0;after idle {set ::grantIdle 1};vwait ::grantIdle
    set noOp [o v [list integer 1] id [s noOp] token [s $gtoken] op [s save] doc [s $gd] baseRevision [s $revision]]
    set r [ask $gport $noOp]
    check {[v $r ok] && [v [f $r result] status] eq "already-saved" && [::spectral_tk_source_guard::companionSnapshot $fresh] eq $saved} {actual no-op with current companion}
    set ::grantIdle 0;after idle {set ::grantIdle 1};vwait ::grantIdle
    check {[dict get [::spectral_tk_control::undo] status] eq "none"} {no stale undo after persistence}
    # Same source bytes, replaced HLT identity/data: reject, do not overwrite.
    writeBytes "$fresh.hlt" {external unrelated companion edit}
    set stale [o v [list integer 1] id [s stale] token [s $gtoken] op [s save] doc [s $gd] baseRevision [s $revision]]
    set r [ask $gport $stale]
    check {![v $r ok] && [read_file_contents "$fresh.hlt"] eq {external unrelated companion edit} &&
        [::spectral_tk_source_guard::snapshot $fresh] eq $before} {external companion retained, no source write}
    ::spectral_tk_control::discard
    # Inject a post-persistence acknowledgement failure in a fresh pair.
    # Source bytes/identity and the actually committed HLT must survive;
    # report uncertainty, restore dirty indicator, revoke, no retry.
    set fresh [file join $dir {unconfirmed document.js}]
    set current_file $fresh
    writeBytes $fresh $raw
    ::bridge::reset $logical
    set initial [hlt:save .t savingToFile]
    writeBytes "$fresh.hlt" [encoding convertto utf-8 "$initial\n"]
    openBinding $fresh
    set modified 0;set suppress_clean_modified_events 0;set suppress_modified_events 0
    set active [::spectral_tk_control::start 1]
    check {[dict get $active status] eq "active"} {fresh separate grant}
    set gport [dict get $active port];set gtoken $::ctlFixture::clip
    set h [ask $gport [hello $gtoken newgrant]]
    set gd [v [f $h result] doc];set gr [v [f $h result] revision]
    set before [::spectral_tk_source_guard::snapshot $fresh]
    set ins [o v [list integer 1] id [s ins] token [s $gtoken] op [s insert] doc [s $gd] baseRevision [s $gr] items [list array [list [noteItem 2.3 retained {uncertain receipt note}]]]]
    set r [ask $gport $ins];check {[v $r ok]} {insert before injected failure}
    set revision [v [f $r result] revision]
    rename spectralMarkSipSaved spectralMarkSipSavedOriginal
    proc spectralMarkSipSaved {args} {spectralMarkSipSavedOriginal {*}$args;return 0}
    try {
        set save [o v [list integer 1] id [s save] token [s $gtoken] op [s save] doc [s $gd] baseRevision [s $revision]]
        set r [ask $gport $save]
        check {![v $r ok] && [v [f $r error] code] eq "STATE_UNCERTAIN" && $modified &&
            [dict get $::bridge::colors toppos] eq "orange" &&
            [::spectral_tk_source_guard::snapshot $fresh] eq $before} {postwrite uncertainty marked dirty, source intact}
        set final [::spectral_tk_source_guard::companionSnapshot $fresh]
        check {[plain [readHltText "$fresh.hlt"]] eq $logical && [::bridge::payloads] eq {{uncertain receipt note}}} {actual persisted HLT and sidecar retained}
        # Real loopback refuses further traffic or shuts down after
        # uncertainty. Do not retry a possibly completed operation.
        set ::grantStopped 0;after 1200 {set ::grantStopped 1};vwait ::grantStopped
        check {[dict get [::spectral_tk_control::status] status] eq "stopped" && [closed $gport] &&
            [::spectral_tk_source_guard::companionSnapshot $fresh] eq $final} {uncertain transport revoked and exact persisted HLT retained}
    } finally {
        rename spectralMarkSipSaved {}
        rename spectralMarkSipSavedOriginal spectralMarkSipSaved
    }
    ::spectral_tk_control::stop
    set ::bridge::refusePump 0
    puts "Tk experimental SIP controller: $checks assertions (actual loopback, consent/clipboard model, protected candidate, stop/revoke, retained local undo)."
} finally {
    catch {::spectral_tk_control::discard}
    if {$hadEnv} {set ::env(SPECTRAL_EXPERIMENTAL_TK_SIP) $oldEnv} else {unset -nocomplain ::env(SPECTRAL_EXPERIMENTAL_TK_SIP)}
    cd $cwd
    foreach btn [dict keys $::fixture::buttons] {catch {destroy $btn}}
    file delete -force $dir
}
