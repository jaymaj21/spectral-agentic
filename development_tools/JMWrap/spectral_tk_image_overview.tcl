# Local-only proof of the legacy image_shrunk overview cache: exact old
# mapped photo state + locally generated full/thumb names and expected
# nearest-sample 3x grid from the verified original. No Tk edits/grant.
if {![llength [info commands ::spectral_tk_png_pixels::prepare]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_tk_png_pixels.tcl]
}
if {![llength [info commands ::spectral_tk_image_alt_versioned::decode]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_tk_image_alt_versioned.tcl]
}
if {![llength [info commands ::spectral_tk_source_guard::rawSnapshot]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_tk_source_guard.tcl]
}
namespace eval ::spectral_tk_image_overview {
    variable helperPath [file join [file dirname [file normalize [info script]]] sip_preflight_png_overview.cjs]
}
proc ::spectral_tk_image_overview::fail {} {
    return -code error -errorcode {SIPTK OVERVIEW_REFUSED} {Local image overview identity or prior cache could not be verified.}
}
proc ::spectral_tk_image_overview::thumbnailName {nonce ordinal} {
    if {![regexp {\A[0-9a-f]{32}\Z} $nonce] || ![string is integer -strict $ordinal] || $ordinal<1 || $ordinal>16} {fail}
    return "spectral_sip_thumb_${nonce}_$ordinal"
}
proc ::spectral_tk_image_overview::asset {bytes} {
    if {[string length $bytes]<33 || [string length $bytes]>393216} {fail}
    list object [dict create base64 [list string [binary encode base64 -maxlen 0 $bytes]] sha256 [list string [::spectral_sip_digest::hashBytes $bytes]]]
}
proc ::spectral_tk_image_overview::verify {original thumbnail answer} {
    foreach bytes [list $original $thumbnail] {
        if {[string length $bytes]<33 || [string length $bytes]>393216 ||
            [binary encode hex [string range $bytes 0 15]] ne "89504e470d0a1a0a0000000d49484452"} {fail}
    }
    if {[::spectral_sip::kind $answer] ne "object" || [lsort [dict keys [::spectral_sip::data $answer]]] ne
        {format originalHeight originalPixelSha256 originalSha256 originalWidth thumbnailHeight thumbnailPixelSha256 thumbnailSha256 thumbnailWidth}} {fail}
    set field ::spectral_tk_png_preflight::field
    set ow [{*}$field $answer originalWidth integer];set oh [{*}$field $answer originalHeight integer]
    set tw [{*}$field $answer thumbnailWidth integer];set th [{*}$field $answer thumbnailHeight integer]
    if {[{*}$field $answer format string] ne "spectral-native-overview-3x-v1" ||
        [{*}$field $answer originalSha256 string] ne [::spectral_sip_digest::hashBytes $original] ||
        [{*}$field $answer thumbnailSha256 string] ne [::spectral_sip_digest::hashBytes $thumbnail] ||
        ![regexp {\A[0-9a-f]{64}\Z} [{*}$field $answer originalPixelSha256 string]] ||
        ![regexp {\A[0-9a-f]{64}\Z} [{*}$field $answer thumbnailPixelSha256 string]] ||
        $ow<1 || $oh<1 || $ow>2048 || $oh>2048 || $ow*$oh>1048576 ||
        $ow!=[::spectral_tk_png_preflight::u32 $original 16] || $oh!=[::spectral_tk_png_preflight::u32 $original 20] ||
        $tw!=($ow+2)/3 || $th!=($oh+2)/3 ||
        $tw!=[::spectral_tk_png_preflight::u32 $thumbnail 16] || $th!=[::spectral_tk_png_preflight::u32 $thumbnail 20]} {fail}
    return [dict create originalPixelSha256 [{*}$field $answer originalPixelSha256 string] thumbnailPixelSha256 [{*}$field $answer thumbnailPixelSha256 string] width $tw height $th]
}
proc ::spectral_tk_image_overview::prepare {original thumbnail} {
    variable helperPath
    set channel {}
    try {
        if {[string length $original]+[string length $thumbnail]>655360} {fail}
        set request [list object [dict create original [asset $original] thumbnail [asset $thumbnail]]]
        set raw [encoding convertto utf-8 [::spectral_sip::canonical $request]]
        if {[string length $raw]>1048576} {fail}
        set node [auto_execok node];if {![llength $node]} {fail}
        set channel [open [list | {*}$node $helperPath] r+]
        fconfigure $channel -encoding binary -translation binary
        puts -nonewline $channel $raw;flush $channel;chan close $channel write
        set answer [read $channel 2049]
        if {[string length $answer]>2048 || ![eof $channel]} {fail}
        close $channel;set channel {}
        return [verify $original $thumbnail [::spectral_sip::readJson $answer]]
    } on error {} {fail} finally {if {$channel ne ""} {catch {close $channel}}}
}
# Actual Tk mapped thumbnails and global photo namespace collision
# inventory. The old map keys are literal (can be legacy paths). We do
# not read these paths or evaluate any map contents.
proc ::spectral_tk_image_overview::capture {trustedMapVar} {
    if {![regexp {\A::[A-Za-z_][A-Za-z0-9_:]*\Z} $trustedMapVar]} {fail}
    upvar #0 $trustedMapVar mapping
    if {![array exists mapping] || [array size mapping]>512} {fail}
    set names [lsort [image names]]
    if {[llength $names]>4096 || [llength [lsort -unique $names]]!=[llength $names]} {fail}
    set rows {};set photos {};set total 0
    foreach key [lsort [array names mapping]] {
        set photo $mapping($key)
        if {$photo eq "" || $photo ni $names || [image type $photo] ne "photo"} {fail}
        lappend rows [list $key $photo]
        if {[dict exists $photos $photo]} continue
        set w [image width $photo];set h [image height $photo]
        if {$w<1 || $h<1 || $w*$h>1048576} {fail}
        set bytes [$photo data -format png]
        if {[string length $bytes]>393216} {fail}
        incr total [string length $bytes]
        if {$total>8388608} {fail}
        dict set photos $photo [list $w $h $bytes]
    }
    if {[lsort [image names]] ne $names || [lmap key [lsort [array names mapping]] {list $key $mapping($key)}] ne $rows} {fail}
    return [dict create names $names rows $rows photos $photos]
}
# records are actual local image ownership descriptors. Full photo
# sample proof is a separate prerequisite; here verify only overview
# thumbnail against locally staged original, no generic exclusions.
proc ::spectral_tk_image_overview::prove {baseline current records} {
    foreach snap [list $baseline $current] {
        if {[lsort [dict keys $snap]] ne {names photos rows}} {fail}
    }
    if {![llength $records] || [llength $records]>16} {fail}
    set ownedNames {};set ownedThumbs {};set ownedRows {}
    foreach record $records {
        set name [dict get $record name]
        set thumb [thumbnailName [dict get $record nonce] [dict get $record ordinal]]
        set file [dict get $record file]
        set key [dict get $file path]
        set tag [::spectral_tk_image_alt_versioned::decode [dict get $record tag]]
        if {[dict get $tag version]!=2 || $name ne "spectral_sip_image_[dict get $record nonce]_[dict get $record ordinal]" ||
            $name in $ownedNames || $thumb in $ownedNames || [dict exists $ownedRows $key] ||
            $name in [dict get $baseline names] || $thumb in [dict get $baseline names] ||
            $name ni [dict get $current names] || $thumb ni [dict get $current names] ||
            ![dict exists $current photos $thumb] || ![::spectral_tk_source_guard::same $file [::spectral_tk_source_guard::rawSnapshot $key 0 393216]]} {fail}
        if {[lsearch -index 0 -exact [dict get $baseline rows] $key]>=0} {fail}
        lassign [dict get $current photos $thumb] w h data
        set sample [prepare [dict get $file bytes] $data]
        if {[dict get $sample originalPixelSha256] ne [dict get $tag pixelSha256] || [dict get $sample width]!=$w || [dict get $sample height]!=$h} {fail}
        lappend ownedNames $name $thumb;lappend ownedThumbs $thumb
        dict set ownedRows $key $thumb
    }
    set names [lmap n [dict get $current names] {if {$n ni $ownedNames} {set n} else continue}]
    set rows {};set seen {}
    foreach pair [dict get $current rows] {
        lassign $pair key thumb
        if {[dict exists $ownedRows $key]} {
            if {[dict get $ownedRows $key] ne $thumb || $key in $seen} {fail}
            lappend seen $key
        } else {
            if {$thumb in $ownedThumbs} {fail}
            lappend rows $pair
        }
    }
    if {[lsort $seen] ne [lsort [dict keys $ownedRows]]} {fail}
    set photos [dict get $current photos]
    foreach thumb $ownedThumbs {dict unset photos $thumb}
    if {$names ne [dict get $baseline names] || $rows ne [dict get $baseline rows] ||
        [lsort [dict keys $photos]] ne [lsort [dict keys [dict get $baseline photos]]]} {fail}
    dict for {name data} $photos {if {$data ne [dict get $baseline photos $name]} {fail}}
    # Ensure stage asset didn't change during independent sample proof.
    foreach r $records {
        set f [dict get $r file]
        if {![::spectral_tk_source_guard::same $f [::spectral_tk_source_guard::rawSnapshot [dict get $f path] 0 393216]]} {fail}
    }
    return $baseline
}
proc ::spectral_tk_image_overview::proveLive {trustedMapVar baseline records} {
    set before [capture $trustedMapVar]
    set proof [prove $baseline $before $records]
    if {[capture $trustedMapVar] ne $before} {fail}
    return $proof
}
