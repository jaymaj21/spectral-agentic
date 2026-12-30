# One-shot trusted LOCAL undo of exactly a proved native image batch.
# No wire operation, text-widget undo, stage deletion, dirty hook or
# arbitrary ranges. Application must invalidate this on any observed
# local edit/save/reopen and mark dirty via a verified local hook later.
if {![llength [info commands ::spectral_tk_v2_image_transaction::prove]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_tk_v2_image_transaction.tcl]
}
namespace eval ::spectral_tk_v2_image_undo {}
oo::class create ::spectral_tk_v2_image_undo::Undo {
    variable widget lease hooks overviewVar priorSnapshot priorEvidence priorOverview plan applied
    variable committedSnapshot committedEvidence committedOverview used busy
    constructor {trustedWidget trustedLease trustedHooks trustedOverviewVar trustedPriorSnapshot trustedPriorEvidence trustedPriorOverview trustedResult} {
        set widget $trustedWidget;set lease $trustedLease;set hooks $trustedHooks;set overviewVar $trustedOverviewVar
        set priorSnapshot $trustedPriorSnapshot;set priorEvidence $trustedPriorEvidence;set priorOverview $trustedPriorOverview
        set plan [dict get $trustedResult plan];set applied [dict get $trustedResult applied]
        set used 0;set busy 0
        set digestScope [::spectral_sip_digest::beginScopeIfAbsent]
        try {
        if {![llength $applied] || [llength $applied]>16} {::spectral_tk_v2_image_transaction::refuse {Invalid local image undo receipt.}}
        # Validate the exact committed batch against full pre-state,
        # and bind exact current rich/source+overview state. No file
        # path or receipt from a received message may call constructor.
        set committedSnapshot [::spectral_tk_anchor::capture $widget [dict get $priorSnapshot path]]
        set committedEvidence [$lease inspect {}]
        set committedOverview [::spectral_tk_image_overview::capture $overviewVar]
        # Complete independent proof, with the bound snapshots on both
        # sides; avoid re-decoding already proven identical image bytes.
        set check [::spectral_tk_v2_image_transaction::prove $widget $lease $hooks $overviewVar $priorSnapshot $priorEvidence $priorOverview $plan $applied]
        if {$check ne $committedSnapshot || [$lease inspect {}] ne $committedEvidence ||
            [::spectral_tk_image_overview::capture $overviewVar] ne $committedOverview} {
            ::spectral_tk_v2_image_transaction::refuse {Local undo state changed while binding.}
        }
        } finally {::spectral_sip_digest::endScope $digestScope}
    }
    method invalidate {} {set used 1;return}
    method undo {} {
        if {$busy} {return [dict create status unavailable]}
        if {$used} {return [dict create status none]}
        set busy 1
        # Even a stale/faulty attempt is not a retry/undo history search.
        set used 1
        set digestScope [::spectral_sip_digest::beginScopeIfAbsent]
        try {
            if {[catch {
                set now [::spectral_tk_anchor::capture $widget [dict get $priorSnapshot path]]
                set exact [expr {$now eq $committedSnapshot && [$lease inspect {}] eq $committedEvidence &&
                    [::spectral_tk_image_overview::capture $overviewVar] eq $committedOverview}]
            }] || !$exact} {return [dict create status stale]}
            # Independently prove current owned cells and old state
            # before first removal. If not, report staleness without
            # touching the widget at all.
            if {[catch {::spectral_tk_v2_image_transaction::prove $widget $lease $hooks $overviewVar $priorSnapshot $priorEvidence $priorOverview $plan $applied}]} {
                return [dict create status stale]
            }
            set count [llength $applied]
            try {
                foreach rec [lreverse $applied] {
                    if {![$hooks owns $rec]} {::spectral_tk_v2_image_transaction::uncertain}
                    $hooks remove $rec
                    set applied [lrange $applied 0 end-1]
                    ::spectral_tk_v2_image_transaction::prove $widget $lease $hooks $overviewVar $priorSnapshot $priorEvidence $priorOverview $plan $applied
                }
                if {[$lease inspect {}] ne $priorEvidence ||
                    [::spectral_tk_image_overview::capture $overviewVar] ne $priorOverview ||
                    [::spectral_tk_anchor::capture $widget [dict get $priorSnapshot path]] ne $priorSnapshot} {::spectral_tk_v2_image_transaction::uncertain}
                # Sidecars remain committed assets. They may be
                # referenced/copy-pasted elsewhere; never unlink.
                return [dict create status undone count $count retainedSidecars $count]
            } on error {} {
                # Never guess a restoration or issue a second removal.
                # Caller must keep local draft/recovery and rebind.
                ::spectral_tk_v2_image_transaction::uncertain
            }
        } finally {::spectral_sip_digest::endScope $digestScope;set busy 0}
    }
}
