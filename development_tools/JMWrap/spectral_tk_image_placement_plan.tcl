# Local read-only placement proof for future native image adapter.
# No widget edits, staging, file writes, listener or grant.
if {![llength [info commands ::spectral_tk_anchor::resolveBatch]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_sip_tk_anchors.tcl]
}
namespace eval ::spectral_tk_image_placement {}
proc ::spectral_tk_image_placement::fail {} {
    return -code error -errorcode {SIPTK IMAGE_PLACEMENT_REFUSED} {Native image placement could not be mapped to an exact protected boundary.}
}
proc ::spectral_tk_image_placement::name {nonce ordinal} {
    if {![regexp {\A[0-9a-f]{32}\Z} $nonce] || ![string is integer -strict $ordinal] || $ordinal<1 || $ordinal>16} {fail}
    return "spectral_sip_image_${nonce}_$ordinal"
}
proc ::spectral_tk_image_placement::compare {widget a b} {
    set x [dict get $a at];set y [dict get $b at]
    if {[$widget compare $x < $y]} {return -1}
    if {[$widget compare $x > $y]} {return 1}
    expr {[dict get $a order]-[dict get $b order]}
}
proc ::spectral_tk_image_placement::plan {widget snapshot targets nonce} {
    if {![llength $targets] || [llength $targets]>16} {fail}
    name $nonce 1
    set source [dict get $snapshot text];set start [dict get $snapshot start];set end [dict get $snapshot end]
    set old {};set oldNames {}
    foreach seg [dict get $snapshot segments] {
        set kind [dict get $seg kind]
        if {$kind eq "text"} continue
        set value [dict get $seg value]
        if {$kind ni {window image} || $value eq "" || $value in $oldNames} {fail}
        lappend oldNames $value
        lappend old [dict create at [dict get $seg start] stop [dict get $seg stop] order 1000000 atom [list [dict get $seg first] $kind $value]]
    }
    set positions [::spectral_tk_anchor::resolveBatch $widget $snapshot $targets]
    set events {};set ordinal 0
    foreach target $targets at $positions {
        incr ordinal;set name [name $nonce $ordinal]
        if {$name in $oldNames} {fail}
        lassign [::spectral_tk_anchor::targetOffset $source $target] offset affinity edge
        if {![$widget compare $start <= $at] || ![$widget compare $at <= $end] ||
            [$widget get $start $at] ne [string range $source 0 [expr {$offset-1}]] ||
            [$widget get $at $end] ne [string range $source $offset end]} {fail}
        set count 0
        foreach item $old {
            # Rich boundary must be strictly before/after the complete atom;
            # never permit an insertion inside a native image/window cell.
            if {[$widget compare [dict get $item at] < $at]} {
                if {![$widget compare [dict get $item stop] <= $at]} {fail}
                incr count
            }
        }
        # Tcl-protected source units + preceding old material rich cells.
        # This is independent of native Tk scalar/UTF16 column units.
        set anchor [expr {$offset+$count}]
        lappend events [dict create nonce $nonce ordinal $ordinal order $ordinal name $name at $at anchor $anchor atom [list $offset image $name]]
    }
    set ordered [lsort -command [list ::spectral_tk_image_placement::compare $widget] [concat $old $events]]
    set descending [lreverse [lsort -command [list ::spectral_tk_image_placement::compare $widget] $events]]
    ::spectral_tk_anchor::verifyCurrent $widget $snapshot
    dict create events $events ordered $ordered descending $descending
}
proc ::spectral_tk_image_placement::expectedMedia {plan placedOrdinals} {
    if {[llength $placedOrdinals]!=[llength [lsort -unique $placedOrdinals]]} {fail}
    set valid [lmap e [dict get $plan events] {dict get $e ordinal}]
    foreach n $placedOrdinals {if {$n ni $valid} {fail}}
    set out {}
    foreach e [dict get $plan ordered] {
        if {![dict exists $e ordinal] || [dict get $e ordinal] in $placedOrdinals} {lappend out [dict get $e atom]}
    }
    return $out
}
proc ::spectral_tk_image_placement::actualMedia {snapshot} {
    set out {}
    foreach seg [dict get $snapshot segments] {
        if {[dict get $seg kind] ne "text"} {lappend out [list [dict get $seg first] [dict get $seg kind] [dict get $seg value]]}
    }
    return $out
}
