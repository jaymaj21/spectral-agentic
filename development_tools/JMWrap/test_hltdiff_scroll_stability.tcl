# Actual HLTdiff callback and padding procedures, on an independent
# headless Tk geometry model with effective spacing included in dlineinfo.
set here [file dirname [file normalize [info script]]]
set f [open [file join $here hltdiff.tcl] r];fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "incomplete actual $name"
}
foreach name {hlt:sideName hlt:topline hlt:syncTopline hlt:syncVScrollbar hlt:gutterWheel hscroll-sync vscroll-sync
    linepad_tag hlt:lineSpacing hlt:measureNaturalLine linepad_set linepad_clear_range hlt:resetScrollLayout schedule-sync-line-heights run-sync-line-heights sync-line-heights} {loadActual $name}
set checks 0
proc check {expr description} {incr ::checks;if {![uplevel 1 [list expr $expr]]} {error "FAIL: $description"}}
array set g {count 0 pos 0}
array set opts {syncscroll 1 autoselect 0}
set ::panes {LeftText lpt RightText rpt LeftInfo lpi LeftCB lpc RightInfo rpi RightCB rpc}
set ::mutations 0;set ::moves {};set ::scrollsets {};set ::autoselect {}
set ::feedback 0;set ::callbacks 0
proc winfo {op widget args} {
    switch -- $op {exists {return 1} height {return 100} pixels {return [expr {int([lindex $args 0])}]} default {error "winfo $op"}}
}
proc map-move-thumb {args} {}
proc find-diff {line} {return {1}}
proc move {i rel pos} {lappend ::autoselect [list $i $rel $pos];set ::g(pos) $i}
proc modelLine {index} {if {![regexp {^([0-9]+)\.} $index -> line]} {error "bad model index $index"};return $line}
proc appliedTags {widget line} {
    set out {}
    foreach tag $::priority($widget) {if {[info exists ::ranges($widget,$tag,$line)]} {lappend out $tag}}
    return $out
}
proc modelSpacing {widget line} {
    foreach tag [lreverse [appliedTags $widget $line]] {
        if {[info exists ::tagSpacing($widget,$tag)]} {return $::tagSpacing($widget,$tag)}
    }
    return 0
}
proc bodyHeight {widget line} {
    if {[info exists ::height($widget,$line)]} {return $::height($widget,$line)}
    return 15
}
proc lineHeight {widget line} {return [expr {[bodyHeight $widget $line]+[modelSpacing $widget $line]}]}
proc modelBottom {widget} {
    set y 0;set line $::top($widget)
    while {$line<250 && $y<100} {incr y [lineHeight $widget $line];incr line}
    return $line
}
proc scrollReport {widget} {
    if {!$::feedback} {return}
    incr ::callbacks
    if {$::callbacks>100} {error "oscillating callback loop"}
    if {$widget eq ".LeftText"} {vscroll-sync {.LeftInfo .LeftCB} 1 {*}[model $widget yview]}
    if {$widget eq ".RightText"} {vscroll-sync {.RightInfo .RightCB} 2 {*}[model $widget yview]}
}
proc model {widget op args} {
    switch -- $op {
        cget {
            switch -- [lindex $args 0] {-spacing3 {return 0} -wrap {return none} default {error "cget $args"}}
        }
        dlineinfo {
            set line [modelLine [lindex $args 0]]
            if {$line<$::top($widget)||$line>[modelBottom $widget]} {return {}}
            set y 0
            for {set i $::top($widget)} {$i<$line} {incr i} {incr y [lineHeight $widget $i]}
            if {$y>=100} {return {}}
            # Real TkTextDLineInfo returns a bottom-clipped height.
            return [list 0 $y 80 [expr {min([lineHeight $widget $line],100-$y)}] 12]
        }
        index {
            set idx [lindex $args 0]
            if {$idx eq "@0,0"} {return "$::top($widget).0"}
            if {[string match {@*,*} $idx]} {return "[modelBottom $widget].0"}
            return $idx
        }
        tag {
            set sub [lindex $args 0];set tag [lindex $args 1]
            switch -- $sub {
                names {
                    if {[llength $args]==1} {return $::priority($widget)}
                    return [appliedTags $widget [modelLine $tag]]
                }
                cget {
                    switch -- [lindex $args 2] {-spacing3 {return [expr {[info exists ::tagSpacing($widget,$tag)]?$::tagSpacing($widget,$tag):""}]} -wrap {return ""} default {error "tag cget $args"}}
                }
                configure {
                    if {$tag ni $::priority($widget)} {lappend ::priority($widget) $tag}
                    set ::tagSpacing($widget,$tag) [lindex $args 3];incr ::mutations
                }
                add {
                    set line [modelLine [lindex $args 2]];set ::ranges($widget,$tag,$line) 1;incr ::mutations
                    if {$::feedback} {after idle [list scrollReport $widget]}
                }
                raise {
                    set ::priority($widget) [concat [lsearch -all -inline -not -exact $::priority($widget) $tag] [list $tag]]
                    incr ::mutations
                }
                remove {
                    set line [modelLine [lindex $args 2]]
                    unset -nocomplain ::ranges($widget,$tag,$line)
                    incr ::mutations
                    if {$::feedback} {after idle [list scrollReport $widget]}
                }
                delete {
                    set ::priority($widget) [lsearch -all -inline -not -exact $::priority($widget) $tag]
                    unset -nocomplain ::tagSpacing($widget,$tag)
                    foreach key [array names ::ranges "$widget,$tag,*"] {unset ::ranges($key)}
                    incr ::mutations
                    if {$::feedback} {after idle [list scrollReport $widget]}
                }
                default {error "tag $args"}
            }
        }
        yview {
            if {[llength $args]==0} {set first [expr {$::top($widget)/250.0}];return [list $first [expr {min(1.0,$first+0.04)}]]}
            if {[lindex $args 0] eq "scroll"} {set dest [expr {$::top($widget)+[lindex $args 1]}]} else {set dest [modelLine [lindex $args 0]]}
            set ::top($widget) [expr {max(1,min($dest,$::lastTop($widget)))}]
            lappend ::moves [list $widget y $::top($widget)]
            if {$::feedback} {after idle [list scrollReport $widget]}
        }
        xview {
            if {[llength $args]==0} {return [list $::x($widget) [expr {$::x($widget)+$::xsize($widget)}]]}
            set ::x($widget) [expr {max(0.0,min(1.0-$::xsize($widget),[lindex $args 1]))}]
            lappend ::moves [list $widget x $::x($widget)]
        }
        default {error "model $widget $op $args"}
    }
}
proc bar {widget op args} {if {$op ne "set"} {error "bar"};set ::scrollsets($widget) $args}
# Setup independent widget models.
unset ::scrollsets;array set ::scrollsets {}
foreach {role prefix} $::panes {
    set widget .$role;set w($role) $widget
    interp alias {} $widget {} model $widget
    set ::top($widget) 1;set ::lastTop($widget) 249;set ::priority($widget) {};set ::x($widget) 0.0;set ::xsize($widget) 0.2
}
foreach role {LeftVSB RightVSB LeftHSB RightHSB} {set w($role) .$role;interp alias {} $w($role) {} bar $w($role)}
# Tk's height includes material spacing plus applied spacing3; a tall
# image on the right and material line spacing on the left.
set ::height(.RightText,2) 75
set ::priority(.LeftText) {material}
set ::tagSpacing(.LeftText,material) 5;set ::ranges(.LeftText,material,2) 1
if {[llength $argv]==2 && [lindex $argv 0] eq "--reproduce-legacy"} {
    set f [open [lindex $argv 1] r];fconfigure $f -encoding utf-8;set code [read $f];close $f
    foreach n {linepad_tag linepad_set linepad_clear_range sync-line-heights} {loadActual $n}
    set heights {}
    for {set i 0} {$i<6} {incr i} {sync-line-heights;lappend heights [lineHeight .LeftText 2]}
    check {[llength [lsort -unique $heights]]>1} "old actual procedures oscillate under padded dlineinfo model"
    puts "Legacy actual padding heights across repeated viewport passes: $heights (instability reproduced)"
    exit 0
}
sync-line-heights
check {[lineHeight .LeftText 2]==75 && [lineHeight .RightText 2]==75} "natural height and pre-existing spacing aligned"
check {$::tagSpacing(.LeftText,hltdiff_lpt_2)==60} "material spacing retained in configured padding"
check {$::g(linepad_val,.LeftText,hltdiff_lpt_2)==55} "extra padding accounts for natural spacing"
set changes $::mutations
for {set i 0} {$i<8} {incr i} {sync-line-heights}
check {$::mutations==$changes} "fixed point does not toggle applied padding"
check {[lineHeight .LeftText 2]==75} "repeat preserves exact height"
set ::height(.RightText,2) 50
sync-line-heights
check {[lineHeight .LeftText 2]==50 && [lineHeight .RightText 2]==50} "resize recomputes from intrinsic height"
set changes $::mutations;sync-line-heights
check {$::mutations==$changes} "resize fixed point"
# Changing the underlying material paragraph spacing while a transient
# pad is active must not be mistaken for a new intrinsic image height.
set ::tagSpacing(.LeftText,material) 12
sync-line-heights
check {[lineHeight .LeftText 2]==50 && $::tagSpacing(.LeftText,material)==12 && $::g(linepad_val,.LeftText,hltdiff_lpt_2)==23} "new material spacing compensated without changing material"
set ::tagSpacing(.LeftText,material) 5
sync-line-heights
# Oversized line near the viewport bottom reports only clipped height;
# it must not become a new padding target or undo existing valid pad.
set ::height(.RightText,5) 100
set changes $::mutations
check {[hlt:measureNaturalLine .RightText rpt 5] eq {}} "clipped final visible line refused"
for {set i 0} {$i<4} {incr i} {sync-line-heights}
check {$::mutations==$changes} "clipping cannot schedule a padding oscillation"
unset ::height(.RightText,5)
# Material spacing/owned-tag cache reset on load; scheduled callbacks coalesced.
schedule-sync-line-heights;set timer $::g(sync_line_heights_timer)
schedule-sync-line-heights
check {$::g(sync_line_heights_timer) eq $timer} "single pending timer"
hlt:resetScrollLayout
check {![info exists ::g(sync_line_heights_timer)] && $::priority(.LeftText) eq {material}} "reset cancels timer and preserves material"
check {[lineHeight .LeftText 2]==20} "reset restores intrinsic height"
sync-line-heights
check {[lineHeight .LeftText 2]==50} "new same viewport does not use stale caches"
# Stable, clamped text and gutter feedback.
set ::feedback 1;set ::top(.LeftText) 200;set ::lastTop(.RightText) 190
vscroll-sync {.LeftInfo .LeftCB} 1 {*}[model .LeftText yview]
update
check {$::top(.LeftText)==200 && $::top(.RightText)==190} "target clamp does not reverse driver"
set moveCount [llength $::moves]
for {set i 0} {$i<5} {incr i} {vscroll-sync {.RightInfo .RightCB} 2 {*}[model .RightText yview]}
check {[llength $::moves]==$moveCount} "repeated delayed callbacks suppressed"
set ::top(.RightInfo) 165
vscroll-sync {.RightText .RightCB} 2 {*}[model .RightInfo yview]
check {$::top(.RightText)==190 && $::top(.LeftText)==200} "gutter geometry never drives main scroll"
set ::top(.RightText) 180
vscroll-sync {.RightInfo .RightCB} 2 {*}[model .RightText yview]
update
check {$::top(.LeftText)==180 && $::top(.RightText)==180} "new actual right scroll becomes driver"
check {$::top(.LeftInfo)==180 && $::top(.RightCB)==180} "same-side independent gutter alignment"
set opts(autoselect) 1;set g(count) 1;set g(scrdiff,1) {0 182 183 182 183 c}
set ::top(.LeftText) 181
vscroll-sync {.LeftInfo .LeftCB} 1 {*}[model .LeftText yview]
check {$::autoselect eq {{1 0 0}}} "auto selection highlights without recentering viewport"
# Horizontal synchronization honors true viewport ratios and avoids reverse clamp.
set ::x(.LeftText) 0.4;set ::xsize(.LeftText) 0.2;set ::xsize(.RightText) 0.5
hscroll-sync 1 {*}[model .LeftText xview]
check {abs($::x(.RightText)-0.5)<1e-7 && abs($::x(.LeftText)-0.4)<1e-7} "horizontal target clamps without reverse jump"
for {set i 0} {$i<5} {incr i} {hscroll-sync 2 {*}[model .RightText xview]}
check {abs($::x(.LeftText)-0.4)<1e-7} "delayed horizontal callbacks suppressed"
check {$::callbacks<40} "callback count bounded in simulated delayed event loop"
set opts(syncscroll) 0;set opts(autoselect) 0;set ::top(.LeftText) 175
vscroll-sync {.LeftInfo .LeftCB} 1 {*}[model .LeftText yview]
check {$::top(.RightText)==181 && $::top(.LeftInfo)==175} "unsynced text affects only own gutters"
set oldTop $::top(.LeftText);set caught [catch {hlt:gutterWheel 1 -120}]
check {$caught==3 && $::top(.LeftText)==$oldTop+3} "gutter wheel delegates to main view and stops default"
hlt:resetScrollLayout
puts "HLTdiff fixed-point scroll/layout stability: $checks assertions passed (actual procedures, headless model)."
