# Explicitly versioned candidate codec separate from existing v1 span
# consumers. No automatic migration, HLT grammar change or remote grant.
# Existing v1 exact transport digest behavior must remain unchanged.
if {![llength [info commands ::spectral_tk_image_alt::decode]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_tk_image_alt_tag.tcl]
}
if {![llength [info commands ::spectral_tk_png_pixels::prepare]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_tk_png_pixels.tcl]
}
namespace eval ::spectral_tk_image_alt_versioned {}
proc ::spectral_tk_image_alt_versioned::fail {} {
    return -code error -errorcode {SIPTK MEDIA_METADATA_VERSION_REFUSED} {Unverified or unsupported image metadata digest version.}
}
proc ::spectral_tk_image_alt_versioned::encodeV2 {id alt pixelSha} {
    ::spectral_tk_image_alt::validate $id $alt $pixelSha
    return "spectral_media_v2.[::spectral_tk_image_alt::encodePart $id].[::spectral_tk_image_alt::encodePart $alt].rgba256.$pixelSha"
}
proc ::spectral_tk_image_alt_versioned::decode {tag} {
    if {[string length $tag]>6000} {fail}
    set parts [split $tag .]
    if {[lindex $parts 0] eq "spectral_media_v1"} {
        return [dict merge [::spectral_tk_image_alt::decode $tag] [dict create version 1 digestKind transport]]
    }
    if {[llength $parts]!=5 || [lindex $parts 0] ne "spectral_media_v2" || [lindex $parts 3] ne "rgba256"} {fail}
    lassign $parts version id64 alt64 kind sha
    set id [::spectral_tk_image_alt::decodePart $id64];set alt [::spectral_tk_image_alt::decodePart $alt64]
    if {[encodeV2 $id $alt $sha] ne $tag} {fail}
    return [dict create id $id alt $alt version 2 digestKind rgba256 pixelSha256 $sha]
}
# Verifies correct *versioned* digest and independently sanitized
# transport PNG. Existing v1 consumers need not call this yet; v2 must
# not be accepted by them until all relevant proof boundaries upgraded.
proc ::spectral_tk_image_alt_versioned::verifyBytes {tag bytes} {
    set metadata [decode $tag];set id [dict get $metadata id];set alt [dict get $metadata alt]
    set asset [list object [dict create kind [list string inline] mime [list string image/png] base64 [list string [binary encode base64 -maxlen 0 $bytes]] sha256 [list string [::spectral_sip_digest::hashBytes $bytes]]]]
    set payload [list object [dict create kind [list string media] presentation [list string image] alt [list string $alt] asset $asset]]
    set transport [::spectral_tk_png_preflight::prepare $payload $id]
    if {[dict get $metadata version]==1} {
        if {[dict get $transport canonicalSha256] ne [dict get $metadata canonicalSha256]} {fail}
    } else {
        set proof [::spectral_tk_png_pixels::prepare $bytes]
        if {[dict get $proof pixelSha256] ne [dict get $metadata pixelSha256] ||
            [dict get $proof originalSha256] ne [dict get $transport originalSha256] ||
            [dict get $proof width]!=[dict get $transport width] || [dict get $proof height]!=[dict get $transport height]} {fail}
        dict set transport pixelSha256 [dict get $proof pixelSha256]
    }
    return [dict merge $transport [dict create metadata $metadata]]
}

# Separate explicit opt-in paths for future consumers with the proper
# versioned hash evidence. The legacy v1 API is not broadened.
proc ::spectral_tk_image_alt_versioned::planDump {dump} {
    ::spectral_tk_image_alt::planDumpMode versioned $dump
}
proc ::spectral_tk_image_alt_versioned::planHlt {stream} {
    ::spectral_tk_image_alt::planHltMode versioned $stream
}
proc ::spectral_tk_image_alt_versioned::verifyTags {tagRecords retainedAtoms typedDigests} {
    ::spectral_tk_image_alt::verifyTagsMode versioned $tagRecords $retainedAtoms $typedDigests
}
