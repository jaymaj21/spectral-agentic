# Headless actual Tcl session tests. No Tk editor or listener opened.
source [file join [file dirname [info script]] spectral_sip_session.tcl]
namespace eval ::mock {
    variable clock 1000
    variable st {}
    variable calls 0
    variable reads 0
    variable notes {}
    variable mode ok
    variable session {}
    variable nested {}
    variable nestedRequest {}
}
proc ::mock::reset {} {
    variable clock; variable st; variable calls; variable reads; variable notes; variable mode; variable nested
    set clock 1000
    set st [dict create documentIdentity binding revision r0 name "test🦉.js" sourceHash [string repeat a 64]]
    set calls 0; set reads 0; set notes {}; set mode ok; set nested {}
}
proc ::mock::now {} {variable clock; return $clock}
proc ::mock::get {} {variable reads; variable st; incr reads; return $st}
proc ::mock::insert {rev items} {
    variable calls; variable notes; variable mode; variable st
    variable session; variable nestedRequest; variable nested
    incr calls
    if {$rev ne [dict get $st revision]} {error {wrong local revision}}
    if {$mode eq "reject"} {return {rejected BAD_TARGET}}
    if {$mode eq "throw"} {error {private detail}}
    if {$mode eq "reenter"} {set nested [$session handle $nestedRequest]}
    if {$mode eq "revoke"} {$session revoke}
    set ids {}
    foreach item $items {
        set p [::spectral_sip::field $item payload]
        lappend notes [::spectral_sip_session::val $p text]
        if {[::spectral_sip_session::has $p id]} {
            lappend ids [::spectral_sip_session::val $p id]
        } else {lappend ids "generated_[llength $notes]"}
    }
    dict set st revision "r$calls"
    if {$mode eq "sourceDrift"} {dict set st sourceHash [string repeat b 64]}
    if {$mode eq "documentDrift"} {dict set st documentIdentity other}
    if {$mode eq "rejectAfter"} {return {rejected BAD_TARGET}}
    if {$mode eq "wrongIds"} {set ids {wrong}}
    if {$mode eq "wrongRevision"} {return [dict create revision bogus insertedIds $ids]}
    return [dict create revision [dict get $st revision] insertedIds $ids]
}
set checks 0
proc check {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAILED: $message"}
    incr ::checks
}
proc fresh {{opts {}}} {
    ::mock::reset
    set s [::spectral_sip_session::Session new ::mock::get ::mock::insert [dict merge {nowPrefix ::mock::now positionKinds {editor-edge index source}} $opts]]
    set ::mock::session $s
    return $s
}
proc s {x} {::spectral_sip_session::s $x}
proc i {x} {::spectral_sip_session::i $x}
proc o {args} {::spectral_sip_session::o {*}$args}
proc val {tree key} {::spectral_sip_session::val $tree $key}
proc field {tree key} {::spectral_sip::field $tree $key}
proc put {tree key value} {
    set d [::spectral_sip::data $tree];dict set d $key $value;return [list object $d]
}
proc wire {tree} {encoding convertto utf-8 [::spectral_sip::canonical $tree]}
proc hello {session {id hello}} {
    o v [i 1] id [s $id] op [s hello] token [s [dict get [$session credentials] token]]
}
proc noteItem {id {target {}} {literal {literal [exec] $env(HOME) 🦉}}} {
    if {$target eq ""} {set target [o kind [s editor-edge] at [s end]]}
    set p [o kind [s note] text [s $literal]]
    if {$id ne ""} {set p [put $p id [s $id]]}
    o target $target payload $p
}
proc insertion {session {id insert} {rev r0} {items {}}} {
    if {$items eq ""} {set items [list [noteItem note_1]]}
    set q [hello $session $id]
    set q [put $q op [s insert]]
    set q [put $q doc [s [dict get [$session credentials] doc]]]
    set q [put $q baseRevision [s $rev]]
    return [put $q items [list array $items]]
}
proc reply {session bytes} {
    set response [$session handle $bytes]
    set t [::spectral_sip::readJson $response]
    check {[::spectral_sip::isResponse $t]} {well-shaped SIP response}
    check {[string first [dict get [$session credentials] token] [::spectral_sip::canonical $t]] < 0} {credential not echoed}
    return $t
}
proc ask {session tree} {reply $session [wire $tree]}
proc err {session tree code} {
    set r [ask $session $tree]
    check {![val $r ok] && [val [field $r error] code] eq $code} "expected $code, got [::spectral_sip::canonical $r]"
    return $r
}
set sess [fresh]
set c [$sess credentials]
check {[string length [dict get $c token]] == 43 && [string length [dict get $c doc]] == 32} {local entropy format}
set h [hello $sess]
set bad [put $h token [s [string repeat A 43]]]
set r [err $sess $bad UNAUTHORIZED]
check {[::spectral_sip::kind [field $r id]] eq "null" && $::mock::reads==1 && $::mock::calls==0} {no authenticated state access}
foreach raw [list {not json} {{"v":1,"v":1}} [binary decode hex c0af]] {
    set r [reply $sess $raw];check {[val [field $r error] code] eq "BAD_JSON"} {malformed frames}
}
err $sess [put $h v [i 2]] BAD_VERSION
err $sess [put $h op [s eval]] BAD_REQUEST
err $sess [put $h id [s [dict get $c token]]] BAD_REQUEST
set r [ask $sess $h]
check {[val $r ok] && [val [field $r result] doc] eq [dict get $c doc]} {bound hello}
check {[val [field $r result] grants] eq {{string rich.insert}} && [val [field $r result] payloadKinds] eq {{string note}}} {narrow grant}
set n [insertion $sess]
err $sess [put $n doc [s other]] UNKNOWN_DOC
set save [o v [i 1] id [s save] op [s save] doc [s [dict get $c doc]] baseRevision [s r0] token [s [dict get $c token]]]
err $sess $save FORBIDDEN
set stale [err $sess [put [put $n id [s stale]] baseRevision [s old]] STALE_REVISION]
check {[val [field $stale error] currentRevision] eq "r0"} {stale receipt}
err $sess [insertion $sess dup r0 [list [noteItem dup] [noteItem dup]]] BAD_REQUEST
set svg [o kind [s svg] svg [s {<svg></svg>}] alt [s diagram]]
err $sess [insertion $sess svg r0 [list [o target [o kind [s editor-edge] at [s end]] payload $svg]]] UNSUPPORTED_CONTENT
set badtarget [o kind [s index] space [s editor] index [s 1.0] affinity [s before-rich]]
err $sess [insertion $sess target r0 [list [noteItem note2 $badtarget]]] BAD_TARGET
err $sess [insertion $sess secret r0 [list [noteItem note2 {} [dict get $c token]]]] BAD_REQUEST
set payload [put [field [noteItem note2] payload] label [s arbitrary]]
err $sess [insertion $sess label r0 [list [o target [o kind [s editor-edge] at [s end]] payload $payload]]] UNSUPPORTED_CONTENT
check {$::mock::calls==0} {preflight failures never mutate}
# Use a new request ID because rejected n used same id under wrong doc.
set n [insertion $sess valid r0 [list [noteItem explicit [o kind [s index] index [s 2.end] space [s source] affinity [s after-rich]]] [noteItem {}]]]
set first [ask $sess $n]
check {[val $first ok] && [val [field $first result] sourceChanged]==0 && [val [field $first result] applied]==2 && $::mock::calls==1} {verified neutral insertion}
check {[lindex $::mock::notes 0] eq {literal [exec] $env(HOME) 🦉}} {literal note data preserved}
set d [::spectral_sip::data $n]
set d2 {};foreach k [lreverse [dict keys $d]] {dict set d2 $k [dict get $d $k]}
set reordered [list object $d2]
check {[ask $sess $reordered] eq $first && $::mock::calls==1} {exact canonical replay}
err $sess [put $n baseRevision [s r1]] ID_CONFLICT
check {$::mock::calls==1} {conflict never remutates}
dict set ::mock::st sourceHash [string repeat b 64]
err $sess $n SESSION_EXPIRED
check {[$sess isRevoked] && $::mock::calls==1} {external source drift revokes even replay}
$sess destroy
foreach mode {sourceDrift documentDrift rejectAfter wrongIds wrongRevision throw revoke} {
    set sess [fresh];set ::mock::mode $mode
    set n [insertion $sess]
    err $sess $n STATE_UNCERTAIN
    check {[$sess isRevoked] && $::mock::calls==1} "revoked on $mode"
    err $sess [put $n id [s retry]] SESSION_EXPIRED
    check {$::mock::calls==1} {uncertain retry cannot dispatch}
    $sess destroy
}
# Distinct local sessions use independent credentials, never Tcl rand.
set a [fresh];set ca [$a credentials];$a destroy
set b [fresh];set cb [$b credentials]
check {[dict get $ca token] ne [dict get $cb token] && [dict get $ca doc] ne [dict get $cb doc]} {independent CSPRNG credentials}
$b destroy
set sess [fresh];set ::mock::mode reject
err $sess [insertion $sess] BAD_TARGET
check {![$sess isRevoked] && $::mock::calls==1} {explicit unchanged refusal}
err $sess [insertion $sess] BAD_TARGET
check {$::mock::calls==1} {refusal is cached}
$sess destroy
set sess [fresh];set ::mock::mode reenter
set ::mock::nestedRequest [wire [insertion $sess nested]]
set r [ask $sess [insertion $sess outer]]
set nested [::spectral_sip::readJson $::mock::nested]
check {[val $r ok] && [val [field $nested error] code] eq "BUSY" && $::mock::calls==1} {reentrant mutation blocked}
$sess destroy
foreach {opts delta} {{idleMs 100} 100 {lifetimeMs 100} 100 {} -1} {
    set sess [fresh $opts];incr ::mock::clock $delta
    err $sess [hello $sess] SESSION_EXPIRED
    check {[$sess isRevoked] && $::mock::calls==0} {expiration or backwards clock}
    $sess destroy
}
set sess [fresh {maxRequests 1}]
check {[val [ask $sess [hello $sess]] ok]} {first ledger request}
err $sess [hello $sess new] SESSION_EXPIRED
check {[$sess isRevoked]} {bounded count cache no eviction}
$sess destroy
set sess [fresh {maxLedgerBytes 65536}]
err $sess [insertion $sess] SESSION_EXPIRED
check {$::mock::calls==0} {reserve reply before mutation}
$sess destroy
set sess [fresh {maxLedgerBytes 68000}]
set big [insertion $sess first r0 [list [noteItem first {} [string repeat x 1100]]]]
check {[val [ask $sess $big] ok] && $::mock::calls==1} {ledger reserves space for first valid insertion}
set next [insertion $sess second r1 [list [noteItem second {} [string repeat x 1100]]]]
err $sess $next SESSION_EXPIRED
check {$::mock::calls==1 && [$sess isRevoked]} {byte budget refuses before dispatch, no eviction}
$sess destroy
set sess [fresh]
for {set n 0} {$n < 64} {incr n} {err $sess [put [hello $sess] token [s [string repeat A 43]]] UNAUTHORIZED}
err $sess [hello $sess] BUSY
incr ::mock::clock 1000
check {[val [ask $sess [hello $sess]] ok]} {rate recovers at new bucket}
$sess destroy
puts "Tcl authenticated session: $checks assertions passed; actual local CSPRNG, strict typed replies, exact replay, bounded grants and uncertainty."
