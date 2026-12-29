set ::spectral_tk_image_ownership_fixture_only 1
source [file join [file dirname [info script]] test_tk_image_ownership.tcl]
unset ::spectral_tk_image_ownership_fixture_only
set checks 0
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
set baseChecks $checks
set dir [file normalize [file join [pwd] "image-ownership-v2-[pid]-[clock clicks]"]];file mkdir $dir
set lease {}
try {
    lassign [::fixtureV2Variants] a b changed
    set current_file [file join $dir source.js]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}bc\nbeta;";set sourceBytes [encoding convertto utf-8 "a${owl}bc\r\nbeta;"];writeBytes $current_file $sourceBytes
    set note [file join $dir old.txt];writeBytes $note old
    set oldImage [file join $dir old.png]
    set oldPrep [::ownedFixturePng $a old-image old];set oldBytes [dict get $oldPrep bytes];writeBytes $oldImage $oldBytes
    set folder [file join $dir .spectral];file mkdir $folder
    set nonce [string repeat e 32];set prepared [::ownedFixturePng $a new-image {literal v2 alt}]
    set p [::spectral_tk_png_pixels::prepare [dict get $prepared bytes]]
    dict set prepared pixelSha256 [dict get $p pixelSha256]
    set path [::spectral_tk_image_ownership::assetPath $folder $nonce 1];writeBytes $path [dict get $prepared bytes]
    ::ownedFixtureRestore $logical $note $oldImage $oldBytes
    set binding [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $binding source] [dict get $binding companion]
    set lease [::spectral_tk_protected::Lease new .t.t $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} ::ownedFixturePath]
    set baseline [$lease inspect {}];set pos 2;set anchor [::ownedFixtureAnchor $pos]
    set rec [::spectral_tk_image_ownership::descriptor $folder $nonce 1 $anchor $prepared v2]
    ::ownedFixturePlace $rec [lindex $::model::positions $pos]
    set name [dict get $rec name]
    # Emulate a genuine native alternate PNG encoding, same samples.
    dict set ::fixture::photos $name $b
    check {[::spectral_tk_image_ownership::proveLive $lease $baseline [list $rec]] eq $baseline} {v2 native photo re-encoding with exact same decoded samples verified}
    dict set ::fixture::photos $name $changed
    check {[catch {::spectral_tk_image_ownership::proveLive $lease $baseline [list $rec]}]} {different decoded sample is not owned proof}
    dict set ::fixture::photos $name $b
    check {[catch {::spectral_tk_image_ownership::proveLive $lease $baseline [list [dict replace $rec transportSha256 [string repeat 0 64]]]}]} {exact stage transport identity retained}
    check {[read_file_contents $current_file] eq $sourceBytes && [read_file_contents $path] eq [dict get $prepared bytes]} {source and stage bytes unchanged}
    puts "Tk explicit v2 image ownership ($mode): [expr {$checks-$baseChecks}] assertions, no grant."
} finally {if {$lease ne ""} {$lease destroy};file delete -force $dir}
