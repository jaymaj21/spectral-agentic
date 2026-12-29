# Actual bounded Node pixel-grid proof and independent model of Tk's
# image name/thumbnail cache. No physical Tk or widget mutation.
source [file join [file dirname [info script]] spectral_tk_image_overview.tcl]
proc check {expr label} {if {![uplevel 1 [list expr $expr]]} {error "FAIL: $label"};incr ::checks}
proc chunk {kind bytes} {
    set body "$kind$bytes";return "[binary format I [string length $bytes]]$body[binary format I [zlib crc32 $body]]"
}
proc png {w h rgba} {
    set header [binary format IIccccc $w $h 8 6 0 0 0]
    set raw {}
    for {set y 0} {$y<$h} {incr y} {
        append raw [binary decode hex 00] [string range $rgba [expr {$y*$w*4}] [expr {($y+1)*$w*4-1}]]
    }
    return "[binary decode hex 89504e470d0a1a0a][chunk IHDR $header][chunk IDAT [zlib compress $raw]][chunk IEND {}]"
}
proc writeBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
namespace eval ::overviewFixture {variable photos {}}
proc ::overviewFixture::add {name w h bytes} {
    dict set ::overviewFixture::photos $name [list $w $h $bytes]
    if {![llength [info commands $name]]} {interp alias {} $name {} ::overviewFixture::photo $name}
}
proc ::overviewFixture::photo {name op args} {
    if {$op ne "data"} {error {unexpected model photo op}}
    return [lindex [dict get $::overviewFixture::photos $name] 2]
}
proc image {op args} {
    if {$op eq "names"} {return [dict keys $::overviewFixture::photos]}
    set name [lindex $args 0]
    if {$op eq "type" && [dict exists $::overviewFixture::photos $name]} {return photo}
    if {$op eq "width"} {return [lindex [dict get $::overviewFixture::photos $name] 0]}
    if {$op eq "height"} {return [lindex [dict get $::overviewFixture::photos $name] 1]}
    error {unsupported overview model image}
}
set checks 0
set dir [file normalize [file join [pwd] "overview-proof-[pid]-[clock clicks]"]];file mkdir $dir
try {
    # Distinct RGBA values at each original pixel including invisible RGB.
    set rgba {}
    for {set i 0} {$i<16} {incr i} {append rgba [binary format cccc [expr {$i*11}] [expr {$i*7}] [expr {$i*3}] [expr {$i==0?0:255}]]}
    set orig [png 4 4 $rgba]
    set selected {}
    foreach i {0 3 12 15} {append selected [string range $rgba [expr {$i*4}] [expr {$i*4+3}]]}
    set thumb [png 2 2 $selected]
    set changed [png 2 2 [string replace $selected 0 0 [binary decode hex 01]]]
    set proof [::spectral_tk_image_overview::prepare $orig $thumb]
    check {[dict get $proof width]==2 && [dict get $proof height]==2 && [dict get $proof originalPixelSha256] eq [dict get [::spectral_tk_png_pixels::prepare $orig] pixelSha256]} {actual fixed 3x grid with exact alpha and invisible RGB}
    check {[catch {::spectral_tk_image_overview::prepare $orig $changed}]} {changed actual selected sample refused}
    check {[catch {::spectral_tk_image_overview::prepare $orig [png 1 4 $selected]}]} {wrong overview dimensions refused}
    set nonce [string repeat a 32];set ordinal 1
    set name "spectral_sip_image_${nonce}_$ordinal";set thumbnail [::spectral_tk_image_overview::thumbnailName $nonce $ordinal]
    set path [file join $dir "sip-$nonce-0001.png"];writeBytes $path $orig
    set file [::spectral_tk_source_guard::rawSnapshot $path 0 393216]
    set tag [::spectral_tk_image_alt_versioned::encodeV2 chart alt [dict get $proof originalPixelSha256]]
    set rec [dict create name $name nonce $nonce ordinal $ordinal file $file tag $tag]
    array set ::overviewMap {}
    ::overviewFixture::add oldThumb 2 2 $thumb
    ::overviewFixture::add unrelatedIcon 2 2 $thumb
    set ::overviewMap(legacy.png) oldThumb
    set baseline [::spectral_tk_image_overview::capture ::overviewMap]
    ::overviewFixture::add $name 4 4 $orig;::overviewFixture::add $thumbnail 2 2 $thumb
    set ::overviewMap($path) $thumbnail
    set now [::spectral_tk_image_overview::capture ::overviewMap]
    check {[::spectral_tk_image_overview::proveLive ::overviewMap $baseline [list $rec]] eq $baseline} {exact prior cache plus owned derived photo verified}
    set bad $now;dict set bad photos $thumbnail [list 2 2 $changed]
    check {[catch {::spectral_tk_image_overview::prove $baseline $bad [list $rec]}]} {altered thumbnail refused}
    set bad $now;dict set bad photos oldThumb [list 2 2 $changed]
    check {[catch {::spectral_tk_image_overview::prove $baseline $bad [list $rec]}]} {old thumbnail drift refused}
    set bad $now;dict lappend bad names alien
    check {[catch {::spectral_tk_image_overview::prove $baseline $bad [list $rec]}]} {unexpected global photo name refused}
    set bad $now;dict lappend bad rows [list orphan $thumbnail]
    check {[catch {::spectral_tk_image_overview::prove $baseline $bad [list $rec]}]} {owned thumbnail cannot hide alias map entry}
    set bad $now;dict set bad rows [list [list $path oldThumb] [list legacy.png oldThumb]]
    check {[catch {::spectral_tk_image_overview::prove $baseline $bad [list $rec]}]} {wrong thumbnail mapping refused}
    check {[catch {::spectral_tk_image_overview::prove $baseline $now [list $rec $rec]}]} {duplicate local ownership refused}
    writeBytes $path changed
    check {[catch {::spectral_tk_image_overview::proveLive ::overviewMap $baseline [list $rec]}]} {late original file drift refused}
    puts "Tk local native overview proof: $checks assertions (fixed sample grid, headless photo identity model, no grant)."
} finally {file delete -force $dir}
