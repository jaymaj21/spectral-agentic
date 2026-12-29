# Local-only proof of ownership for future native Tk typed PNG insertion.
# Uses complete ordinary protected capture BEFORE omitting a single
# locally staged image. No widgets, files or listeners are mutated here.
# No changes to existing note exclusion or wire grants.
namespace eval ::spectral_tk_image_ownership {}
proc ::spectral_tk_image_ownership::loadDependencies {moduleDir} {
    foreach {command module} {
        ::spectral_tk_protected::capture spectral_sip_tk_protected_state.tcl
        ::spectral_tk_png_preflight::prepare spectral_sip_tk_png_preflight.tcl
        ::spectral_tk_image_alt_versioned::verifyTags spectral_tk_image_alt_versioned.tcl
    } {
        if {![llength [info commands $command]]} {
            uplevel #0 [list source [file join $moduleDir $module]]
        }
    }
}
::spectral_tk_image_ownership::loadDependencies [file dirname [file normalize [info script]]]
proc ::spectral_tk_image_ownership::fail {} {
    return -code error -errorcode {SIPTK IMAGE_OWNERSHIP_REFUSED} {Local semantic image ownership or protected state could not be verified. No mutation authorized.}
}
proc ::spectral_tk_image_ownership::name {nonce ordinal} {
    if {![regexp {\A[0-9a-f]{32}\Z} $nonce] || ![string is integer -strict $ordinal] || $ordinal<1 || $ordinal>16} {fail}
    return "spectral_sip_image_${nonce}_$ordinal"
}
proc ::spectral_tk_image_ownership::assetPath {folder nonce ordinal} {
    name $nonce $ordinal
    if {[file pathtype $folder] ne "absolute" || [file normalize $folder] ne $folder || ![file isdirectory $folder]} {fail}
    return [file join $folder [format "sip-%s-%04d.png" $nonce $ordinal]]
}
# All inputs except decoded media metadata originate in trusted local
# placement planner and sidecar stage, never in a received command.
# Anchor is the intended ORIGINAL protected coordinate, not a Tk column.
proc ::spectral_tk_image_ownership::descriptor {folder nonce ordinal anchor prepared {trustedDigestMode v1}} {
    if {![string is entier -strict $anchor] || $anchor<0 || $anchor>2097152} {fail}
    if {$trustedDigestMode ni {v1 v2}} {fail}
    set bytes [dict get $prepared bytes];set w [dict get $prepared width];set h [dict get $prepared height]
    if {![string is integer -strict $w] || ![string is integer -strict $h] || $w<1 || $h<1 || $w>2048 || $h>2048 || $w*$h>1048576 ||
        [string length $bytes]>393216 || [::spectral_sip_digest::hashBytes $bytes] ne [dict get $prepared canonicalSha256]} {fail}
    ::spectral_tk_png_preflight::inspectCanonical $bytes $w $h
    set path [assetPath $folder $nonce $ordinal]
    set snap [::spectral_tk_source_guard::rawSnapshot $path 0 393216]
    if {[dict get $snap bytes] ne $bytes} {fail}
    set imageName [name $nonce $ordinal]
    if {$trustedDigestMode eq "v2"} {
        set proof [::spectral_tk_png_pixels::prepare $bytes]
        if {![dict exists $prepared pixelSha256] || [dict get $proof pixelSha256] ne [dict get $prepared pixelSha256] ||
            [dict get $proof originalSha256] ne [dict get $prepared canonicalSha256]} {fail}
        set tag [::spectral_tk_image_alt_versioned::encodeV2 [dict get $prepared id] [dict get $prepared alt] [dict get $proof pixelSha256]]
        return [dict create nonce $nonce ordinal $ordinal folder $folder anchor $anchor name $imageName photo $imageName tag $tag file $snap width $w height $h transportSha256 [dict get $prepared canonicalSha256]]
    }
    set tag [::spectral_tk_image_alt::encode [dict get $prepared id] [dict get $prepared alt] [dict get $prepared canonicalSha256]]
    dict create nonce $nonce ordinal $ordinal folder $folder anchor $anchor name $imageName photo $imageName tag $tag file $snap width $w height $h
}
proc ::spectral_tk_image_ownership::sameFileIdentity {a b} {
    expr {[dict get $a exists] && [dict get $b exists] &&
        ([dict get $a path] eq [dict get $b path] || [lrange [dict get $a identity] 0 1] eq [lrange [dict get $b identity] 0 1])}
}
proc ::spectral_tk_image_ownership::snapshotProof {record {verifyPixels 1}} {
    set tag [::spectral_tk_image_alt_versioned::decode [dict get $record tag]]
    set expectedKeys {anchor file folder height name nonce ordinal photo tag width}
    if {[dict get $tag version]==2} {set expectedKeys [lsort [concat $expectedKeys transportSha256]]}
    if {[lsort [dict keys $record]] ne $expectedKeys} {fail}
    set expected [name [dict get $record nonce] [dict get $record ordinal]]
    if {[dict get $record name] ne $expected || [dict get $record photo] ne $expected ||
        ![string is entier -strict [dict get $record anchor]] || [dict get $record anchor]<0 || [dict get $record anchor]>2097152} {fail}
    set file [dict get $record file]
    set path [assetPath [dict get $record folder] [dict get $record nonce] [dict get $record ordinal]]
    set now [::spectral_tk_source_guard::rawSnapshot $path 0 393216]
    if {![::spectral_tk_source_guard::same $file $now]} {fail}
    set w [dict get $record width];set h [dict get $record height];set bytes [dict get $file bytes]
    if {![string is integer -strict $w] || ![string is integer -strict $h] || $w<1 || $h<1 || $w>2048 || $h>2048 || $w*$h>1048576 ||
        [::spectral_sip_digest::hashBytes $bytes] ne [expr {[dict get $tag version]==2 ? [dict get $record transportSha256] : [dict get $tag canonicalSha256]}]} {fail}
    ::spectral_tk_png_preflight::inspectCanonical $bytes $w $h
    if {[dict get $tag version]==2 && $verifyPixels} {
        set proof [::spectral_tk_png_pixels::prepare $bytes]
        if {[dict get $proof pixelSha256] ne [dict get $tag pixelSha256] ||
            [dict get $proof originalSha256] ne [dict get $record transportSha256]} {fail}
    }
    return $tag
}
proc ::spectral_tk_image_ownership::photoProof {atom record metadata} {
    if {[llength $atom]!=5 || [lindex $atom 1] ne "image" || [lindex $atom 2] ne [dict get $record name] ||
        ![::spectral_tk_source_guard::same [lindex $atom 3] [dict get $record file]]} {fail}
    set rendered [lindex $atom 4]
    if {[llength $rendered]!=2 || [llength [lindex $rendered 1]]!=4} {fail}
    set options {}
    foreach row [lindex $rendered 0] {
        if {[llength $row]!=2 || [dict exists $options [lindex $row 0]]} {fail}
        dict set options {*}$row
    }
    set expected [dict create -align center -image [dict get $record photo] -name [dict get $record name] -padx 0 -pady 0]
    if {[lsort [dict keys $options]] ne [lsort [dict keys $expected]]} {fail}
    dict for {key value} $expected {if {[dict get $options $key] ne $value} {fail}}
    lassign [lindex $rendered 1] photo w h png
    if {$photo ne [dict get $record photo] || $w ne [dict get $record width] || $h ne [dict get $record height] ||
        [string length $png]>393216} {fail}
    if {[dict get $metadata version]==2} {
        set proof [::spectral_tk_png_pixels::prepare $png]
        if {[dict get $proof pixelSha256] ne [dict get $metadata pixelSha256] ||
            [dict get $proof width]!=$w || [dict get $proof height]!=$h} {fail}
        return [expr {[string length $png]+[string length [dict get $record file bytes]]}]
    }
    set asset [list object [dict create kind [list string inline] mime [list string image/png] base64 [list string [binary encode base64 -maxlen 0 $png]] sha256 [list string [::spectral_sip_digest::hashBytes $png]]]]
    set payload [list object [dict create kind [list string media] presentation [list string image] alt [list string [dict get $metadata alt]] asset $asset]]
    set proof [::spectral_tk_png_preflight::prepare $payload [dict get $metadata id]]
    if {[dict get $proof canonicalSha256] ne [dict get $metadata canonicalSha256] ||
        [dict get $proof width]!=$w || [dict get $proof height]!=$h} {fail}
    # Same actual charge as nativeAtom and protected capture.
    expr {[string length $png]+[string length [dict get $record file bytes]]}
}
# Normalize protected coordinates after removing *only* independently
# verified zero-source image cells. Existing style spans may cross them.
proc ::spectral_tk_image_ownership::coordinate {x offsets} {
    if {![string is entier -strict $x] || $x<0} {fail}
    set result $x
    foreach offset $offsets {if {$offset<$x} {incr result -1}}
    if {$result<0} {fail}
    return $result
}
proc ::spectral_tk_image_ownership::ranges {r offsets} {
    if {[llength $r]%2} {fail}
    set out {};set prev -1
    foreach {a b} $r {
        if {![string is entier -strict $a] || ![string is entier -strict $b] || $a<$prev || $a>=$b} {fail}
        set prev $b
        set lo [coordinate $a $offsets];set hi [coordinate $b $offsets]
        if {$lo==$hi} continue
        if {[llength $out] && $lo==[lindex $out end]} {lset out end $hi} else {lappend out $lo $hi}
    }
    return $out
}
# Compare complete protected capture from the real local lease with its
# pre-placement baseline. Do not use the note-window exclusion hook.
# 'records' are locally generated in original request order. Same-anchor
# images must preserve that order as well as their verified anchor.
proc ::spectral_tk_image_ownership::prove {baseline current records} {
    if {[llength $baseline]!=9 || [llength $current]!=9 || ![llength $records] || [llength $records]>16 ||
        [lrange $baseline 0 4] ne [lrange $current 0 4]} {fail}
    set byName {};set byTag {};set metadata {};set wantedTags {};set wantedIds {};set wantedFiles {};set ordinals {};set nonce {}
    foreach record $records {
        set info [snapshotProof $record];set name [dict get $record name]
        set tag [dict get $record tag];set id [dict get $info id];set file [dict get $record file]
        if {$nonce eq ""} {set nonce [dict get $record nonce]}
        if {$nonce ne [dict get $record nonce] || [dict get $record ordinal] in $ordinals || [dict exists $byName $name] || $tag in $wantedTags || $id in $wantedIds} {fail}
        lappend ordinals [dict get $record ordinal]
        foreach other [concat [list [lindex $baseline 2] [lindex $baseline 3]] $wantedFiles [lmap atom [lindex $baseline 7] {lindex $atom 3}]] {
            if {[sameFileIdentity $file $other]} {fail}
        }
        lappend wantedFiles $file;lappend wantedTags $tag;lappend wantedIds $id
        dict set byName $name $record;dict set byTag $tag $name;dict set metadata $name $info
    }
    # An old identity or older reserved semantic label is not ours.
    foreach atom [lindex $baseline 7] {if {[dict exists $byName [lindex $atom 2]]} {fail}}
    foreach row [lindex $baseline 5 0] {
        set oldTag [lindex $row 0]
        if {[::spectral_tk_image_alt::reserved $oldTag] && [dict get [::spectral_tk_image_alt_versioned::decode $oldTag] id] in $wantedIds} {fail}
    }
    set owned {};set offsets {};set charge 0;set last -1
    foreach atom [lindex $current 7] {
        set offset [lindex $atom 0];set name [lindex $atom 2]
        if {![string is entier -strict $offset] || $offset<0 || $offset<=$last} {fail}
        set last $offset
        if {![dict exists $byName $name]} continue
        if {[dict exists $owned $name]} {fail}
        set record [dict get $byName $name];set info [dict get $metadata $name]
        incr charge [photoProof $atom $record $info]
        if {$charge>6291456} {fail}
        lappend offsets $offset
        dict set owned $name $offset
    }
    if {[dict size $owned]!=[dict size $byName]} {fail}
    # Record order at equal protected anchor; normalized position must
    # be exactly the trusted plan, including old rich cells.
    set lastByAnchor {}
    foreach name [dict keys $owned] {
        set offset [dict get $owned $name];set record [dict get $byName $name]
        set anchor [dict get $record anchor];set ordinal [dict get $record ordinal]
        if {[coordinate $offset $offsets]!=$anchor || ([dict exists $lastByAnchor $anchor] && $ordinal<=[dict get $lastByAnchor $anchor])} {fail}
        dict set lastByAnchor $anchor $ordinal
    }
    # Independently verify EACH newly owned tag (only one image cell,
    # no style options/bindings) and reject any overlapping second
    # semantic association; preserve unrelated priority order.
    set tags {};set seenTags {};set seenIds {}
    foreach row [lindex $current 5 0] {
        if {[llength $row]!=4} {fail}
        lassign $row tag opts nativeRanges bindings
        if {[::spectral_tk_image_alt::reserved $tag]} {
            set info [::spectral_tk_image_alt_versioned::decode $tag]
            set id [dict get $info id]
            if {$tag in $wantedTags} {
                if {$tag in $seenTags || $id in $seenIds} {fail}
                set name [dict get $byTag $tag]
                set off [dict get $owned $name]
                set kind [dict get $info digestKind]
                set key [expr {$kind eq "transport" ? "canonicalSha256" : "pixelSha256"}]
                set result [::spectral_tk_image_alt_versioned::verifyTags [list $row] [list [list $off image $name]] [dict create $name [dict create $kind [dict get $info $key]]]]
                if {![dict exists $result $name]} {fail}
                lappend seenTags $tag;lappend seenIds $id
                continue
            }
            if {$id in $wantedIds} {fail}
            foreach {lo hi} $nativeRanges {foreach off $offsets {if {$lo<=$off && $off<$hi} {fail}}}
        }
        lappend tags [list $tag $opts [ranges $nativeRanges $offsets] $bindings]
    }
    if {[lsort $seenTags] ne [lsort $wantedTags]} {fail}
    set marks {}
    foreach row [lindex $current 5 1] {
        if {[llength $row]!=3} {fail}
        lassign $row mark at gravity
        lappend marks [list $mark [coordinate $at $offsets] $gravity]
    }
    # Only the image mapping (second trusted map) can have the exact
    # new atom omitted. No names in any other map are ignored.
    set maps {};set mapIndex -1;set mapped {}
    foreach m [lindex $current 6] {
        if {[llength $m]!=2} {fail}
        lassign $m var pairs;incr mapIndex;set out {}
        foreach pair $pairs {
            if {[llength $pair]!=2} {fail}
            lassign $pair name path
            if {$mapIndex==1 && [dict exists $byName $name]} {
                if {$name in $mapped || $path ne [dict get $byName $name file path]} {fail}
                lappend mapped $name
            } else {lappend out $pair}
        }
        lappend maps [list $var $out]
    }
    if {[lsort $mapped] ne [lsort [dict keys $byName]]} {fail}
    set retained {}
    foreach atom [lindex $current 7] {
        if {[dict exists $owned [lindex $atom 2]]} continue
        lset atom 0 [coordinate [lindex $atom 0] $offsets]
        lappend retained $atom
    }
    set normalized [concat [lrange $current 0 4] [list [list $tags $marks] $maps $retained [expr {[lindex $current 8]+$charge}]]]
    if {$normalized ne $baseline} {fail}
    # Catch a local attachment replacement during independent photo
    # canonicalization. No files are ever modified by this proof.
    foreach record $records {snapshotProof $record 0}
    return $normalized
}

# Exact live reread brackets CPU-bound independent pixel verification.
# 'lease' is a trusted locally constructed protected-state object.
# No token or arbitrary command from a received frame can supply it.
proc ::spectral_tk_image_ownership::proveLive {lease baseline records} {
    set before [$lease inspect {}]
    set normalized [prove $baseline $before $records]
    if {[$lease inspect {}] ne $before} {fail}
    return $normalized
}
