# Experimental, local opt-in coordinator for isolated Tk note/reference grants.
# Sourcing this module starts no listener, reads no document or clipboard.
# Do not expose these procedures as SIP operations or evaluate received code.
set ::spectral_tk_control_dir [file dirname [file normalize [info script]]]
if {![llength [info commands ::spectral_tk_native::Notes]]} {
    source [file join $::spectral_tk_control_dir spectral_sip_tk_native_notes.tcl]
}
if {![llength [info commands ::spectral_tk_adapter::Adapter]]} {
    source [file join $::spectral_tk_control_dir spectral_sip_tk_adapter.tcl]
}
if {![llength [info commands ::spectral_sip_session::Loopback]]} {
    source [file join $::spectral_tk_control_dir spectral_sip_loopback.tcl]
}
unset ::spectral_tk_control_dir
namespace eval ::spectral_tk_control {
    variable moduleDir [file dirname [file normalize [info script]]]
    foreach {name initial} {state {} watcher {} watchSerial 0 consentEpoch 0 starting 0} {
        variable $name
        if {![info exists $name]} {set $name $initial}
    }
}
proc ::spectral_tk_control::enabled {} {
    expr {[info exists ::env(SPECTRAL_EXPERIMENTAL_TK_SIP)] && $::env(SPECTRAL_EXPERIMENTAL_TK_SIP) eq "1"}
}
proc ::spectral_tk_control::pendingLocalReference {} {
    expr {[llength [info commands ::spectral_tk_reference_ui::hasPending]] &&
        [::spectral_tk_reference_ui::hasPending]}
}
proc ::spectral_tk_control::grantKind {record} {
    expr {[dict exists $record payloadKind] ? [dict get $record payloadKind] : "note"}
}
proc ::spectral_tk_control::grantResult {status port saveGrant kind} {
    set result [dict create status $status port $port saveGrant $saveGrant]
    # Keep the old note result format intact; explicitly identify a
    # distinct link-only grant in its own local status.
    if {$kind eq "link"} {dict set result payloadKind link}
    return $result
}
proc ::spectral_tk_control::binding {} {
    if {![enabled]} {error {Experimental Tk SIP is disabled.}}
    set raw [get_current_filename]
    if {$raw eq "" || ![winfo exists .t.t] || [winfo class .t.t] ne "Text"} {error {Open a saved named source in the native text editor.}}
    set path [file normalize $raw]
    set generation [::spectral_tk_source_guard::bindingGeneration $path]
    if {![spectralSipNoteDirtyEligible .t.t $path $generation]} {error {Editor is saving, reopening or not ready for safe insertion.}}
    ::spectral_tk_source_guard::requireBound $path
    return [list $path $generation]
}
proc ::spectral_tk_control::sameGeneration {expected} {
    if {![enabled]} {return 0}
    if {[catch {
        set path [get_current_filename]
        expr {$path ne "" && [winfo exists .t.t] && [winfo class .t.t] eq "Text" &&
            [file normalize $path] eq [lindex $expected 0] &&
            [::spectral_tk_source_guard::bindingGeneration [lindex $expected 0]] eq [lindex $expected 1]}
    } ok]} {return 0}
    return $ok
}
proc ::spectral_tk_control::closeTransport {listener session} {
    # No event pump. Revoke before destroying fixed local objects.
    if {$session ne ""} {catch {$session revoke}}
    if {$listener ne ""} {catch {$listener stop};catch {$listener destroy}}
    if {$session ne ""} {catch {$session destroy}}
}
proc ::spectral_tk_control::arm {} {
    variable watcher;variable watchSerial;variable state
    if {$watcher ne ""} {after cancel $watcher;set watcher {}}
    incr watchSerial
    if {$state ne {}} {set watcher [after 1000 [list ::spectral_tk_control::monitor $watchSerial]]}
}
proc ::spectral_tk_control::stop {} {
    variable state;variable consentEpoch
    incr consentEpoch
    set hadTransport 0
    if {$state ne {}} {
        set hadTransport [expr {[dict get $state listener] ne ""}]
        closeTransport [dict get $state listener] [dict get $state session]
        dict set state listener {};dict set state session {};dict set state port {};dict set state saveGrant 0
    }
    arm
    # Keep exact local candidate so a stopped transport does not erase
    # its guarded one-batch undo. Never keep a live session credential.
    if {$hadTransport && [::spectral_command_mode::current] eq "sip"} {
        return [dict create status revoked message {SIP credential revoked; complete socket shutdown could not be confirmed. Restart the editor before enabling another listener.}]
    }
    return [dict create status stopped]
}
proc ::spectral_tk_control::discard {} {
    variable state
    stop
    if {$state ne {}} {
        catch {[dict get $state adapter] destroy}
        if {[dict get $state hooks] ne ""} {catch {[dict get $state hooks] destroy}}
        set state {}
    }
    arm
}
proc ::spectral_tk_control::monitor {serial} {
    variable watcher;variable watchSerial;variable state
    if {$serial ne $watchSerial} {return}
    set watcher {}
    if {$state eq {}} {return}
    if {![sameGeneration [dict get $state binding]]} {discard;return}
    set adapter [dict get $state adapter];set session [dict get $state session]
    if {[catch {$adapter isRevoked} revoked] || $revoked} {discard;return}
    if {$session ne "" && ([catch {$session isRevoked} revoked] || $revoked)} {stop;return}
    arm
}
proc ::spectral_tk_control::status {} {
    variable state
    if {$state eq {}} {return [dict create status stopped]}
    if {[dict get $state session] eq ""} {return [dict create status stopped localCandidateRetained 1]}
    return [grantResult active [dict get $state port] [dict get $state saveGrant] [grantKind $state]]
}
proc ::spectral_tk_control::start {{saveGrant 0} {kind note}} {
    if {$saveGrant ni {0 1} || $kind ni {note link} || ($kind eq "link" && $saveGrant)} {return [dict create status refused message {Invalid local grant choice. Passive reference sessions cannot grant Save.}]}
    variable state;variable starting;variable consentEpoch;variable moduleDir
    if {![enabled]} {return [dict create status disabled message {Experimental native Tk SIP is disabled. Enable only in a disposable test workspace.}]}
    if {$starting} {return [dict create status busy message {A local start is already in progress.}]}
    if {[pendingLocalReference]} {return [dict create status refused message {Finish or cancel the open local reference dialog before starting SIP.}]}
    if {$state ne {} && ![sameGeneration [dict get $state binding]]} {discard}
    if {$state ne {} && [dict get $state session] ne ""} {
        set active [dict get $state session]
        if {![catch {$active isRevoked} revoked] && !$revoked} {
            if {$saveGrant ne [dict get $state saveGrant] || $kind ne [grantKind $state]} {return [dict create status refused message {Stop the current SIP session before changing local grants.}]}
            return [grantResult already-active [dict get $state port] $saveGrant $kind]
        }
        stop
    }
    if {[::spectral_command_mode::current] ne "none"} {return [dict create status refused message {Stop the legacy or other local command listener before starting SIP.}]}
    if {[catch {set before [binding]}]} {return [dict create status refused message {Open a saved, verified named source and resolve any pending editor changes first.}]}
    set starting 1;set epoch $consentEpoch
    set session {};set listener {};set newAdapter {};set newHooks {}
    try {
        if {$kind eq "link"} {
            set capability "passive HTTPS/editor-ID references at verified source indices/edges only; no target navigation, notes, other media or remote Save"
        } else {
            set capability [expr {$saveGrant ? "note insertion and Save of the current named document's verified companion (supported passive rich state only; no source write)" : "literal notes at verified source indices/edges only; no remote Save"}]
        }
        if {$state ne {} && $kind ne [grantKind $state]} {append capability ". Switching grant retires the previous one-batch SIP undo but retains its committed sidecars"}
        set choice [tk_messageBox -title {Experimental Spectral SIP session} -type yesno -default no -icon warning -message "Start an EXPERIMENTAL authenticated local session for [file tail [lindex $before 0]]? Use a disposable workspace until native Tk verification is complete. This grants $capability. No source edit, Save As, execution or arbitrary file access. A random session token will replace your clipboard. Stop from the SIP menu when finished."]
        if {$choice ne "yes"} {return [dict create status cancelled]}
        if {$epoch ne $consentEpoch || [catch {set after [binding]}] || $before ne $after ||
            [::spectral_command_mode::current] ne "none" || [pendingLocalReference]} {return [dict create status refused message {Editor, dialog or command mode changed during confirmation. No session started.}]}
        lassign $after path generation
        if {$state ne {} && ([dict get $state binding] ne $after || [grantKind $state] ne $kind)} {
            # Only after the new distinct capability's explicit consent.
            # Old committed sidecars/draft are retained; old adapter and
            # its one-batch undo authority cannot cross grant types.
            discard
            set epoch $consentEpoch
        }
        if {$state eq {}} {
            # Only fixed local hooks, actual native widget and trusted
            # application arrays. No wire-controlled callback or path.
            if {$kind eq "link"} {
                if {![llength [info commands ::spectral_tk_reference_adapter::Adapter]]} {
                    uplevel #0 [list source [file join $moduleDir spectral_tk_reference_session_adapter.tcl]]
                }
                set newAdapter [::spectral_tk_reference_adapter::Adapter new .t.t $path {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} \
                    get_current_filename [list spectralSipNoteDirtyEligible .t.t $path $generation] \
                    [list spectralMarkSipNoteDirty .t.t $path $generation] \
                    [list spectralMarkSipSaveUncertain .t.t $path $generation] $::spectral_subfolder]
            } else {
                set newHooks [::spectral_tk_native::Notes new .t.t ::showFile ::general_filenames 1]
                set newAdapter [::spectral_tk_adapter::Adapter new .t.t $path {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums}                 get_current_filename [list $newHooks place] [list $newHooks owns] [list $newHooks remove]                 [list spectralMarkSipNoteDirty .t.t $path $generation] $::spectral_subfolder ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren [list spectralSipNoteDirtyEligible .t.t $path $generation] [list spectralMarkSipSaveUncertain .t.t $path $generation]]
            }
            set adapter $newAdapter
        } else {
            set adapter [dict get $state adapter]
            if {[$adapter isRevoked]} {error {Uncertain prior local draft; reopen before granting access.}}
            $adapter getState
        }
        set options [dict create positionKinds {editor-edge source index} payloadKind $kind]
        if {$saveGrant} {
            dict set options savePrefix [list $adapter saveCurrent [list spectralSipNoteDirtyEligible .t.t $path $generation] [list spectralMarkSipSaved .t.t $path $generation]]
        }
        set session [::spectral_sip_session::Session new [list $adapter getState] [list $adapter insert] $options]
        set listener [::spectral_sip_session::Loopback new $session]
        if {[binding] ne $after || $epoch ne $consentEpoch || [$session isRevoked]} {error {Local binding changed before clipboard grant.}}
        set token [dict get [$session credentials] token]
        clipboard clear
        clipboard append -type STRING -- $token
        unset token
        if {[binding] ne $after || $epoch ne $consentEpoch || [$session isRevoked]} {error {Local binding changed during clipboard grant.}}
        set port [$listener port]
        if {$state eq {}} {
            set state [dict create adapter $newAdapter hooks $newHooks binding $after listener $listener session $session port $port saveGrant $saveGrant payloadKind $kind]
            set newAdapter {};set newHooks {}
        } else {
            dict set state listener $listener;dict set state session $session;dict set state port $port;dict set state saveGrant $saveGrant;dict set state payloadKind $kind
        }
        set listener {};set session {};arm
        return [grantResult active $port $saveGrant $kind]
    } on error {} {
        # Never return underlying errors that might reveal local paths/
        # credentials. Any partially created transport is closed.
        closeTransport $listener $session
        if {$newAdapter ne ""} {catch {$newAdapter destroy}}
        if {$newHooks ne ""} {catch {$newHooks destroy}}
        return [dict create status refused message {Safe local SIP startup could not be verified. No new listener retained. Inspect the editor and try again.}]
    } finally {set starting 0}
}
proc ::spectral_tk_control::undo {} {
    variable state
    if {$state eq {}} {return [dict create status none]}
    if {![sameGeneration [dict get $state binding]]} {discard;return [dict create status stale]}
    if {[catch {set now [binding]}] || $now ne [dict get $state binding]} {return [dict create status unavailable]}
    if {[pendingLocalReference]} {return [dict create status busy message {Finish or cancel the local reference dialog before undo.}]}
    set kind [grantKind $state]
    set method [expr {$kind eq "link" ? "undoLastReferences" : "undoLastNotes"}]
    if {[catch {set result [[dict get $state adapter] $method]}]} {
        discard
        return [dict create status uncertain message {Local insertion undo not proven. Inspect the draft and retained sidecars; session stopped.}]
    }
    if {$kind eq "link"} {dict set result payloadKind link}
    return $result
}
