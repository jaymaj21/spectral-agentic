set ::spectral_tk_png_stage_fixture_only 1
source [file join [file dirname [info script]] test_tk_png_stage.tcl]
unset ::spectral_tk_png_stage_fixture_only
set checks 0
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
set base $checks
set dir [file normalize [file join [pwd] "png-stage-v2-[pid]-[clock clicks]"]];file mkdir $dir
set st {}
try {
    lassign [::fixtureV2Variants] a b changed
    set path [file join $dir source.js];set logical "source\n";set bytes [encoding convertto utf-8 $logical];writeBytes $path $bytes
    bindStage
    set nonce [string repeat d 32]
    set st [::spectral_tk_png_stage::Stage new $path $generation [dict get $bound source] [dict get $bound companion] $nonce .spectral v2]
    set records [$st stage [list [item first-id {first literal alt} $a] [item second-id {second literal alt} $b]]]
    lassign $records r1 r2
    set d1 [::spectral_tk_image_alt_versioned::decode [dict get $r1 tag]]
    set d2 [::spectral_tk_image_alt_versioned::decode [dict get $r2 tag]]
    check {[dict get $d1 version]==2 && [dict get $d2 version]==2 && [dict get $d1 pixelSha256] eq [dict get $d2 pixelSha256]} {explicit local v2 stage generates same sample digest}
    check {[dict get $r1 prepared canonicalSha256] ne [dict get $r2 prepared canonicalSha256]} {different transport fingerprints retained}
    check {[readBytes [dict get $r1 path]] eq [dict get $r1 prepared bytes] && [readBytes [dict get $r2 path]] eq [dict get $r2 prepared bytes]} {both exact bounded stage transports retained}
    check {[$st commit] eq $records && [readBytes $path] eq $bytes} {local stage transfer without source write}
    $st destroy;set st {}
    puts "Tk explicit local v2 PNG stage: [expr {$checks-$base}] assertions, no grant."
} finally {if {$st ne ""} {$st destroy};file delete -force $dir}
