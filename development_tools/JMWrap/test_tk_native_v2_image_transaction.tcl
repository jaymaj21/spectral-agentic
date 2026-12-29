# Optional PHYSICAL Tk test, disposable real Text/photo widgets and
# files; no SIP listener, application activation or user file access.
# A failure here must block live native image capability.
set ::spectral_native_hlt_fixture_only 1
source [file join [file dirname [info script]] test_tk_native_hlt_literal.tcl]
unset ::spectral_native_hlt_fixture_only
source [file join [file dirname [info script]] spectral_tk_v2_image_transaction.tcl]
source [file join [file dirname [info script]] spectral_sip_tk_save_plan.tcl]
source [file join [file dirname [info script]] fixture_png_v2_variants.tcl]
set spectral_module_dir [file dirname [file normalize [info script]]]
proc s x {list string $x}
proc o args {list object $args}
proc nativeV2Item {index id bytes} {
    o target [o kind [s index] index [s $index] space [s source] affinity [s after-rich]] payload [
        o kind [s media] id [s $id] presentation [s image] alt [s "literal $id"] asset [
            o kind [s inline] mime [s image/png] base64 [s [binary encode base64 -maxlen 0 $bytes]] sha256 [s [::spectral_sip_digest::hashBytes $bytes]]
        ]
    ]
}
proc nativeV2Path {} {return $::current_file}
oo::class create ::nativeV2CleanFault {
    variable hooks count
    constructor {h} {set hooks $h;set count 0}
    method place {r at} {incr count;if {$count==2} {error "injected clean refusal"};return [$hooks place $r $at]}
    method owns {r} {$hooks owns $r}
    method remove {r} {$hooks remove $r}
}
oo::class create ::nativeV2UncertainFault {
    variable hooks last
    constructor {h} {set hooks $h;set last {}}
    method place {r at} {$hooks place $r $at;set last $r;error "injected post-placement uncertainty"}
    method owns {r} {$hooks owns $r}
    method remove {r} {$hooks remove $r}
    method last {} {return $last}
}
proc realNativeTagProof {w logical} {
    set projection [::spectral_tk_protected::positions $w $logical {}]
    set retained [dict get $projection retained]
    set tags [lindex [::spectral_tk_protected::tagsAndMarks $w [dict get $projection coords]] 0]
    set hashes {}
    foreach atom $retained {
        lassign $atom offset kind name at
        if {$kind ne "image"} continue
        set photo [$w image cget $at -image]
        set proof [::spectral_tk_png_pixels::prepare [$photo data -format png]]
        dict set hashes $name [dict create rgba256 [dict get $proof pixelSha256]]
    }
    return [::spectral_tk_image_alt_versioned::verifyTags $tags $retained $hashes]
}
set checks 0;set messages {}
set dir [file normalize [file join [pwd] "native-v2-transaction-[pid]-[clock clicks]"]]
file mkdir $dir
set lease {};set hooks {};set fault {}
try {
    set current_file [file join $dir source.js];set spectral_subfolder .spectral
    set global_tagsonly 0;set all_tags {};set update_frozen 0
    set do_embed_images 0;set embedded_content_on_single_line 1
    foreach var {general_filenames sound_filenames image_filenames image_shrunk external_hyperrefs comment_tags comment_checksums global_all_verifiers global_all_generators global_verifier_tags global_generator_tags global_verifier_names global_generator_names} {array set $var {}}
    lassign [::fixtureV2Variants] a b changed
    set sample [dict get [::spectral_tk_png_pixels::prepare $a] pixelSha256]
    # Real decoder/re-encoder proof independent of synthetic models.
    set probe [image create photo -data $b -format png]
    check {[dict get [::spectral_tk_png_pixels::prepare [$probe data -format png]] pixelSha256] eq $sample} {physical Tk opaque PNG decoder preserves decoded samples across re-encoding}
    image delete $probe
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}bc\n";set raw [encoding convertto utf-8 "a${owl}bc\r\n"];writeBytes $current_file $raw
    text .source -background white -font {Courier 10};pack .source
    .source insert 1.0 $logical
    .source tag configure example-style -foreground blue
    .source tag add example-style 1.0 end-1c
    set oldCompanion [hlt:save .source savingToFile]
    set companionBytes [encoding convertto utf-8 "$oldCompanion\n"]
    if {$::tcl_platform(platform) eq "windows"} {set companionBytes [encoding convertto utf-8 [string map [list "\n" "\r\n"] "$oldCompanion\n"]]}
    writeBytes "$current_file.hlt" $companionBytes
    set bound [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .source [dict get $bound source] [dict get $bound companion]
    set lease [::spectral_tk_protected::Lease new .source $current_file {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} nativeV2Path ::spectral_tk_protected::nativeAtom ::spectral_tk_protected::nativeChildren]
    set hooks [::spectral_tk_native_image::Images new .source ::image_filenames ::image_shrunk]
    set snap [::spectral_tk_anchor::capture .source $current_file];set base [$lease inspect {}];set overview [::spectral_tk_image_overview::capture ::image_shrunk]
    set items [list [nativeV2Item 1.2 first-id $a] [nativeV2Item 1.2 second-id $b]]
    set nonce [string repeat 1 32]
    set result [::spectral_tk_v2_image_transaction::execute .source $lease $hooks ::image_shrunk $snap $base $overview $items $nonce]
    check {[dict get $result insertedIds] eq {first-id second-id} && [llength [.source image names]]==2} {physical local v2 two-image transaction}
    set media [::spectral_tk_image_placement::actualMedia [::spectral_tk_anchor::capture .source $current_file]]
    check {[lmap item $media {lindex $item 2}] eq [list "spectral_sip_image_${nonce}_1" "spectral_sip_image_${nonce}_2"]} {physical image name/index and same-anchor order}
    check {[dict size [realNativeTagProof .source $logical]]==2} {physical v2 exact decoded tag spans}
    check {[.source get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $raw && [read_file_contents "$current_file.hlt"] eq $companionBytes} {physical exact source and companion unmodified}
    # Guarded current-name candidate in both I/EI forms, no actual
    # disk Save authorized by this proof fixture.
    set candidates {}
    foreach embed {0 1} {
        set do_embed_images $embed
        set candidate [hlt:save .source savingToFile]
        set proofBytes [::spectral_tk_sip_save::plan .source $current_file [$lease inspect {}] $candidate]
        check {[string length $proofBytes]>0} {physical guarded v2 I/EI Save candidate verified}
        lappend candidates $candidate
    }
    foreach rec [lreverse [dict get $result applied]] {$hooks remove $rec}
    check {[$lease inspect {}] eq $base && [::spectral_tk_image_overview::capture ::image_shrunk] eq $overview} {physical exact owned reverse removal preserves prior state}
    # Clean second placement failure with actual native first image.
    set fault [::nativeV2CleanFault new $hooks];set nonce [string repeat 2 32]
    check {[catch {::spectral_tk_v2_image_transaction::execute .source $lease $fault ::image_shrunk $snap $base $overview $items $nonce} msg opts] &&
        [dict get $opts -errorcode] eq {SIPTK IMAGE_TRANSACTION_REFUSED}} {physical injected clean refusal}
    check {[$lease inspect {}] eq $base && [::spectral_tk_image_overview::capture ::image_shrunk] eq $overview} {physical clean rollback exact prior}
    $fault destroy;set fault {}
    # Local fault after a verified native placement is uncertain, not
    # reported as successful or blindly deleted by the transaction.
    set fault [::nativeV2UncertainFault new $hooks];set nonce [string repeat 3 32]
    check {[catch {::spectral_tk_v2_image_transaction::execute .source $lease $fault ::image_shrunk $snap $base $overview [lrange $items 0 0] $nonce} msg opts] &&
        [dict get $opts -errorcode] eq {SIPTK IMAGE_TRANSACTION_UNCERTAIN}} {physical post-placement uncertainty reported}
    check {[file exists [file join $dir .spectral "sip-$nonce-0001.png"]] && [llength [.source image names]]==1} {physical uncertain asset and cell retained}
    # Explicit local cleanup of our disposable proved owned fixture,
    # not automatic product recovery.
    set rec [$fault last];check {[$hooks owns $rec] && [$hooks remove $rec]} {explicit local owned fixture cleanup}
    $fault destroy;set fault {}
    # One physical alpha case, including invisible RGB. Exact sample
    # equality is mandatory for success; loss by Tk must not yield a
    # verified receipt or source mutation.
    set alpha [::fixtureV2Png 00112233004455668000778899ffaabbccff 6]
    set alphaExpected [dict get [::spectral_tk_png_pixels::prepare $alpha] pixelSha256]
    set nonce [string repeat 4 32]
    set alphaResult {}
    if {[catch {set alphaResult [::spectral_tk_v2_image_transaction::execute .source $lease $hooks ::image_shrunk $snap $base $overview [list [nativeV2Item 1.2 alpha-id $alpha]] $nonce]} msg opts]} {
        set ec [dict get $opts -errorcode]
        check {$ec in {{SIPTK IMAGE_TRANSACTION_REFUSED} {SIPTK IMAGE_TRANSACTION_UNCERTAIN}} && ![llength [.source image names]] &&
            [.source get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $raw} {physical native alpha refusal is explicit and source-safe}
        if {$ec eq {SIPTK IMAGE_TRANSACTION_UNCERTAIN}} {
            check {[file exists [file join $dir .spectral "sip-$nonce-0001.png"]]} {physical alpha uncertainty retains original stage}
        }
        puts "Native alpha sample representation: safely refused ($ec)."
    } else {
        set proof [realNativeTagProof .source $logical]
        check {[dict size $proof]==1 && [dict get [lindex [dict values $proof] 0] pixelSha256] eq $alphaExpected} {physical alpha including invisible RGB exactly preserved}
        foreach rec [lreverse [dict get $alphaResult applied]] {$hooks remove $rec}
        check {[$lease inspect {}] eq $base && [::spectral_tk_image_overview::capture ::image_shrunk] eq $overview} {physical alpha exact owned rollback}
        puts "Native alpha sample representation: exact decoded samples preserved."
    }
    $hooks destroy;set hooks {};$lease destroy;set lease {}
    foreach candidate $candidates {
        if {[winfo exists .restored]} {destroy .restored}
        text .restored -background white -font {Courier 10};pack .restored
        hlt:restore .restored $candidate loadingFromFile strictRestore
        set proof [realNativeTagProof .restored $logical]
        check {[dict size $proof]==2 && [.restored get 1.0 end-1c] eq $logical} {physical strict v2 I/EI tag/sample roundtrip}
    }
    check {[read_file_contents $current_file] eq $raw && [read_file_contents "$current_file.hlt"] eq $companionBytes} {original source+HLT physically unchanged throughout}
    puts "Native Tk v2 local image transaction: $checks assertions (actual physical Tk; no remote grant)."
} finally {
    if {$fault ne ""} {catch {$fault destroy}}
    if {$hooks ne ""} {catch {$hooks destroy}}
    if {$lease ne ""} {catch {$lease destroy}}
    catch {destroy .}
    file delete -force $dir
}
