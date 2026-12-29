source [file join [file dirname [info script]] test_tk_html_image_alt.tcl]
source [file join [file dirname [info script]] spectral_tk_image_alt_versioned.tcl]
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
set base $checks
set dir [file normalize [file join [pwd] "html-image-v2-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    lassign [::fixtureV2Variants] a b changed
    set sha [dict get [::spectral_tk_png_pixels::prepare $a] pixelSha256]
    set alt {v2 readable & exact label}
    set tag [::spectral_tk_image_alt_versioned::encodeV2 chart $alt $sha]
    set path [file join $dir chart.png];putBytes $path $a;set image_filenames(photo) $path
    set embedNotes 1
    set save [list text {left } 1.0 tagon $tag 1.5 image photo 1.5 tagoff $tag 1.6 text {right &} 1.6]
    set original [editorHtml [fullMedia $save $dir]]
    check {[contains $original "alt=\"[spectral_html_attr $alt]\""]} {v2 literal HTML alt}
    putBytes $path $b
    set recoded [editorHtml [fullMedia $save $dir]]
    check {[contains $recoded "alt=\"[spectral_html_attr $alt]\""] && [getBytes $path] eq $b} {same decoded pixels re-encoded accepted, original transport asset unchanged}
    regsub -all {<img[^>]*>} $recoded {} plain
    check {$plain eq {left right &amp;}} {v2 alt cannot leak into compiler source}
    putBytes $path $changed
    check {[catch {fullMedia $save $dir}]} {v2 changed pixels refuse}
    puts "Actual Tk HTML v2 semantic image: [expr {$checks-$base}] assertions."
} finally {file delete -force $dir}
