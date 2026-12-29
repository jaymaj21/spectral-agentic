source [file join [file dirname [info script]] spectral_sip_loopback.tcl]
namespace eval ::fixture {variable revision r0;variable count 0;variable notes {};variable done 0}
proc ::fixture::get {} {
    variable revision
    return [dict create documentIdentity fixture revision $revision name "fixture🦉.js" sourceHash [string repeat a 64]]
}
proc ::fixture::insert {rev items} {
    variable revision; variable count; variable notes
    if {$rev ne $revision} {error {local stale}}
    incr count
    set ids {}
    foreach item $items {
        set p [::spectral_sip::field $item payload]
        lappend notes [::spectral_sip_session::val $p text]
        if {[::spectral_sip_session::has $p id]} {lappend ids [::spectral_sip_session::val $p id]} else {lappend ids "generated_[llength $notes]"}
    }
    set revision "r$count"
    return [dict create revision $revision insertedIds $ids]
}
proc ::fixture::control {} {
    if {[gets stdin line] >= 0 && $line eq "stop"} {set ::fixture::done 1}
    if {[eof stdin]} {set ::fixture::done 1}
}
set session [::spectral_sip_session::Session new ::fixture::get ::fixture::insert {positionKinds {editor-edge source index}}]
set server [::spectral_sip_session::Loopback new $session {maxClients 4 timeoutMs 2500}]
set c [$session credentials]
puts "[dict get $c token] [dict get $c doc] [$server port]";flush stdout
fconfigure stdin -blocking 0
fileevent stdin readable ::fixture::control
vwait ::fixture::done
$server stop
$server destroy
$session destroy
