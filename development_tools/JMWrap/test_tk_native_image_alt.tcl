# Optional actual Tk display fixture. Tests existing HLT grammar and
# canonical transport/semantic v1 tag proof, not a remote insert grant.
set ::spectral_native_hlt_fixture_only 1
source [file join [file dirname [info script]] test_tk_native_hlt_literal.tcl]
unset ::spectral_native_hlt_fixture_only
source [file join [file dirname [info script]] spectral_tk_image_alt_tag.tcl]
source [file join [file dirname [info script]] spectral_sip_tk_png_preflight.tcl]
source [file join [file dirname [info script]] spectral_sip_tk_protected_state.tcl]
proc canonicalPhoto {bytes id alt} {
    set a [list object [dict create kind [list string inline] mime [list string image/png] base64 [list string [binary encode base64 -maxlen 0 $bytes]] sha256 [list string [::spectral_sip_digest::hashBytes $bytes]]]]
    set p [list object [dict create kind [list string media] presentation [list string image] alt [list string $alt] asset $a]]
    ::spectral_tk_png_preflight::prepare $p $id
}
proc nativeAltProof {w logical sha} {
    set projection [::spectral_tk_protected::positions $w $logical {}]
    set retained [dict get $projection retained]
    set coords [dict get $projection coords]
    set tags [lindex [::spectral_tk_protected::tagsAndMarks $w $coords] 0]
    set hashes {}
    foreach atom $retained {
        lassign $atom offset kind name at
        if {$kind eq "image"} {
            set p [$w image cget $at -image]
            set c [canonicalPhoto [$p data -format png] proof-image {}]
            check {[dict get $c canonicalSha256] eq $sha} {actual native photo canonical transport digest preserved}
            dict set hashes $name [dict get $c canonicalSha256]
        }
    }
    ::spectral_tk_image_alt::verifyTags $tags $retained $hashes
}
set checks 0;set messages {}
set dir [file normalize [file join [pwd] "native-image-alt-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set current_file [file join $dir source.js];set spectral_subfolder .spectral
    set global_tagsonly 0;set all_tags {};set update_frozen 0
    set do_embed_images 0;set embedded_content_on_single_line 1
    foreach var {general_filenames sound_filenames image_filenames image_shrunk external_hyperrefs comment_tags comment_checksums global_all_verifiers global_all_generators global_verifier_tags global_generator_tags global_verifier_names global_generator_names} {array set $var {}}
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a${owl}b\nbeta;"
    set raw [encoding convertto utf-8 "a${owl}b\r\nbeta;"];writeBytes $current_file $raw
    text .source -background white -font {Courier 10};pack .source
    .source insert 1.0 $logical
    set id native-image;set alt "Literal ${owl} image explanation"
    set png [binary decode base64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==]
    set pre [canonicalPhoto $png $id $alt]
    set photo [image create photo -data [dict get $pre bytes]]
    set path [file join $dir selected.png]
    # V1 denotes the exact saved transport encoding. Derive the tag
    # from actual materialized native PNG bytes, not pre-decode encoding.
    # V2 physical test separately checks decoded sample equivalence.
    set actualNative [$photo data -format png]
    set sha [dict get [canonicalPhoto $actualNative $id $alt] canonicalSha256]
    writeBytes $path $actualNative
    set image_filenames($photo) $path
    set at [hlt:strictAdvanceText .source 1.0 "a$owl"]
    .source image create $at -image $photo
    set tag [::spectral_tk_image_alt::encode $id $alt $sha]
    .source tag add $tag $at [.source index "$at + 1 indices"]
    set proof [nativeAltProof .source $logical $sha]
    check {[dict size $proof]==1 && [dict get [lindex [dict values $proof] 0] alt] eq $alt} {actual one-image alt span and literal metadata}
    foreach embed {0 1} {
        set do_embed_images $embed
        set hlt [hlt:save .source savingToFile]
        hlt:preflight $hlt 1
        if {[winfo exists .restored]} {destroy .restored}
        text .restored -background white -font {Courier 10};pack .restored
        hlt:restore .restored $hlt loadingFromFile strictRestore
        set proof [nativeAltProof .restored $logical $sha]
        check {[dict size $proof]==1 && [dict get [lindex [dict values $proof] 0] alt] eq $alt &&
            [dict get [lindex [dict values $proof] 0] id] eq $id} {actual native HLT no-style tag literal metadata roundtrip}
        check {[.restored get 1.0 end-1c] eq $logical && [read_file_contents $current_file] eq $raw} {exact supplementary Unicode source with CRLF remains unchanged}
        set again [hlt:save .restored savingToFile];hlt:preflight $again
    }
    puts "Native Tk image semantic metadata HLT: $checks assertions, actual real Tk photo/tag and literal source."
} finally {catch {destroy .};file delete -force $dir}
