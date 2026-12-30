# Local-only orchestrated v2 image transaction candidate. No listener,
# remote grant, dirty hook, Save, general evaluation or arbitrary path.
# Trusted caller supplies actual widget/lease/hooks and overview map.
namespace eval ::spectral_tk_v2_image_transaction {}
proc ::spectral_tk_v2_image_transaction::loadDependencies {dir} {
    foreach {command module} {
        ::spectral_tk_native_image::Images spectral_tk_native_image_hooks.tcl
        ::spectral_tk_png_stage::Stage spectral_tk_png_stage.tcl
        ::spectral_tk_image_placement::plan spectral_tk_image_placement_plan.tcl
    } {
        if {![llength [info commands $command]]} {uplevel #0 [list source [file join $dir $module]]}
    }
}
::spectral_tk_v2_image_transaction::loadDependencies [file dirname [file normalize [info script]]]
proc ::spectral_tk_v2_image_transaction::refuse {reason} {
    return -code error -errorcode {SIPTK IMAGE_TRANSACTION_REFUSED} $reason
}
proc ::spectral_tk_v2_image_transaction::uncertain {} {
    return -code error -errorcode {SIPTK IMAGE_TRANSACTION_UNCERTAIN} {Local image transaction not proven; staged assets and draft retained for recovery.}
}
# Independent source snapshot, media order, exact ordinary retained
# evidence and overview namespace/cache must ALL verify after each
# placement and before/after each exact owned removal.
proc ::spectral_tk_v2_image_transaction::prove {widget lease hooks overviewVar original baseline overviewBase plan applied} {
    set now [::spectral_tk_anchor::capture $widget [dict get $original path]]
    foreach key {path identity bytes text hash} {
        if {[dict get $now $key] ne [dict get $original $key]} {refuse {Source changed during local image transaction.}}
    }
    set ordinals [lmap rec $applied {dict get $rec ordinal}]
    if {[::spectral_tk_image_placement::actualMedia $now] ne [::spectral_tk_image_placement::expectedMedia $plan $ordinals]} {refuse {Native image order or anchor changed.}}
    set material [$lease inspect {}]
    set thumbs [::spectral_tk_image_overview::capture $overviewVar]
    if {[llength $applied]} {
        if {[::spectral_tk_image_ownership::prove $baseline $material $applied] ne $baseline ||
            [::spectral_tk_image_overview::prove $overviewBase $thumbs $applied] ne $overviewBase} {refuse {Protected source/rich or overview evidence changed.}}
        foreach rec $applied {if {![$hooks owns $rec]} {refuse {Exact native image ownership lost.}}}
    } else {
        if {$material ne $baseline || $thumbs ne $overviewBase} {refuse {Prior local document or overview changed.}}
    }
    # Compare the complete fresh snapshots on both sides of the
    # bounded independent pixel/ownership proofs, without re-decoding
    # the very same already verified image bytes a second time.
    if {[$lease inspect {}] ne $material || [::spectral_tk_image_overview::capture $overviewVar] ne $thumbs} {refuse {Late protected evidence changed.}}
    ::spectral_tk_anchor::verifyCurrent $widget $now
    return $now
}
proc ::spectral_tk_v2_image_transaction::existingIds {baseline} {
    set ids {}
    foreach row [lindex $baseline 5 0] {
        set tag [lindex $row 0]
        if {![::spectral_tk_image_alt::reserved $tag]} continue
        set id [dict get [::spectral_tk_image_alt_versioned::decode $tag] id]
        if {$id in $ids} {refuse {Existing semantic image identities are not unique.}}
        lappend ids $id
    }
    return $ids
}
proc ::spectral_tk_v2_image_transaction::execute {widget lease hooks overviewVar snapshot baseline overviewBase items nonce {trustedSubfolder .spectral}} {
    # Same exact fixed SHA helper; no capture, pixel proof, ownership or
    # source-path shortcut. Trusted synchronous operation, finally cleared.
    set digestScope [::spectral_sip_digest::beginScopeIfAbsent]
    try {
    if {![llength $items] || [llength $items]>16 || [llength $baseline]!=9 || [dict get [lindex $baseline 2] path] ne [dict get $snapshot path]} {
        refuse {Local image batch or binding invalid.}
    }
    set targets {};foreach item $items {lappend targets [::spectral_sip::field $item target]}
    set plan [::spectral_tk_image_placement::plan $widget $snapshot $targets $nonce]
    set ids [existingIds $baseline]
    # Reject a global photo/name collision before any staging.
    set names [dict get $overviewBase names];set rows [dict get $overviewBase rows]
    foreach event [dict get $plan events] {
        if {[dict get $event name] in $names || [::spectral_tk_image_overview::thumbnailName $nonce [dict get $event ordinal]] in $names} {refuse {Local native photo name already exists.}}
    }
    if {[llength [lindex $baseline 7]]+[llength $items]>512 ||
        [llength $rows]+[llength $items]>512 || [llength $names]+2*[llength $items]>4096 ||
        [lindex $baseline 8]<1} {refuse {Local protected media capacity unavailable.}}
    prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan {}
    set stage [::spectral_tk_png_stage::Stage new [dict get $snapshot path] [lindex $baseline 1] [lindex $baseline 2] [lindex $baseline 3] $nonce $trustedSubfolder v2]
    set applied {};set records {}
    try {
        if {[catch {$stage stage $items $ids} staged options]} {
            if {[dict get $options -errorcode] eq {SIPTK PNG_STAGE_UNCERTAIN}} {uncertain}
            if {[catch {prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan {}}]} {uncertain}
            refuse {Typed local PNG stage refused without changing the verified draft.}
        }
        # The stage contains only fixed local records; never bind a
        # received path/name. Build all exact descriptors before mutation.
        set safe 1
        try {
            prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan {}
            set budget 0
            foreach event [dict get $plan events] entry $staged {
                set n [dict get $event ordinal]
                if {[dict get $entry nonce] ne $nonce || [dict get $entry ordinal]!=$n} {refuse {Stage ordering changed.}}
                set d [::spectral_tk_image_ownership::descriptor [dict get $entry folder] $nonce $n [dict get $event anchor] [dict get $entry prepared] v2]
                if {[dict get $d name] ne [dict get $event name] || [dict get $d tag] ne [dict get $entry tag]} {refuse {Local stage descriptor mismatch.}}
                dict set records $n $d
                # Native complete capture uses both stored and displayed
                # PNG; actual native display may use different encoding.
                # Conservative cap before placing, tight actual proof later.
                incr budget [expr {[string length [dict get $d file bytes]]+393216}]
                if {$budget>[lindex $baseline 8]} {refuse {Local protected byte headroom insufficient.}}
                if {[lsearch -index 0 -exact $rows [dict get $d file path]]>=0} {refuse {Existing overview path collision.}}
            }
            foreach event [dict get $plan descending] {
                set rec [dict get $records [dict get $event ordinal]]
                set safe 0
                # If a hook partially creates photos/cell, ordinary/overview
                # evidence must reveal it. Only previously proved state can
                # authorize rollback. No cleanup based merely on an error.
                if {[catch {$hooks place $rec [dict get $event at]}]} {
                    if {![catch {prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan $applied}]} {set safe 1}
                    refuse {Native image placement refused.}
                }
                lappend applied $rec
                prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan $applied
                set safe 1
            }
            # After ownership transfer we must not attempt ordinary
            # staging rollback even if a final late read detects drift.
            set safe 0
            set final [$stage commit]
            prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan $applied
            # These local records are intentionally not a wire receipt;
            # caller may keep plan/owned descriptors for separate verified undo.
            return [dict create insertedIds [lmap entry $final {dict get $entry id}] records $records applied $applied plan $plan]
        } on error {} {
            if {$safe && ![catch {prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan $applied}]} {
                foreach rec [lreverse $applied] {
                    if {[catch {
                        if {![$hooks owns $rec]} {error {Unproved image ownership}}
                        $hooks remove $rec
                        set applied [lrange $applied 0 end-1]
                        prove $widget $lease $hooks $overviewVar $snapshot $baseline $overviewBase $plan $applied
                    }]} {set safe 0;break}
                }
                if {$safe} {
                    set outcome [$stage rollback]
                    if {![llength [dict get $outcome preserved]]} {refuse {Image transaction refused; verified prior state restored.}}
                    uncertain
                }
            }
            catch {$stage preserve}
            uncertain
        }
    } finally {$stage destroy}
    } finally {::spectral_sip_digest::endScope $digestScope}
}
