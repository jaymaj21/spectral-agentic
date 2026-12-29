# Local, typed-only semantic image proof for HLT review candidates.
# No file writes, listener, widget operations, or general execution.
set ::spectral_hlt_image_review_dir [file dirname [file normalize [info script]]]
if {![llength [info commands ::spectral_tk_image_alt_versioned::planHlt]]} {
    source [file join $::spectral_hlt_image_review_dir spectral_tk_image_alt_versioned.tcl]
}
if {![llength [info commands ::spectral_tk_source_guard::rawSnapshot]]} {
    source [file join $::spectral_hlt_image_review_dir spectral_tk_source_guard.tcl]
}
unset ::spectral_hlt_image_review_dir
namespace eval ::spectral_hlt_image_review {}
proc ::spectral_hlt_image_review::fail {} {
    return -code error -errorcode {SPECTRAL HLT_IMAGE_METADATA_REFUSED} {Semantic image identity, label or pixel digest did not verify. Review the complete image and metadata together; no verified export or merge.}
}
proc ::spectral_hlt_image_review::proof {stream sourceFile} {
    set plan [::spectral_tk_image_alt_versioned::planHlt $stream]
    set dependencies {};set total 0;set canonicalTotal 0
    dict for {ordinal item} [dict get $plan images] {
        set raw [dict get $item raw]
        switch -- [dict get $item kind] {
            I {
                if {$sourceFile eq "" || $raw eq "" || [string first \x00 $raw]>=0} {fail}
                switch -- [file pathtype $raw] {
                    relative {set path [file join [file dirname $sourceFile] $raw]}
                    absolute {set path $raw}
                    default {fail}
                }
                set snapshot [::spectral_tk_source_guard::rawSnapshot $path 0 393216]
                set bytes [dict get $snapshot bytes]
                lappend dependencies [list $path $snapshot]
            }
            EI {
                if {[string length $raw]>700000} {fail}
                set bytes [::spectral_tk_png_preflight::decode [regsub -all {[ \t\r\n]} $raw {}]]
            }
            default {fail}
        }
        incr total [string length $bytes]
        if {$total>3145728} {fail}
        set prepared [::spectral_tk_image_alt_versioned::verifyBytes [dict get $item tag] $bytes]
        incr canonicalTotal [string length [dict get $prepared bytes]]
        if {$canonicalTotal>3145728} {fail}
    }
    verifyDependencies $dependencies
    return [dict merge $plan [dict create dependencies $dependencies]]
}
proc ::spectral_hlt_image_review::verifyDependencies {dependencies} {
    if {[llength $dependencies]>64} {fail}
    foreach pair $dependencies {
        lassign $pair path before
        if {![::spectral_tk_source_guard::same $before [::spectral_tk_source_guard::rawSnapshot $path 0 393216]]} {fail}
    }
    return 1
}
# A compact readable label is display-only. Caller retains exact raw tag
# identity for diff equivalence. Pure decoded text contains no control
# characters or angle brackets by codec contract.
proc ::spectral_hlt_image_review::displayLabel {metadata} {
    set label [dict get $metadata alt]
    if {$label eq ""} {set label "(no alternative text)"}
    if {[string length $label]>80} {set label "[string range $label 0 76]..."}
    return "IMAGE-ALT [dict get $metadata id]: $label"
}
# A misleading .hlt suffix on an image path must not permit a merge
# to overwrite one of the very dependencies it just validated.
proc ::spectral_hlt_image_review::verifyOutputDistinct {target dependencies} {
    foreach pair $dependencies {
        lassign $pair path snap
        if {[dict get $target path] eq [dict get $snap path] ||
            ([dict get $target exists] && [lrange [dict get $target identity] 0 1] eq [lrange [dict get $snap identity] 0 1])} {fail}
    }
    return 1
}
# User-readable inspector text remains separate from compiler-visible
# source, internal alignment coordinates and raw HLT serialization.
proc ::spectral_hlt_image_review::summary {plan} {
    set rows {}
    dict for {ordinal image} [dict get $plan images] {
        set digestKind [dict get $image digestKind]
        set key [expr {$digestKind eq "transport" ? "canonicalSha256" : "pixelSha256"}]
        lappend rows [dict create id [dict get $image id] alt [dict get $image alt] digestKind $digestKind digest [dict get $image $key] kind [dict get $image kind] pair $ordinal]
    }
    return $rows
}
proc ::spectral_hlt_image_review::inspectorText {rows} {
    set result {}
    foreach row $rows {
        set alt [dict get $row alt]
        if {$alt eq ""} {set alt "(no alternative text)"}
        set kindLabel [expr {[dict get $row digestKind] eq "transport" ? "canonical transport" : "decoded RGBA"}]
        append result "[dict get $row id] - $alt\n  [expr {[dict get $row kind] eq "I" ? "Referenced" : "Embedded"}] PNG; $kindLabel SHA-256 [dict get $row digest]\n"
    }
    return $result
}
