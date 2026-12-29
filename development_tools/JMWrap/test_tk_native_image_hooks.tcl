# Actual local native full/thumbnail photo hooks; independent Text,
# photo and namespace model. No physical Tk or listener.
set ::spectral_sip_passive_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_passive_save.tcl]
unset ::spectral_sip_passive_fixture_only
set ::spectral_sip_style_use_existing_bridge 1
set ::spectral_sip_style_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_style_save.tcl]
unset ::spectral_sip_style_fixture_only ::spectral_sip_style_use_existing_bridge
source [file join [file dirname [info script]] spectral_tk_native_image_hooks.tcl]
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
namespace eval ::nativeImageFixture {variable externalUse {};variable badThumb 0;variable injectTagFailure 0}
proc ::nativeImageFixture::thumbPng {rgba} {
    set hdr [binary format IIccccc 1 1 8 6 0 0 0]
    return "[binary decode hex 89504e470d0a1a0a][::fixtureV2Chunk IHDR $hdr][::fixtureV2Chunk IDAT [zlib compress "[binary decode hex 00]$rgba"]][::fixtureV2Chunk IEND {}]"
}
rename ::fixture::photo ::fixture::photoBeforeNativeImage
proc ::fixture::photo {name sub args} {
    if {$sub eq "copy" && [lrange $args 1 end] eq {-subsample 3 3}} {
        # Independent exact thumbnail of the known 2x2 test PNG.
        set pixel [expr {$::nativeImageFixture::badThumb ? "112233fe" : "112233ff"}]
        dict set ::fixture::photos $name [::nativeImageFixture::thumbPng [binary decode hex $pixel]]
        return
    }
    ::fixture::photoBeforeNativeImage $name $sub {*}$args
}
rename image ::fixture::imageBeforeNativeImage
proc image {sub args} {
    if {$sub eq "names"} {return [dict keys $::fixture::photos]}
    if {$sub eq "inuse"} {
        set n [lindex $args 0]
        return [expr {$n in $::nativeImageFixture::externalUse || [list image $n] in $::model::cells}]
    }
    if {$sub eq "create" && [lindex $args 0] eq "photo" && [string match spectral_sip_* [lindex $args 1]]} {
        set n [lindex $args 1]
        if {[dict exists $::fixture::photos $n]} {error {photo name collision}}
        set opts [dict create {*}[lrange $args 2 end]]
        set bytes {}
        if {[dict exists $opts -data]} {set bytes [dict get $opts -data]}
        dict set ::fixture::photos $n $bytes;interp alias {} $n {} ::fixture::photo $n
        return $n
    }
    ::fixture::imageBeforeNativeImage $sub {*}$args
}
rename ::bridge::index ::bridge::indexBeforeNativeImage
proc ::bridge::index {at} {
    set n [lsearch -exact $::model::cells [list image $at]]
    if {$n>=0} {return [lindex $::model::positions $n]}
    ::bridge::indexBeforeNativeImage $at
}
rename ::bridge::widget ::bridge::widgetBeforeNativeImage
proc ::bridge::widget {op args} {
    if {$op eq "image" && [lindex $args 0] eq "create"} {
        if {[llength $args]!=6 || [lindex $args 4] ne "-name" || [lindex $args 3] ne [lindex $args 5]} {error {modeled native explicit name required}}
    }
    if {$op eq "dump" && [lrange $args 0 end-2] eq {-image}} {
        set out {}
        foreach {k value at} [::bridge::widgetBeforeNativeImage $op {*}$args] {
            if {$k eq "image"} {lappend out $k $value $at}
        }
        return $out
    }
    if {$op eq "tag"} {
        lassign $args sub name
        if {$sub eq "names" && [llength $args]==2} {return [lindex $::styleModel::cells [::model::at [::bridge::index $name]]]}
        if {$sub eq "add" && $::nativeImageFixture::injectTagFailure} {error {modeled tag add failure}}
        if {$sub eq "delete"} {
            set idx [lsearch -exact $::styleModel::tags $name]
            if {$idx<0} {error {unknown modeled tag}}
            set ::styleModel::tags [lreplace $::styleModel::tags $idx $idx]
            dict unset ::styleModel::cfg $name;dict unset ::styleModel::binds $name
            set ::styleModel::cells [lmap t $::styleModel::cells {lsearch -all -inline -not -exact $t $name}]
            return
        }
    }
    if {$op eq "delete"} {
        set at [::model::at [::bridge::index [lindex $args 0]]]
        set stop [::model::at [::bridge::index [lindex $args 1]]]
        if {$stop==$at+1 && [lindex $::model::cells $at 0] eq "image"} {
            ::model::build [lreplace $::model::cells $at $at] $::model::mode
            set ::styleModel::cells [lreplace $::styleModel::cells $at $at]
            return
        }
    }
    ::bridge::widgetBeforeNativeImage $op {*}$args
}
proc ::nativeImageFixture::record {folder nonce ordinal anchor bytes id} {
    set payload [o kind [s media] presentation [s image] alt [s literal] asset [o kind [s inline] mime [s image/png] base64 [s [binary encode base64 -maxlen 0 $bytes]] sha256 [s [::spectral_sip_digest::hashBytes $bytes]]]]
    set prepared [::spectral_tk_png_preflight::prepare $payload $id]
    dict set prepared pixelSha256 [dict get [::spectral_tk_png_pixels::prepare [dict get $prepared bytes]] pixelSha256]
    set path [::spectral_tk_image_ownership::assetPath $folder $nonce $ordinal]
    writeBytes $path [dict get $prepared bytes]
    ::spectral_tk_image_ownership::descriptor $folder $nonce $ordinal $anchor $prepared v2
}
if {[info exists ::spectral_tk_native_image_hooks_fixture_only] && $::spectral_tk_native_image_hooks_fixture_only} {return}
set checks 0
set dir [file normalize [file join [pwd] "native-image-hooks-[pid]-[clock clicks]"]];file mkdir $dir
set hooks {};set lease {}
try {
    lassign [::fixtureV2Variants] a b changed
    set current_file [file join $dir source.js]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}bc\n";set sourceBytes [encoding convertto utf-8 "a${owl}bc\r\n"];writeBytes $current_file $sourceBytes
    set anchor [string length "a$owl"]
    set folder [file join $dir .spectral];file mkdir $folder
    ::bridge::reset $logical;::styleModel::reset;array unset ::image_shrunk;array set ::image_shrunk {}
    set binding [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $binding source] [dict get $binding companion]
    proc ::nativeImageFixture::currentPath {} {return $::current_file}
    set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::nativeImageFixture::currentPath]
    set base [$lease inspect {}];set overview [::spectral_tk_image_overview::capture ::image_shrunk]
    set hooks [::spectral_tk_native_image::Images new .t.t ::image_filenames ::image_shrunk]
    set at [::model::expected $anchor after-rich]
    set nonce [string repeat a 32];set rec [::nativeImageFixture::record $folder $nonce 1 $anchor $a chart]
    check {[$hooks place $rec $at] && [$hooks owns $rec]} {actual local native place and owned proof}
    check {[::spectral_tk_image_ownership::proveLive $lease $base [list $rec]] eq $base &&
        [::spectral_tk_image_overview::proveLive ::image_shrunk $overview [list $rec]] eq $overview} {full protected plus overview proof exact}
    check {[$hooks remove $rec] && [$lease inspect {}] eq $base && [::spectral_tk_image_overview::capture ::image_shrunk] eq $overview} {actual exact owned rollback restores baseline}
    check {[file exists [dict get $rec file path]] && [read_file_contents $current_file] eq $sourceBytes} {hook never writes stage or source}
    # Existing global collision cannot be overwritten.
    set rec2 [::nativeImageFixture::record $folder [string repeat b 32] 1 $anchor $a other]
    set name [dict get $rec2 name]
    image create photo $name -data $a -format png
    check {[catch {$hooks place $rec2 $at}] && [$name data -format png] eq $a} {existing global name refused before mutation}
    image delete $name
    # Thumbnail mismatch before materialized cell: unknown partial
    # photos remain recoverable rather than guessed deletion.
    set rec3 [::nativeImageFixture::record $folder [string repeat c 32] 1 $anchor $a bad-thumb]
    set ::nativeImageFixture::badThumb 1
    check {[catch {$hooks place $rec3 $at}] && [dict get $rec3 name] ni [.t.t image names] && [read_file_contents $current_file] eq $sourceBytes} {bad thumbnail cannot place native cell}
    check {[file exists [dict get $rec3 file path]] && ![$hooks owns $rec3]} {bad thumbnail remains recoverable, not falsely owned}
    set ::nativeImageFixture::badThumb 0
    # Separate locally generated record: thumbnail unexpectedly in use
    # during exact remove triggers uncertainty, preserving full/thumbnail
    # names and map entries (no global image deletion).
    set rec4 [::nativeImageFixture::record $folder [string repeat d 32] 1 $anchor $a in-use]
    check {[$hooks place $rec4 $at]} {second independent local placement}
    set thumb [::spectral_tk_image_overview::thumbnailName [dict get $rec4 nonce] 1]
    set ::nativeImageFixture::externalUse [list $thumb]
    check {[catch {$hooks remove $rec4}] && $thumb in [image names] && [dict get $rec4 name] in [image names] && [file exists [dict get $rec4 file path]]} {external in-use photo not deleted, stage preserved}
    check {[.t.t get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $sourceBytes} {source exact after uncertain removal}
    puts "Tk local native image hooks: $checks assertions (actual commands on independent headless model, no grant)."
} finally {
    if {$hooks ne ""} {$hooks destroy}
    if {$lease ne ""} {$lease destroy}
    file delete -force $dir
}
