# Test transport only. This process reads hex test cases from stdin,
# never starts a listener. Not an application command interface.
source [file join [file dirname [info script]] spectral_sip_protocol.tcl]
fconfigure stdin -encoding ascii -translation lf
fconfigure stdout -encoding ascii -translation lf
while {[gets stdin line] >= 0} {
    if {![regexp {\A(read|request|response) ([0-9a-f]*)\Z} $line -> mode hex]} {error "Invalid test driver record."}
    set bytes [binary decode hex $hex]
    if {[catch {
        if {$mode eq "request"} {
            set tree [::spectral_sip::parseRequest $bytes]
        } else {
            set tree [::spectral_sip::readJson $bytes]
            if {$mode eq "response" && ![::spectral_sip::isResponse $tree]} {
                ::spectral_sip::fail BAD_RESPONSE {Response rejected.}
            }
        }
        set output [binary encode hex [encoding convertto utf-8 [::spectral_sip::canonical $tree]]]
    } msg opts]} {
        set ec [dict get $opts -errorcode]
        if {[llength $ec] != 2 || [lindex $ec 0] ne "SIP"} {
            puts stderr "Unexpected Tcl failure: $msg\n[dict get $opts -errorinfo]"
            exit 1
        }
        puts "ERR [lindex $ec 1]"
    } else {puts "OK $output"}
}
