# Pure metadata compatibility experiment, not actual native image insertion.
source [file join [file dirname [info script]] spectral_tk_image_alt_tag.tcl]
set count 0
proc check {condition} {global count;if {![uplevel 1 [list expr $condition]]} {error "Assertion failed: $condition"};incr count}
set sha [string repeat a 64]
set alt [encoding convertfrom utf-8 [binary decode hex 416c7420f09fa68920ceb1207b6e6f206576616c7d]]
set tag [::spectral_tk_image_alt::encode img-1 $alt $sha]
check {[dict get [::spectral_tk_image_alt::decode $tag] alt] eq $alt}
check {[::spectral_tk_image_alt::encode img-1 $alt $sha] eq $tag}
check {[dict get [::spectral_tk_image_alt::decode [::spectral_tk_image_alt::encode x "" $sha]] alt] eq ""}
check {[regexp {\Aspectral_media_v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*\.[a-f0-9]{64}\Z} $tag]}
foreach bad [list "spectral_media_v2.[join [lrange [split $tag .] 1 end] .]" "$tag.extra" [string replace $tag 18 18 "="]] {check {[catch {::spectral_tk_image_alt::decode $bad}]}}
foreach bad [list [list -bad $alt $sha] [list good {<tag>} $sha] [list good [string repeat a 1025] $sha] [list good $alt ABC]] {
    check {[catch {::spectral_tk_image_alt::encode {*}$bad}]}
}
set atoms {{3 image img1 1.3} {7 window btn1 1.7} {10 image img2 1.10}}
set tags [list [list ordinary {{-foreground red}} {0 2} {}] [list $tag {{-foreground {}}} {3 4} {}]]
set hashes [dict create img1 $sha img2 $sha]
set result [::spectral_tk_image_alt::verifyTags $tags $atoms $hashes]
check {[dict size $result]==1 && [dict get $result img1 alt] eq $alt}
foreach ranges {{3 5} {2 3} {7 8} {3 4 10 11} {} {3 3}} {
    check {[catch {::spectral_tk_image_alt::verifyTags [list [list $tag {} $ranges {}]] $atoms $hashes}]}
}
check {[catch {::spectral_tk_image_alt::verifyTags [list [list $tag {{-foreground red}} {3 4} {}]] $atoms $hashes}]}
check {[catch {::spectral_tk_image_alt::verifyTags [list [list $tag {} {3 4} {{<Button-1> unsafe}}]] $atoms $hashes}]}
check {[catch {::spectral_tk_image_alt::verifyTags $tags $atoms [dict create img1 [string repeat b 64]]}]}
check {[catch {::spectral_tk_image_alt::verifyTags [concat $tags [list [list $tag {} {10 11} {}]]] $atoms $hashes}]}
set other [::spectral_tk_image_alt::encode img-2 {Second explanation} $sha]
check {[catch {::spectral_tk_image_alt::verifyTags [concat $tags [list [list $other {} {3 4} {}]]] $atoms $hashes}]}
check {[dict size [::spectral_tk_image_alt::verifyTags [concat $tags [list [list $other {} {10 11} {}]]] $atoms $hashes]]==2}
puts "Tk image semantic metadata codec: $count pure assertions, no widget or grant."
