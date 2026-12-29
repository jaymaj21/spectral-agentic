# Headless model deliberately splits every text run in dump -all,
# while existing anchor dump coalesces runs. Tests actual evidence
# provider and transaction with disposable raw source/media files.
if {![llength [info commands ::spectral_tk_transaction::execute]]} {source [file join [file dirname [info script]] spectral_sip_tk_transaction.tcl]}
if {![llength [info commands ::spectral_tk_protected::Lease]]} {source [file join [file dirname [info script]] spectral_sip_tk_protected_state.tcl]}
source [file join [file dirname [info script]] test_sip_tk_widget_model.tcl]
set checks 0
proc check {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $message"}
    incr ::checks
}
proc writeBytes {p bytes} {set f [open $p wb];puts -nonewline $f $bytes;close $f}
proc s {x} {list string $x}
proc o {args} {list object $args}
proc note {index affinity id} {
    o target [o kind [s index] space [s source] index [s $index] affinity [s $affinity]] payload [o kind [s note] id [s $id] text [s {literal [error MUST_NOT_EVAL]}]]
}
namespace eval ::richmodel {
    variable tagCells {}
    variable markPositions {}
    variable tagOrder {}
    variable tagConfig {}
    variable signatures {}
    variable generation open1
    variable fault {}
    variable calls 0
    variable dumpMode full
    variable bindings {}
    variable widgetConfig black
    variable owned {}
    variable orphanChild {}
}
proc ::richmodel::restore {} {
    variable tagCells;variable markPositions;variable tagOrder;variable tagConfig
    variable signatures;variable generation;variable bindings;variable widgetConfig;variable owned;variable calls;variable dumpMode;variable orphanChild
    ::model::build {{image pic} {window old1} {text ab} {window old2} {text "c\n"} {image trailing} {text "\n"}} scalar
    # Retained cells: pic, old1, a,b,old2,c,LF,trailing,sentinel.
    set tagCells {{hot} {hot} {hot} {code} {code hot} {code} {} {hot} {}}
    set markPositions [dict create insert {2 right} current {4 left} anchor {8 right}]
    set tagOrder {sel hot code}
    set tagConfig [dict create sel blue hot red code green]
    set bindings [dict create hot {literal [error MUST_NOT_EVAL]}]
    set signatures [dict create pic photo-pixels old1 old-button old2 second-button trailing tail-pixels]
    set generation open1;set widgetConfig black;set owned {};set calls 0;set dumpMode full;set orphanChild {}
    array unset ::general
    array unset ::pictures
    array unset ::sounds
    array unset ::checksums
    array set ::general [list old1 $::note1 old2 $::note2 orphan spare.txt]
    array set ::pictures [list pic $::pic trailing $::pic]
    array set ::sounds {}
    array set ::checksums {old1 abc orphan def}
}
proc ::richmodel::index {arg} {
    if {$arg eq "end"} {return [lindex $::model::positions end]}
    if {$arg in {"end - 1 chars" end-1c}} {return [lindex $::model::positions end-1]}
    if {[dict exists $::richmodel::markPositions $arg]} {return [lindex $::model::positions [lindex [dict get $::richmodel::markPositions $arg] 0]]}
    ::model::widget index $arg
}
proc ::richmodel::tagRanges {tag} {
    variable tagCells
    set out {};set active 0;set i 0
    foreach tags $tagCells {
        set next [expr {$tag in $tags}]
        if {$active!=$next} {lappend out [lindex $::model::positions $i]}
        set active $next;incr i
    }
    if {$active} {lappend out [lindex $::model::positions end]}
    return $out
}
proc ::richmodel::widget {method args} {
    variable tagCells;variable markPositions;variable tagOrder;variable tagConfig;variable bindings;variable widgetConfig;variable dumpMode
    switch -- $method {
        index {return [index [lindex $args 0]]}
        get {return [::model::widget get [index [lindex $args 0]] [index [lindex $args 1]]]}
        compare {return [::model::widget compare [index [lindex $args 0]] [lindex $args 1] [index [lindex $args 2]]]}
        window - image {
            if {$args ne {names}} {error {unsupported inventory}}
            return [lmap cell $::model::cells {if {[lindex $cell 0] eq $method} {lindex $cell 1} else continue}]
        }
        configure {return [list [list -foreground x X black $widgetConfig]]}
        mark {
            switch -- [lindex $args 0] {
                names {return [dict keys $markPositions]}
                gravity {return [lindex [dict get $markPositions [lindex $args 1]] 1]}
            }
        }
        tag {
            lassign $args sub tag event
            switch -- $sub {
                names {return $tagOrder}
                ranges {return [tagRanges $tag]}
                configure {return [list [list -foreground x X {} [dict get $tagConfig $tag]]]}
                bind {
                    if {![dict exists $bindings $tag]} {return {}}
                    if {$event eq ""} {return {<Button-1>}}
                    return [dict get $bindings $tag]
                }
            }
        }
        dump {
            if {[lindex $args 0] ne "-all"} {
                return [::model::widget dump {*}[lrange $args 0 end-2] [index [lindex $args end-1]] [index [lindex $args end]]]
            }
            set out {};set i 0
            foreach cell $::model::cells {
                set at [lindex $::model::positions $i]
                dict for {name v} $markPositions {
                    if {[lindex $v 0]==$i} {lappend out mark $name $at}
                }
                foreach tag $tagOrder {
                    if {$at in [tagRanges $tag]} {lappend out tagon $tag $at}
                }
                lappend out {*}$cell $at
                incr i
            }
            if {$dumpMode eq "lazy"} {lset out [expr {[lsearch -exact $out old1]}] ""}
            if {$dumpMode eq "unknown"} {lset out 0 unexpected}
            if {$dumpMode eq "missing"} {set i [lsearch -exact $out pic]; set out [lreplace $out [expr {$i-1}] [expr {$i+1}]]}
            return $out
        }
        default {error "Unsupported model method $method"}
    }
}
# tag coordinate is normalized by independently modeled retained
# cell identities; newly inserted windows may inherit style or not.
proc ::richmodel::insert {at name} {
    variable tagCells;variable markPositions
    set pos [::model::at $at]
    ::model::insertWindow $at $name
    set tagCells [linsert $tagCells $pos {code}]
    dict for {mark v} $markPositions {
        lassign $v p gravity
        if {$p>$pos || ($p==$pos && $gravity eq "right")} {dict set markPositions $mark [list [expr {$p+1}] $gravity]}
    }
}
proc ::richmodel::remove {name} {
    variable tagCells;variable markPositions
    set pos [lsearch -exact $::model::cells [list window $name]]
    if {$pos<0} {error {missing owned atom}}
    ::model::removeWindow $name
    set tagCells [lreplace $tagCells $pos $pos]
    dict for {mark v} $markPositions {
        lassign $v p gravity
        if {$p>$pos} {dict set markPositions $mark [list [expr {$p-1}] $gravity]}
    }
}
proc ::richmodel::inspectAtom {widget kind name at budget} {
    variable signatures
    if {![dict exists $signatures $name]} {error {unproved local media}}
    list [dict get $signatures $name] 0
}
proc ::richmodel::children {widget} {
    concat [$widget window names] $::richmodel::orphanChild
}
proc ::richmodel::evidence {excluded} {
    variable generation
    ::spectral_tk_protected::capture ::richmodel::widget $::path $generation {::general ::pictures ::sounds ::checksums} $excluded ::richmodel::inspectAtom ::richmodel::children
}
proc ::richmodel::place {rec} {
    variable calls;variable fault;variable owned;variable tagConfig;variable signatures
    incr calls
    if {$fault eq "clean" && $calls==2} {error {clean refusal}}
    set name [dict get $rec name]
    insert [dict get $rec at] $name
    set ::general($name) [dict get $rec path]
    dict set owned $name $rec
    dict set signatures $name local-materialized-note
    if {$fault eq "style" && $calls==2} {dict set tagConfig hot purple}
}
proc ::richmodel::owns {rec} {
    variable owned
    set name [dict get $rec name]
    expr {[dict exists $owned $name] && [dict get $owned $name] eq $rec && [info exists ::general($name)] &&
        $::general($name) eq [dict get $rec path] && [list window $name] in $::model::cells}
}
proc ::richmodel::undo {rec} {
    variable owned;variable signatures
    if {![owns $rec]} {error {not owned}}
    set name [dict get $rec name]
    remove $name;unset ::general($name);dict unset owned $name;dict unset signatures $name
}
