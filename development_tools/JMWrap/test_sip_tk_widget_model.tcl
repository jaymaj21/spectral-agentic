# Shared independent test-only widget model.
namespace eval ::model {variable cells {};variable positions {};variable broken 0}
proc ::model::build {atoms mode} {
    variable cells;variable positions;variable broken
    set ::model::mode $mode
    set cells {};set positions {1.0};set broken 0;set line 1;set col 0
    foreach atom $atoms {
        lassign $atom kind value
        if {$kind eq "text"} {
            set n [string length $value]
            for {set i 0} {$i < $n} {incr i} {
                set ch [string index $value $i]
                scan $ch %c cp
                if {$mode eq "scalar" && $cp>=0xd800 && $cp<=0xdbff} {
                    append ch [string index $value [incr i]]
                }
                lappend cells [list text $ch]
                if {$ch eq "\n"} {incr line;set col 0} else {incr col}
                lappend positions "$line.$col"
            }
        } else {
            lappend cells [list $kind $value];incr col;lappend positions "$line.$col"
        }
    }
}
proc ::model::at {index} {
    variable positions
    if {$index eq "end - 1 chars"} {return [expr {[llength $positions]-1}]}
    if {[regexp {\A([0-9]+\.[0-9]+) \+ ([0-9]+) (indices|chars)\Z} $index -> p n unit]} {
        set pos [lsearch -exact $positions $p];if {$pos<0} {error {bad index}}
        return [expr {min([llength $positions]-1,$pos+$n)}]
    }
    set p [lsearch -exact $positions $index]
    if {$p<0} {error {bad index}}
    return $p
}
proc ::model::widget {method args} {
    variable positions;variable cells;variable broken
    switch -- $method {
        index {return [lindex $positions [at [lindex $args 0]]]}
        compare {
            lassign $args a cmp b;set a [at $a];set b [at $b]
            switch -- $cmp {< {expr {$a<$b}} > {expr {$a>$b}} <= {expr {$a<=$b}} >= {expr {$a>=$b}} == {expr {$a==$b}} default {error {cmp}}}
        }
        get {
            lassign $args a b;set out ""
            for {set i [at $a]} {$i<[at $b]} {incr i} {
                lassign [lindex $cells $i] kind value
                if {$kind eq "text"} {append out $value}
            }
            return $out
        }
        dump {
            set lo [at [lindex $args end-1]];set hi [at [lindex $args end]]
            set result {};set run "";set begin 0
            for {set i $lo} {$i<$hi} {incr i} {
                lassign [lindex $cells $i] k v
                if {$k eq "text"} {
                    if {$run eq ""} {set begin $i}
                    append run $v
                } else {
                    if {$run ne ""} {lappend result text $run [lindex $positions $begin];set run ""}
                    lappend result $k $v [lindex $positions $i]
                }
            }
            if {$run ne ""} {lappend result text $run [lindex $positions $begin]}
            if {$broken && [llength $result]} {lset result 0 unknown}
            return $result
        }
        default {error {unknown model method}}
    }
}
proc ::model::expected {offset affinity} {
    variable cells;variable positions
    # Independent enumeration of every possible native unit boundary.
    # Sum raw text units, treating media as zero.
    set candidates {};set count 0
    for {set i 0} {$i<=[llength $cells]} {incr i} {
        if {$count==$offset} {lappend candidates [lindex $positions $i]}
        if {$i<[llength $cells]} {
            lassign [lindex $cells $i] k v
            if {$k eq "text"} {incr count [string length $v]}
        }
    }
    if {$affinity eq "before-rich"} {return [lindex $candidates 0]}
    return [lindex $candidates end]
}
proc ::model::insertWindow {at name} {
    variable cells;variable mode
    set i [at $at]
    build [linsert $cells $i [list window $name]] $mode
}
proc ::model::removeWindow {name} {
    variable cells;variable mode
    set i [lsearch -exact $cells [list window $name]]
    if {$i<0} {error {window missing}}
    build [lreplace $cells $i $i] $mode
}
