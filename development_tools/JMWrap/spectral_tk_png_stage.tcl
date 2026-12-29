# Separate local typed PNG staging candidate, not a listener grant.
# Existing literal note sidecar stage is unchanged. No source/HLT or
# widget writes, and no path/filename is obtained from a received payload.
namespace eval ::spectral_tk_png_stage {}
proc ::spectral_tk_png_stage::loadDependencies {moduleDir} {
    foreach {command module} {
        ::spectral_tk_sidecar::validateSubfolder spectral_sip_tk_sidecars.tcl
        ::spectral_tk_source_guard::requireBound spectral_tk_source_guard.tcl
        ::spectral_tk_png_preflight::prepare spectral_sip_tk_png_preflight.tcl
        ::spectral_tk_image_alt_versioned::encodeV2 spectral_tk_image_alt_versioned.tcl
    } {
        if {![llength [info commands $command]]} {uplevel #0 [list source [file join $moduleDir $module]]}
    }
}
::spectral_tk_png_stage::loadDependencies [file dirname [file normalize [info script]]]
proc ::spectral_tk_png_stage::fail {message} {
    return -code error -errorcode {SIPTK PNG_STAGE_REFUSED} $message
}
proc ::spectral_tk_png_stage::uncertain {} {
    return -code error -errorcode {SIPTK PNG_STAGE_UNCERTAIN} {Local PNG staging not proven. Uncertain owned assets retained for recovery.}
}
oo::class create ::spectral_tk_png_stage::Stage {
    variable path generation source companion nonce parent parentIdentity folder folderIdentity records state decision digestMode
    constructor {trustedPath trustedGeneration trustedSource trustedCompanion trustedNonce {trustedSubfolder .spectral} {trustedDigestMode v1}} {
        set records {};set state new;set decision {}
        if {$trustedDigestMode ni {v1 v2}} {::spectral_tk_png_stage::fail {Invalid local semantic image digest mode.}}
        set digestMode $trustedDigestMode
        if {![regexp {\A[0-9a-f]{32}\Z} $trustedNonce]} {::spectral_tk_png_stage::fail {Invalid local staging nonce.}}
        set path [file normalize $trustedPath];set generation $trustedGeneration;set source $trustedSource;set companion $trustedCompanion
        set nonce $trustedNonce;my verifyBinding
        set parent [file dirname $path];set parentIdentity [::spectral_tk_sidecar::dirIdentity $parent]
        set folder [file join $parent [::spectral_tk_sidecar::validateSubfolder $trustedSubfolder]]
        set folderIdentity {}
    }
    method verifyBinding {} {
        if {[::spectral_tk_source_guard::bindingGeneration $path] ne $generation ||
            ![::spectral_tk_source_guard::same $source [::spectral_tk_source_guard::requireBound $path]] ||
            ![::spectral_tk_source_guard::same $companion [::spectral_tk_source_guard::companionSnapshot $path]]} {
            ::spectral_tk_png_stage::fail {Current bound source or companion changed; no image stage commit.}
        }
    }
    method verifyFolder {} {
        if {$folderIdentity eq {} || [::spectral_tk_sidecar::dirIdentity $parent] ne $parentIdentity ||
            [::spectral_tk_sidecar::dirIdentity $folder] ne $folderIdentity || [file normalize $folder] ne $folder} {
            ::spectral_tk_png_stage::fail {Local image directory changed.}
        }
    }
    method ensureFolder {} {
        if {[::spectral_tk_sidecar::dirIdentity $parent] ne $parentIdentity} {::spectral_tk_png_stage::fail {Local source parent changed.}}
        if {[catch {file lstat $folder st} msg opts]} {
            if {[lindex [dict get $opts -errorcode] 1] ne "ENOENT"} {::spectral_tk_png_stage::fail {Cannot verify local image directory.}}
            file mkdir $folder
        }
        set folderIdentity [::spectral_tk_sidecar::dirIdentity $folder]
        my verifyFolder
    }
    method plan {items existingIds} {
        if {![llength $items] || [llength $items]>16 || [llength $existingIds]>4096} {::spectral_tk_png_stage::fail {Image stage batch exceeds limits.}}
        set out {};set used $existingIds;set ordinal 0;set total 0;set pixels 0
        foreach item $items {
            incr ordinal
            if {[::spectral_sip::kind $item] ne "object" || [lsort [dict keys [::spectral_sip::data $item]]] ne {payload target}} {::spectral_tk_png_stage::fail {Invalid typed insertion item.}}
            # Target is deliberately not used to choose a path. A
            # separate local anchor planner validates placement.
            set payload [::spectral_sip::field $item payload]
            if {[::spectral_sip::kind $payload] ne "object"} {::spectral_tk_png_stage::fail {Typed image payload required.}}
            if {[dict exists [::spectral_sip::data $payload] id]} {
                set idField [::spectral_sip::field $payload id]
                if {[::spectral_sip::kind $idField] ne "string"} {::spectral_tk_png_stage::fail {Invalid image identity.}}
                set id [::spectral_sip::data $idField]
            } else {set id "spectral-image-$nonce-$ordinal"}
            if {$id in $used || ![regexp {\A[A-Za-z][A-Za-z0-9_.:-]{0,127}\Z} $id]} {::spectral_tk_png_stage::fail {Duplicate or invalid image identity.}}
            lappend used $id
            set prepared [::spectral_tk_png_preflight::prepare $payload $id]
            # Native full-photo capture currently caps 1M pixels. Keep
            # whole batch tighter than its retained-evidence budget.
            if {[dict get $prepared pixels]>1048576} {::spectral_tk_png_stage::fail {Image exceeds native pixel limit.}}
            incr total [string length [dict get $prepared bytes]]
            incr pixels [dict get $prepared pixels]
            if {$total>3145728 || $pixels>3145728} {::spectral_tk_png_stage::fail {Native PNG batch exceeds limits.}}
            if {$digestMode eq "v2"} {
                set pixelsProof [::spectral_tk_png_pixels::prepare [dict get $prepared bytes]]
                if {[dict get $pixelsProof originalSha256] ne [dict get $prepared canonicalSha256] ||
                    [dict get $pixelsProof width]!=[dict get $prepared width] || [dict get $pixelsProof height]!=[dict get $prepared height]} {
                    ::spectral_tk_png_stage::fail {Independent pixel proof mismatch.}
                }
                dict set prepared pixelSha256 [dict get $pixelsProof pixelSha256]
                set tag [::spectral_tk_image_alt_versioned::encodeV2 $id [dict get $prepared alt] [dict get $prepared pixelSha256]]
            } else {
                set tag [::spectral_tk_image_alt::encode $id [dict get $prepared alt] [dict get $prepared canonicalSha256]]
            }
            set localPath [file join $folder [format "sip-%s-%04d.png" $nonce $ordinal]]
            lappend out [dict create nonce $nonce ordinal $ordinal folder $folder id $id tag $tag path $localPath prepared $prepared]
        }
        return $out
    }
    method stage {items {existingIds {}}} {
        if {$state ne "new"} {::spectral_tk_png_stage::fail {Stage already used.}}
        my verifyBinding
        # Whole batch preflight before creating even a folder.
        set planned [my plan $items $existingIds]
        my verifyBinding
        set state staging
        try {
            my ensureFolder
            foreach r $planned {
                my verifyBinding;my verifyFolder
                set leaf [dict get $r path]
                set bytes [dict get $r prepared bytes]
                set ch [open $leaf {WRONLY CREAT EXCL} 0600]
                dict set r complete 0;dict set r identity {};lappend records $r
                try {
                    dict set r identity [::spectral_tk_sidecar::fileIdentity $leaf];lset records end $r
                    fconfigure $ch -encoding binary -translation binary
                    puts -nonewline $ch $bytes;flush $ch;close $ch;set ch {}
                    my verifyFolder
                    set snap [::spectral_tk_source_guard::rawSnapshot $leaf 0 393216]
                    if {[lrange [dict get $snap identity] 0 1] ne [dict get $r identity] || [dict get $snap bytes] ne $bytes} {
                        ::spectral_tk_png_stage::fail {PNG sidecar readback not verified.}
                    }
                    dict set r snapshot $snap;dict set r complete 1;lset records end $r
                } finally {if {$ch ne ""} {catch {close $ch}}}
            }
            my verifyBinding
            foreach r $records {if {![my verifiedRecord $r]} {::spectral_tk_png_stage::fail {PNG changed during staging.}}}
            set state staged
            return [my localRecords]
        } on error {msg options} {
            # Nothing was exposed to a widget before stage returned.
            # Only exact owned verified files can be removed here.
            set outcome [my rollback]
            if {[llength [dict get $outcome preserved]]} {::spectral_tk_png_stage::uncertain}
            ::spectral_tk_png_stage::fail {Image staging refused; own verified sidecars rolled back.}
        }
    }
    method verifiedRecord {r} {
        if {![dict get $r complete]} {return 0}
        my verifyFolder
        set now [::spectral_tk_source_guard::rawSnapshot [dict get $r path] 0 393216]
        expr {[::spectral_tk_source_guard::same [dict get $r snapshot] $now] &&
            [dict get $now bytes] eq [dict get $r prepared bytes]}
    }
    method localRecords {} {
        # Trusted local only, never send these paths/bytes in SIP reply.
        set out {}
        foreach r $records {lappend out [dict remove $r identity complete]}
        return $out
    }
    method commit {} {
        # Trusted caller must verify actual owned widget state first.
        if {$state ne "staged"} {::spectral_tk_png_stage::fail {Image stage is not ready for commit.}}
        my verifyBinding
        foreach r $records {if {![my verifiedRecord $r]} {::spectral_tk_png_stage::fail {PNG changed before local ownership transfer.}}}
        set state committed
        return [my localRecords]
    }
    method preserve {} {
        if {$state ni {staging staged}} {::spectral_tk_png_stage::fail {Image stage cannot be preserved.}}
        set state preserved
        return [my localRecords]
    }
    method rollback {} {
        # Post-placement call ONLY after caller independently proves
        # no widget references remain. The destructor never deletes.
        if {$state in {committed preserved}} {::spectral_tk_png_stage::fail {Image assets transferred to editor or recovery.}}
        if {$state eq "rolledback"} {return $decision}
        set removed {};set preserved {}
        foreach r [lreverse $records] {
            set leaf [dict get $r path]
            if {[catch {my verifiedRecord $r} ok] || !$ok ||
                [lindex [dict get $r identity] 1] eq "0" ||
                [catch {my verifyFolder;file delete $leaf}]} {
                lappend preserved $leaf
            } else {lappend removed $leaf}
        }
        set state rolledback
        set decision [dict create removed $removed preserved $preserved]
        return $decision
    }
    # No automatic deletion on destruction. Once an asset could have
    # reached a widget, ownership is uncertain absent external proof.
    destructor {}
    unexport verifyBinding verifyFolder ensureFolder plan verifiedRecord
}
