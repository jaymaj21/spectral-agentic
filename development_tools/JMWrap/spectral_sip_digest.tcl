# Shared bounded local SHA-256 bridge. No Tk/UI, network, arbitrary path,
# untrusted command execution or eval. Fixed shipped Node stdin digest helper.
namespace eval ::spectral_sip_digest {
    variable helperPath [file join [file dirname [file normalize [info script]]] sip_hash_bytes.cjs]
}
proc ::spectral_sip_digest::fail {message} {
    return -code error -errorcode {SIPDIGEST UNVERIFIED} $message
}
proc ::spectral_sip_digest::hashBytes {bytes} {
    variable helperPath
    if {[string length $bytes] > 4194304} {fail {Local digest input limit.}}
    set node [auto_execok node]
    if {![llength $node]} {fail {Local SHA-256 helper unavailable.}}
    set channel {}
    try {
        set channel [open [list | {*}$node $helperPath] r+]
        fconfigure $channel -encoding binary -translation binary
        puts -nonewline $channel $bytes
        flush $channel
        chan close $channel write
        set answer [read $channel 66]
        if {![regexp {\A[0-9a-f]{64}\n\Z} $answer] || ![eof $channel]} {error {invalid digest}}
        close $channel; set channel {}
        return [string range $answer 0 63]
    } on error {} {
        fail {Local source digest could not be verified.}
    } finally {
        if {$channel ne ""} {catch {close $channel}}
    }
}
