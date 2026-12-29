# Test-only fixed hex/stdin driver for independent Python coordinates.
source [file join [file dirname [info script]] spectral_sip_tk_anchors.tcl]
fconfigure stdin -encoding ascii -translation lf
fconfigure stdout -encoding ascii -translation lf
while {[gets stdin line] >= 0} {
    if {![regexp {\A([0-9a-f]*) ([0-9a-f]+)\Z} $line -> src tar]} {error {Invalid test record}}
    set projection [::spectral_tk_anchor::sourceProjection [binary decode hex $src]]
    set target [::spectral_sip::readJson [binary decode hex $tar]]
    set answer [::spectral_tk_anchor::targetOffset [dict get $projection text] $target]
    puts $answer
}
