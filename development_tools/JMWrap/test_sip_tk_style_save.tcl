# Independent headless native tag/cell model, actual protected lease,
# actual HLT serializer/strict restore and guarded companion Save.
if {![info exists ::spectral_sip_style_use_existing_bridge] || !$::spectral_sip_style_use_existing_bridge} {
    set ::spectral_sip_bridge_fixture_only 1
    source [file join [file dirname [info script]] test_sip_tk_persistence_bridge.tcl]
    unset ::spectral_sip_bridge_fixture_only
}
set mode [expr {[info exists ::env(SPECTRAL_TEST_HLT_COORDINATES)] ? $::env(SPECTRAL_TEST_HLT_COORDINATES) : "bmp"}]
if {$mode ni {bmp scalar utf16}} {error {unknown HLT coordinate fixture}}
if {$mode eq "utf16"} {
    rename ::model::build ::model::buildOriginal
    proc ::model::build {atoms ignored} {::model::buildOriginal $atoms utf16}
}
foreach name {spectralMarkSipSaved spectralMarkSipSaveUncertain} {loadActual $name}
namespace eval ::styleModel {variable tags {};variable cfg {};variable binds {};variable cells {}}
proc ::styleModel::reset {} {
    set ::styleModel::tags {};set ::styleModel::cfg {};set ::styleModel::binds {}
    set ::styleModel::cells [lrepeat [llength $::model::cells] {}]
}
proc ::styleModel::addTag {tag options ranges {events {}}} {
    if {$tag ni $::styleModel::tags} {lappend ::styleModel::tags $tag}
    dict set ::styleModel::cfg $tag $options
    dict set ::styleModel::binds $tag $events
    foreach {lo hi} $ranges {
        for {set i $lo} {$i<$hi} {incr i} {
            set old [lindex $::styleModel::cells $i]
            if {$tag ni $old} {lset ::styleModel::cells $i [concat $old [list $tag]]}
        }
    }
}
proc ::styleModel::ranges {tag} {
    set active 0;set out {};set i 0
    foreach ts $::styleModel::cells {
        set next [expr {$tag in $ts}]
        if {$next!=$active} {lappend out [lindex $::model::positions $i]}
        set active $next;incr i
    }
    if {$active} {lappend out [lindex $::model::positions end]}
    return $out
}
rename ::bridge::widget ::bridge::widgetBeforeStyle
proc ::bridge::widget {op args} {
    if {$op eq "tag"} {
        lassign $args sub tag
        switch -- $sub {
            names {return $::styleModel::tags}
            ranges {return [::styleModel::ranges $tag]}
            cget {
                set option [lindex $args 2]
                if {[dict exists $::styleModel::cfg $tag $option]} {return [dict get $::styleModel::cfg $tag $option]}
                return {}
            }
            configure {
                # A no-option tag specification is valid HLT. Model a
                # newly encountered tag with default (empty) options.
                if {[llength $args]==2} {
                    if {$tag ni $::styleModel::tags} {lappend ::styleModel::tags $tag;dict set ::styleModel::cfg $tag {}}
                    return [::bridge::rows [dict get $::styleModel::cfg $tag]]
                }
                if {$tag ni $::styleModel::tags} {lappend ::styleModel::tags $tag}
                dict set ::styleModel::cfg $tag [dict create {*}[lrange $args 2 end]]
                return
            }
            bind {
                if {[llength $args]==2} {
                    if {[dict exists $::styleModel::binds $tag]} {return [dict keys [dict get $::styleModel::binds $tag]]}
                    return {}
                }
                set event [lindex $args 2]
                if {[llength $args]==3} {return [dict get $::styleModel::binds $tag $event]}
                dict set ::styleModel::binds $tag $event [lindex $args 3]
                return
            }
            add {
                if {$tag ni $::styleModel::tags} {lappend ::styleModel::tags $tag;dict set ::styleModel::cfg $tag {}}
                set lo [::model::at [::bridge::index [lindex $args 2]]]
                set hi [::model::at [::bridge::index [lindex $args 3]]]
                for {set i $lo} {$i<$hi} {incr i} {
                    set ts [lindex $::styleModel::cells $i]
                    if {$tag ni $ts} {lset ::styleModel::cells $i [concat $ts [list $tag]]}
                }
                return
            }
            default {error {unknown style model tag op}}
        }
    }
    if {$op eq "dump" && [lindex $args 0] eq "-all"} {
        set lo [::model::at [::bridge::index [lindex $args end-1]]]
        set hi [::model::at [::bridge::index [lindex $args end]]]
        set out {};set old {};set run {};set begin {}
        for {set i $lo} {$i<$hi} {incr i} {
            set pos [lindex $::model::positions $i];set ts [lindex $::styleModel::cells $i]
            lassign [lindex $::model::cells $i] kind value
            if {($old ne $ts || $kind ne "text") && $run ne ""} {
                lappend out text $run $begin;set run {}
            }
            foreach t $::styleModel::tags {if {$t in $old && $t ni $ts} {lappend out tagoff $t $pos}}
            foreach t $::styleModel::tags {if {$t in $ts && $t ni $old} {lappend out tagon $t $pos}}
            if {$kind eq "text"} {
                if {$run eq ""} {set begin $pos}
                append run $value
            } else {lappend out $kind $value $pos}
            set old $ts
        }
        if {$run ne ""} {lappend out text $run $begin}
        # No final tagoff at exclusive end; actual HLT restore ends
        # open tags at EOF, clipping the native Text sentinel newline.
        return $out
    }
    if {$op in {insert fastinsert} || ($op in {window image} && [lindex $args 0] eq "create")} {
        set ix [::model::at [::bridge::index [lindex $args [expr {$op in {window image} ? 1 : 0}]]]]
        set old [llength $::model::cells]
        set r [::bridge::widgetBeforeStyle $op {*}$args]
        set extra [expr {[llength $::model::cells]-$old}]
        set ::styleModel::cells [linsert $::styleModel::cells $ix {*}[lrepeat $extra {}]]
        return $r
    }
    ::bridge::widgetBeforeStyle $op {*}$args
}
proc ::styleModel::capture {} {
    ::spectral_tk_protected::capture .t.t $::current_file proof-generation {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} {} ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren
}
proc ::styleModel::expectedBytes {hlt} {
    set raw "$hlt\n"
    if {$::tcl_platform(platform) eq "windows"} {set raw [string map [list "\n" "\r\n"] $raw]}
    encoding convertto utf-8 $raw
}
proc ::styleModel::reject {e hlt label} {
    check {[catch {::spectral_tk_sip_save::plan .t.t $::current_file $e $hlt}]} $label
}
proc ::styleModel::token {hlt kind {match {}}} {
    for {set i 0} {$i<[llength $hlt]} {incr i 2} {
        if {[lindex $hlt $i] ne $kind} continue
        if {$match eq "" || [lindex [lindex $hlt [expr {$i+1}]] 0] eq $match} {return $i}
    }
    error {expected style token missing}
}
foreach name {spectralMarkSipSaved spectralMarkSipSaveUncertain} {loadActual $name}
if {[info exists ::spectral_sip_style_fixture_only] && $::spectral_sip_style_fixture_only} {return}
set cwd [pwd];set checks 0
set dir [file normalize [file join [pwd] "hlt-style-proof-[pid]-[clock clicks]"]]
file mkdir $dir
set hooks {};set adapter {};set session {}
try {
    set current_file [file join $dir styled.js]
    if {$mode eq "bmp"} {set first alpha} else {set first "al🦉pha"}
    set logical "$first\nbeta;";set sourceBytes [encoding convertto utf-8 "$first\r\nbeta;"]
    writeBytes $current_file $sourceBytes
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;set spectral_subfolder .secure-notes
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    ::bridge::reset $logical;::styleModel::reset
    set note [file join $dir old.txt];writeBytes $note {existing note}
    set ::fixture::randQueue {note}
    insertGeneralFile .t 1.2 $note N
    set plainHlt [hlt:save .t savingToFile];writeBytes "$current_file.hlt" [::styleModel::expectedBytes $plainHlt]
    set b [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t [dict get $b source] [dict get $b companion]
    set original [::spectral_tk_source_guard::snapshot $current_file]
    set oldHlt [::spectral_tk_source_guard::companionSnapshot $current_file]
    set total [expr {[llength $::model::cells]-1}]
    set unitTotal [expr {[string length $logical]+1}]
    # Crosses both actual rich atom and line boundary; overlapping
    # foreground and background are disjoint properties. Last range
    # covers native sentinel; HLT clips it at visible EOF.
    ::styleModel::addTag code {-foreground blue} [list 0 5 7 [expr {$total+1}]]
    ::styleModel::addTag highlight {-background yellow} {1 8}
    ::styleModel::addTag other {-foreground green} {5 7}
    ::styleModel::addTag emphasis {-underline 1} {3 5 6 8}
    # Same-value overlapping foreground does not depend on priority;
    # native fixed internal hyperlink binding and nonempty target are
    # represented without an external metadata record.
    ::styleModel::addTag codeDuplicate {-foreground blue} {1 3}
    ::styleModel::addTag target_local {-underline 1} {9 10}
    ::styleModel::addTag hyperref_local {-underline 1} {0 1} [dict create <Control-ButtonRelease-1> {hlt:followAt %W %x %y; break}]
    set modified 1
    set e [::styleModel::capture]
    set hlt [hlt:save .t.t savingToFile]
    check {[::spectral_tk_sip_save::plan .t.t $current_file $e $hlt] eq [::styleModel::expectedBytes $hlt]} {actual serializer exact source/rich/style proof}
    set maxCost $::spectral_tk_sip_style::MAX_EVENT_BYTES
    set ::spectral_tk_sip_style::MAX_EVENT_BYTES 16
    try {::styleModel::reject $e $hlt {style priority event evidence exceeds bound}} finally {set ::spectral_tk_sip_style::MAX_EVENT_BYTES $maxCost}
    check {[catch {hlt:preflight [list T [format %c 0xd800]] 0}]} {strict preflight refuses isolated high surrogate}
    check {[catch {hlt:preflight [list T [format %c 0xdc00]] 0}]} {strict preflight refuses isolated low surrogate}
    set p [::styleModel::token $hlt P code]
    ::styleModel::reject $e [lreplace $hlt [expr {$p+1}] [expr {$p+1}] {code -foreground magenta}] {changed tag style refused}
    ::styleModel::reject $e [lreplace $hlt $p [expr {$p+1}]] {missing definition refused}
    set sIndex [::styleModel::token $hlt S highlight]
    ::styleModel::reject $e [lreplace $hlt $sIndex [expr {$sIndex+1}]] {dropped start refused}
    ::styleModel::reject $e [linsert $hlt $sIndex S highlight] {duplicate start refused}
    set closeIndex [::styleModel::token $hlt /S highlight]
    ::styleModel::reject $e [lreplace $hlt $closeIndex [expr {$closeIndex+1}]] {dropped close refused}
    set bgIndex [::styleModel::token $hlt BG]
    ::styleModel::reject $e [lreplace $hlt [expr {$bgIndex+1}] [expr {$bgIndex+1}] gray] {different background refused}
    ::styleModel::reject $e [linsert $hlt end BG white] {duplicate background refused}
    set dfIndex [::styleModel::token $hlt DF]
    ::styleModel::reject $e [lreplace $hlt [expr {$dfIndex+1}] [expr {$dfIndex+1}] OtherFont] {different default font refused}
    # Overlap priority ambiguity is refused even with a perfectly
    # matching serializer; disjoint conflicting foregrounds above pass.
    ::styleModel::addTag conflict {-foreground red} {1 3}
    set bad [::styleModel::capture]
    ::styleModel::reject $bad [hlt:save .t.t savingToFile] {nonrepresentable overlapping tag priority refused}
    set ::styleModel::tags [lsearch -all -inline -not -exact $::styleModel::tags conflict]
    dict unset ::styleModel::cfg conflict;dict unset ::styleModel::binds conflict
    set clean {};foreach ts $::styleModel::cells {lappend clean [lsearch -all -inline -not -exact $ts conflict]};set ::styleModel::cells $clean
    ::styleModel::addTag unsupported {-foo bar} {2 3}
    set bad [::styleModel::capture]
    ::styleModel::reject $bad [hlt:save .t.t savingToFile] {unsupported active style option refused}
    set ::styleModel::tags [lsearch -all -inline -not -exact $::styleModel::tags unsupported]
    dict unset ::styleModel::cfg unsupported;dict unset ::styleModel::binds unsupported
    set clean {};foreach ts $::styleModel::cells {lappend clean [lsearch -all -inline -not -exact $ts unsupported]};set ::styleModel::cells $clean
    # Missing/foreign binding would be lost/recreated differently by
    # legacy restore. Reject rather than treating links as plain styles.
    dict set ::styleModel::binds code <Button-1> {error MUST_NOT_RUN}
    set bad [::styleModel::capture]
    ::styleModel::reject $bad [hlt:save .t.t savingToFile] {unproved active tag binding refused}
    dict set ::styleModel::binds code {}
    dict set ::styleModel::binds hyperref_local <Control-ButtonRelease-1> {error MUST_NOT_RUN}
    set bad [::styleModel::capture]
    ::styleModel::reject $bad [hlt:save .t.t savingToFile] {noncanonical local hyperlink binding refused}
    dict set ::styleModel::binds hyperref_local <Control-ButtonRelease-1> {hlt:followAt %W %x %y; break}
    set keep $::styleModel::cells
    set clean {};foreach ts $::styleModel::cells {lappend clean [lsearch -all -inline -not -exact $ts target_local]};set ::styleModel::cells $clean
    set bad [::styleModel::capture]
    ::styleModel::reject $bad [hlt:save .t.t savingToFile] {active local link without persisted target refused}
    set ::styleModel::cells $keep
    check {[::spectral_tk_source_guard::snapshot $current_file] eq $original &&
        [::spectral_tk_source_guard::companionSnapshot $current_file] eq $oldHlt} {all proof refusals leave files unchanged}
    set e [::styleModel::capture]
    set expected [::spectral_tk_sip_style::expected $e $unitTotal]
    # Save actual styled rich-only draft through separately granted
    # actual adapter; keep source bytes and clean state.
    set generation [::spectral_tk_source_guard::bindingGeneration $current_file]
    set hooks [::spectral_tk_native::Notes new .t.t ::showFile ::general_filenames 1]
    set ready [list spectralSipNoteDirtyEligible .t.t $current_file $generation]
    set adapter [::spectral_tk_adapter::Adapter new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} get_current_filename [list $hooks place] [list $hooks owns] [list $hooks remove] [list spectralMarkSipNoteDirty .t.t $current_file $generation] .secure-notes ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::ctextChildren $ready [list spectralMarkSipSaveUncertain .t.t $current_file $generation]]
    set session [::spectral_sip_session::Session new [list $adapter getState] [list $adapter insert] [dict create positionKinds {editor-edge source index} savePrefix [list $adapter saveCurrent $ready [list spectralMarkSipSaved .t.t $current_file $generation]]]]
    set h [request $session hello hello]
    set doc [v [f $h result] doc];set rev [v [f $h result] revision]
    set ::bridge::refusePump 1;set beforePumps $::bridge::pumps
    set r [request $session styleSave save doc [s $doc] baseRevision [s $rev]]
    check {[v $r ok] && [v [f $r result] rich] eq "saved" && [v [f $r result] savedRevision] eq $rev &&
        !$modified && $::bridge::pumps==$beforePumps && [::spectral_tk_source_guard::snapshot $current_file] eq $original} {actual style-proved companion Save no source write or event pump}
    set final [::spectral_tk_source_guard::companionSnapshot $current_file]
    check {[request $session styleSave save doc [s $doc] baseRevision [s $rev]] eq $r && [::spectral_tk_source_guard::companionSnapshot $current_file] eq $final} {exact style Save replay no write}
    set saved [readHltText "$current_file.hlt"]
    $session destroy;set session {}; $adapter destroy;set adapter {}; $hooks destroy;set hooks {}
    set ::bridge::refusePump 0
    ::bridge::reset {};::styleModel::reset
    set ::fixture::randQueue {restored}
    hlt:restore .t.t $saved loadingFromFile strictRestore
    set b [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $b source] [dict get $b companion]
    set restored [::styleModel::capture]
    set actual [::spectral_tk_sip_style::expected $restored $unitTotal]
    dict for {tag rec} $expected {
        check {[dict exists $actual $tag] && [dict get [dict get $actual $tag] ranges] eq [dict get $rec ranges] &&
            [::spectral_tk_sip_style::equalDict [dict get [dict get $actual $tag] opts] [dict get $rec opts]]} "actual restored visible span/style $tag"
    }
    check {[.t.t get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $sourceBytes &&
        [::bridge::payloads] eq {{existing note}}} {strict restore preserves source and note}
    puts "Tk HLT visible-style Save proof ($mode): $checks assertions passed (actual serializer, strict restore, guarded Save, headless model)."
} finally {
    foreach obj [list $session $adapter $hooks] {if {$obj ne ""} {catch {$obj destroy}}}
    set ::bridge::refusePump 0
    cd $cwd
    foreach btn [dict keys $::fixture::buttons] {catch {destroy $btn}}
    file delete -force $dir
}
