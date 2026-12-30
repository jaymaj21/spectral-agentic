# Disposable local fixture: no native Tk display and no real user files.
unset -nocomplain ::env(SPECTRAL_ENABLE_UNSAFE_LEGACY)
source [file join [file dirname [info script]] spectral_cmd_server.tcl]
source [file join [file dirname [info script]] spectral_sip_loopback.tcl]
set checks 0
proc check {condition label} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"}
    incr ::checks
}
proc freePort {} {
    set s [socket -server {} -myaddr 127.0.0.1 0]
    set p [lindex [fconfigure $s -sockname] end];close $s;return $p
}
proc unavailable {p} {
    if {[catch {socket 127.0.0.1 $p} ch]} {return 1}
    close $ch;return 0
}
set p [freePort]; set q [freePort]
while {$p == $q} {set q [freePort]}
try {
    check {[catch {startCmdServer $p} msg] && [string match *disabled* $msg]} {headless default denied}
    check {[unavailable $p] && [::spectral_command_mode::current] eq "none"} {no socket or lease on refusal}
    check {[catch {startCmdServer $p -wrong-flag}]} {unknown opt-in denied}
    check {[catch {startCmdServer $p -unsafe-local-prototype} msg] && [string match *disabled* $msg] && [unavailable $p]} {old headless opt-in cannot bypass process gate}
    set ::env(SPECTRAL_ENABLE_UNSAFE_LEGACY) 1
    check {[startCmdServer $p -unsafe-local-prototype] == $p} {explicit local fixture opt-in}
    set lease $::spectral_cmd_server::modeLeases($p)
    set timer $::spectral_cmd_server::timers($p)
    set deadline $::spectral_cmd_server::deadlines($p)
    check {$deadline>[clock milliseconds] && $deadline<=[clock milliseconds]+600000} {ten minute deadline}
    check {[lindex [fconfigure $::spectral_cmd_server::listeners($p) -sockname] 0] eq "127.0.0.1"} {loopback binding}
    check {[catch {startCmdServer $q -unsafe-local-prototype}] && [unavailable $q]} {second unsafe listener denied}
    set peer [socket 127.0.0.1 $p]
    fconfigure $peer -blocking 0 -translation binary -encoding binary -buffering none
    update
    # Force expiry at the actual read event, not a simulated evaluator.
    set ::spectral_cmd_server::deadlines($p) [expr {[clock milliseconds]-1}]
    puts -nonewline $peer "set ::mustNotRun 1\x00";flush $peer
    set timeout [after 1000 {set ::expiredWait 1}]
    fileevent $peer readable {read $::peer; if {[eof $::peer]} {set ::expiredWait 1}}
    vwait ::expiredWait
    after cancel $timeout
    close $peer;unset peer
    check {![info exists ::mustNotRun] && [unavailable $p] && [::spectral_command_mode::current] eq "none"} {expired accepted socket closes without eval}
    check {[catch {after info $timer}]} {stop cancelled expiry timer}
    startCmdServer $p -unsafe-local-prototype
    ::spectral_cmd_server::expire $p $lease
    check {![unavailable $p] && [::spectral_command_mode::current] eq "legacy"} {stale timer cannot stop new listener}
    set currentLease $::spectral_cmd_server::modeLeases($p)
    # Invoke the exact scheduled callback immediately to exercise its cleanup.
    {*}[lindex [after info $::spectral_cmd_server::timers($p)] 0]
    check {[unavailable $p] && [::spectral_command_mode::current] eq "none"} {scheduled expiry releases socket and mode}
    # Native modal interface double, not proof of real graphical handling.
    proc ::tk_messageBox {args} {
        set ::modalArgs $args
        set ::nested [catch {startCmdServer $::q -unsafe-local-prototype}]
        set ::opposite [catch {::spectral_command_mode::acquire sip}]
        return $::answer
    }
    set ::answer no
    check {[catch {startCmdServer $p -unsafe-local-prototype} msg] && [string match *declined* $msg]} {headless flag cannot bypass modal}
    check {$::nested && $::opposite && [unavailable $p] && [::spectral_command_mode::current] eq "none"} {modal reservation rejects recursive and competing starts}
    check {[lindex $::modalArgs [expr {[lsearch -exact $::modalArgs -default]+1}]] eq "no"} {decline default}
    set ::answer yes
    unset ::env(SPECTRAL_ENABLE_UNSAFE_LEGACY)
    set ::modalArgs {}
    check {[catch {startCmdServer $p} msg] && [string match *disabled* $msg] && $::modalArgs eq {} && [unavailable $p]} {default native gate cannot be bypassed even by consent modal}
    set ::env(SPECTRAL_ENABLE_UNSAFE_LEGACY) 1
    check {[startCmdServer $p] == $p && ![unavailable $p]} {affirmative modal activates one listener}
    unset ::env(SPECTRAL_ENABLE_UNSAFE_LEGACY)
    check {![::spectral_cmd_server::current $p] && [unavailable $p] && [::spectral_command_mode::current] eq "none"} {removing process gate revokes listener and lease}
    set ::env(SPECTRAL_ENABLE_UNSAFE_LEGACY) 1
    check {[startCmdServer $p] == $p} {developer opt-in plus fresh modal required after revoke}
    stopCmdServer $p
    check {[::spectral_command_mode::current] eq "none"} {modal stop releases}
    proc ::winfo {args} {return 0}
    check {[catch {startCmdServer $p} msg] && [string match *closed* $msg] && [unavailable $p]} {closed application during modal refuses}
    check {[::spectral_command_mode::current] eq "none"} {closed modal releases}
    puts "Tcl unsafe prototype consent: $checks assertions, actual sockets and headless native-modal double."
} finally {
    if {[info exists peer]} {catch {close $peer}}
    foreach listener [array names ::spectral_cmd_server::listeners] {catch {stopCmdServer $listener}}
}
