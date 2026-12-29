# Actual existing HLT I/EI and generic P/S//S serializer and strict restore
# with composed independent native cell/photo/tag models. No real Tk decoder,
# listener or new native insertion grant.
set ::spectral_sip_passive_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_passive_save.tcl]
unset ::spectral_sip_passive_fixture_only
set ::spectral_sip_style_use_existing_bridge 1
set ::spectral_sip_style_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_style_save.tcl]
unset ::spectral_sip_style_fixture_only ::spectral_sip_style_use_existing_bridge
source [file join [file dirname [info script]] spectral_tk_image_alt_tag.tcl]
source [file join [file dirname [info script]] spectral_sip_tk_png_preflight.tcl]
proc ::altFixturePng {bytes id alt} {
    set asset [list object [dict create kind [s inline] mime [s image/png] base64 [s [binary encode base64 -maxlen 0 $bytes]] sha256 [s [::spectral_sip_digest::hashBytes $bytes]]]]
    set payload [list object [dict create kind [s media] presentation [s image] alt [s $alt] asset $asset]]
    ::spectral_tk_png_preflight::prepare $payload $id
}
proc ::altFixtureProof {evidence} {
    set atoms [lindex $evidence 7];set tags [lindex $evidence 5 0];set hashes {}
    foreach atom $atoms {
        lassign $atom off kind name file rendered
        if {$kind ne "image"} continue
        # Canonical digest independently reconstructed from the actual
        # retained headless native photo snapshot, not from the tag itself.
        set photo [lindex $rendered end]
        set png [lindex $photo 3]
        set prepared [::altFixturePng $png independent-proof {}]
        dict set hashes $name [dict get $prepared canonicalSha256]
    }
    ::spectral_tk_image_alt::verifyTags $tags $atoms $hashes
}
set cwd [pwd];set checks 0
set dir [file normalize [file join [pwd] "image-alt-proof-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set current_file [file join $dir {image alt.js}]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}b\nbeta;";set sourceBytes [encoding convertto utf-8 "a${owl}b\r\nbeta;"]
    writeBytes $current_file $sourceBytes
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;set spectral_subfolder .secure-notes
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    set id typed-image-1;set alt "Literal ${owl} description {not eval}"
    set png [binary decode base64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==]
    set prepared [::altFixturePng $png $id $alt]
    set canonical [dict get $prepared bytes];set sha [dict get $prepared canonicalSha256]
    set tag [::spectral_tk_image_alt::encode $id $alt $sha]
    set imageFile [file join $dir {selected picture.png}];writeBytes $imageFile $canonical
    ::bridge::reset $logical;::styleModel::reset
    # Native index at the end of the supplementary-character prefix;
    # use observed actual fixture cells rather than assuming a column.
    set at [::model::expected [string length "a$owl"] after-rich]
    set photo [image create photo -file $imageFile]
    .t image create $at -image $photo;set image_filenames($photo) $imageFile
    set pos [lsearch -exact $::model::cells [list image $photo]]
    check {$pos>=0} {materialized image cell}
    ::styleModel::addTag $tag {} [list $pos [expr {$pos+1}]]
    set initial [hlt:save .t.t savingToFile];writeBytes "$current_file.hlt" [::styleModel::expectedBytes $initial]
    set b [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $b source] [dict get $b companion]
    set original [::spectral_tk_source_guard::snapshot $current_file]
    set e [::styleModel::capture];set p [::altFixtureProof $e]
    check {[dict size $p]==1 && [dict get $p $photo alt] eq $alt && [dict get $p $photo id] eq $id} {exact metadata bound to actual captured image model}
    foreach embed {0 1} {
        set do_embed_images $embed
        set hlt [hlt:save .t.t savingToFile]
        check {[lsearch -exact $hlt P]>=0 && [lsearch -exact $hlt S]>=0 && [lsearch -exact $hlt /S]>=0 && [lsearch -exact $hlt [expr {$embed?"EI":"I"}]]>=0} {existing token grammar}
        check {[::spectral_tk_sip_save::plan .t.t $current_file $e $hlt] eq [::styleModel::expectedBytes $hlt]} {ordinary guarded HLT style/media proof accepts no-style metadata range}
        # Materialize and restore the candidate using actual shipped HLT.
        ::bridge::reset {};::styleModel::reset
        set ::fixture::randQueue [list restored-$embed restored2-$embed]
        hlt:restore .t.t $hlt loadingFromFile strictRestore
        set b [::spectral_tk_source_guard::openSnapshot $current_file]
        ::spectral_tk_source_guard::bindOpened .t.t [dict get $b source] [dict get $b companion]
        set e [::styleModel::capture]
        set proof [::altFixtureProof $e]
        check {[dict size $proof]==1} {one restored exact image metadata span}
        set restored [lindex [dict values $proof] 0]
        check {[dict get $restored id] eq $id && [dict get $restored alt] eq $alt && [dict get $restored canonicalSha256] eq $sha} {lossless literal alt id and canonical image digest after strict restore}
        check {[.t.t get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $sourceBytes && [::spectral_tk_source_guard::snapshot $current_file] eq $original} {source exact including supplementary and CRLF}
    }
    # The HLT reader can syntactically retain any ordinary tag; semantic
    # attachment proof is deliberately stricter. A metadata span on source
    # or duplicate tag on the same image must not certify an image identity.
    set goodCells $::styleModel::cells
    set altered {};foreach cellTags $goodCells {lappend altered [lsearch -all -inline -not -exact $cellTags $tag]}
    set ::styleModel::cells $altered
    ::styleModel::addTag $tag {} {0 1}
    check {[catch {::altFixtureProof [::styleModel::capture]}]} {metadata tag on source cannot certify image}
    set ::styleModel::cells $goodCells
    set imageCell -1;set n 0
    foreach cell $::model::cells {if {[lindex $cell 0] eq "image"} {set imageCell $n;break};incr n}
    check {$imageCell>=0} {restored image cell found}
    set otherTag [::spectral_tk_image_alt::encode second-id {Other description} $sha]
    ::styleModel::addTag $otherTag {} [list $imageCell [expr {$imageCell+1}]]
    check {[catch {::altFixtureProof [::styleModel::capture]}]} {second semantic tag on same image refused}
    set ::styleModel::cells $goodCells
    puts "Tk image semantic metadata HLT ($mode): $checks assertions passed, actual serializer/strict restore and headless native model, no grant."
} finally {
    cd $cwd
    foreach btn [dict keys $::fixture::buttons] {catch {destroy $btn}}
    file delete -force $dir
}
