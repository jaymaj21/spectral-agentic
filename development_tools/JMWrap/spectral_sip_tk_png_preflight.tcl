# Fixed bounded local canonical PNG preflight. This is NOT a native
# insertion adapter or listener grant. No received text is evaluated.
if {![llength [info commands ::spectral_sip::readJson]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_sip_protocol.tcl]
}
if {![llength [info commands ::spectral_sip_digest::hashBytes]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_sip_digest.tcl]
}
namespace eval ::spectral_tk_png_preflight {
    variable helperPath [file join [file dirname [file normalize [info script]]] sip_preflight_png.cjs]
}
proc ::spectral_tk_png_preflight::fail {} {
    return -code error -errorcode {SIPTK PNG_PREFLIGHT_REFUSED} {Canonical local PNG preflight refused; no insertion was attempted.}
}
proc ::spectral_tk_png_preflight::field {tree key type} {
    set x [::spectral_sip::field $tree $key]
    if {[::spectral_sip::kind $x] ne $type} {fail}
    return [::spectral_sip::data $x]
}
proc ::spectral_tk_png_preflight::decode {s} {
    if {[string length $s]>524288 || ![regexp {\A[A-Za-z0-9+/]+={0,2}\Z} $s]} {fail}
    set bytes [binary decode base64 -strict $s]
    if {[string length $bytes]>393216 || [binary encode base64 -maxlen 0 $bytes] ne $s} {fail}
    return $bytes
}
proc ::spectral_tk_png_preflight::u32 {bytes at} {
    if {$at<0 || $at+4>[string length $bytes]} {fail}
    scan [binary encode hex [string range $bytes $at [expr {$at+3}]]] %x n
    return $n
}
proc ::spectral_tk_png_preflight::inspectCanonical {bytes width height} {
    # Independent bounded envelope/CRC proof. Full bounded pixel decoding
    # remains the trusted fixed Node canonicalizer's responsibility.
    set len [string length $bytes]
    if {$len<57 || [binary encode hex [string range $bytes 0 7]] ne "89504e470d0a1a0a"} {fail}
    set pos 8
    foreach type {IHDR IDAT IEND} {
        if {$pos+12>$len} {fail}
        set n [u32 $bytes $pos];set end [expr {$pos+12+$n}]
        if {$n>393216 || $end>$len || [string range $bytes [expr {$pos+4}] [expr {$pos+7}]] ne $type} {fail}
        set crc [zlib crc32 [string range $bytes [expr {$pos+4}] [expr {$end-5}]]]
        if {$crc != [u32 $bytes [expr {$end-4}]]} {fail}
        switch -- $type {
            IHDR {
                if {$n!=13 || [u32 $bytes [expr {$pos+8}]]!=$width || [u32 $bytes [expr {$pos+12}]]!=$height ||
                    [binary encode hex [string range $bytes [expr {$pos+16}] [expr {$pos+20}]]] ni {0802000000 0806000000}} {fail}
            }
            IDAT {if {$n==0} {fail}}
            IEND {if {$n!=0 || $end!=$len} {fail}}
        }
        set pos $end
    }
    if {$pos!=$len} {fail}
}
proc ::spectral_tk_png_preflight::verify {payload id answer} {
    # Both trees are strict typed JSON parser output. Check receipt against
    # exact request, bytes, independent digest, dimensions and budget.
    set keys {alt base64 canonicalBytes canonicalSha256 format height id originalSha256 pixels width}
    if {[::spectral_sip::kind $answer] ne "object" || [lsort [dict keys [::spectral_sip::data $answer]]] ne $keys} {fail}
    if {[field $answer format string] ne "spectral-local-png-preflight-v1" || [field $answer id string] ne $id ||
        [field $answer alt string] ne [field $payload alt string] || ![regexp {\A[A-Za-z][A-Za-z0-9_.:-]{0,127}\Z} $id]} {fail}
    set payloadKeys [lsort [dict keys [::spectral_sip::data $payload]]]
    if {$payloadKeys ni {{alt asset kind presentation} {alt asset id kind presentation}} ||
        ([dict exists [::spectral_sip::data $payload] id] && [field $payload id string] ne $id) ||
        [field $payload kind string] ne "media" || [field $payload presentation string] ne "image"} {fail}
    set alt [field $payload alt string]
    if {[::spectral_sip::scalarLength $alt]>1024 || [regexp {[\x00-\x1f\x7f-\x9f\u00a0<>]} $alt]} {fail}
    set asset [::spectral_sip::field $payload asset]
    if {[lsort [dict keys [::spectral_sip::data $asset]]] ne {base64 kind mime sha256} || [field $asset kind string] ne "inline" || [field $asset mime string] ne "image/png"} {fail}
    set original [decode [field $asset base64 string]]
    set originalSha [field $answer originalSha256 string];set canonicalSha [field $answer canonicalSha256 string]
    if {![regexp {\A[0-9a-f]{64}\Z} $originalSha] || ![regexp {\A[0-9a-f]{64}\Z} $canonicalSha] ||
        [field $asset sha256 string] ne $originalSha || [::spectral_sip_digest::hashBytes $original] ne $originalSha} {fail}
    set bytes [decode [field $answer base64 string]]
    set w [field $answer width integer];set h [field $answer height integer];set pixels [field $answer pixels integer]
    if {$w<1 || $h<1 || $w>2048 || $h>2048 || $w*$h>1500000 || $pixels!=$w*$h ||
        [field $answer canonicalBytes integer] != [string length $bytes] || [::spectral_sip_digest::hashBytes $bytes] ne $canonicalSha ||
        [string length $bytes]<33 || [binary encode hex [string range $bytes 0 15]] ne "89504e470d0a1a0a0000000d49484452"} {fail}
    inspectCanonical $bytes $w $h
    return [dict create id $id alt [field $answer alt string] bytes $bytes width $w height $h pixels $pixels originalSha256 $originalSha canonicalSha256 $canonicalSha]
}
proc ::spectral_tk_png_preflight::prepare {payload id} {
    variable helperPath
    set channel {}
    try {
        set request [list object [dict create id [list string $id] payload $payload]]
        set bytes [encoding convertto utf-8 [::spectral_sip::canonical $request]]
        if {[string length $bytes]>1048576} {fail}
        set node [auto_execok node];if {![llength $node]} {fail}
        # Fixed trusted helper, stdin binary typed data, never shell eval.
        set channel [open [list | {*}$node $helperPath] r+]
        fconfigure $channel -encoding binary -translation binary
        puts -nonewline $channel $bytes;flush $channel;chan close $channel write
        set answer [read $channel 1048577]
        if {[string length $answer]>1048576 || ![eof $channel]} {fail}
        close $channel;set channel {}
        return [verify $payload $id [::spectral_sip::readJson $answer]]
    } on error {} {fail} finally {if {$channel ne ""} {catch {close $channel}}}
}
