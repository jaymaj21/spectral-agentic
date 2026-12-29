# Run with a bare Tcl 8.6 interpreter; no editor or GUI is started.
set fp [open [file join [file dirname [info script]] spectral_on_barebones.tk] r]
set source_text [read $fp]
close $fp
if {![info complete $source_text]} { error "Incomplete editor script" }

set wanted {spectral_search_pattern spectral_search_mode doSingleReplacement position_gt}
set definition ""
foreach line [split $source_text \n] {
    if {$definition eq ""} {
        if {![regexp {^proc ([^ ]+) } $line -> name] || $name ni $wanted} continue
    }
    append definition $line \n
    if {[info complete $definition]} {
        eval $definition
        set definition ""
    }
}
proc check {condition} {
    if {![uplevel 1 [list expr $condition]]} { error "Failed: $condition" }
}

set use_regex 0
check {[spectral_search_mode] eq "-exact"}
foreach pattern [list {a.b} {[} {a+b} {^$} {a\b} {-foo} {a b} "a\nb" {.*?()[]{}|}] {
    set escaped [spectral_search_pattern $pattern]
    check {[regexp -- "^${escaped}\$" $pattern]}
    check {![regexp -- "^${escaped}\$" "X${pattern}Y"]}
}
check {![regexp -- [spectral_search_pattern {a.b}] {axb}]}
set use_regex 1
check {[spectral_search_mode] eq "-regexp"}
check {[spectral_search_pattern {a.b}] eq {a.b}}
check {[regexp -- [spectral_search_pattern {a.b}] {axb}]}

# Minimal text-widget adapter exercises the actual replacement procedure,
# including Tcl's real regexp matching and replacement expansion.
proc offset {index} {
    if {$index eq "end"} { return [string length $::text] }
    if {[regexp {^1\.(\d+) \+ (\d+) char$} $index -> col amount]} {
        return [expr {min([string length $::text], $col + $amount)}]
    }
    if {$index eq "1.end"} { return [string length $::text] }
    return [lindex [split $index .] 1]
}
proc .t {command args} {
    switch -- $command {
        search {
            set marker [lsearch -exact $args --]
            lassign [lrange $args [expr {$marker + 1}] end] pattern start end
            set start [offset $start]
            set limit [offset $end]
            if {[lindex $args 0] eq "-exact"} {
                set first [string first $pattern $::text $start]
                set size [string length $pattern]
            } else {
                if {![regexp -start $start -indices -- $pattern $::text hit]} { return "" }
                lassign $hit first last
                set size [expr {$last - $first + 1}]
            }
            if {$first < 0 || $first >= $limit} { return "" }
            uplevel 1 [list set length $size]
            return 1.$first
        }
        get {
            lassign $args start end
            return [string range $::text [offset $start] [expr {[offset $end] - 1}]]
        }
        index { return 1.[offset [lindex $args 0]] }
        fastdelete {
            lassign $args start end
            set ::text [string replace $::text [offset $start] [expr {[offset $end] - 1}]]
        }
        fastinsert {
            lassign $args start value
            set at [offset $start]
            set ::text "[string range $::text 0 [expr {$at - 1}]]${value}[string range $::text $at end]"
        }
        tag { return "" }
        default { error "Unexpected widget command: $command" }
    }
}
proc satisfiesContext {args} { return 1 }
foreach {mode input pattern replacement expected count} {
    0 {a.b axb a.b} {a.b} {X&\1} {X&\1 axb X&\1} 2
    1 {a.b axb} {a.b} X {X X} 2
    0 {[ [} {[} Q {Q Q} 2
    0 {^ ^ $ $} {^} X {X X $ $} 2
    0 {$ $} {$} X {X X} 2
    0 {-foo -foo} {-foo} X {X X} 2
    1 {ab ab} {(a)b} {\1X} {aX aX} 2
} {
    set use_regex $mode
    set text $input
    set actual [doSingleReplacement 1.0 end $pattern $replacement {} {} {} {} {} {} 0]
    check {$text eq $expected}
    check {$actual == $count}
}
puts "Search mode and replacement tests passed"
