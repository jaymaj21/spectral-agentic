# Optional actual real Tk HLT restore/serialize fixture. Only disposable
# cloud/native test widgets and files; no actual Spectral UI activation.
package require Tk
set app [file join [file dirname [info script]] spectral_on_barebones.tk]
set f [open $app r];fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "Missing actual procedure $name"}
    set b ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append b $line "\n"
        if {[info complete $b]} {uplevel #0 $b;return}
    }
    error "Incomplete actual procedure $name"
}
foreach n {K lremove randomRangeString randString hlt:validExtension hlt:embeddedExtension hlt:tagOptions hlt:tagSpecification hlt:parseTagSpec hlt:configureTag hlt:decodeEmbedded hlt:resolveReference hlt:preflight hlt:followAt hlt:bindHyperref hlt:save hlt:strictScalarCount hlt:strictAdvanceText hlt:strictAdvanceAtom hlt:restorePosition hlt:restore hlt:writeEmbeddedFile read_file_contents get_current_folder relativizeFileName absolutizeFileNameAux absolutizeFileName insertGeneralFile bind_note_button_context_menu spectral_note_menu_for_widget} {loadActual $n}
if {[catch {package require base64}]} {
    namespace eval ::base64 {}
    proc ::base64::encode {bytes} {binary encode base64 -maxlen 76 -wrapchar "\n" $bytes}
    proc ::base64::decode {value} {binary decode base64 $value}
}
# This fixture specifically proves actual HLT native widgets/projection,
# not actual context menu display, which has a separate callback fixture.
proc setTooltip args {}
proc showFile {path} {set ::shown $path}
proc addToStatus {message} {lappend ::messages $message}
proc check {condition label} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"};incr ::checks}
proc writeBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
proc atoms {w} {
    set out {}
    set offset 0
    foreach {kind value at} [$w dump -text -window -image 1.0 end-1c] {
        if {$kind eq "text"} {incr offset [string length $value]} else {lappend out [list $kind $offset]}
    }
    return $out
}
if {[info exists ::spectral_native_hlt_fixture_only] && $::spectral_native_hlt_fixture_only} {return}
set checks 0;set messages {}
set dir [file normalize [file join [pwd] "native-hlt-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set current_file [file join $dir source.js];set spectral_subfolder .spectral
    set global_tagsonly 0;set all_tags {};set update_frozen 0
    set do_embed_images 1;set embedded_content_on_single_line 1
    foreach var {general_filenames sound_filenames image_filenames image_shrunk external_hyperrefs comment_tags comment_checksums global_all_verifiers global_all_generators global_verifier_tags global_generator_tags global_verifier_names global_generator_names} {array set $var {}}
    set logical "abc\nxyz"
    set raw [encoding convertto utf-8 [string map [list "\n" "\r\n"] $logical]]
    writeBytes $current_file $raw
    set literal [encoding convertto utf-8 {literal [error MUST_NOT_EVAL] $x %W 🦉}]
    set notePath [file join $dir note.txt];writeBytes $notePath $literal
    text .source -background white -font {Courier 10}
    text .restored -background white -font {Courier 10}
    pack .source .restored -side top
    .source insert 1.0 $logical
    set old [insertGeneralFile .source 1.1 $notePath N]
    set photo [image create photo -width 2 -height 2]
    $photo put red -to 0 0 2 2
    set imagePath [file join $dir photo.png]
    $photo write $imagePath -format png
    set image_filenames($photo) $imagePath
    .source image create 2.1 -image $photo
    set tag {literal [style] "$x" %W}
    .source tag configure $tag -foreground blue -font {Courier 11 bold}
    .source tag add $tag 1.0 end-1c
    set hlt [hlt:save .source savingToFile]
    hlt:preflight $hlt
    hlt:restore .restored $hlt loadingFromFile strictRestore
    check {![llength $messages] && [.restored get 1.0 end-1c] eq $logical} {actual native HLT source projection}
    check {[atoms .restored] eq [atoms .source]} {native note/photo anchors preserved}
    check {[$old cget -text] eq "N" && [llength [.restored window names]]==1} {native direct note restored}
    set new [lindex [.restored window names] 0]
    check {[$new cget -text] eq "N" && [read_file_contents $general_filenames($new)] eq $literal} {native exact literal embedded note bytes}
    check {[.restored tag cget $tag -foreground] eq "blue" && [llength [.restored tag ranges $tag]]==2} {literal native tag value and range}
    set restoredPhoto [lindex [.restored image names] 0]
    set p [.restored image cget $restoredPhoto -image]
    check {[$p get 0 0] eq {255 0 0} && [read_file_contents $image_filenames($p)] eq [$p data -format png]} {native restored photo pixels and exact backing PNG}
    set again [hlt:save .restored savingToFile];hlt:preflight $again
    set before [.restored dump -all 1.0 end]
    check {[catch {hlt:restore .restored [list EN YQ== EN YR==] loadingFromFile strictRestore}]} {strict native preflight rejects corrupt later attachment}
    check {[.restored dump -all 1.0 end] eq $before && [read_file_contents $current_file] eq $raw} {native strict refusal leaves source and widgets unchanged}
    puts "Native HLT literal roundtrip: $checks assertions."
} finally {catch {destroy .};file delete -force $dir}
