# Actual HLT serializer, strict restore and guarded Save with versioned
# decoded sample identity and independent photo/cell/tag model.
set ::spectral_sip_passive_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_passive_save.tcl]
unset ::spectral_sip_passive_fixture_only
set ::spectral_sip_style_use_existing_bridge 1
set ::spectral_sip_style_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_style_save.tcl]
unset ::spectral_sip_style_fixture_only ::spectral_sip_style_use_existing_bridge
source [file join [file dirname [info script]] spectral_tk_image_alt_versioned.tcl]
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
set spectral_module_dir [file dirname [file normalize [info script]]]
set cwd [pwd];set checks 0
set dir [file normalize [file join [pwd] "image-v2-persistence-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    lassign [::fixtureV2Variants] a b changed
    set pixelSha [dict get [::spectral_tk_png_pixels::prepare $a] pixelSha256]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}b\nbeta;";set sourceBytes [encoding convertto utf-8 "a${owl}b\r\nbeta;"]
    set current_file [file join $dir source.js];writeBytes $current_file $sourceBytes
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;set spectral_subfolder .spectral
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    set alt "literal $owl description";set tag [::spectral_tk_image_alt_versioned::encodeV2 chart $alt $pixelSha]
    set path [file join $dir chart.png];writeBytes $path $a
    ::bridge::reset $logical;::styleModel::reset
    # Independent fixture simulates a native re-encoder that preserves
    # exact samples but uses different valid PNG filter bytes.
    set photo [image create photo -data $b]
    set at [::model::expected [string length "a$owl"] after-rich]
    .t image create $at -image $photo;set image_filenames($photo) $path
    set pos [lsearch -exact $::model::cells [list image $photo]]
    ::styleModel::addTag $tag {} [list $pos [expr {$pos+1}]]
    set initial [hlt:save .t.t savingToFile];writeBytes "$current_file.hlt" [::styleModel::expectedBytes $initial]
    set bnd [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $bnd source] [dict get $bnd companion]
    set evidence [::styleModel::capture]
    check {[::spectral_tk_sip_save::plan .t.t $current_file $evidence $initial] eq [::styleModel::expectedBytes $initial]} {actual guarded v2 reference permits valid re-encoding}
    set ::fixture::photos [dict replace $::fixture::photos $photo $changed]
    check {[catch {::spectral_tk_sip_save::plan .t.t $current_file [::styleModel::capture] $initial}]} {actual guarded save refuses changed native samples}
    dict set ::fixture::photos $photo $b
    set do_embed_images 1
    set embedded [hlt:save .t.t savingToFile]
    check {[::spectral_tk_sip_save::plan .t.t $current_file [::styleModel::capture] $embedded] eq [::styleModel::expectedBytes $embedded]} {actual guarded v2 embedded accepts exact verified photo stream}
    foreach hlt [list $initial $embedded] {
        ::bridge::reset {};::styleModel::reset
        set ::fixture::randQueue {restored-v2 restored-v2-second}
        hlt:restore .t.t $hlt loadingFromFile strictRestore
        set bnd [::spectral_tk_source_guard::openSnapshot $current_file]
        ::spectral_tk_source_guard::bindOpened .t.t [dict get $bnd source] [dict get $bnd companion]
        check {[.t.t get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $sourceBytes} {actual strict restoration exact source}
        set e [::styleModel::capture]
        set proof {}
        foreach atom [lindex $e 7] {
            lassign $atom off kind name attachment rendered
            if {$kind eq "image"} {
                set p [::spectral_tk_png_pixels::prepare [lindex $rendered 1 3]]
                dict set proof $name [dict create rgba256 [dict get $p pixelSha256]]
                if {$hlt eq $embedded} {check {[dict get $attachment bytes] eq $b} {strict embedded restore preserves exact original PNG bytes}}
            }
        }
        set verified [::spectral_tk_image_alt_versioned::verifyTags [lindex $e 5 0] [lindex $e 7] $proof]
        check {[dict size $verified]==1 && [dict get [lindex [dict values $verified] 0] pixelSha256] eq $pixelSha} {actual strict v2 tag+decoded sample roundtrip}
    }
    set badTag [::spectral_tk_image_alt_versioned::encodeV2 chart $alt [string repeat 0 64]]
    set bad [lmap token $embedded {expr {$token eq $tag ? $badTag : $token}}]
    ::bridge::reset preserved;::styleModel::reset
    check {[catch {hlt:restore .t.t $bad loadingFromFile strictRestore}] && [.t.t get 1.0 end-1c] eq "preserved"} {strict stale semantic PNG refused before widget mutation}
    check {[read_file_contents $current_file] eq $sourceBytes} {source disk unchanged throughout}
    puts "Actual Tk v2 guarded HLT persistence ($mode): $checks assertions, no grant."
} finally {file delete -force $dir}
