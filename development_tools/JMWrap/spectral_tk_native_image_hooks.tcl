# Isolated actual native Text/photo hooks for a future local
# v2 transaction. No listener, authorization, arbitrary eval,
# source/HLT save, event processing, or stage-file deletion.
namespace eval ::spectral_tk_native_image {}
proc ::spectral_tk_native_image::loadDependencies {dir} {
    foreach {command module} {
        ::spectral_tk_image_ownership::snapshotProof spectral_tk_image_ownership.tcl
        ::spectral_tk_image_overview::prepare spectral_tk_image_overview.tcl
    } {
        if {![llength [info commands $command]]} {uplevel #0 [list source [file join $dir $module]]}
    }
}
::spectral_tk_native_image::loadDependencies [file dirname [file normalize [info script]]]
proc ::spectral_tk_native_image::fail {} {
    return -code error -errorcode {SIPTK NATIVE_IMAGE_REFUSED} {Local native image placement or ownership refused.}
}
proc ::spectral_tk_native_image::uncertain {} {
    return -code error -errorcode {SIPTK NATIVE_IMAGE_UNCERTAIN} {Local native image operation not proven; retain stage files and drafts for recovery.}
}
oo::class create ::spectral_tk_native_image::Images {
    variable widget imageMapVar overviewMapVar owned
    constructor {trustedWidget trustedImageMapVar trustedOverviewMapVar} {
        if {![winfo exists $trustedWidget] || [winfo class $trustedWidget] ne "Text" ||
            ![regexp {\A::[A-Za-z_][A-Za-z0-9_:]*\Z} $trustedImageMapVar] ||
            ![regexp {\A::[A-Za-z_][A-Za-z0-9_:]*\Z} $trustedOverviewMapVar] ||
            $trustedImageMapVar eq $trustedOverviewMapVar} {::spectral_tk_native_image::fail}
        set widget $trustedWidget;set imageMapVar $trustedImageMapVar;set overviewMapVar $trustedOverviewMapVar;set owned {}
        upvar #0 $imageMapVar images $overviewMapVar overview
        if {![array exists images] || ![array exists overview]} {::spectral_tk_native_image::fail}
    }
    method place {record at} {
        # record is a trusted local v2 descriptor from stage and protected
        # anchor planner. No received name/path/callback reaches this hook.
        set info [::spectral_tk_image_ownership::snapshotProof $record]
        if {[dict get $info version]!=2} {::spectral_tk_native_image::fail}
        set name [dict get $record name];set tag [dict get $record tag];set file [dict get $record file];set path [dict get $file path]
        set thumb [::spectral_tk_image_overview::thumbnailName [dict get $record nonce] [dict get $record ordinal]]
        set at [::spectral_tk_anchor::canonicalIndex $at]
        if {[$widget index $at] ne $at || ![$widget compare 1.0 <= $at] || ![$widget compare $at <= [$widget index "end - 1 chars"]]} {::spectral_tk_native_image::fail}
        upvar #0 $imageMapVar images $overviewMapVar overview
        if {[dict exists $owned $name] || $name in [image names] || $thumb in [image names] ||
            $name in [$widget image names] || $tag in [$widget tag names] ||
            [info exists images($name)] || [info exists overview($path)]} {::spectral_tk_native_image::fail}
        # Refuse duplicate semantic logical identity even if tag version
        # or alternate description differs. Unknown reserved tag refused.
        foreach oldTag [$widget tag names] {
            if {[::spectral_tk_image_alt::reserved $oldTag] &&
                [dict get [::spectral_tk_image_alt_versioned::decode $oldTag] id] eq [dict get $info id]} {::spectral_tk_native_image::fail}
        }
        dict set owned $name [dict create record $record thumbnail $thumb state reserved createdPhoto 0 createdThumb 0]
        try {
            # Decode only exact independently verified canonical staged
            # bytes, with fixed format and independently generated names.
            set actual [image create photo $name -data [dict get $file bytes] -format png]
            if {$actual ne $name || [image type $name] ne "photo"} {::spectral_tk_native_image::fail}
            dict set owned $name createdPhoto 1
            set actualThumb [image create photo $thumb]
            if {$actualThumb ne $thumb || [image type $thumb] ne "photo"} {::spectral_tk_native_image::fail}
            dict set owned $name createdThumb 1
            $thumb copy $name -subsample 3 3
            # Native decoder and thumbnail proof before any materialized
            # Text image or local image mapping becomes visible.
            set native [::spectral_tk_png_pixels::prepare [$name data -format png]]
            if {[dict get $native pixelSha256] ne [dict get $info pixelSha256]} {::spectral_tk_native_image::fail}
            set grid [::spectral_tk_image_overview::prepare [dict get $file bytes] [$thumb data -format png]]
            if {[dict get $grid originalPixelSha256] ne [dict get $info pixelSha256] ||
                [dict get $grid width]!=[image width $thumb] || [dict get $grid height]!=[image height $thumb]} {::spectral_tk_native_image::fail}
            ::spectral_tk_image_ownership::snapshotProof $record 0
            set actualCell [$widget image create $at -image $name -name $name]
            if {$actualCell ne $name} {::spectral_tk_native_image::fail}
            set images($name) $path;set overview($path) $thumb
            set start [::spectral_tk_anchor::canonicalIndex [$widget index $name]]
            set stop [::spectral_tk_anchor::canonicalIndex [$widget index "$start + 1 indices"]]
            $widget tag add $tag $start $stop
            dict set owned $name state placed
            if {![my owns $record]} {::spectral_tk_native_image::fail}
            return 1
        } on error {} {
            # Never automatically delete a partially placed image or
            # staged file. Caller proves complete old/current evidence
            # and explicitly invokes exact owned rollback if safe.
            dict set owned $name state uncertain
            ::spectral_tk_native_image::uncertain
        }
    }
    method owns {record} {
        # Nonthrowing evidence query for transaction orchestration.
        if {[catch {my ownsStrict $record} yes]} {return 0}
        return $yes
    }
    method ownsStrict {record} {
        set info [::spectral_tk_image_ownership::snapshotProof $record]
        set name [dict get $record name];set tag [dict get $record tag];set path [dict get $record file path]
        if {[dict get $info version]!=2 || ![dict exists $owned $name] ||
            [dict get $owned $name record] ne $record || [dict get $owned $name state] ne "placed"} {return 0}
        set thumb [dict get $owned $name thumbnail]
        upvar #0 $imageMapVar images $overviewMapVar overview
        if {![info exists images($name)] || $images($name) ne $path ||
            ![info exists overview($path)] || $overview($path) ne $thumb ||
            $name ni [image names] || $thumb ni [image names] ||
            [image type $name] ne "photo" || [image type $thumb] ne "photo" ||
            $name ni [$widget image names]} {return 0}
        set at [::spectral_tk_anchor::canonicalIndex [$widget index $name]]
        set stop [::spectral_tk_anchor::canonicalIndex [$widget index "$at + 1 indices"]]
        if {![$widget compare $at < $stop] || [$widget get $at $stop] ne "" ||
            [$widget dump -image $at $stop] ne [list image $name $at] ||
            [$widget image cget $at -image] ne $name ||
            [$widget tag ranges $tag] ne [list $at $stop] || [llength [$widget tag bind $tag]]} {return 0}
        foreach row [::spectral_tk_protected::options [$widget tag configure $tag]] {
            if {[lindex $row 1] ne ""} {return 0}
        }
        foreach t [$widget tag names $at] {
            if {[::spectral_tk_image_alt::reserved $t] && $t ne $tag} {return 0}
        }
        lassign [::spectral_tk_protected::nativeAtom $widget image $name $at 393216] rendered consumed
        # The complete native shape and actual full-photo sample proof
        # use the same independent local ownership implementation.
        ::spectral_tk_image_ownership::photoProof [list 0 image $name [dict get $record file] $rendered] $record $info
        set grid [::spectral_tk_image_overview::prepare [dict get $record file bytes] [$thumb data -format png]]
        if {[dict get $grid originalPixelSha256] ne [dict get $info pixelSha256] ||
            [dict get $grid width]!=[image width $thumb] || [dict get $grid height]!=[image height $thumb]} {return 0}
        ::spectral_tk_image_ownership::snapshotProof $record 0
        return 1
    }
    method remove {record} {
        # Caller must prove current complete material and overview
        # evidence first; this hook verifies exact owned cell again.
        if {![my owns $record]} {::spectral_tk_native_image::uncertain}
        set name [dict get $record name];set tag [dict get $record tag];set path [dict get $record file path]
        set thumb [dict get $owned $name thumbnail]
        upvar #0 $imageMapVar images $overviewMapVar overview
        try {
            set at [$widget index $name];set stop [$widget index "$at + 1 indices"]
            $widget delete $at $stop
            if {$name in [$widget image names] || [llength [$widget tag ranges $tag]]} {::spectral_tk_native_image::uncertain}
            # Never destroy another widget's live global photo. If
            # overview drew our thumbnail mid-transaction, preserve.
            if {[image inuse $name] || [image inuse $thumb]} {::spectral_tk_native_image::uncertain}
            $widget tag delete $tag
            if {$tag in [$widget tag names] || $images($name) ne $path || $overview($path) ne $thumb} {::spectral_tk_native_image::uncertain}
            image delete $thumb $name
            unset images($name) overview($path)
            dict unset owned $name
            return 1
        } on error {} {
            if {[dict exists $owned $name]} {dict set owned $name state uncertain}
            ::spectral_tk_native_image::uncertain
        }
    }
    # No destructor cleanup or sidecar deletion. Unknown partial native
    # state remains explicit recovery, never silently rolled back.
    destructor {}
    unexport ownsStrict
}
