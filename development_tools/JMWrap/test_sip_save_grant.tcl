# Isolated contract tests: real session + strict production parser,
# fixed trusted callback fixture only. Not actual persistence.
source [file join [file dirname [info script]] spectral_sip_session.tcl]
namespace import ::spectral_sip_session::*
proc s {x} {::spectral_sip_session::s $x}
proc i {x} {::spectral_sip_session::i $x}
proc o {args} {::spectral_sip_session::o {*}$args}
proc f {t k} {::spectral_sip::field $t $k}
proc v {t k} {::spectral_sip_session::val $t $k}
set count 0
proc check {expr message} {
    if {![uplevel 1 [list expr $expr]]} {error "FAILED $message"}
    incr ::count
}
proc now {} {return $::time}
proc state {} {return $::doc}
proc unusedInsert {args} {error {Unexpected insert}}
proc persist {rev} {
    incr ::calls
    check {$rev eq [dict get $::doc revision]} {exact local revision passed}
    switch -- $::mode {
        saved {return {source already-current rich saved status saved}}
        current {return {source already-current rich already-current status already-saved}}
        refuse {return {errorCode SAVE_REQUIRES_USER saveState {source confirmed rich not-attempted recoveryAvailable 0}}}
        partial {return {errorCode SAVE_PARTIAL saveState {source confirmed rich unconfirmed recoveryAvailable 1}}}
        falseSource {return {source saved rich saved status saved}}
        falseStatus {return {source already-current rich saved status already-saved}}
        falseFailure {return {errorCode SAVE_REQUIRES_USER saveState {source confirmed rich confirmed recoveryAvailable 0}}}
        falsePartial {return {errorCode SAVE_PARTIAL saveState {source confirmed rich confirmed recoveryAvailable 0}}}
        falseUnconfirmed {return {errorCode SAVE_UNCONFIRMED saveState {source confirmed rich not-attempted recoveryAvailable 0}}}
        falseUncertain {return {errorCode STATE_UNCERTAIN saveState {source confirmed rich confirmed recoveryAvailable 0}}}
        badBool {return {errorCode SAVE_REQUIRES_USER saveState {source confirmed rich not-attempted recoveryAvailable yes}}}
        unknown {return {errorCode UNKNOWN saveState {source confirmed rich unconfirmed recoveryAvailable 1}}}
        hidden {return {source already-current rich saved status saved path /secret}}
        drift {dict set ::doc revision r1;return {source already-current rich saved status saved}}
        sourceDrift {dict set ::doc sourceHash [string repeat b 64];return {source already-current rich saved status saved}}
        nameDrift {dict set ::doc name changed;return {source already-current rich saved status saved}}
        expired {incr ::time 9999999;return {source already-current rich saved status saved}}
        revoke {$::sess revoke;return {source already-current rich saved status saved}}
        throws {error {private path must not echo}}
    }
}
proc start {{grant 0} {mode saved}} {
    set ::time 1000;set ::calls 0;set ::mode $mode
    set ::doc [dict create documentIdentity opaque name prog.tcl revision r0 sourceHash [string repeat a 64]]
    set opts {nowPrefix now}
    if {$grant} {dict set opts savePrefix persist}
    set ::sess [::spectral_sip_session::Session new state unusedInsert $opts]
}
proc request {op {id req} {rev r0} {extra {}}} {
    set c [$::sess credentials]
    set t [o v [i 1] id [s $id] token [s [dict get $c token]] op [s $op]]
    if {$op eq "save"} {set t [o {*}[::spectral_sip::data $t] doc [s [dict get $c doc]] baseRevision [s $rev] {*}$extra]}
    set reply [$::sess handle [encoding convertto utf-8 [::spectral_sip::canonical $t]]]
    set response [::spectral_sip::readJson $reply]
    check {[::spectral_sip::isResponse $response]} {strict typed response}
    check {[string first [dict get $c token] $reply]<0 && [string first /secret $reply]<0 && [string first {private path} $reply]<0} {no token or local details}
    return $response
}
proc code {r expected} {check {![v $r ok] && [v [f $r error] code] eq $expected} "expected $expected"}
start
set r [request hello hi]
check {[lmap e [v [f $r result] grants] {::spectral_sip::data $e}] eq {rich.insert}} {note-only default}
code [request save] FORBIDDEN
check {$::calls==0} {no local callback}
$::sess destroy
start 1
set r [request hello hi]
check {[lmap e [v [f $r result] grants] {::spectral_sip::data $e}] eq {rich.insert document.save}} {separate local save grant}
code [request save stale rOld] STALE_REVISION
code [request save path r0 [list path [s /tmp/evil]]] BAD_REQUEST
check {$::calls==0} {stale/path before callback}
set r [request save first]
check {[v $r ok] && [v [f $r result] status] eq "saved" && [v [f $r result] savedRevision] eq "r0" && [v [f $r result] source] eq "already-current" && [v [f $r result] name] eq "prog.tcl" && $::calls==1} {exact success}
check {[request save first] eq $r && $::calls==1} {replay no write}
code [request save first other] ID_CONFLICT
set ::mode current
set r [request save second]
check {[v $r ok] && [v [f $r result] status] eq "already-saved" && $::calls==2} {verified no-op}
$::sess destroy
start 1 refuse
set r [request save]
code $r SAVE_REQUIRES_USER
check {[v [f [f $r error] saveState] source] eq "confirmed" && ![$::sess isRevoked]} {unchanged local refusal}
check {[request save] eq $r && $::calls==1} {refusal exact replay}
$::sess destroy
start 1 partial
set r [request save]
code $r SAVE_PARTIAL
check {[v [f [f $r error] saveState] recoveryAvailable] && [$::sess isRevoked]} {partial failure revokes}
code [request save] SESSION_EXPIRED
check {$::calls==1} {uncertain no retry}
$::sess destroy
foreach mode {falseSource falseStatus falseFailure falsePartial falseUnconfirmed falseUncertain badBool unknown hidden drift sourceDrift nameDrift expired revoke throws} {
    start 1 $mode
    code [request save] STATE_UNCERTAIN
    check {[$::sess isRevoked] && $::calls==1} "revoked $mode"
    code [request save] SESSION_EXPIRED
    check {$::calls==1} "no repeated save $mode"
    $::sess destroy
}
puts "Tcl bounded Save grant prototype: $count assertions passed."
