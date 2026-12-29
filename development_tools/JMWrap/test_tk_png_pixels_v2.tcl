# Fixed actual typed Node/Tcl bridge and separate explicit v2 codec.
# Independent tiny PNG writer and raw RGBA expected hash. No widgets.
source [file join [file dirname [info script]] spectral_tk_image_alt_versioned.tcl]
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc chunk {kind bytes} {
    set body "$kind$bytes"
    return "[binary format I [string length $bytes]]$body[binary format I [zlib crc32 $body]]"
}
proc png {raw color} {
    set ihdr [binary format IIccccc 2 2 8 $color 0 0 0]
    return "[binary decode hex 89504e470d0a1a0a][chunk IHDR $ihdr][chunk IDAT [zlib compress $raw]][chunk IEND {}]"
}
set checks 0
# Two identical RGBA pixels rows via filter0 and per-row Sub filter1;
# RGB version omits all opaque alphas.
set a [png [binary decode hex 00112233ff445566ff00778899ffaabbccff] 6]
set b [png [binary decode hex 01112233ff3333330001778899ff33333300] 6]
set c [png [binary decode hex 0011223344556600778899aabbcc] 2]
set d [png [binary decode hex 00112233ff445566ff00778899ffaabbcdff] 6]
set rgba [binary decode hex 112233ff445566ff778899ffaabbccff]
set expected [::spectral_sip_digest::hashBytes "spectral-png-rgba-v2\x00[binary format II 2 2]$rgba"]
set pa [::spectral_tk_png_pixels::prepare $a]
set pb [::spectral_tk_png_pixels::prepare $b]
set pc [::spectral_tk_png_pixels::prepare $c]
set pd [::spectral_tk_png_pixels::prepare $d]
check {[dict get $pa pixelSha256] eq $expected && [dict get $pb pixelSha256] eq $expected && [dict get $pc pixelSha256] eq $expected} {independent decoded RGBA hash across filter and color type}
check {[dict get $pd pixelSha256] ne $expected && [dict get $pa originalSha256] ne [dict get $pb originalSha256]} {changed sample differs, source byte hashes remain exact}
check {[dict get $pa width]==2 && [dict get $pa height]==2 && [dict get $pa pixels]==4} {typed bounded dimensions}
set tag2 [::spectral_tk_image_alt_versioned::encodeV2 img {literal alt & text} $expected]
check {[::spectral_tk_image_alt_versioned::decode $tag2] eq [dict create id img alt {literal alt & text} version 2 digestKind rgba256 pixelSha256 $expected]} {explicit versioned pixel tag}
check {[catch {::spectral_tk_image_alt::decode $tag2}]} {old v1 consumers still refuse unrecognized v2}
set va [::spectral_tk_image_alt_versioned::verifyBytes $tag2 $a]
set vb [::spectral_tk_image_alt_versioned::verifyBytes $tag2 $b]
set vc [::spectral_tk_image_alt_versioned::verifyBytes $tag2 $c]
check {[dict get $va canonicalSha256] ne [dict get $vb canonicalSha256] && [dict get $va pixelSha256] eq [dict get $vb pixelSha256] && [dict get $vc pixelSha256] eq $expected} {transport proof separate from decoded proof}
set tag1 [::spectral_tk_image_alt::encode img alt [dict get $va canonicalSha256]]
check {[dict get [::spectral_tk_image_alt_versioned::decode $tag1] version]==1} {original v1 codec unchanged}
check {[dict get [::spectral_tk_image_alt_versioned::verifyBytes $tag1 $a] canonicalSha256] eq [dict get $va canonicalSha256]} {original transport proof exact}
check {[catch {::spectral_tk_image_alt_versioned::verifyBytes $tag1 $b}]} {v1 never silently redefined to pixel equality}
check {[catch {::spectral_tk_image_alt_versioned::verifyBytes $tag2 $d}]} {v2 refuses changed sample}
set legacyOther [::spectral_tk_image_alt::encode legacy-other old [dict get $va canonicalSha256]]
set atoms {{0 image first 1.0} {1 image second 1.1}}
set tags [list [list $tag2 {} {0 1} {}] [list $legacyOther {} {1 2} {}]]
set typed [dict create first [dict create rgba256 $expected transport [dict get $va canonicalSha256]] second [dict create transport [dict get $va canonicalSha256]]]
set tagProof [::spectral_tk_image_alt_versioned::verifyTags $tags $atoms $typed]
check {[dict size $tagProof]==2 && [dict get $tagProof first version]==2 && [dict get $tagProof second version]==1} {mixed versioned native span proof}
check {[catch {::spectral_tk_image_alt::verifyTags $tags $atoms [dict create first $expected second [dict get $va canonicalSha256]]}]} {legacy native span proof still rejects v2}
check {[catch {::spectral_tk_image_alt_versioned::verifyTags $tags $atoms [dict create first [dict create transport $expected] second [dict create transport [dict get $va canonicalSha256]]]}]} {v2 never accepts transport hash label}
set dup [::spectral_tk_image_alt::encode img old [dict get $va canonicalSha256]]
check {[catch {::spectral_tk_image_alt_versioned::verifyTags [list [lindex $tags 0] [list $dup {} {1 2} {}]] $atoms $typed}]} {same logical ID across versions refused}
set dump [list tagon $tag2 1.0 image first 1.0 tagoff $tag2 1.1 tagon $legacyOther 1.1 image second 1.1 tagoff $legacyOther 1.2]
set plan [::spectral_tk_image_alt_versioned::planDump $dump]
check {[dict size [dict get $plan images]]==2 && [dict get $plan images 2 tag] eq $tag2 && [dict get $plan images 5 version]==1} {versioned actual dump plan preserves tag identity}
check {[catch {::spectral_tk_image_alt::planDump $dump}]} {old unversioned dump proof still rejects v2}
set hlt [list P [list $tag2] S $tag2 EI [binary encode base64 -maxlen 0 $a] /S $tag2 P [list $legacyOther] S $legacyOther I old.png /S $legacyOther]
set plan [::spectral_tk_image_alt_versioned::planHlt $hlt]
check {[dict size [dict get $plan images]]==2 && [dict get $plan images 3 tag] eq $tag2 && [dict get $plan images 7 version]==1} {versioned ordinary HLT plan no grammar change}
check {[catch {::spectral_tk_image_alt::planHlt $hlt}]} {old unversioned HLT proof still rejects v2}

foreach bad [list [string map {rgba256 sha256} $tag2] [string map {v2 v3} $tag2] [string map {.rgba256. .} $tag2] "$tag2.extra"] {
    check {[catch {::spectral_tk_image_alt_versioned::decode $bad}]} {unknown or ambiguous tag version refused}
}
proc str x {list string $x}
proc num x {list integer $x}
set response [list object [dict create format [str spectral-png-rgba-v2] originalSha256 [str [dict get $pa originalSha256]] originalBytes [num [string length $a]] pixelSha256 [str $expected] width [num 2] height [num 2] pixels [num 4]]]
check {[::spectral_tk_png_pixels::verify $a $response] eq $pa} {closed typed receipt independent input binding}
foreach {field val} [list originalSha256 [str [string repeat 0 64]] originalBytes [num 5] pixelSha256 [str not-a-hash] width [num 1] height [num 1] pixels [num 3] format [str other] extra [str data]] {
    set q [::spectral_sip::data $response];dict set q $field $val
    check {[catch {::spectral_tk_png_pixels::verify $a [list object $q]}]} "forged receipt $field refused"
}
check {[catch {::spectral_tk_png_pixels::prepare {not png}}]} {malformed request refused}
puts "Tk fixed PNG pixel bridge and explicit v2 tag: $checks assertions; no consumer or grant change."
