
userproc gencombs { lol {idx 0} {lst {}}} {
    set num [llength $lol];
    if {$num == $idx} {
        puts $lst;
    }
    set combs [lindex $lol $idx];
    foreach comb $combs {
        set x $lst;
        lappend x $comb;
        gencombs $lol [expr 1+$idx] $x;
    }
}
gencombs {{a b c} {1 2} {x y}}




>>>> gencombs {{a b} {1 2 3}}
a 1
a 2
a 3
b 1
b 2
b 3

>>>> gencombs {{a b} {1 2 3} {x y z}}
a 1 x
a 1 y
a 1 z
a 2 x
a 2 y
a 2 z
a 3 x
a 3 y
a 3 z
b 1 x
b 1 y
b 1 z
b 2 x
b 2 y
b 2 z
b 3 x
b 3 y
b 3 z


