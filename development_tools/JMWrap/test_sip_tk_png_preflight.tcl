# Actual local helper subprocess / typed response validation only. No Tk,
# socket, listener grant, source change or native media insertion.
source [file join [file dirname [info script]] spectral_sip_tk_png_preflight.tcl]
set count 0
proc check {condition} {global count;if {![uplevel 1 [list expr $condition]]} {error "Assertion failed: $condition"};incr count}
proc S {s} {list string $s}
proc I {n} {list integer $n}
proc O {args} {list object [dict create {*}$args]}
proc change {tree key value} {set d [::spectral_sip::data $tree];dict set d $key $value;return [list object $d]}
set b64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==
set sha cd30d0ce44bdd5b3d5df331ccce2df325d05546b54f21003d15b8e2cb2720615
set alt [encoding convertfrom utf-8 [binary decode hex 416c7420f09fa68920ceb1207b6e6f206576616c7d]]
set asset [O kind [S inline] mime [S image/png] base64 [S $b64] sha256 [S $sha]]
set payload [O kind [S media] presentation [S image] alt [S $alt] asset $asset id [S local-image]]
set result [::spectral_tk_png_preflight::prepare $payload local-image]
check {[dict get $result id] eq "local-image"}
check {[dict get $result alt] eq $alt}
check {[dict get $result width]==1 && [dict get $result height]==1 && [dict get $result pixels]==1}
check {[dict get $result originalSha256] eq $sha}
check {[::spectral_sip_digest::hashBytes [dict get $result bytes]] eq [dict get $result canonicalSha256]}
set payloadNoId [O kind [S media] presentation [S image] alt [S $alt] asset $asset]
check {[dict get [::spectral_tk_png_preflight::prepare $payloadNoId generated-id] id] eq "generated-id"}
foreach bad [list [change $payload alt [S {<invalid>}]] [change $payload asset [change $asset sha256 [S [string repeat 0 64]]]] \
 [change $payload asset [change $asset mime [S image/jpeg]]] [change $payload asset [change $asset base64 [S AB==]]] \
 [change $payload asset [change $asset path [S {not a permitted path}]]] [change $payload id [S other]] [change $payload kind [S note]]] {
    check {[catch {::spectral_tk_png_preflight::prepare $bad local-image}]}
}
# Deliberately forged local response; independent exact fields/digests and
# pixel dimensions must reject, even if the helper response looks valid.
set canonical [dict get $result bytes];set reply [O format [S spectral-local-png-preflight-v1] id [S local-image] alt [S $alt] base64 [S [binary encode base64 -maxlen 0 $canonical]] \
 width [I 1] height [I 1] originalSha256 [S $sha] canonicalSha256 [S [dict get $result canonicalSha256]] canonicalBytes [I [string length $canonical]] pixels [I 1]]
check {[dict get [::spectral_tk_png_preflight::verify $payload local-image $reply] bytes] eq $canonical}
foreach bad [list [change $reply id [S other]] [change $reply alt [S other]] [change $reply width [I 2]] [change $reply canonicalBytes [I 0]] \
 [change $reply canonicalSha256 [S [string repeat 0 64]]] [change $reply extra [S {arbitrary path}]] [change $reply base64 [S AB==]]] {
    check {[catch {::spectral_tk_png_preflight::verify $payload local-image $bad}]}
}
# Even matching a forged digest is not sufficient if the static PNG
# envelope is altered. Scramble final CRC and recompute its transport hash.
set altered [string replace $canonical end end [binary decode hex 00]]
if {$altered eq $canonical} {set altered [string replace $canonical end end [binary decode hex 01]]}
set forged [change [change $reply base64 [S [binary encode base64 -maxlen 0 $altered]]] canonicalSha256 [S [::spectral_sip_digest::hashBytes $altered]]]
check {[catch {::spectral_tk_png_preflight::verify $payload local-image $forged}]}
# Strict parser must not accept duplicate response keys.
check {[catch {::spectral_sip::readJson {{"id":"x","id":"y"}}}]}
puts "Tk local typed PNG preflight: $count assertions, actual fixed Node subprocess, no grant or native insertion."
