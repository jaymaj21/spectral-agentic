# Local application-controller proof ONLY. Constructor and methods are
# not exposed through SIP Session, UI menu, legacy evaluator or socket.
# A future native image grant still requires physical Tk validation,
# explicit local authorization and separate typed session binding.
namespace eval ::spectral_tk_v2_image_local {}
proc ::spectral_tk_v2_image_local::loadDependencies {dir} {
    foreach {command module} {
        ::spectral_tk_v2_image_undo::Undo spectral_tk_v2_image_undo.tcl
        ::spectral_sip_session::entropy spectral_sip_session.tcl
    } {
        if {![llength [info commands $command]]} {uplevel #0 [list source [file join $dir $module]]}
    }
}
::spectral_tk_v2_image_local::loadDependencies [file dirname [file normalize [info script]]]
oo::class create ::spectral_tk_v2_image_local::Controller {
    variable widget path overviewVar lease hooks ready dirty uncertain undo undoPrior busy revoked
    constructor {trustedWidget trustedPath trustedMapVars trustedOverviewVar trustedPathGetter trustedReady trustedDirty trustedUncertain} {
        set lease {};set hooks {};set undo {};set undoPrior {};set busy 0;set revoked 0
        foreach prefix [list $trustedPathGetter $trustedReady $trustedDirty $trustedUncertain] {
            if {![llength $prefix]} {error {Trusted local image controller callbacks required.}}
        }
        set widget $trustedWidget;set path [file normalize $trustedPath];set overviewVar $trustedOverviewVar
        set ready $trustedReady;set dirty $trustedDirty;set uncertain $trustedUncertain
        if {[llength $trustedMapVars]<3 || [{*}$ready] ne "1"} {error {Current named source is not ready for local image proof.}}
        set lease [::spectral_tk_protected::Lease new $widget $path $trustedMapVars $trustedPathGetter]
        set hooks [::spectral_tk_native_image::Images new $widget [lindex $trustedMapVars 1] $overviewVar]
        # Require existing exact main and overview evidence before
        # provisioning any future widget operation.
        my capture
    }
    method capture {} {
        set anchor [::spectral_tk_anchor::capture $widget $path]
        set material [$lease inspect {}]
        set overview [::spectral_tk_image_overview::capture $overviewVar]
        ::spectral_tk_anchor::verifyCurrent $widget $anchor
        return [dict create anchor $anchor material $material overview $overview]
    }
    method clearUndo {} {
        if {$undo ne ""} {catch {$undo invalidate};catch {$undo destroy};set undo {}}
        set undoPrior {}
    }
    method invalidateLocal {} {
        # App must call on observed edit/save/reopen, even if later
        # editor text is identical. No mutation occurs here.
        my clearUndo
        return
    }
    method revoke {} {
        set revoked 1
        my clearUndo
        return
    }
    method markUncertain {} {
        # Fixed local UI callback only, never an arbitrary code string.
        catch {{*}$uncertain}
        my revoke
        return [dict create status uncertain]
    }
    method insertLocal {typedItems {trustedSubfolder .spectral}} {
        if {$busy || $revoked} {return [dict create status unavailable]}
        set busy 1
        set digestScope [::spectral_sip_digest::beginScopeIfAbsent]
        try {
            if {[{*}$ready] ne "1"} {return [dict create status source-conflict]}
            if {[catch {set prior [my capture]}]} {my revoke;return [dict create status source-conflict]}
            my clearUndo
            # A local independent nonce, never a credential/request ID
            # or any supplied typed payload field.
            if {[catch {lassign [::spectral_sip_session::entropy] unused nonce}]} {return [dict create status refused]}
            if {[catch {
                ::spectral_tk_v2_image_transaction::execute $widget $lease $hooks $overviewVar                   [dict get $prior anchor] [dict get $prior material] [dict get $prior overview] $typedItems $nonce $trustedSubfolder
            } receipt opts]} {
                if {[dict get $opts -errorcode] eq {SIPTK IMAGE_TRANSACTION_REFUSED} &&
                    ![catch {my capture} now] && $now eq $prior} {return [dict create status refused]}
                return [my markUncertain]
            }
            set committed [my capture]
            if {[{*}$dirty] ne "1" || [my capture] ne $committed || [{*}$ready] ne "1"} {return [my markUncertain]}
            set undo [::spectral_tk_v2_image_undo::Undo new $widget $lease $hooks $overviewVar                 [dict get $prior anchor] [dict get $prior material] [dict get $prior overview] $receipt]
            set undoPrior $prior
            if {[my capture] ne $committed} {return [my markUncertain]}
            # Deliberately local high-level result, no paths, assets,
            # callback, native command or raw proof details.
            set ids [dict get $receipt insertedIds]
            return [dict create status inserted ids $ids count [llength $ids]]
        } on error {} {
            return [my markUncertain]
        } finally {::spectral_sip_digest::endScope $digestScope;set busy 0}
    }
    method undoLocal {} {
        if {$busy || $revoked} {return [dict create status unavailable]}
        if {$undo eq ""} {return [dict create status none]}
        set busy 1
        set digestScope [::spectral_sip_digest::beginScopeIfAbsent]
        try {
            if {[{*}$ready] ne "1"} {my clearUndo;return [dict create status source-conflict]}
            set before $undoPrior
            set outcome [$undo undo]
            my clearUndo
            if {[dict get $outcome status] ne "undone"} {return $outcome}
            if {[my capture] ne $before || [{*}$dirty] ne "1" || [my capture] ne $before || [{*}$ready] ne "1"} {
                return [my markUncertain]
            }
            return $outcome
        } on error {} {
            return [my markUncertain]
        } finally {::spectral_sip_digest::endScope $digestScope;set busy 0}
    }
    destructor {
        my clearUndo
        if {$hooks ne ""} {catch {$hooks destroy}}
        if {$lease ne ""} {catch {$lease destroy}}
        # No photo or stage-file cleanup on destruction. Committed and
        # uncertain assets belong to editor/recovery.
    }
    unexport capture clearUndo markUncertain
}
