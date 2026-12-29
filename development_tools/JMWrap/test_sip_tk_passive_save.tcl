# Actual HLT serializer/restore, protected native lease, exact passive media
# Save proof, real disposable files. Independent headless native cell/photo
# model; no real Tk decoder, desktop or user media.
set ::spectral_sip_bridge_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_persistence_bridge.tcl]
unset ::spectral_sip_bridge_fixture_only
foreach name {insertMediaFile bind_media_button_context_menu spectralMarkSipSaved spectralMarkSipSaveUncertain} {loadActual $name}
# Extend test-only UI model with materialized photos, default embedded image
# configuration and ordinary media buttons. Actual app serializer is intact.
namespace eval ::passiveFixture {variable imageOptions {}}
rename ::fixture::buttonCommand ::fixture::buttonCommandBeforeMedia
proc ::fixture::buttonCommand {name op args} {
    if {$op eq "cget" && [lindex $args 0] eq "-text" && ![dict exists $::fixture::buttons $name -text]} {return {}}
    if {$op eq "configure"} {
        set data [dict get $::fixture::buttons $name]
        if {![dict exists $data -state]} {dict set data -state normal}
        return [::bridge::rows $data]
    }
    ::fixture::buttonCommandBeforeMedia $name $op {*}$args
}
rename image ::fixture::imageBeforeMedia
proc image {sub args} {
    switch -- $sub {
        type {if {[dict exists $::fixture::photos [lindex $args 0]]} {return photo};error {not photo}}
        width - height {
            set png [dict get $::fixture::photos [lindex $args 0]]
            if {$sub eq "width"} {set hex [binary encode hex [string range $png 16 19]]} else {set hex [binary encode hex [string range $png 20 23]]}
            scan $hex %x result;return $result
        }
        create {
            if {[lrange $args 0 1] eq {photo -file}} {
                return [::fixture::imageBeforeMedia create photo -data [read_file_contents [lindex $args 2]]]
            }
        }
    }
    ::fixture::imageBeforeMedia $sub {*}$args
}
rename ::bridge::widget ::bridge::widgetBeforeMedia
proc ::bridge::widget {op args} {
    if {$op eq "window" && [lindex $args 0] eq "configure"} {
        set rows [::bridge::widgetBeforeMedia $op {*}$args]
        return [concat $rows [::bridge::rows [dict create -align center -padx 0 -pady 0 -stretch 0]]]
    }
    if {$op eq "image"} {
        lassign $args sub at field val
        switch -- $sub {
            names {return [lmap cell $::model::cells {if {[lindex $cell 0] eq "image"} {lindex $cell 1} else continue}]}
            create {
                if {$field ne "-image" || $val in [::bridge::widget image names]} {error {invalid modeled image create}}
                set n [::model::at [::bridge::index $at]]
                ::model::build [linsert $::model::cells $n [list image $val]] scalar
                dict set ::passiveFixture::imageOptions $val [dict create -image $val -align center -padx 0 -pady 0 -name $val]
                return $val
            }
            cget - configure {
                set cell [lindex $::model::cells [::model::at [::bridge::index $at]]]
                if {[lindex $cell 0] ne "image"} {error {not modeled image}}
                set cfg [dict get $::passiveFixture::imageOptions [lindex $cell 1]]
                if {$sub eq "cget"} {return [dict get $cfg $field]}
                return [::bridge::rows $cfg]
            }
        }
        error {unsupported modeled image op}
    }
    ::bridge::widgetBeforeMedia $op {*}$args
}
proc ::passiveFixture::shape {} {
    set out {}
    foreach cell $::model::cells {
        lassign $cell k name
        switch -- $k {
            text {lappend out $cell}
            image {lappend out [list I [dict get $::fixture::photos $name]]}
            window {
                if {[info exists ::sound_filenames($name)]} {
                    lappend out [list M [read_file_contents $::sound_filenames($name)]]
                } else {
                    lappend out [list [$name cget -text] [read_file_contents $::general_filenames($name)]]
                }
            }
        }
    }
    return $out
}
proc ::passiveFixture::capture {} {
    ::spectral_tk_protected::capture .t.t $::current_file proof-generation {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} {} ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren
}
proc ::passiveFixture::expected {hlt} {
    set raw "$hlt\n"
    if {$::tcl_platform(platform) eq "windows"} {set raw [string map [list "\n" "\r\n"] $raw]}
    encoding convertto utf-8 $raw
}
proc ::passiveFixture::tokenIndex {hlt kind} {
    for {set i 0} {$i<[llength $hlt]} {incr i 2} {
        if {[lindex $hlt $i] eq $kind} {return $i}
    }
    error {missing expected token}
}
proc ::passiveFixture::replaceValue {hlt kind value} {
    set p [expr {[tokenIndex $hlt $kind]+1}]
    lreplace $hlt $p $p $value
}
proc ::passiveFixture::reject {evidence hlt label} {
    check {[catch {::spectral_tk_sip_save::plan .t.t $::current_file $evidence $hlt}]} $label
}
proc ::passiveFixture::settle {} {set ::passiveFixture::idle 0;after idle {set ::passiveFixture::idle 1};vwait ::passiveFixture::idle}
if {[info exists ::spectral_sip_passive_fixture_only] && $::spectral_sip_passive_fixture_only} {return}
set cwd [pwd];set checks 0
set dir [file normalize [file join [pwd] "passive-hlt-save-[pid]-[clock clicks]"]]
file mkdir $dir
set adapter {};set hook {};set session {}
try {
    set current_file [file join $dir {mixed source.js}]
    set logical "alpha\nbeta;";set sourceBytes "alpha\r\nbeta;"
    writeBytes $current_file $sourceBytes
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;set spectral_subfolder .secure-notes
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    set png [binary decode hex 89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c637049ebf80f0004560232e354e7780000000049454e44ae426082]
    set wav [binary decode hex 524946462800000057415645666d74201000000001000100401f0000803e000002001000646174610400000000000000]
    set play_image [image create photo -data $png]
    ::bridge::reset $logical
    set fileNote [file join $dir {a note.txt}];writeBytes $fileNote {old literal note}
    set fileF [file join $dir {passive binary.bin}];writeBytes $fileF [binary decode hex 00ffca4558]
    set fileM [file join $dir {silent fixture.wav}];writeBytes $fileM $wav
    set fileI [file join $dir {selected picture.png}];writeBytes $fileI $png
    set ::fixture::randQueue {note1 file1 media1}
    set noteBtn [insertGeneralFile .t 1.1 $fileNote N]
    set fileBtn [insertGeneralFile .t 1.3 $fileF F]
    insertMediaFile .t 1.5 $fileM
    set mediaBtn [lindex [array names sound_filenames] 0]
    set photo [image create photo -file $fileI]
    .t image create 1.6 -image $photo
    set image_filenames($photo) $fileI
    set originalShape [::passiveFixture::shape]
    set initial [hlt:save .t savingToFile]
    writeBytes "$current_file.hlt" [::passiveFixture::expected $initial]
    set b [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t [dict get $b source] [dict get $b companion]
    set original [::spectral_tk_source_guard::snapshot $current_file]
    set oldHlt [::spectral_tk_source_guard::companionSnapshot $current_file]
    set e [::passiveFixture::capture]
    set hlt [hlt:save .t.t savingToFile]
    check {[::spectral_tk_sip_save::plan .t.t $current_file $e $hlt] eq [::passiveFixture::expected $hlt]} {actual mixed reference serializer and plan}
    set kinds {};foreach {k value} $hlt {if {$k in {N F M I}} {lappend kinds $k}}
    check {$kinds eq {N F M I}} {ordered retained types}
    # Embedded mode preserves native raster payload exactly, and passive
    # file/media bytes plus the actual original extension.
    set do_embed_images 1
    set embedded [hlt:save .t.t savingToFile]
    check {[::spectral_tk_sip_save::plan .t.t $current_file $e $embedded] eq [::passiveFixture::expected $embedded]} {actual mixed embedded serializer and plan}
    set kinds {};foreach {k value} $embedded {if {$k in {EN EF EM EI}} {lappend kinds $k}}
    check {$kinds eq {EN EF EM EI}} {ordered embedded types}
    # The encoded candidate cannot silently substitute another asset,
    # change type or extension, drop or move media, or change source.
    ::passiveFixture::reject $e [::passiveFixture::replaceValue $hlt F $fileNote] {wrong reference refused}
    set i [::passiveFixture::tokenIndex $hlt F]
    ::passiveFixture::reject $e [lreplace $hlt $i $i N] {file-as-note refused}
    set i [::passiveFixture::tokenIndex $hlt M]
    ::passiveFixture::reject $e [lreplace $hlt $i [expr {$i+1}]] {dropped media refused}
    ::passiveFixture::reject $e [::passiveFixture::replaceValue $embedded EF [list F txt [binary encode base64 -maxlen 0 [read_file_contents $fileF]]]] {forged extension refused}
    ::passiveFixture::reject $e [::passiveFixture::replaceValue $embedded EM [list M wav eA==]] {wrong media bytes refused}
    ::passiveFixture::reject $e [::passiveFixture::replaceValue $embedded EI eA==] {wrong displayed raster refused}
    ::passiveFixture::reject $e [linsert $hlt end EXT {outside link}] {unproved external link refused}
    set i [::passiveFixture::tokenIndex $hlt T]
    ::passiveFixture::reject $e [lreplace $hlt [expr {$i+1}] [expr {$i+1}] changed] {source edit refused}
    # Reject decoy path before doing even a read of unrelated file.
    set decoy [file join $dir decoy.bin];writeBytes $decoy [read_file_contents $fileF]
    rename ::spectral_tk_source_guard::rawSnapshot ::spectral_tk_source_guard::rawSnapshotOriginal
    proc ::spectral_tk_source_guard::rawSnapshot {p args} {
        if {[file normalize $p] eq $::decoy} {set ::decoyRead 1}
        ::spectral_tk_source_guard::rawSnapshotOriginal $p {*}$args
    }
    set ::decoyRead 0
    try {
        ::passiveFixture::reject $e [::passiveFixture::replaceValue $hlt F $decoy] {same bytes different identity refused}
        check {!$::decoyRead} {different path never read}
    } finally {
        rename ::spectral_tk_source_guard::rawSnapshot {}
        rename ::spectral_tk_source_guard::rawSnapshotOriginal ::spectral_tk_source_guard::rawSnapshot
    }
    # X.mp3 fallback can change the old button's playback target.
    writeBytes "$fileM.mp3" {not the retained asset}
    ::passiveFixture::reject $e $hlt {legacy alternate playback file refused}
    file delete "$fileM.mp3"
    # Native display changed independently of reference file. Embedded
    # exact actual display still valid; reference mode must refuse.
    set changedPng [binary decode hex 89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63105432fe0f000214016604e0de7f0000000049454e44ae426082]
    dict set ::fixture::photos $photo $changedPng
    set e2 [::passiveFixture::capture]
    ::passiveFixture::reject $e2 $hlt {unproved different displayed raster versus reference refused}
    set editedEmbedded [hlt:save .t.t savingToFile]
    check {[::spectral_tk_sip_save::plan .t.t $current_file $e2 $editedEmbedded] eq [::passiveFixture::expected $editedEmbedded]} {actual embedded display payload retained without decoding}
    dict set ::fixture::photos $photo $png
    # Non-default native image geometry is not representable in HLT.
    dict set ::passiveFixture::imageOptions $photo -padx 2
    set e3 [::passiveFixture::capture]
    ::passiveFixture::reject $e3 $embedded {unproved image geometry refused}
    dict set ::passiveFixture::imageOptions $photo -padx 0
    dict set ::fixture::buttons $fileBtn -command [list error {must not run}]
    set e4 [::passiveFixture::capture]
    ::passiveFixture::reject $e4 $embedded {noncanonical passive button callback refused}
    dict set ::fixture::buttons $fileBtn -command [list showFile $fileF]
    dict set ::fixture::buttons $fileBtn -background #cc0000
    set custom [::passiveFixture::capture]
    ::passiveFixture::reject $custom $embedded {unproved custom file button appearance refused}
    dict set ::fixture::buttons $fileBtn -background #ccd3f7
    dict set ::fixture::buttons $mediaBtn -state disabled
    set custom [::passiveFixture::capture]
    ::passiveFixture::reject $custom $embedded {disabled nonstandard media button refused}
    dict unset ::fixture::buttons $mediaBtn -state
    check {[::spectral_tk_source_guard::snapshot $current_file] eq $original &&
        [::spectral_tk_source_guard::companionSnapshot $current_file] eq $oldHlt &&
        [::passiveFixture::shape] eq $originalShape} {all plan refusals preserve actual disk and model state}
    # Actual adapter and session (not a fake Save callback). Add a note
    # to rich mixed document, save its embedded companion, then reopen
    # through actual strict HLT restore with modeled native photos.
    set generation [::spectral_tk_source_guard::bindingGeneration $current_file]
    set hook [::spectral_tk_native::Notes new .t.t ::showFile ::general_filenames 1]
    set ready [list spectralSipNoteDirtyEligible .t.t $current_file $generation]
    set adapter [::spectral_tk_adapter::Adapter new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} get_current_filename [list $hook place] [list $hook owns] [list $hook remove] [list spectralMarkSipNoteDirty .t.t $current_file $generation] .secure-notes ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren $ready [list spectralMarkSipSaveUncertain .t.t $current_file $generation]]
    set session [::spectral_sip_session::Session new [list $adapter getState] [list $adapter insert] [dict create positionKinds {editor-edge source index} savePrefix [list $adapter saveCurrent $ready [list spectralMarkSipSaved .t.t $current_file $generation]]]]
    set hello [request $session hello hello]
    set doc [v [f $hello result] doc];set rev [v [f $hello result] revision]
    set ::bridge::refusePump 1;set beforePumps $::bridge::pumps
    set literal {additional note near passive media}
    set r [request $session added insert doc [s $doc] baseRevision [s $rev] items [list array [list [noteItem 2.3 add-note $literal]]]]
    check {[v $r ok] && $modified} {actual rich note inserted into mixed media}
    set rev [v [f $r result] revision]
    set mixed [::passiveFixture::shape]
    set do_embed_images 0
    # A legacy media sibling appearing after serialization but before
    # atomic replacement must cause clean refusal. The local proof
    # prefix is invoked by actual guarded source/companion stage.
    rename ::spectral_tk_sip_save::provePlan ::spectral_tk_sip_save::provePlanOriginal
    proc ::spectral_tk_sip_save::provePlan {args} {
        writeBytes "$::fileM.mp3" {late alternate payload}
        ::spectral_tk_sip_save::provePlanOriginal {*}$args
    }
    try {
        set blocked [request $session blockedSave save doc [s $doc] baseRevision [s $rev]]
        check {![v $blocked ok] && [v [f $blocked error] code] eq "SAVE_REQUIRES_USER" &&
            [::spectral_tk_source_guard::companionSnapshot $current_file] eq $oldHlt &&
            [::spectral_tk_source_guard::snapshot $current_file] eq $original && $modified} {late alternate media refused before companion replacement}
    } finally {
        rename ::spectral_tk_sip_save::provePlan {}
        rename ::spectral_tk_sip_save::provePlanOriginal ::spectral_tk_sip_save::provePlan
        file delete "$fileM.mp3"
    }
    set r [request $session saveRef save doc [s $doc] baseRevision [s $rev]]
    check {[v $r ok] && [v [f $r result] rich] eq "saved" && [v [f $r result] source] eq "already-current" &&
        [v [f $r result] savedRevision] eq $rev && !$modified && $::bridge::pumps==$beforePumps} {actual mixed reference guarded Save receipt}
    set persisted [::spectral_tk_source_guard::companionSnapshot $current_file]
    set referencedHlt [readHltText "$current_file.hlt"]
    check {[plain $referencedHlt] eq $logical} {reference exact persisted source projection}
    check {[request $session saveRef save doc [s $doc] baseRevision [s $rev]] eq $r &&
        [::spectral_tk_source_guard::companionSnapshot $current_file] eq $persisted &&
        [::spectral_tk_source_guard::snapshot $current_file] eq $original} {reference replay no write exact source}
    ::passiveFixture::settle
    set noOp [request $session refNoOp save doc [s $doc] baseRevision [s $rev]]
    check {[v $noOp ok] && [v [f $noOp result] status] eq "already-saved" &&
        [::spectral_tk_source_guard::companionSnapshot $current_file] eq $persisted} {reference new-ID no-op}
    ::passiveFixture::settle
    # Local user chooses embed mode; existing same-ID replay cannot
    # rewrite, but a fresh Save can persist the same semantic revision.
    set do_embed_images 1
    check {[request $session saveRef save doc [s $doc] baseRevision [s $rev]] eq $r &&
        [::spectral_tk_source_guard::companionSnapshot $current_file] eq $persisted} {local embed setting never alters prior receipt or writes on replay}
    set r [request $session saveEmbedded save doc [s $doc] baseRevision [s $rev]]
    check {[v $r ok] && [v [f $r result] rich] eq "saved" && [v [f $r result] source] eq "already-current" &&
        [v [f $r result] savedRevision] eq $rev && !$modified && $::bridge::pumps==$beforePumps} {actual mixed embedded guarded Save receipt}
    set savedHlt [readHltText "$current_file.hlt"]
    set persisted [::spectral_tk_source_guard::companionSnapshot $current_file]
    check {[request $session saveEmbedded save doc [s $doc] baseRevision [s $rev]] eq $r &&
        [::spectral_tk_source_guard::companionSnapshot $current_file] eq $persisted &&
        [::spectral_tk_source_guard::snapshot $current_file] eq $original} {embedded replay no write exact source}
    ::passiveFixture::settle
    check {[::passiveFixture::shape] eq $mixed && [plain $savedHlt] eq $logical} {all actual atoms and source untouched}
    $session destroy;set session {}; $adapter destroy;set adapter {}; $hook destroy;set hook {}
    set ::bridge::refusePump 0
    foreach record [list $referencedHlt $savedHlt] {
        set ::passiveFixture::imageOptions {}
        ::bridge::reset {}
        # Real strict restore reconstructs modeled native image and every
        # attachment from reference or exact embedded payload.
        set ::fixture::randQueue {restoredNote restoredNoteBtn restoredF restoredFBtn restoredM restoredMBtn restoredI restoredNewNote restoredNewNoteBtn}
        hlt:restore .t.t $record loadingFromFile strictRestore
        check {[::passiveFixture::shape] eq $mixed && [.t.t get 1.0 end-1c] eq $logical} {actual strict restore preserves mixed rich order, payload and source}
    }
    puts "Tk passive media Save proof: $checks assertions passed (actual serializer/restore, guarded adapter, headless native model)."
} finally {
    foreach obj [list $session $adapter $hook] {if {$obj ne ""} {catch {$obj destroy}}}
    set ::bridge::refusePump 0
    cd $cwd
    foreach btn [dict keys $::fixture::buttons] {catch {destroy $btn}}
    file delete -force $dir
}
