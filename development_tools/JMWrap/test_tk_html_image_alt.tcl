# Run the existing actual full exporter fixture, then semantic image tags
# on independent disposable assets. Browser/physical Tk not exercised.
source [file join [file dirname [info script]] test_tk_html_media.tcl]
set spectral_module_dir [file dirname [file normalize [info script]]]
source [file join $spectral_module_dir spectral_tk_image_alt_tag.tcl]
source [file join $spectral_module_dir spectral_sip_tk_png_preflight.tcl]
set baseCount $checks
set dir [file normalize [file join [pwd] "html-image-alt-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set png [binary decode base64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==]
    set sha [::spectral_sip_digest::hashBytes $png]
    set alt {Image & "description" with {literal}}
    set id stable-image
    set asset [list object [dict create kind [list string inline] mime [list string image/png] base64 [list string [binary encode base64 -maxlen 0 $png]] sha256 [list string $sha]]]
    set payload [list object [dict create kind [list string media] presentation [list string image] alt [list string $alt] asset $asset]]
    set prepared [::spectral_tk_png_preflight::prepare $payload $id]
    set tag [::spectral_tk_image_alt::encode $id $alt [dict get $prepared canonicalSha256]]
    set path [file join $dir sample.png];putBytes $path $png;set image_filenames(photo) $path
    set embedNotes 1
    set save [list text {left } 1.0 exec [list {$w} tag configure $tag] {} tagon $tag 1.5 image photo 1.5 tagoff $tag 1.6 text {right &} 1.6]
    set html [fullMedia $save $dir];set editor [editorHtml $html]
    set targetId "spectral_tk_media_[::spectral_tk_image_alt::encodePart $id]"
    check {[contains $editor "id=\"$targetId\""] && [contains $editor "alt=\"[spectral_html_attr $alt]\""] && [contains $editor "aria-label=\"[spectral_html_attr $alt]\""]} {literal semantic label and stable namespaced image id}
    check {[contains $editor "src=\"data:image/png;base64,[spectral_html_encodeBytes [dict get $prepared bytes]]\""]} {canonical sanitized PNG export}
    set removed [regsub -all {<img[^>]*>} $editor {} plain]
    check {$removed==1 && $plain eq {left right &amp;}} {exact literal source separated from image and alt metadata}
    check {![contains $editor $tag] && ![contains $html [spectral_html_className $tag]]} {semantic no-style tag not exported as opaque style wrapper}
    check {[getBytes $path] eq $png} {original local asset bytes unchanged}
    savePair semantic_image_alt $html {left right &}
    set again [fullMedia $save $dir];check {[editorHtml $again] eq $editor} {stable repeat}
    set empty [::spectral_tk_image_alt::encode empty-image {} [dict get $prepared canonicalSha256]]
    set noAlt [list tagon $empty 1.0 image photo 1.0 tagoff $empty 1.1]
    check {[contains [editorHtml [fullMedia $noAlt $dir]] {alt=""}]} {preserve deliberately empty alt}
    foreach bad [list [list tagon $tag 1.0 text X 1.0 image photo 1.1 tagoff $tag 1.2] \
        [list tagon $tag 1.0 image photo 1.0 tagoff $tag 1.2] [list tagon $tag 1.0 image photo 1.0] \
        [list tagon $tag 1.0 image photo 1.0 tagoff $tag 1.1 tagon $tag 1.2 image photo 1.2 tagoff $tag 1.3] \
        [list exec [list {$w} tag configure $tag -foreground red] {} tagon $tag 1.0 image photo 1.0 tagoff $tag 1.1]] {
        check {[catch {fullMedia $bad $dir}]} {malformed semantic range or style refused}
    }
    set stale [::spectral_tk_image_alt::encode $id $alt [string repeat 0 64]]
    set embedNotes 0;set folder [file join $dir output];file mkdir $folder
    check {[catch {fullMedia [list tagon $stale 1.0 image photo 1.0 tagoff $stale 1.1] $folder}]} {stale pixel digest refuses preflight}
    check {![llength [glob -nocomplain -directory $folder *]] && [getBytes $path] eq $png} {no external assets written on stale refusal}
    set copied [fullMedia $save $folder]
    check {[contains [editorHtml $copied] "alt=\"[spectral_html_attr $alt]\""] && [llength [glob -directory $folder spectral_asset_*]]==1} {safe external canonical image with preserved alt}
    puts "Tk semantic image alt HTML export: [expr {$checks-$baseCount}] assertions, actual full exporter, no new grant."
} finally {file delete -force $dir}
