# Read-only independent oracle driver. All stdin fields are bounded
# hexadecimal test data, never evaluated as Tcl.
source [file join [file dirname [info script]] spectral_tk_source_guard.tcl]
proc unhex {s} {if {$s eq "-"} {return ""};binary decode hex $s}
set count 0
while {[gets stdin line]>=0} {
    lassign [split $line " "] mode rawHex newHex expected
    set bytes [unhex $rawHex]
    if {$mode eq "D"} {
        set ok [expr {![catch {::spectral_tk_source_guard::decode $bytes}]}]
        if {$ok != $newHex} {error "decode oracle mismatch at case $count"}
    } elseif {$mode eq "P"} {
        set raw [::spectral_tk_source_guard::decode $bytes]
        set o [dict create exists 1 bytes $bytes raw $raw logical [::spectral_tk_source_guard::logical $raw]]
        set new [::spectral_tk_source_guard::decode [unhex $newHex]]
        set refused [catch {set result [::spectral_tk_source_guard::planBytes $o $new]} msg opts]
        if {$expected eq "REJECT"} {
            if {!$refused || [dict get $opts -errorcode] ne {SPECTRAL MIXED_EOL_AMBIGUOUS}} {error "expected unambiguous EOL refusal $count"}
        } elseif {$refused || $result ne [unhex $expected]} {error "raw byte plan mismatch at case $count"}
    } else {error "Unknown offline test mode"}
    incr count
}
puts "$count exact independent source-save cases passed"
