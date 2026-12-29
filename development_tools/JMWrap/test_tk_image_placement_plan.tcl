source [file join [file dirname [info script]] spectral_tk_image_placement_plan.tcl]
source [file join [file dirname [info script]] test_sip_tk_widget_model.tcl]
proc s x {list string $x}
proc o args {list object $args}
proc target {index affinity} {o kind [s index] index [s $index] space [s source] affinity [s $affinity]}
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc writeBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
set checks 0
set dir [file normalize [file join [pwd] "image-plan-[pid]-[clock clicks]"]];file mkdir $dir
try {
    set path [file join $dir source.js]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set atoms [list [list window old1] [list image old2] [list text "a${owl}b"] [list window middle] [list text "\nend "] [list image tail]]
    set nonce [string repeat a 32]
    foreach mode {scalar utf16} {
        ::model::build $atoms $mode
        set source [::model::widget get 1.0 "end - 1 chars"]
        set raw [encoding convertto utf-8 [string map [list "\n" "\r\n"] $source]]
        writeBytes $path $raw
        set snap [::spectral_tk_anchor::capture ::model::widget $path]
        set targets [list [target 1.0 before-rich] [target 1.0 after-rich] [target 1.0 after-rich] [target 1.2 after-rich] [target 1.end before-rich] [target 1.end after-rich] [target end before-rich] [target end after-rich]]
        set plan [::spectral_tk_image_placement::plan ::model::widget $snap $targets $nonce]
        set expectedAnchors [list 0 2 2 [expr {2+[string length "a$owl"]}] [expr {2+[string length "a${owl}b"]}] [expr {3+[string length "a${owl}b"]}] [expr {3+[string length $source]}] [expr {4+[string length $source]}]]
        check {[lmap e [dict get $plan events] {dict get $e anchor}] eq $expectedAnchors} "source units + rich affinity ($mode)"
        check {[::spectral_tk_image_placement::expectedMedia $plan {}] eq [::spectral_tk_image_placement::actualMedia $snap]} {original rich order retained}
        # Independent cell model applies descending plan, not product
        # widget adapter. Capture actual ordered media after each step.
        set placed {}
        foreach event [dict get $plan descending] {
            set ix [::model::at [dict get $event at]]
            ::model::build [linsert $::model::cells $ix [list image [dict get $event name]]] $mode
            lappend placed [dict get $event ordinal]
            set now [::spectral_tk_anchor::capture ::model::widget $path]
            check {[::spectral_tk_image_placement::expectedMedia $plan $placed] eq [::spectral_tk_image_placement::actualMedia $now]} {descending insertion preserves exact same-anchor order and old rich atoms}
            check {[dict get $now bytes] eq $raw && [dict get $now text] eq $source} {source exact after modeled image placement}
        }
        check {[catch {::spectral_tk_image_placement::plan ::model::widget $snap $targets $nonce}]} {stale snapshot refuses changed rich layout}
        check {[catch {::spectral_tk_image_placement::expectedMedia $plan {1 1}}] && [catch {::spectral_tk_image_placement::expectedMedia $plan {99}}]} {duplicate or unknown applied ordinal refused}
        ::model::build $atoms $mode
        set snap [::spectral_tk_anchor::capture ::model::widget $path]
        check {[catch {::spectral_tk_image_placement::plan ::model::widget $snap [list [target {1.0+1c} after-rich]] $nonce}]} {no remote native expression index}
        check {[catch {::spectral_tk_image_placement::plan ::model::widget $snap [lrepeat 17 [lindex $targets 0]] $nonce}]} {bounded batch}
    }
    ::model::build [list [list image [::spectral_tk_image_placement::name $nonce 1]]] scalar
    writeBytes $path {}
    set snap [::spectral_tk_anchor::capture ::model::widget $path]
    check {[catch {::spectral_tk_image_placement::plan ::model::widget $snap [list [target 1.0 before-rich]] $nonce}]} {prior native rich name collision refused}
    puts "Tk image protected placement plan: $checks assertions (read-only planner and independent scalar/UTF16 cell model)."
} finally {file delete -force $dir}
