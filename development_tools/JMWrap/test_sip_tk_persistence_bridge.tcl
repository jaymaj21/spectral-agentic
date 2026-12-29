# Cross-layer integration: actual protected SIP Session/Adapter/Notes hooks,
# actual application's saveAll + mark/paint and HLT save/restore from the
# shipped app. Independently modeled native Text cells and fixed Tk Button
# commands; actual local disposable source/HLT/sidecar bytes. No GUI grant.
set ::spectral_hlt_fixture_only 1
source [file join [file dirname [info script]] test_tk_hlt_note_persistence.tcl]
unset ::spectral_hlt_fixture_only
source [file join [file dirname [info script]] spectral_sip_tk_native_notes.tcl]
source [file join [file dirname [info script]] spectral_sip_tk_adapter.tcl]
source [file join [file dirname [info script]] test_sip_tk_widget_model.tcl]
foreach name {get_current_filename markTextModified markTextClean paintModifiedStatus updateModifiedStatus spectralSipNoteDirtyEligible spectralMarkSipNoteDirty saveAll saveFile} {loadActual $name}
namespace eval ::bridge {
    variable configured [dict create -background white -foreground black -font {Consolas 10}]
    variable colors {}
    variable pumps 0
    variable refusePump 0
    variable nativeModified 0
    variable editResets 0
    variable dialogs {}
    variable tagNames {}
}
# A minimal independent cell-level model including the synthetic sentinel
# and native rich-window units, not a canned serialization result.
proc ::bridge::index {at} {
    if {$at eq "end"} {return [lindex $::model::positions end]}
    if {$at in {end-1c "end - 1 char" "end - 1 chars"}} {return [lindex $::model::positions end-1]}
    if {$at eq "insert"} {return 1.0}
    set n [lsearch -exact $::model::cells [list window $at]]
    if {$n>=0} {return [lindex $::model::positions $n]}
    if {[regexp {\A([0-9]+\.[0-9]+) \+ ([0-9]+) char\Z} $at -> base count]} {
        set at "$base + $count chars"
    }
    ::model::widget index $at
}
proc ::bridge::rows {pairs} {
    set out {};dict for {k v} $pairs {lappend out [list $k x X {} $v]};return $out
}
proc ::bridge::windows {} {
    lmap c $::model::cells {if {[lindex $c 0] eq "window"} {lindex $c 1} else continue}
}
proc ::bridge::widget {op args} {
    variable configured;variable nativeModified;variable editResets;variable tagNames
    switch -- $op {
        index {return [index [lindex $args 0]]}
        get {return [::model::widget get [index [lindex $args 0]] [index [lindex $args 1]]]}
        compare {return [::model::widget compare [index [lindex $args 0]] [lindex $args 1] [index [lindex $args 2]]]}
        dump {
            set start [index [lindex $args end-1]];set end [index [lindex $args end]]
            set result [::model::widget dump -all $start $end]
            if {[lrange $args 0 end-2] eq {-window}} {
                set only {};foreach {k v at} $result {if {$k eq "window"} {lappend only $k $v $at}};return $only
            }
            return $result
        }
        cget {return [dict get $configured [lindex $args 0]]}
        configure {
            if {![llength $args]} {return [rows $configured]}
            foreach {k v} $args {dict set configured $k $v};return
        }
        edit {
            if {[lindex $args 0] eq "modified"} {
                if {[llength $args]==2} {set nativeModified [lindex $args 1]};return $nativeModified
            }
            if {$args eq {reset}} {incr editResets;return}
            error {Unsupported edit operation; native undo not modeled.}
        }
        mark {
            if {$args eq {names}} {return {}}
            error {unexpected mark operation}
        }
        tag {
            if {$args eq {names}} {return $tagNames}
            if {[lindex $args 0] in {ranges bind configure}} {return {}}
            if {[lindex $args 0] eq "add"} {return}
            error {unexpected tag operation}
        }
        image {
            if {$args eq {names}} {return {}}
            error {unexpected image operation}
        }
        window {
            lassign $args sub at field value
            switch -- $sub {
                names {return [windows]}
                create {
                    if {$field ne "-window" || $value in [windows] || ![winfo exists $value]} {error {invalid modeled placement}}
                    # Native Tk application stores one element unit.
                    ::model::insertWindow [index $at] $value
                    set nativeModified 1;return
                }
                cget - configure {
                    set cell [lindex $::model::cells [::model::at [index $at]]]
                    if {[lindex $cell 0] ne "window"} {error {not a window}}
                    if {$sub eq "cget" && $field eq "-window"} {return [lindex $cell 1]}
                    if {$sub eq "configure"} {return [rows [dict create -window [lindex $cell 1] -create {}]]}
                    error {unexpected window option}
                }
                default {error {unexpected window operation}}
            }
        }
        insert - fastinsert {
            lassign $args at text
            set p [::model::at [index $at]]
            ::model::build [linsert $::model::cells $p [list text $text]] scalar
            set nativeModified 1
            return
        }
        delete {
            lassign $args a b;set i [::model::at [index $a]];set j [::model::at [index $b]]
            # Only exact window rollback is authorized by this model.
            if {$j!=$i+1 || [lindex $::model::cells $i 0] ne "window"} {error {Unexpected non-owned deletion}}
            ::model::removeWindow [lindex $::model::cells $i 1]
            return
        }
        default {error "unsupported bridge widget operation $op"}
    }
}
interp alias {} .t.t {} ::bridge::widget
interp alias {} .t {} ::bridge::widget
proc ::fixture::buttonCommand {name op args} {
    set data [dict get $::fixture::buttons $name]
    switch -- $op {
        cget {
            set k [lindex $args 0]
            if {[dict exists $data $k]} {return [dict get $data $k]}
            if {$k eq "-image"} {return {}}
            error {unsupported cget}
        }
        configure {return [::bridge::rows $data]}
        invoke {return [{*}[dict get $data -command]]}
    }
    error {unexpected button operation}
}
proc winfo {op name} {
    switch -- $op {
        exists {return [expr {$name in {.t .t.t .t.l} || [dict exists $::fixture::buttons $name]}]}
        class {
            if {$name eq ".t.t"} {return Text}
            if {$name eq ".t"} {return Frame}
            if {$name eq ".t.l"} {return Canvas}
            if {[dict exists $::fixture::buttons $name]} {return Button}
            error {unknown window}
        }
        parent {if {$name eq ".t.t"} {return .t};error {unsupported parent}}
        children {
            if {$name eq ".t.t"} {return [lmap k [dict keys $::fixture::buttons] {if {[string match {.t.t.*} $k]} {set k} else continue}]}
            if {$name eq ".t"} {return [concat {.t.t .t.l} [lmap k [dict keys $::fixture::buttons] {if {[string match {.t.*} $k] && ![string match {.t.t.*} $k]} {set k} else continue}]]}
            error {unsupported children}
        }
        default {error {unexpected winfo}}
    }
}
proc bind {btn args} {
    if {![llength $args]} {
        return [expr {[dict exists $::fixture::bindings $btn] ? [dict keys [dict get $::fixture::bindings $btn]] : {}}]
    }
    if {[llength $args]==1} {return [dict get $::fixture::bindings $btn [lindex $args 0]]}
    dict set ::fixture::bindings $btn [lindex $args 0] [lindex $args 1]
}
proc bindtags {btn} {list $btn Button . all}
proc update {args} {
    incr ::bridge::pumps
    if {$::bridge::refusePump} {error {Event pumping forbidden during candidate transaction.}}
}
proc ::bridge::paint {name op option color} {
    if {$op ne "configure" || $option ne "-background"} {error {unexpected paint}}
    dict set ::bridge::colors $name $color
}
interp alias {} .bottomFrame.toppos {} ::bridge::paint toppos
interp alias {} .bottomFrame.position {} ::bridge::paint position
proc tk_messageBox {args} {lappend ::bridge::dialogs $args;return ok}
proc s x {list string $x}
proc o args {list object $args}
proc v {tree key} {::spectral_sip_session::val $tree $key}
proc f {tree key} {::spectral_sip::field $tree $key}
proc request {session id op args} {
    set c [$session credentials]
    set q [o v [list integer 1] id [s $id] op [s $op] token [s [dict get $c token]] {*}$args]
    set r [::spectral_sip::readJson [$session handle [encoding convertto utf-8 [::spectral_sip::canonical $q]]]]
    check {[::spectral_sip::isResponse $r]} {strict actual typed response}
    check {[string first [dict get $c token] [::spectral_sip::canonical $r]]<0 && [string first $::dir [::spectral_sip::canonical $r]]<0} {no credential or local file paths in response}
    return $r
}
# Match the actual loadFromHltFile text-channel encoding/translation.
proc readHltText {path} {
    set fd [open $path r];fconfigure $fd -encoding utf-8
    try {return [read $fd]} finally {close $fd}
}
proc noteItem {index id text} {
    o target [o kind [s index] index [s $index] space [s source] affinity [s after-rich]] payload [o kind [s note] id [s $id] text [s $text]]
}
proc ::bridge::reset {logical} {
    foreach btn [dict keys $::fixture::buttons] {destroy $btn}
    foreach name {general_filenames image_filenames sound_filenames comment_checksums comment_tags external_hyperrefs global_verifier_tags global_verifier_names global_generator_tags global_generator_names global_all_verifiers global_all_generators} {
        upvar #0 $name v;array unset v;array set v {}
    }
    set ::fixture::bindings {};set ::fixture::windows {};set ::fixture::status {}
    set ::bridge::nativeModified 0;set ::bridge::tagNames {}
    ::model::build [list [list text "${logical}\n"]] scalar
}
proc ::bridge::payloads {} {
    set out {}
    foreach cell $::model::cells {
        lassign $cell kind name
        if {$kind eq "window"} {
            lappend out [read_file_contents $::general_filenames($name)]
        }
    }
    return $out
}
proc ::bridge::shape {} {
    set out {}
    foreach cell $::model::cells {lassign $cell k v;lappend out [expr {$k eq "window" ? [list note [read_file_contents $::general_filenames($v)]] : $cell}]}
    return $out
}
if {[info exists ::spectral_sip_bridge_fixture_only] && $::spectral_sip_bridge_fixture_only} {return}
set checks 0
set cwd [pwd]
set dir [file normalize [file join [pwd] "sip-persistence-bridge-[pid]-[clock clicks]"]]
file mkdir $dir
set hooks {};set adapter {};set session {}
try {
    set current_file [file join $dir {literal source.js}]
    set sourceBytes "alpha\r\nbeta;";set logical "alpha\nbeta;"
    writeBytes $current_file $sourceBytes
    set originalNote [file join $dir {pre-existing $note.txt}]
    writeBytes $originalNote {pre-existing literal note}
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;spectral_tk_source_guard::clear
    set spectral_subfolder .spectral
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    ::bridge::reset $logical
    set ::fixture::randQueue {existing}
    set old [insertGeneralFile .t 1.2 $originalNote N]
    # Write initial trusted ordinary HLT once and bind the exact pair.
    set initial [hlt:save .t savingToFile]
    writeBytes "$current_file.hlt" [encoding convertto utf-8 "$initial\n"]
    set opening [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t [dict get $opening source] [dict get $opening companion]
    set gen [::spectral_tk_source_guard::bindingGeneration $current_file]
    set oldHlt [read_file_contents "$current_file.hlt"]
    set mtime [file mtime $current_file]
    set hooks [::spectral_tk_native::Notes new .t.t showFile ::general_filenames]
    set dirty [list spectralMarkSipNoteDirty .t.t $current_file $gen]
    set adapter [::spectral_tk_adapter::Adapter new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} get_current_filename [list $hooks place] [list $hooks owns] [list $hooks remove] $dirty .spectral]
    set session [::spectral_sip_session::Session new [list $adapter getState] [list $adapter insert] {positionKinds {editor-edge source index}}]
    set h [request $session ready hello];check {[v $h ok]} {actual candidate session bound}
    set doc [v [f $h result] doc];set rev [v [f $h result] revision]
    set literalA "literal \[set ::executed 1\] \$name 🦉\r\n  "
    set literalB "second note; literal braces {} and quotes \""
    set ::executed 0;set ::bridge::refusePump 1
    # Real old markTextModified pumps: the new local hook must not.
    set beforePumps $::bridge::pumps
    set r [request $session insert insert doc [s $doc] baseRevision [s $rev] items [list array [list [noteItem 1.2 first $literalA] [noteItem 2.3 second $literalB]]]]
    check {[v $r ok] && ![v [f $r result] sourceChanged] && [v [f $r result] sourceBytesAdded]==0} "candidate typed insert exact receipt: [::spectral_sip::canonical $r]"
    check {$::bridge::pumps==$beforePumps && $modified && [dict get $::bridge::colors toppos] eq "orange"} {actual local dirty status with NO event pumping}
    check {!$::executed && [.t get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $sourceBytes && [read_file_contents "$current_file.hlt"] eq $oldHlt} {literal notes leave source and HLT byte-identical before local Save}
    set newRev [v [f $r result] revision]
    set payloadA [encoding convertto utf-8 $literalA];set payloadB [encoding convertto utf-8 $literalB]
    check {[::bridge::payloads] eq [list {pre-existing literal note} $payloadA $payloadB]} {actual native hook inserted ordered note sidecars}
    set beforeShape [::bridge::shape]
    set notePaths [lmap n [::bridge::windows] {set ::general_filenames($n)}]
    check {[llength [glob -directory [file join $dir .spectral] -nocomplain sip-*.txt]]==2} {unique actual sidecars created}
    source [file join [file dirname [info script]] spectral_sip_tk_save_plan.tcl]
    # Real protected lease and actual serializer, not synthetic HLT.
    set evidence [::spectral_tk_protected::capture .t.t $current_file proof-generation {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} {} ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren]
    set candidate [hlt:save .t.t savingToFile]
    set planned [::spectral_tk_sip_save::plan .t.t $current_file $evidence $candidate]
    set expectedRaw "$candidate\n"
    if {$::tcl_platform(platform) eq "windows"} {set expectedRaw [string map [list "\n" "\r\n"] $expectedRaw]}
    check {$planned eq [encoding convertto utf-8 $expectedRaw]} {actual reference HLT bytes}
    set do_embed_images 1
    set embedded [hlt:save .t.t savingToFile]
    set expectedRaw "$embedded\n"
    if {$::tcl_platform(platform) eq "windows"} {set expectedRaw [string map [list "\n" "\r\n"] $expectedRaw]}
    check {[::spectral_tk_sip_save::plan .t.t $current_file $evidence $embedded] eq [encoding convertto utf-8 $expectedRaw]} {actual embedded literal HLT bytes}
    set do_embed_images 0
    set nPositions {};set textPositions {};set encPos {}
    for {set ix 0} {$ix<[llength $candidate]} {incr ix 2} {
        if {[lindex $candidate $ix] eq "N"} {lappend nPositions $ix}
        if {[lindex $candidate $ix] eq "T"} {lappend textPositions $ix}
    }
    set first [lindex $nPositions 0];set second [lindex $nPositions 1];set txt [lindex $textPositions 0]
    set missing [lreplace $candidate $first [expr {$first+1}]]
    set badRef [lreplace $candidate [expr {$first+1}] [expr {$first+1}] [lindex $candidate [expr {$second+1}]]]
    set badText [lreplace $candidate [expr {$txt+1}] [expr {$txt+1}] altered]
    set moved [linsert [lreplace $candidate $first [expr {$first+1}]] end N [lindex $candidate [expr {$first+1}]]]
    set badExt [linsert $candidate end EXT {unverified target}]
    foreach bad [list $missing $badRef $badText $moved $badExt] {
        check {[catch {::spectral_tk_sip_save::plan .t.t $current_file $evidence $bad}]} {modified candidate refused}
    }
    set badEmbedded $embedded
    for {set ix 0} {$ix<[llength $embedded]} {incr ix 2} {
        if {[lindex $embedded $ix] eq "EN"} {set badEmbedded [lreplace $embedded [expr {$ix+1}] [expr {$ix+1}] eA==];break}
    }
    check {[catch {::spectral_tk_sip_save::plan .t.t $current_file $evidence $badEmbedded}]} {wrong embedded payload refused}
    check {[read_file_contents $current_file] eq $sourceBytes && [read_file_contents "$current_file.hlt"] eq $oldHlt && $::bridge::pumps==$beforePumps && $modified} {planning no writes or event pump}

    # Remote Save remains forbidden; only local actual app Save.
    set noSave [request $session denied save doc [s $doc] baseRevision [s $newRev]]
    check {![v $noSave ok] && [v [f $noSave error] code] eq "FORBIDDEN"} {no remote Save grant}
    # Explicit non-pumping hook guards other generation, wrong widget or
    # busy/programmatic state. No effect on existing proven dirty draft.
    check {![spectralMarkSipNoteDirty .t.t $current_file [expr {$gen+1}]] && ![spectralMarkSipNoteDirty .t $current_file $gen]} {wrong generation/widget denied}
    set saving 1
    check {![spectralMarkSipNoteDirty .t.t $current_file $gen]} {dirty hook refuses while saving}
    set saving 0;set suppress_modified_events 1
    check {![spectralMarkSipNoteDirty .t.t $current_file $gen]} {dirty hook refuses programmatic change}
    set suppress_modified_events 0;set suppress_clean_modified_events 1
    check {![spectralMarkSipNoteDirty .t.t $current_file $gen]} {dirty hook refuses pending clean transition}
    set suppress_clean_modified_events 0
    check {![spectralMarkSipNoteDirty .t.t [file join $dir wrong.js] $gen]} {dirty hook refuses another document}
    check {$::bridge::pumps==$beforePumps} {no pump in any dirty hook outcome}
    set ::bridge::refusePump 0
    check {[saveFile .t] && !$modified} {real application local Save commits candidate notes}
    check {[read_file_contents $current_file] eq $sourceBytes && [file mtime $current_file]==$mtime} {real source byte and mtime identical}
    set saved [readHltText "$current_file.hlt"]
    set refs {};foreach {k value} $saved {if {$k eq "N"} {lappend refs $value}}
    check {[plain $saved] eq $logical && [llength $refs]==3 && [lindex $refs 0] eq [file tail $originalNote]} {actual HLT reference serialization preserves source and ordinary label}
    foreach ref [lrange $refs 1 end] path [lrange $notePaths 1 end] {
        check {$ref eq [file join .spectral [file tail $path]] && [file pathtype $ref] eq "relative"} {actual locally generated sidecar portable relative HLT reference}
    }
    set savedHello [request $session aftersave hello]
    check {[v $savedHello ok] && [v [f $savedHello result] revision] ne $newRev} {same-name local Save keeps binding and advances observed evidence revision}
    set stale [request $session stale-after-save insert doc [s $doc] baseRevision [s $newRev] items [list array [list [noteItem 1.0 stale {no write}]]]]
    check {![v $stale ok] && [v [f $stale error] code] eq "STALE_REVISION" && [::bridge::shape] eq $beforeShape} {old pre-Save revision refused without mutation}
    # A fresh local document generation invalidates old grant even when
    # matching bytes. Restore through actual strict HLT and normal hook.
    ::bridge::reset {}
    set ::fixture::randQueue {restored-old restored-first restored-second}
    hlt:restore .t $saved loadingFromFile strictRestore
    check {[::bridge::shape] eq $beforeShape && [.t get 1.0 end-1c] eq $logical} {reference HLT reopen exact source, literal payloads and rich order}
    check {[::bridge::payloads] eq [list {pre-existing literal note} $payloadA $payloadB]} {all three source-neutral notes exact after reopen}
    set reopened [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t [dict get $reopened source] [dict get $reopened companion]
    set revoked [request $session afterreopen hello]
    check {![v $revoked ok]} {old grant revoked after actual same-path reopen}
    # Embedded HLT mode of same actual local serializer/restore; note
    # bytes remain literal including CRLF/Unicode/trailing spaces.
    set do_embed_images 1
    set embedded [hlt:save .t savingToFile]
    set notes {};foreach {k value} $embedded {if {$k eq "EN"} {lappend notes [::base64::decode $value]}}
    check {$notes eq [list {pre-existing literal note} $payloadA $payloadB] && [plain $embedded] eq $logical} {embedded HLT exact actual candidate note payloads}
    ::bridge::reset {}
    set ::fixture::randQueue {new-embed-1 new-btn-1 new-embed-2 new-btn-2 new-embed-3 new-btn-3}
    hlt:restore .t $embedded loadingFromFile strictRestore
    check {[::bridge::shape] eq $beforeShape && [.t get 1.0 end-1c] eq $logical} {actual embedded restore preserves placement and source}
    foreach path $notePaths bytes [list {pre-existing literal note} $payloadA $payloadB] {
        check {[read_file_contents $path] eq $bytes} {original sidecars unaffected by reopen}
    }
    check {[read_file_contents $current_file] eq $sourceBytes && [file mtime $current_file]==$mtime && !$::executed} {no compiler source, sidecar loss or note evaluation}
    # Save refusal after an external HLT edit with candidate draft. Actual
    # local save must leave external bytes and current note cells intact.
    set beforeShape [::bridge::shape]
    set modified 1
    writeBytes "$current_file.hlt" {external replacement}
    check {![saveFile .t] && $modified && [::bridge::shape] eq $beforeShape} {local stale HLT save refuses and keeps dirty annotated draft}
    check {[read_file_contents "$current_file.hlt"] eq {external replacement} && [read_file_contents $current_file] eq $sourceBytes} {external HLT and source preserved}
    # A separate exact named pair, actual fixed native hook and local
    # undo before any Save. Verify the removed note cannot be serialized
    # into HLT while its committed sidecar remains recoverable.
    foreach obj [list $session $adapter $hooks] {$obj destroy}
    set session {};set adapter {};set hooks {}
    set current_file [file join $dir {undo source.js}]
    writeBytes $current_file $sourceBytes
    set suppress_clean_modified_events 0
    set do_embed_images 0;::bridge::reset $logical
    set ::fixture::randQueue {undo-existing}
    insertGeneralFile .t 1.2 $originalNote N
    set previousShape [::bridge::shape]
    set hltBefore [hlt:save .t savingToFile]
    writeBytes "$current_file.hlt" [encoding convertto utf-8 "$hltBefore\n"]
    set opening [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t [dict get $opening source] [dict get $opening companion]
    set gen [::spectral_tk_source_guard::bindingGeneration $current_file]
    set hooks [::spectral_tk_native::Notes new .t.t showFile ::general_filenames]
    set adapter [::spectral_tk_adapter::Adapter new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} get_current_filename [list $hooks place] [list $hooks owns] [list $hooks remove] [list spectralMarkSipNoteDirty .t.t $current_file $gen] .undo-notes]
    set session [::spectral_sip_session::Session new [list $adapter getState] [list $adapter insert] {positionKinds {editor-edge source index}}]
    set h [request $session undoHello hello];set doc [v [f $h result] doc];set rev [v [f $h result] revision]
    set ::bridge::refusePump 1;set beforePumps $::bridge::pumps
    set r [request $session undoInsert insert doc [s $doc] baseRevision [s $rev] items [list array [list [noteItem 1.2 undo-first $literalA] [noteItem 2.3 undo-second $literalB]]]]
    check {[v $r ok] && [llength [::bridge::windows]]==3} {local undo bridge actual batch inserted}
    set undoSidecars [lsort [glob -nocomplain -directory [file join $dir .undo-notes] sip-*]]
    set undoBytes [lmap path $undoSidecars {read_file_contents $path}]
    set outcome [$adapter undoLastNotes]
    check {[dict get $outcome status] eq "undone" && [dict get $outcome undone]==2 && [dict get $outcome retainedSidecars]==2} {actual native hook undo removes only the new batch}
    check {[::bridge::shape] eq $previousShape && [.t get 1.0 end-1c] eq $logical && $modified && $::bridge::pumps==$beforePumps} {local undo restores old state/source, marks dirty without pumping}
    check {$undoBytes eq [lmap path $undoSidecars {read_file_contents $path}] && [read_file_contents $current_file] eq $sourceBytes} {committed sidecar payloads retained; source still exact}
    set ::bridge::refusePump 0
    check {[saveFile .t] && !$modified && [read_file_contents $current_file] eq $sourceBytes} {ordinary actual local Save after undo remains source neutral}
    set persisted [readHltText "$current_file.hlt"]
    set expectedHlt "$hltBefore\n"
    if {$::tcl_platform(platform) eq "windows"} {set expectedHlt [string map [list "\n" "\r\n"] $expectedHlt]}
    check {[read_file_contents "$current_file.hlt"] eq [encoding convertto utf-8 $expectedHlt] && [plain $persisted] eq $logical} {actual HLT after verified local undo has no deleted note references}
    check {$undoBytes eq [lmap path $undoSidecars {read_file_contents $path}]} {undo recovery sidecars remain after local Save}
    puts "Tk SIP actual HLT candidate save-plan and existing persistence bridge: $checks assertions (actual candidate, fixed no-pump dirty hook, actual local save and reference/embedded restore with headless native cell model)."
} finally {
    foreach obj [list $session $adapter $hooks] {if {$obj ne ""} {catch {$obj destroy}}}
    cd $cwd
    foreach btn [dict keys $::fixture::buttons] {catch {destroy $btn}}
    file delete -force $dir
}
