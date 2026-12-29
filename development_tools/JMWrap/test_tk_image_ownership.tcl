# Actual full protected evidence provider and independent headless
# source/retained-media/tag cell model. Not physical Tk or a wire grant.
set ::spectral_sip_passive_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_passive_save.tcl]
unset ::spectral_sip_passive_fixture_only
set ::spectral_sip_style_use_existing_bridge 1
set ::spectral_sip_style_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_style_save.tcl]
unset ::spectral_sip_style_fixture_only ::spectral_sip_style_use_existing_bridge
source [file join [file dirname [info script]] spectral_tk_image_ownership.tcl]
proc ::ownedFixturePng {bytes id alt} {
    set asset [list object [dict create kind [s inline] mime [s image/png] base64 [s [binary encode base64 -maxlen 0 $bytes]] sha256 [s [::spectral_sip_digest::hashBytes $bytes]]]]
    set payload [list object [dict create kind [s media] presentation [s image] alt [s $alt] asset $asset]]
    ::spectral_tk_png_preflight::prepare $payload $id
}
# Headless Photo model is independent and intentionally stores exact
# bytes, with names supplied by trusted local placement plan.
proc ::ownedFixturePhoto {name bytes} {
    dict set ::fixture::photos $name $bytes
    if {![llength [info commands $name]]} {interp alias {} $name {} ::fixture::photo $name}
}
proc ::ownedFixturePlace {rec at} {
    set name [dict get $rec name];set path [dict get $rec file path];set tag [dict get $rec tag]
    ::ownedFixturePhoto $name [dict get $rec file bytes]
    .t image create $at -image $name
    set ::image_filenames($name) $path
    set pos [lsearch -exact $::model::cells [list image $name]]
    if {$pos<0} {error {no image cell}}
    ::styleModel::addTag $tag {} [list $pos [expr {$pos+1}]]
    return $pos
}
# Construct a different valid one-pixel RGBA PNG independently; the
# actual fixed canonicalizer must reject its mismatched pixel digest.
proc ::ownedFixtureChunk {kind bytes} {
    set body "$kind$bytes"
    return "[binary format I [string length $bytes]]$body[binary format I [zlib crc32 $body]]"
}
proc ::ownedFixtureDifferentPng {} {
    set data [binary decode hex 00000001ff]
    set ihdr [binary decode hex 00000001000000010806000000]
    return "[binary decode hex 89504e470d0a1a0a][::ownedFixtureChunk IHDR $ihdr][::ownedFixtureChunk IDAT [zlib compress $data]][::ownedFixtureChunk IEND {}]"
}
proc ::ownedFixturePath {} {return $::current_file}
proc ::ownedFixtureRestore {logical note oldImage png} {
    ::bridge::reset $logical;::styleModel::reset
    set ::fixture::randQueue {oldNote}
    insertGeneralFile .t 1.1 $note N
    ::ownedFixturePhoto oldNativeImage $png
    set at [::model::expected 3 after-rich]
    .t image create $at -image oldNativeImage
    set ::image_filenames(oldNativeImage) $oldImage
    set total [llength $::model::cells]
    ::styleModel::addTag code {-foreground blue} [list 0 4 5 $total]
    ::styleModel::addTag highlight {-background yellow} [list 1 [expr {$total-1}]]
    ::styleModel::addTag local_link {-underline 1} {0 1} [dict create <Button-1> {literal trusted binding}]
}
proc ::ownedFixtureAnchor {position} {
    set sum 0
    foreach cell [lrange $::model::cells 0 [expr {$position-1}]] {
        if {$position==0} break
        if {[lindex $cell 0] eq "text"} {incr sum [string length [lindex $cell 1]]} else {incr sum}
    }
    return $sum
}
if {[info exists ::spectral_tk_image_ownership_fixture_only] && $::spectral_tk_image_ownership_fixture_only} {return}
set cwd [pwd];set checks 0
set dir [file normalize [file join [pwd] "image-ownership-[pid]-[clock clicks]"]]
file mkdir $dir
set lease {}
try {
    set current_file [file join $dir source.js];set folder [file join $dir .spectral];file mkdir $folder
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    if {$mode eq "bmp"} {set owl p}
    set logical "a${owl}bc\nbeta;";set sourceBytes [encoding convertto utf-8 "a${owl}bc\r\nbeta;"]
    writeBytes $current_file $sourceBytes
    set note [file join $dir old.txt];writeBytes $note {old note}
    set oldImage [file join $dir old.png]
    set png [binary decode base64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==]
    set oldPrepared [::ownedFixturePng $png old-image old]
    set canonical [dict get $oldPrepared bytes];writeBytes $oldImage $canonical
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;set spectral_subfolder .spectral
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    set nonce [string repeat a 32]
    set media [::ownedFixturePng $png proof-image "literal ${owl} alt"]
    set path [::spectral_tk_image_ownership::assetPath $folder $nonce 1]
    writeBytes $path [dict get $media bytes]
    # Multiple distinct source/rich boundaries, real prior styles
    # across insertion and retained note and previous native image.
    foreach position {0 1 2 4 6} {
        ::ownedFixtureRestore $logical $note $oldImage $canonical
        set b [::spectral_tk_source_guard::openSnapshot $current_file]
        ::spectral_tk_source_guard::bindOpened .t.t [dict get $b source] [dict get $b companion]
        set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::ownedFixturePath]
        set base [$lease inspect {}]
        set anchor [::ownedFixtureAnchor $position]
        set rec [::spectral_tk_image_ownership::descriptor $folder $nonce 1 $anchor $media]
        set pos [::ownedFixturePlace $rec [lindex $::model::positions $position]]
        set current [$lease inspect {}]
        check {[::spectral_tk_image_ownership::proveLive $lease $base [list $rec]] eq $base} "actual full evidence normalized at native boundary $position"
        check {[.t.t get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $sourceBytes} {exact source unchanged}
        check {[catch {::spectral_tk_image_ownership::prove $base $current [list [dict replace $rec anchor [expr {$anchor+1}]]]}]} {wrong protected anchor refused}
        $lease destroy;set lease {}
    }
    # Independent two atom same-anchor order and different IDs on
    # equal pixels. New data is removed from comparison, not from file.
    ::ownedFixtureRestore $logical $note $oldImage $canonical
    set b [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $b source] [dict get $b companion]
    set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::ownedFixturePath]
    set base [$lease inspect {}]
    set pos 2;set anchor [::ownedFixtureAnchor $pos]
    set media2 [::ownedFixturePng $png second-ID {second alt}]
    set path2 [::spectral_tk_image_ownership::assetPath $folder $nonce 2];writeBytes $path2 [dict get $media2 bytes]
    set first [::spectral_tk_image_ownership::descriptor $folder $nonce 1 $anchor $media]
    set second [::spectral_tk_image_ownership::descriptor $folder $nonce 2 $anchor $media2]
    ::ownedFixturePlace $second [lindex $::model::positions $pos]
    ::ownedFixturePlace $first [lindex $::model::positions $pos]
    set now [$lease inspect {}]
    check {[::spectral_tk_image_ownership::proveLive $lease $base [list $first $second]] eq $base} {two same-anchor images preserve planned order}
    check {[catch {::spectral_tk_image_ownership::prove $base $now [list $first]}]} {unowned extra image cannot vanish}
    check {[catch {::spectral_tk_image_ownership::prove $base $now [list $first $first]}]} {duplicate ownership refused}
    # Exact protected marks at either native side of an inserted rich
    # cell collapse to the planned original coordinate, preserving gravity.
    set markBase $base;set markNow $now
    set ownAtoms [lindex $now 7];set i [lsearch -index 2 -exact $ownAtoms [dict get $first name]]
    set off [lindex $ownAtoms $i 0]
    lset markBase 5 1 [list [list anchor $anchor right]]
    lset markNow 5 1 [list [list anchor [expr {$off+2}] right]]
    check {[::spectral_tk_image_ownership::prove $markBase $markNow [list $first $second]] eq $markBase} {protected mark coordinate/gravity normalization}
    lset markNow 5 1 0 2 left
    check {[catch {::spectral_tk_image_ownership::prove $markBase $markNow [list $first $second]}]} {mark gravity change not concealed}
    if {$::tcl_platform(platform) eq "unix"} {
        set aliasPath [::spectral_tk_image_ownership::assetPath $folder $nonce 3]
        file link -hard $aliasPath $oldImage
        set aliasRec [::spectral_tk_image_ownership::descriptor $folder $nonce 3 $anchor [::ownedFixturePng $png alias-ID {}]]
        check {[catch {::spectral_tk_image_ownership::prove $base $now [list $aliasRec]}]} {stage path hardlink to old retained image refused}
    }
    # Faults in independent evidence. The real widget/model capture
    # is still complete; mutations below simulate later local drift.
    set name [dict get $first name];set tag [dict get $first tag]
    foreach fault {wrongMap wrongPhoto wrongPixels wrongStyle wrongRange extraTag oldStyle oldMap oldPayload oldMark wrongGeneration wrongBudget wrongOrder} {
        set changed $now
        switch -- $fault {
            wrongMap {
                set map [lindex $changed 6 1 1]
                set i [lsearch -index 0 -exact $map $name]
                lset changed 6 1 1 $i 1 $oldImage
            }
            wrongPhoto - wrongPixels {
                set atoms [lindex $changed 7];set i [lsearch -index 2 -exact $atoms $name]
                if {$fault eq "wrongPhoto"} {lset changed 7 $i 4 1 0 oldNativeImage} else {lset changed 7 $i 4 1 3 [::ownedFixtureDifferentPng]}
            }
            wrongStyle - wrongRange {
                set tags [lindex $changed 5 0];set i [lsearch -index 0 -exact $tags $tag]
                if {$fault eq "wrongStyle"} {lset changed 5 0 $i 1 {{-foreground red}}} else {lset changed 5 0 $i 2 {0 1}}
            }
            extraTag {
                set rows [lindex $changed 5 0];set i [lsearch -index 0 -exact $rows $tag]
                set newTag [::spectral_tk_image_alt::encode unrelated {overlapping alt} [dict get $media canonicalSha256]]
                lset changed 5 0 [concat $rows [list [list $newTag {} [lindex $rows $i 2] {}]]]
            }
            oldStyle {lset changed 5 0 0 1 {{-foreground purple}}}
            oldMap {lset changed 6 0 1 [concat [lindex $changed 6 0 1] [list [list orphan $note]]]}
            oldPayload {set atoms [lindex $changed 7];set i [lsearch -index 2 -exact $atoms oldNativeImage];lset changed 7 $i 4 1 3 changed}
            oldMark {lset changed 5 1 [list [list fake 0 left]]}
            wrongGeneration {lset changed 0 foreign-generation}
            wrongBudget {lset changed 8 [expr {[lindex $changed 8]+1}]}
            wrongOrder {
                set atoms [lindex $changed 7];set i [lsearch -index 2 -exact $atoms $name]
                set j [lsearch -index 2 -exact $atoms [dict get $second name]]
                set a [lindex $atoms $i];set b [lindex $atoms $j]
                lset b 0 [lindex $a 0];lset a 0 [lindex $atoms $j 0]
                lset changed 7 $i $b;lset changed 7 $j $a
            }
        }
        check {[catch {::spectral_tk_image_ownership::prove $base $changed [list $first $second]}]} "refuses $fault"
    }
    writeBytes $path wrong
    check {[catch {::spectral_tk_image_ownership::proveLive $lease $base [list $first $second]}]} {staged asset changed after placement refused}
    check {[read_file_contents $current_file] eq $sourceBytes && [read_file_contents $oldImage] eq $canonical && [read_file_contents $note] eq {old note}} {no source, retained media or note writes}
    puts "Tk full protected semantic image ownership ($mode): $checks assertions passed, no widget insertion implementation or grant."
} finally {
    if {$lease ne ""} {$lease destroy}
    file delete -force $dir
}
