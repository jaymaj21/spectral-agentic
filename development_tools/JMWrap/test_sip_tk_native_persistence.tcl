# Optional real Tk display fixture. Actual candidate + application HLT
# local Save/restore and explicit current-name Save grant, not full UI activation.
set ::spectral_native_hlt_fixture_only 1
source [file join [file dirname [info script]] test_tk_native_hlt_literal.tcl]
unset ::spectral_native_hlt_fixture_only
source [file join [file dirname [info script]] spectral_sip_tk_native_notes.tcl]
source [file join [file dirname [info script]] spectral_sip_tk_adapter.tcl]
foreach name {get_current_filename markTextClean markTextModified paintModifiedStatus updateModifiedStatus spectralSipNoteDirtyEligible spectralMarkSipNoteDirty spectralMarkSipSaved spectralMarkSipSaveUncertain saveAll saveFile insertMediaFile bind_media_button_context_menu} {loadActual $name}
proc s x {list string $x}
proc o args {list object $args}
proc v {tree key} {::spectral_sip_session::val $tree $key}
proc f {tree key} {::spectral_sip::field $tree $key}
proc req {session id op args} {
    set c [$session credentials]
    set q [o v [list integer 1] id [s $id] op [s $op] token [s [dict get $c token]] {*}$args]
    set response [::spectral_sip::readJson [$session handle [encoding convertto utf-8 [::spectral_sip::canonical $q]]]]
    check {[::spectral_sip::isResponse $response]} {actual strict typed response}
    return $response
}
# Match the actual loadFromHltFile text-channel encoding/translation.
proc readHltText {path} {
    set fd [open $path r];fconfigure $fd -encoding utf-8
    try {return [read $fd]} finally {close $fd}
}
proc noteItem {at id text} {
    o target [o kind [s index] index [s $at] space [s source] affinity [s after-rich]] payload [o kind [s note] id [s $id] text [s $text]]
}
proc richShape {w} {
    set out {};set at 0
    foreach {kind value position} [$w dump -text -window 1.0 end-1c] {
        if {$kind eq "text"} {incr at [string length $value]} else {lappend out [list $at [read_file_contents $::general_filenames($value)]]}
    }
    return $out
}
# Actual native image bytes (not a headless mock) and passive file/media.
proc richPassiveShape {w} {
    set out {};set at 0
    foreach {kind value position} [$w dump -text -window -image 1.0 end-1c] {
        switch -- $kind {
            text {incr at [string length $value]}
            image {
                set photo [$w image cget $position -image]
                lappend out [list $at I [$photo data -format png]]
            }
            window {
                if {[info exists ::sound_filenames($value)]} {
                    lappend out [list $at M [read_file_contents $::sound_filenames($value)]]
                } else {
                    lappend out [list $at [$value cget -text] [read_file_contents $::general_filenames($value)]]
                }
            }
        }
    }
    return $out
}
proc resetNative {} {
    foreach n [.t.t window names] {catch {destroy $n}}
    .t.t delete 1.0 end
    foreach var {general_filenames sound_filenames image_filenames comment_checksums comment_tags global_verifier_tags global_verifier_names global_generator_tags global_generator_names} {
        upvar #0 $var a;array unset a;array set a {}
    }
    .t.t mark set insert 1.0
}
proc forbidPump {args} {error {Protected candidate may not process events.}}
set dir [file normalize [file join [pwd] "native-sip-persistence-[pid]-[clock clicks]"]]
file mkdir $dir
set checks 0;set messages {};set hooks {};set adapter {};set session {}
try {
    set current_file [file join $dir source.js];set spectral_subfolder .spectral
    set global_tagsonly 0;set all_tags {};set update_frozen 0
    set do_embed_images 0;set embedded_content_on_single_line 1
    set saving 0;set modified 0;set suppress_modified_events 0;set suppress_clean_modified_events 0;set cmd_to_editor 0;set file_lastmod {}
    foreach var {general_filenames sound_filenames image_filenames image_shrunk external_hyperrefs comment_tags comment_checksums global_all_verifiers global_all_generators global_verifier_tags global_generator_tags global_verifier_names global_generator_names} {array set $var {}}
    frame .t
    text .t.t -undo 1 -background white -font {Courier 10}
    canvas .t.l -width 12
    frame .bottomFrame
    label .bottomFrame.toppos;label .bottomFrame.position
    pack .t .bottomFrame -side top
    pack .t.l .t.t -side left;pack .bottomFrame.toppos .bottomFrame.position -side left
    set logical "alpha\nbeta;";set raw "alpha\r\nbeta;"
    writeBytes $current_file $raw;.t.t insert 1.0 $logical
    set existingPath [file join $dir prior.txt];writeBytes $existingPath {old note}
    insertGeneralFile .t.t 1.2 $existingPath N
    set initial [hlt:save .t.t savingToFile]
    writeBytes "$current_file.hlt" [encoding convertto utf-8 "$initial\n"]
    set original [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $original source] [dict get $original companion]
    set gen [::spectral_tk_source_guard::bindingGeneration $current_file]
    .t.t edit reset
    set hooks [::spectral_tk_native::Notes new .t.t showFile ::general_filenames]
    set adapter [::spectral_tk_adapter::Adapter new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} get_current_filename [list $hooks place] [list $hooks owns] [list $hooks remove] [list spectralMarkSipNoteDirty .t.t $current_file $gen]]
    set session [::spectral_sip_session::Session new [list $adapter getState] [list $adapter insert] {positionKinds {editor-edge source index}}]
    set h [req $session hello hello];check {[v $h ok]} {native session hello}
    set doc [v [f $h result] doc];set rev [v [f $h result] revision]
    set literal {note [error MUST_NOT_EVAL] $literal %W 🦉}
    trace add execution update enter forbidPump
    try {
        set r [req $session insert insert doc [s $doc] baseRevision [s $rev] items [list array [list [noteItem 1.2 first $literal] [noteItem 2.3 second "native literal\r\n  "]]]]
    } finally {trace remove execution update enter forbidPump}
    check {[v $r ok] && ![v [f $r result] sourceChanged]} {native actual protected insertion with no event pump}
    check {$modified && [.bottomFrame.toppos cget -background] eq "orange" && [.t.t get 1.0 end-1c] eq $logical} {actual no-pump app marker/native projection}
    set shape [richShape .t.t]
    check {[llength $shape]==3 && [lindex $shape 1 1] eq [encoding convertto utf-8 $literal]} {native note source affinity and exact bytes}
    # Actual native owned-window inverse before local Save, if the
    # independent native proof succeeds. Retain original sidecars.
    set sidecars [lsort [glob -nocomplain -directory [file join $dir .spectral] sip-*]]
    set sidecarBytes [lmap path $sidecars {read_file_contents $path}]
    trace add execution update enter forbidPump
    try {set undo [$adapter undoLastNotes]} finally {trace remove execution update enter forbidPump}
    check {[dict get $undo status] eq "undone" && [dict get $undo undone]==2 && [llength [richShape .t.t]]==1} {native local-only exact batch undo}
    check {$sidecarBytes eq [lmap path $sidecars {read_file_contents $path}] && [.t.t get 1.0 end-1c] eq $logical} {native undo retains committed sidecars and exact source}
    set h [req $session afterUndo hello];set rev [v [f $h result] revision]
    trace add execution update enter forbidPump
    try {
        set r [req $session reinsert insert doc [s $doc] baseRevision [s $rev] items [list array [list [noteItem 1.2 first-again $literal] [noteItem 2.3 second-again "native literal\r\n  "]]]]
    } finally {trace remove execution update enter forbidPump}
    check {[v $r ok] && [richShape .t.t] eq $shape} {fresh IDs after verified undo can reproduce same literal state}
    set mtime [file mtime $current_file]
    set oldRev [v [f $r result] revision]
    set n [req $session denied save doc [s $doc] baseRevision [s $oldRev]]
    check {![v $n ok] && [v [f $n error] code] eq "FORBIDDEN"} {native candidate cannot save remotely}
    check {[saveFile .t.t] && !$modified && [read_file_contents $current_file] eq $raw && [file mtime $current_file]==$mtime} {actual local guarded Save unchanged source}
    set hlt [readHltText "$current_file.hlt"]
    resetNative
    hlt:restore .t.t $hlt loadingFromFile strictRestore
    check {[richShape .t.t] eq $shape && [.t.t get 1.0 end-1c] eq $logical} {native reference restore exact notes and order}
    set reopened [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $reopened source] [dict get $reopened companion]
    check {![v [req $session reopened hello] ok]} {old native grant revoked after same-name reopen}
    set do_embed_images 1;set embedded [hlt:save .t.t savingToFile]
    resetNative;hlt:restore .t.t $embedded loadingFromFile strictRestore
    check {[richShape .t.t] eq $shape && [.t.t get 1.0 end-1c] eq $logical} {native embedded restore exact notes and source}
    check {[read_file_contents $current_file] eq $raw && ![llength $messages]} {native compiler source remains exact}
    # Exercise the actual experimental controller on these native
    # Text/Frame widgets. Mock only the consent and clipboard UI, not
    # the actual loopback transport or native insertion.
    foreach obj [list $session $adapter $hooks] {$obj destroy}
    set session {};set adapter {};set hooks {}
    update idletasks
    set suppress_clean_modified_events 0
    set ::env(SPECTRAL_EXPERIMENTAL_TK_SIP) 1
    set ::nativeControllerToken {}
    rename tk_messageBox ::nativeOriginalMessageBox
    proc tk_messageBox args {return yes}
    rename clipboard ::nativeOriginalClipboard
    proc clipboard {op args} {
        if {$op eq "clear"} {set ::nativeControllerToken {};return}
        if {$op eq "append"} {set ::nativeControllerToken [lindex $args end];return}
        error {unexpected clipboard operation}
    }
    source [file join [file dirname [info script]] spectral_sip_tk_local_control.tcl]
    try {
        set controller [::spectral_tk_control::start]
        check {[dict get $controller status] eq "active" && [regexp {\A[A-Za-z0-9_-]{43}\Z} $::nativeControllerToken]} {native controller explicit local session}
        set port [dict get $controller port]
        # Actual authenticated session is owned by the loopback controller;
        # test its verified native hook then prove actual port closes.
        set localSession [dict get $::spectral_tk_control::state session]
        set h [req $localSession cHello hello]
        set r [req $localSession cInsert insert doc [s [v [f $h result] doc]] baseRevision [s [v [f $h result] revision]] items [list array [list [noteItem 2.1 controller-note {native controller note}]]]]
        check {[v $r ok] && [.t.t get 1.0 end-1c] eq $logical} {native controller literal authenticated note}
        ::spectral_tk_control::stop
        check {[catch {socket 127.0.0.1 $port}] && [::spectral_command_mode::current] eq "none"} {native controller transport stopped locally}
        set u [::spectral_tk_control::undo]
        check {[dict get $u status] eq "undone" && [richShape .t.t] eq $shape} {native controller explicit local undo after Stop}
        # Separately local-approved named companion Save on the same actual
        # native widget. Keep the controller consent fixture only; real
        # source/HLT files, local transaction and app modified-state hook.
        set controller [::spectral_tk_control::start 1]
        check {[dict get $controller status] eq "active" && [dict get $controller saveGrant]} {native explicit current-name grant}
        set localSession [dict get $::spectral_tk_control::state session]
        set h [req $localSession saveHello hello]
        set gd [v [f $h result] doc];set gr [v [f $h result] revision]
        check {[lmap e [v [f $h result] grants] {::spectral_sip::data $e}] eq {rich.insert document.save}} {actual native conditional grant}
        set before [::spectral_tk_source_guard::snapshot $current_file]
        trace add execution update enter forbidPump
        try {
            set r [req $localSession saveInsert insert doc [s $gd] baseRevision [s $gr] items [list array [list [noteItem 2.1 save-native {native persisted note}]]]]
            check {[v $r ok] && $modified} {native actual inserted note dirty}
            set gr [v [f $r result] revision]
            set rs [req $localSession saveNative save doc [s $gd] baseRevision [s $gr]]
            check {[v $rs ok] && [v [f $rs result] source] eq "already-current" && [v [f $rs result] revision] eq $gr &&
                ![$localSession isRevoked] && !$modified && [::spectral_tk_source_guard::snapshot $current_file] eq $before} {native guarded current-name Save no source write or event pump}
            set final [::spectral_tk_source_guard::companionSnapshot $current_file]
            check {[req $localSession saveNative save doc [s $gd] baseRevision [s $gr]] eq $rs &&
                [::spectral_tk_source_guard::companionSnapshot $current_file] eq $final} {native replay no write}
        } finally {trace remove execution update enter forbidPump}
        update idletasks
        set expectedShape [richShape .t.t];set savedHlt [readHltText "$current_file.hlt"]
        ::spectral_tk_control::stop
        resetNative
        hlt:restore .t.t $savedHlt loadingFromFile strictRestore
        check {[richShape .t.t] eq $expectedShape && [.t.t get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $raw} {native remotely saved companion exact reopen}
        # New disposable mixed-document native fixture: actual file/media
        # buttons, native Tk-generated photo (PNG exact reference proof),
        # verified rich source, both reference and embedded persistence.
        ::spectral_tk_control::discard
        resetNative
        set current_file [file join $dir mixed-native.js]
        set logical "al🦉pha\nbeta;"
        set raw [encoding convertto utf-8 "al🦉pha\r\nbeta;"]
        writeBytes $current_file $raw
        .t.t insert 1.0 $logical
        set fPath [file join $dir passive.bin];writeBytes $fPath [binary decode hex 00ffca]
        set mPath [file join $dir silent.wav]
        writeBytes $mPath [binary decode hex 524946462800000057415645666d74201000000001000100401f0000803e000002001000646174610400000000000000]
        set play_image [image create photo -width 2 -height 2];$play_image put #446688 -to 0 0 2 2
        set p [image create photo -width 2 -height 2];$p put #112233 -to 0 0 2 2
        set pPath [file join $dir actual-native.png];writeBytes $pPath [$p data -format png]
        insertGeneralFile .t.t 1.2 $existingPath N
        insertGeneralFile .t.t 1.3 $fPath F
        insertMediaFile .t.t 1.4 $mPath
        .t.t image create 1.5 -image $p;set image_filenames($p) $pPath
        # Real native visible tag styles, overlapping disjoint properties,
        # span crossing a rich atom/line and end at the Text sentinel.
        .t.t tag configure proof_code -foreground #114477
        .t.t tag add proof_code 1.0 1.5
        .t.t tag add proof_code 2.1 end
        .t.t tag configure proof_bg -background #ffeeaa
        .t.t tag add proof_bg 1.1 2.2
        .t.t tag configure proof_underline -underline 1
        .t.t tag add proof_underline 1.2 2.1
        set do_embed_images 0
        set initial [hlt:save .t.t savingToFile]
        writeBytes "$current_file.hlt" [encoding convertto utf-8 "$initial\n"]
        set nativeOpened [::spectral_tk_source_guard::openSnapshot $current_file]
        ::spectral_tk_source_guard::bindOpened .t.t [dict get $nativeOpened source] [dict get $nativeOpened companion]
        update idletasks
        set suppress_clean_modified_events 0;set suppress_modified_events 0;set modified 0
        set nativeStart [::spectral_tk_control::start 1]
        check {[dict get $nativeStart status] eq "active"} {native mixed Save grant}
        set nSession [dict get $::spectral_tk_control::state session]
        set h [req $nSession passiveHello hello]
        set gd [v [f $h result] doc];set gr [v [f $h result] revision]
        set before [::spectral_tk_source_guard::snapshot $current_file]
        trace add execution update enter forbidPump
        try {
            set r [req $nSession passiveInsert insert doc [s $gd] baseRevision [s $gr] items [list array [list [noteItem 2.1 native-passive-note {native mixed persisted note}]]]]
            check {[v $r ok] && $modified} {native actual note in mixed media}
            set gr [v [f $r result] revision]
            set mixedShape [richPassiveShape .t.t]
            set nativeStyle [::spectral_tk_protected::capture .t.t $current_file native-style-fixture {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} {} ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren]
            set total [expr {[string length $logical]+[llength $mixedShape]}]
            set expectedStyle [::spectral_tk_sip_style::expected $nativeStyle $total]
            set ref [req $nSession passiveRef save doc [s $gd] baseRevision [s $gr]]
            check {[v $ref ok] && [v [f $ref result] source] eq "already-current" &&
                [v [f $ref result] savedRevision] eq $gr && !$modified &&
                [::spectral_tk_source_guard::snapshot $current_file] eq $before} {native current-name Save exact reference photo and passive buttons}
        } finally {trace remove execution update enter forbidPump}
        set refHlt [readHltText "$current_file.hlt"]
        update idletasks
        set do_embed_images 1
        trace add execution update enter forbidPump
        try {
            set embeddedReply [req $nSession passiveEmbed save doc [s $gd] baseRevision [s $gr]]
            check {[v $embeddedReply ok] && [v [f $embeddedReply result] source] eq "already-current" &&
                [v [f $embeddedReply result] savedRevision] eq $gr && !$modified &&
                [::spectral_tk_source_guard::snapshot $current_file] eq $before} {native exact embedded passive payload Save}
        } finally {trace remove execution update enter forbidPump}
        set embeddedHlt [readHltText "$current_file.hlt"]
        ::spectral_tk_control::stop
        foreach record [list $refHlt $embeddedHlt] {
            resetNative
            hlt:restore .t.t $record loadingFromFile strictRestore
            check {[richPassiveShape .t.t] eq $mixedShape && [.t.t get 1.0 end-1c] eq $logical &&
                [read_file_contents $current_file] eq $raw} {native strict mixed restore preserves order and actual PNG/file/media bytes}
            set opened [::spectral_tk_source_guard::openSnapshot $current_file]
            ::spectral_tk_source_guard::bindOpened .t.t [dict get $opened source] [dict get $opened companion]
            set reopenedStyle [::spectral_tk_protected::capture .t.t $current_file native-style-fixture {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} {} ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren]
            set actualStyle [::spectral_tk_sip_style::expected $reopenedStyle $total]
            foreach tag {proof_code proof_bg proof_underline} {
                check {[dict exists $actualStyle $tag] && [dict get $actualStyle $tag ranges] eq [dict get $expectedStyle $tag ranges] &&
                    [::spectral_tk_sip_style::equalDict [dict get $actualStyle $tag opts] [dict get $expectedStyle $tag opts]]} "native visible style and spans restored $tag"
            }
        }


    } finally {
        ::spectral_tk_control::discard
        rename clipboard {};rename ::nativeOriginalClipboard clipboard
        rename tk_messageBox {};rename ::nativeOriginalMessageBox tk_messageBox
        unset -nocomplain ::env(SPECTRAL_EXPERIMENTAL_TK_SIP)
    }
    puts "Native Tk SIP persistence bridge: $checks assertions."
} finally {
    foreach obj [list $session $adapter $hooks] {if {$obj ne ""} {catch {$obj destroy}}}
    catch {destroy .};file delete -force $dir
}
