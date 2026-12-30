# Real disposable loopback listeners in one Tcl interpreter. No user
# files, arbitrary received input outside the fixed legacy regression,
# or external endpoints. Verify both modes and active dispatch leases.
set ::env(SPECTRAL_ENABLE_UNSAFE_LEGACY) 1
source [file join [file dirname [info script]] spectral_cmd_server.tcl]
source [file join [file dirname [info script]] spectral_sip_loopback.tcl]
set checks 0
proc check {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $message"}
    incr ::checks
}
proc freePort {} {
    set ch [socket -server {apply {{ch args} {close $ch}}} -myaddr 127.0.0.1 0]
    set p [lindex [fconfigure $ch -sockname] end];close $ch;return $p
}
proc conflict {script} {
    set code [catch {uplevel 1 $script} msg opts]
    expr {$code && [dict get $opts -errorcode] eq {SPECTRAL COMMAND_MODE_CONFLICT}}
}
oo::class create ::FixtureSession {
    variable revoked
    constructor {} {set revoked 0}
    method isRevoked {} {return $revoked}
    method revoke {} {set revoked 1}
    method handle {frame} {
        # Fixed trusted fixture callback, not evaluation of frame.
        if {$frame ne "fixture"} {error {unexpected fixture data}}
        $::server stop
        set ::during [::spectral_command_mode::current]
        set ::refused [conflict {startCmdServer $::legacyPort -unsafe-local-prototype}]
        set ::done 1
        return "{}"
    }
}
proc connectFrame {port bytes} {
    set ch [socket 127.0.0.1 $port]
    fconfigure $ch -translation binary -encoding binary -buffering none -blocking 0
    puts -nonewline $ch "${bytes}\x00";flush $ch
    return $ch
}
proc awaitDispatch {} {
    set timer [after 3000 {set ::done timeout}]
    if {!$::done} {vwait ::done}
    after cancel $timer
    if {$::done ne "1"} {error {Fixture loopback dispatch timed out.}}
    # The callback sets done while dispatch lease is live; vwait
    # returns only after Tcl finishes that event and finally releases.
}
set legacyPort [freePort];set p2 [freePort]
while {$p2==$legacyPort} {set p2 [freePort]}
set session [::FixtureSession new]
set server {};set peer {};set occupied {}
try {
    check {[::spectral_command_mode::current] eq "none"} {no transport on source}
    startCmdServer $legacyPort -unsafe-local-prototype
    check {[::spectral_command_mode::current] eq "legacy"} {legacy listener owns mode}
    check {[conflict {::spectral_sip_session::Loopback new $session}]} {typed listener cannot start while legacy active}
    check {![$session isRevoked]} {rejected start preserves unstarted local session}
    check {[catch {startCmdServer $p2 -unsafe-local-prototype}]} {second legacy listener refused}
    stopCmdServer $legacyPort
    check {[::spectral_command_mode::current] eq "none"} {last legacy listener releases}
    set server [::spectral_sip_session::Loopback new $session]
    check {[::spectral_command_mode::current] eq "sip"} {typed listener owns mode}
    check {[conflict {startCmdServer $legacyPort -unsafe-local-prototype}]} {legacy listener cannot start while typed listener active}
    # Re-sourcing the shared definitions cannot erase live leases.
    source [file join [file dirname [info script]] spectral_command_mode.tcl]
    check {[::spectral_command_mode::current] eq "sip"} {mode survives module reload}
    # A second secure listener can coexist; closing it must not
    # release the first listener's reservation.
    set session2 [::FixtureSession new]
    set other [::spectral_sip_session::Loopback new $session2]
    $other stop;$other destroy;$session2 destroy
    check {[::spectral_command_mode::current] eq "sip" && [conflict {startCmdServer $p2 -unsafe-local-prototype}]} {multiple SIP listeners retain exclusion}
    set done 0;set refused 0;set during none
    set peer [connectFrame [$server port] fixture]
    awaitDispatch
    check {$during eq "sip" && $refused} {active SIP dispatch holds exclusion even after stopping its listener}
    check {[::spectral_command_mode::current] eq "none"} {dispatch completed and released}
    catch {close $peer};set peer {}
    $server stop;$server destroy;set server {}
    $session destroy;set session [::FixtureSession new]
    # Existing legacy evaluator executes a fixed test script only.
    # It stops its own listener before attempting typed startup.
    startCmdServer $legacyPort -unsafe-local-prototype
    set done 0;set refused 0;set during none
    set script {stopCmdServer $::legacyPort; set ::during [::spectral_command_mode::current]; set ::refused [conflict {::spectral_sip_session::Loopback new $::session}]; set ::done 1}
    set peer [connectFrame $legacyPort $script]
    awaitDispatch
    check {$during eq "legacy" && $refused && ![$session isRevoked]} {in-flight legacy eval holds mode after stopping listener}
    check {[::spectral_command_mode::current] eq "none"} {legacy eval release after completion}
    catch {close $peer};set peer {}
    # Occupied socket causes bind failure, not a permanent mode lock.
    set occupied [socket -server {apply {{ch args} {close $ch}}} -myaddr 127.0.0.1 0]
    set blocked [lindex [fconfigure $occupied -sockname] end]
    check {[catch {startCmdServer $blocked -unsafe-local-prototype}] && [::spectral_command_mode::current] eq "none"} {failed legacy bind releases reservation}
    check {[catch {::spectral_sip_session::Loopback new $session [dict create port $blocked]}] && [::spectral_command_mode::current] eq "none" && ![$session isRevoked]} {failed SIP bind releases reservation without revoking caller session}
    close $occupied;set occupied {}
    set server [::spectral_sip_session::Loopback new $session]
    set sipPort [$server port]
    $server destroy;set server {}
    check {[::spectral_command_mode::current] eq "none"} {destroy releases last listener}
    startCmdServer $legacyPort -unsafe-local-prototype
    stopCmdServer $legacyPort
    check {[::spectral_command_mode::current] eq "none"} {mode reusable after both shutdown paths}
    # Direct leases reject invalid release and wrong mode without
    # weakening ownership. These are internal local functions.
    set token [::spectral_command_mode::acquire legacy]
    check {[catch {::spectral_command_mode::release $token sip}] && [::spectral_command_mode::current] eq "legacy"} {wrong-mode release refused}
    ::spectral_command_mode::release $token legacy
    check {[catch {::spectral_command_mode::release $token legacy}] && [::spectral_command_mode::current] eq "none"} {double release refused}
    puts "Tcl command mode exclusion: $checks assertions, real loopback and reentrant shutdown."
} finally {
    if {$peer ne {}} {catch {close $peer}}
    if {$occupied ne {}} {catch {close $occupied}}
    if {$server ne {}} {catch {$server destroy}}
    catch {$session destroy}
    foreach p [array names ::spectral_cmd_server::listeners] {catch {stopCmdServer $p}}
}
