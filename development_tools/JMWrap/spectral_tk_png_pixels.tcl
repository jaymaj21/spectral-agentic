# Bounded fixed typed local bridge for exact decoded RGBA sample identity.
# Separate from v1 PNG transport canonicalizer; no grant or file writes.
if {![llength [info commands ::spectral_tk_png_preflight::prepare]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_sip_tk_png_preflight.tcl]
}
namespace eval ::spectral_tk_png_pixels {
    variable helperPath [file join [file dirname [file normalize [info script]]] sip_preflight_png_pixels.cjs]
}
proc ::spectral_tk_png_pixels::fail {} {
    return -code error -errorcode {SIPTK PNG_PIXEL_PROOF_REFUSED} {Exact decoded PNG sample identity could not be verified.}
}
proc ::spectral_tk_png_pixels::verify {bytes answer} {
    if {[string length $bytes]<33 || [string length $bytes]>393216 || [binary encode hex [string range $bytes 0 15]] ne "89504e470d0a1a0a0000000d49484452"} {fail}
    if {[::spectral_sip::kind $answer] ne "object" ||
        [lsort [dict keys [::spectral_sip::data $answer]]] ne {format height originalBytes originalSha256 pixelSha256 pixels width}} {fail}
    set field ::spectral_tk_png_preflight::field
    set sha [{*}$field $answer originalSha256 string]
    set pixelSha [{*}$field $answer pixelSha256 string]
    set w [{*}$field $answer width integer];set h [{*}$field $answer height integer]
    if {[{*}$field $answer format string] ne "spectral-png-rgba-v2" ||
        [{*}$field $answer originalBytes integer]!=[string length $bytes] ||
        ![regexp {\A[0-9a-f]{64}\Z} $sha] || $sha ne [::spectral_sip_digest::hashBytes $bytes] ||
        ![regexp {\A[0-9a-f]{64}\Z} $pixelSha] ||
        $w<1 || $h<1 || $w>2048 || $h>2048 || $w*$h>1048576 ||
        $w!=[::spectral_tk_png_preflight::u32 $bytes 16] || $h!=[::spectral_tk_png_preflight::u32 $bytes 20] ||
        [{*}$field $answer pixels integer]!=$w*$h} {fail}
    dict create originalSha256 $sha pixelSha256 $pixelSha width $w height $h pixels [expr {$w*$h}]
}
proc ::spectral_tk_png_pixels::prepare {bytes} {
    variable helperPath
    set channel {}
    try {
        if {[string length $bytes]<33 || [string length $bytes]>393216} {fail}
        set request [list object [dict create base64 [list string [binary encode base64 -maxlen 0 $bytes]] sha256 [list string [::spectral_sip_digest::hashBytes $bytes]]]]
        set raw [encoding convertto utf-8 [::spectral_sip::canonical $request]]
        if {[string length $raw]>1048576} {fail}
        set node [auto_execok node];if {![llength $node]} {fail}
        set channel [open [list | {*}$node $helperPath] r+]
        fconfigure $channel -encoding binary -translation binary
        puts -nonewline $channel $raw;flush $channel;chan close $channel write
        set answer [read $channel 2049]
        if {[string length $answer]>2048 || ![eof $channel]} {fail}
        close $channel;set channel {}
        return [verify $bytes [::spectral_sip::readJson $answer]]
    } on error {} {fail} finally {if {$channel ne ""} {catch {close $channel}}}
}
