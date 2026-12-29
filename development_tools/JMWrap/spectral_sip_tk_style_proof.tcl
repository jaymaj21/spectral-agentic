# Independent HLT visible tag-span proof for experimental companion Save.
# Pure data comparison. No eval, user file reads, widget mutation or restore.
namespace eval ::spectral_tk_sip_style {
    variable MAX_EVENTS 131072
    variable MAX_EVENT_BYTES 8388608
}
proc ::spectral_tk_sip_style::refuse {} {
    return -code error -errorcode {SIPTK SAVE_REQUIRES_USER} {Local HLT style requires review.}
}
proc ::spectral_tk_sip_style::equalDict {a b} {
    if {[dict size $a]!=[dict size $b]} {return 0}
    dict for {k v} $a {
        if {![dict exists $b $k] || [dict get $b $k] ne $v} {return 0}
    }
    return 1
}
proc ::spectral_tk_sip_style::pairs {rows} {
    set d {}
    foreach row $rows {
        if {[llength $row]!=2 || [dict exists $d [lindex $row 0]]} {refuse}
        dict set d [lindex $row 0] [lindex $row 1]
    }
    return $d
}
proc ::spectral_tk_sip_style::appendRange {ranges lo hi} {
    if {$lo>$hi} {refuse}
    if {$lo==$hi} {return $ranges}
    if {[llength $ranges] && [lindex $ranges end]>$lo} {refuse}
    if {[llength $ranges] && [lindex $ranges end]==$lo} {
        lset ranges end $hi
    } else {lappend ranges $lo $hi}
    return $ranges
}
proc ::spectral_tk_sip_style::clipRanges {ranges total} {
    set out {};set prev 0
    if {[llength $ranges]%2} {refuse}
    foreach {lo hi} $ranges {
        # Protected capture includes the final Tk sentinel newline;
        # the HLT serializer intentionally excludes that one unit.
        if {![string is integer -strict $lo] || ![string is integer -strict $hi] ||
            $lo<$prev || $hi<$lo || $hi>$total+1} {refuse}
        set prev $hi
        set out [appendRange $out [expr {min($lo,$total)}] [expr {min($hi,$total)}]]
    }
    return $out
}
proc ::spectral_tk_sip_style::expected {evidence total} {
    set tags {}
    foreach record [lindex $evidence 5 0] {
        if {[llength $record]!=4} {refuse}
        lassign $record tag rows ranges binds
        if {$tag eq "" || [dict exists $tags $tag]} {refuse}
        set cfg [pairs $rows];set opts {};set unsupported 0
        dict for {key value} $cfg {
            if {$value eq ""} continue
            if {$key in [hlt:tagOptions]} {dict set opts $key $value} else {set unsupported 1}
        }
        set clipped [clipRanges $ranges $total]
        # Only active persisted visual spans are claimed. HLT does not
        # encode unused style palette entries or caret/search marks.
        if {[llength $clipped] && $unsupported} {refuse}
        if {[llength $clipped]} {
            if {[string first hyperref_ $tag]==0} {
                # HLT restore recreates exactly this local fixed binding.
                # External metadata is separately refused in the Save plan.
                set suffix [string range $tag 9 end]
                if {$suffix eq "" || [string first line_ $suffix]==0 ||
                    $binds ne [list [list <Control-ButtonRelease-1> {hlt:followAt %W %x %y; break}]]} {refuse}
            } elseif {[llength $binds]} {refuse}
        }
        dict set tags $tag [dict create ranges $clipped opts $opts]
    }
    # A persisted local clickable link has a persisted nonempty target.
    dict for {tag record} $tags {
        if {[llength [dict get $record ranges]] && [string first hyperref_ $tag]==0} {
            set target "target_[string range $tag 9 end]"
            if {![dict exists $tags $target] || ![llength [dict get $tags $target ranges]]} {refuse}
        }
    }
    return $tags
}
proc ::spectral_tk_sip_style::priorityIndependent {tags} {
    variable MAX_EVENTS;variable MAX_EVENT_BYTES
    set events {};set n 0;set bytes 0
    # Ordinary HLT does not encode Tk tag priority. If overlapping
    # active tags disagree on a common explicitly set option, restore
    # default/initial tag order can change their effective appearance.
    # A bounded sweep proves that no such dependence exists.
    dict for {tag rec} $tags {
        dict for {key value} [dict get $rec opts] {
            foreach {lo hi} [dict get $rec ranges] {
                incr n 2
                incr bytes [expr {2*([string length $value]+[string length $key]+32)}]
                if {$n>$MAX_EVENTS || $bytes>$MAX_EVENT_BYTES} {refuse}
                dict lappend events $key [list $lo 1 $value] [list $hi -1 $value]
            }
        }
    }
    dict for {key list} $events {
        set active {};set last {}
        foreach event [lsort -integer -index 0 $list] {
            lassign $event at delta value
            if {$last ne "" && $last!=$at && [dict size $active]>1} {refuse}
            dict incr active $value $delta
            if {[dict get $active $value]==0} {dict unset active $value}
            set last $at
        }
        if {[dict size $active]} {refuse}
    }
}
proc ::spectral_tk_sip_style::prove {evidence hlt total} {
    if {![string is integer -strict $total] || $total<0 || [llength $evidence]!=9} {refuse}
    set expected [expected $evidence $total]
    set cfg [pairs [lindex $evidence 4]]
    set bg 0;set df 0;set units 0
    set defined {};set active {};set seen {};set actual {}
    foreach {kind value} $hlt {
        switch -- $kind {
            T {hlt:strictScalarCount $value;incr units [string length $value]}
            N - EN - F - EF - M - EM - I - EI {incr units}
            BG {
                if {$bg || $value ne [dict get $cfg -background]} {refuse}
                set bg 1
            }
            DF {
                if {$df || $value ne [dict get $cfg -font]} {refuse}
                set df 1
            }
            E - P {
                set spec [hlt:parseTagSpec $value];set tag [lindex $spec 0]
                if {![dict exists $expected $tag] || [dict exists $defined $tag] ||
                    ![equalDict [dict create {*}[lrange $spec 1 end]] [dict get $expected $tag opts]]} {refuse}
                dict set defined $tag 1
            }
            S {
                if {![dict exists $defined $value] || [dict exists $active $value]} {refuse}
                dict set active $value $units
                dict set seen $value 1
            }
            /S {
                if {![dict exists $defined $value]} {refuse}
                if {[dict exists $active $value]} {
                    set lo [dict get $active $value];dict unset active $value
                } elseif {![dict exists $seen $value]} {
                    # Restore's initial-position fallback on first close.
                    set lo 0
                } else {refuse}
                dict set seen $value 1
                set r {}
                if {[dict exists $actual $value]} {set r [dict get $actual $value]}
                dict set actual $value [appendRange $r $lo $units]
            }
            default {refuse}
        }
        if {$units>$total} {refuse}
    }
    if {$units!=$total || !$bg || !$df} {refuse}
    dict for {tag lo} $active {
        set r {}
        if {[dict exists $actual $tag]} {set r [dict get $actual $tag]}
        dict set actual $tag [appendRange $r $lo $total]
    }
    dict for {tag rec} $expected {
        set actualRanges {}
        if {[dict exists $actual $tag]} {set actualRanges [dict get $actual $tag]}
        if {$actualRanges ne [dict get $rec ranges]} {refuse}
        if {[llength $actualRanges] && ![dict exists $defined $tag]} {refuse}
    }
    priorityIndependent $expected
    return 1
}
