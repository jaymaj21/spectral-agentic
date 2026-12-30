# Shared bounded local SHA-256 bridge. No Tk/UI, network, arbitrary path,
# untrusted command execution or eval. Fixed shipped Node stdin digest helper.
namespace eval ::spectral_sip_digest {
    variable helperPath [file join [file dirname [file normalize [info script]]] sip_hash_bytes.cjs]
    # Exact-byte memoization exists only inside one trusted synchronous
    # local operation. No persisted cache, revision or file identity cache.
    variable scope {}
    variable sequence 0
    variable values {}
    variable charged 0
    variable helperBinding {}
    variable scopeInvalid 0
}
proc ::spectral_sip_digest::fail {message} {
    return -code error -errorcode {SIPDIGEST UNVERIFIED} $message
}
proc ::spectral_sip_digest::beginScopeIfAbsent {} {
    variable scope;variable sequence;variable values;variable charged;variable helperBinding;variable scopeInvalid
    if {$scope ne {}} {return {}}
    set scope [incr sequence]
    set values {};set charged 0;set helperBinding {};set scopeInvalid 0
    return $scope
}
proc ::spectral_sip_digest::endScope {owned} {
    variable scope;variable values;variable charged;variable helperBinding;variable scopeInvalid
    if {$owned eq {}} {return}
    # Clear even on an unexpected token mismatch; never retain bytes
    # after the outer trusted operation exits or unwinds with an error.
    set scope {};set values {};set charged 0;set helperBinding {};set scopeInvalid 0
}
proc ::spectral_sip_digest::currentHelperBinding {node path} {
    if {![file isfile $path] || [catch {file stat $path st}]} {fail {Local SHA-256 helper unavailable.}}
    return [list $node [file normalize $path] $st(dev) $st(ino) $st(size) $st(mtime) $st(ctime)]
}
proc ::spectral_sip_digest::hashBytes {bytes} {
    variable helperPath;variable scope;variable values;variable charged;variable helperBinding;variable scopeInvalid
    if {[string length $bytes] > 4194304} {fail {Local digest input limit.}}
    set node [auto_execok node]
    if {![llength $node]} {if {$scope ne {}} {set scopeInvalid 1;set values {};set charged 0};fail {Local SHA-256 helper unavailable.}}
    # Even an exact cache hit checks the fixed helper is still present
    # with its locally observed identity and the same Node command.
    set key {};set useCache 0
    if {$scope ne {}} {
        if {$scopeInvalid} {fail {Local digest scope is no longer verified.}}
        if {[catch {currentHelperBinding $node $helperPath} binding] || ($helperBinding ne {} && $helperBinding ne $binding)} {
            set scopeInvalid 1;set values {};set charged 0
            fail {Local SHA-256 helper changed during operation.}
        }
        set helperBinding $binding
        if {[string length $bytes]<=65536} {
            set key [binary encode base64 -maxlen 0 $bytes]
            if {[dict exists $values $key]} {return [dict get $values $key]}
            set useCache [expr {[dict size $values]<128 && $charged+[string length $key]<=1048576}]
        }
    }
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
        set result [string range $answer 0 63]
        if {$useCache} {
            if {[currentHelperBinding $node $helperPath] ne $helperBinding} {set scopeInvalid 1;set values {};set charged 0;fail {Local SHA-256 helper changed during operation.}}
            dict set values $key $result
            incr charged [string length $key]
        }
        return $result
    } on error {} {
        if {$scope ne {}} {set scopeInvalid 1;set values {};set charged 0}
        fail {Local source digest could not be verified.}
    } finally {
        if {$channel ne ""} {catch {close $channel}}
    }
}
