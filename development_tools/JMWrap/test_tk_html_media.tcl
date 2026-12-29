# Actual full Tcl exporter with real disposable note/media files.
# Browser-independent output and isolated actual generated JS contract.
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
set f [open [file join $here spectral_on_barebones.tk] r]
fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {append body $line "\n";if {[info complete $body]} {uplevel #0 $body;return}}
}
foreach name {html_preproc spectral_html_className spectral_html_cssString spectral_html_cssColor spectral_html_cssDistance
    hlt:tagOptions hlt:parseTagSpec transform_css create_css text:toHtmlGeneral lremove K read_file_contents get_file_extension
    spectral_html_attr spectral_html_jsString spectral_html_anchorId spectral_html_urlPath spectral_html_localURL
    spectral_html_safeLink spectral_html_sameDocument spectral_html_navKind spectral_html_lineNumber spectral_html_navPlan spectral_html_imageAltPlan
    spectral_html_navTargetOpen spectral_html_navWrap spectral_html_navLineOpen spectral_html_navText
    spectral_html_assetType spectral_html_rasterType spectral_html_assetBytes spectral_html_assetKey spectral_html_assetId spectral_html_encodeBytes
    spectral_html_copyAsset spectral_html_assetURL spectral_html_atomAttrs spectral_html_mediaAtom spectral_html_noteAtom} {loadActual $name}
set checks 0
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc contains {hay needle} {expr {[string first $needle $hay]>=0}}
proc putBytes {p b} {set f [open $p wb];puts -nonewline $f $b;close $f}
proc getBytes {p} {set f [open $p rb];set b [read $f];close $f;return $b}
set default_font {Courier 10};set default_background white;set default_foreground black
set embedNotes 1;set doExportButtonsToHtml 1
array set external_hyperrefs {}
array set image_filenames {};array set general_filenames {};array set sound_filenames {}
array set comment_tags {};array set global_generator_tags {};array set global_verifier_tags {}
proc get_current_filename {} {return fixture.js}
proc addToStatus args {}
proc tk_messageBox args {set ::warning $args;return ok}
proc winfo args {error "native colour lookup unavailable"}
namespace eval base64 {}
proc base64::encode {data} {binary encode base64 $data}
if {[llength $argv]} {set audit [file normalize [lindex $argv 0]];file mkdir $audit}
proc savePair {name html expected} {
    if {![info exists ::audit]} return
    putBytes [file join $::audit "$name.html"] [encoding convertto utf-8 $html]
    putBytes [file join $::audit "$name.txt"] [encoding convertto utf-8 $expected]
}
proc fullMedia {save folder {absolute 0}} {return [text:toHtmlGeneral $save $folder fixture.html $absolute 0 1 0 0]}
proc editorHtml {out} {
    set opening {<div id="editor" contenteditable=true><pre id='vimCodeElement'><!--Spectral source begins-->}
    set end {</pre></div>}
    set a [string first $opening $out];if {$a<0} {error "missing editor opening"};incr a [string length $opening]
    set z [string first $end $out $a];return [string range $out $a [expr {$z-1}]]
}
set dir [file normalize [file join [pwd] "html-media-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set note [file join $dir {note ' & ` name.txt}]
    set noteBytes [encoding convertto utf-8 {indexentry<script data-fixture=note>NO_EXECUTION</script>}]
    putBytes $note $noteBytes
    set general_filenames(.note) $note
    set htmlNote [file join $dir note.html]
    set htmlBytes [encoding convertto utf-8 {<p>literal <b>rich</b></p><script>throw "NEVER_EXECUTE";</script>}]
    putBytes $htmlNote $htmlBytes;set general_filenames(.html) $htmlNote
    set tsv [file join $dir note.tsv];set tsvBytes [encoding convertto utf-8 "a\t<script>NO_EXECUTION</script>\n"]
    putBytes $tsv $tsvBytes;set general_filenames(.tsv) $tsv
    set binary [file join $dir raw.blob];set binaryBytes [binary format H* ff000124]
    putBytes $binary $binaryBytes;set general_filenames(.bin) $binary
    set png [file join $dir {picture & ` name.png}]
    set pngBytes [binary decode base64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=]
    putBytes $png $pngBytes;set image_filenames(photo) $png
    set audio [file join $dir {sound ' & ` name.mp3}]
    set audioBytes [binary format H* 49443304000000000000]
    putBytes $audio $audioBytes;set sound_filenames(.audio) $audio
    set svg [file join $dir diagram.svg];set svgBytes [encoding convertto utf-8 {<svg xmlns="http://www.w3.org/2000/svg"><script>NO_EXECUTE</script></svg>}]
    putBytes $svg $svgBytes;set image_filenames(vector) $svg
    set tag {literal style " [x]}
    set comment_tags(.note) $tag
    set save [list exec [list {$w} tag configure $tag -foreground blue] {} tagon $tag 1.0 text "left\n" 1.0         window .note 2.0 image photo 2.1 window .html 2.2 window .tsv 2.3 window .bin 2.4 window .audio 2.5 image vector 2.6         text "right &lt;  " 2.7 tagoff $tag 2.18]
    set html [fullMedia $save $dir]
    set editor [editorHtml $html]
    check {[contains $html {<nav aria-label="Media index">}] && ![contains $editor {<nav}] && ![contains $html {<script data-fixture=note>}]} {actual index outside source and indexentry markup escaped}
    check {[contains $editor "data-message=\"[spectral_html_encodeBytes $noteBytes]\""] && [contains $editor {class="note-button"}] &&
        [contains $editor {data-spectral-format="html"}] && [contains $editor "data-message=\"[spectral_html_encodeBytes $htmlBytes]\""] &&
        [contains $editor {data-spectral-format="tsv"}] && [contains $editor "data-message=\"[spectral_html_encodeBytes $tsvBytes]\""]} {note HTML TSV original bytes retained using active web-compatible data-message}
    check {[contains $editor "src=\"data:image/png;base64,[spectral_html_encodeBytes $pngBytes]\""] &&
        [contains $editor "data-spectral-src=\"data:audio/mpeg;base64,[spectral_html_encodeBytes $audioBytes]\""] &&
        [contains $editor "data-spectral-src=\"data:application/octet-stream;base64,[spectral_html_encodeBytes $binaryBytes]\""] &&
        [contains $editor "data-spectral-src=\"data:application/octet-stream;base64,[spectral_html_encodeBytes $svgBytes]\""]} {exact raster/audio and unsupported/binary bytes safely represented}
    check {[regexp -all {<button[^>]*></button>} $editor]==6 && ![contains $editor {</pre>}] && [contains $editor {contenteditable="false"}] &&
        [contains $editor {onclick="return spectralAttachment(this);"}] &&
        [contains $editor {onclick="return spectralNote(this);"}]} {inline zero-text controlled atoms, no source PRE breaks or inline interpolated payload}
    check {[contains $editor "data-spectral-select=\"[spectral_html_className $tag]\""]} {actual note selection maps typed class reference}
    savePair embedded $html "left\nright &lt;  "
    set again [fullMedia $save $dir]
    check {[editorHtml $again] eq $editor} {unchanged embedded rich export deterministic}
    set embedNotes 0
    set output [file join $dir assets];file mkdir $output
    set copied [fullMedia $save $output]
    set copiedAgain [fullMedia $save $output]
    check {[editorHtml $copied] eq [editorHtml $copiedAgain]} {external asset export stable source/labels/filenames on repeated export}
    check {[contains $copied {./spectral_asset_}] && ![contains $copied {picture & ` name.png}] && [contains $copied {download="note &#39; &amp; ` name.txt"}]} {safe generated copy paths and original download name escaped}
    set originals [list $noteBytes $htmlBytes $tsvBytes $binaryBytes $pngBytes $audioBytes $svgBytes]
    set seen {}
    foreach p [glob -directory $output spectral_asset_*] {
        lappend seen [getBytes $p]
    }
    foreach payload $originals {check {$payload in $seen} {copied asset retains complete original bytes}}
    check {[llength $seen]==7} {each unique external artifact generated once and reused}
    check {[regexp {href="\./spectral_asset_[^"]+\.bin" download="note\.html"} $copied]} {external HTML note copies have inert binary path and original suggested download name}
    set misleading [spectral_html_mediaAtom spectral_test "not raster" bogus.png {<script>literal</script>} $dir 1 0 1]
    check {[contains $misleading {data-spectral-kind="download"}] && [contains $misleading [spectral_html_encodeBytes {<script>literal</script>}]] && ![contains $misleading {<img}]} {mislabelled raster kept as inert exact bytes}
    savePair copied $copied "left\nright &lt;  "
    set one [binary format H* 5a8b2df783550f36];set two [binary format H* 181d4af30e385dd3]
    check {$one ne $two && [spectral_html_assetKey $one] eq [spectral_html_assetKey $two]} {real equal-length CRC collision fixture}
    set url1 [spectral_html_copyAsset $output $one bin 0]
    set path1 [file join $output [file tail $url1]]
    set before [::spectral_tk_source_guard::rawSnapshot $path1 0 9999]
    set url2 [spectral_html_copyAsset $output $two bin 0]
    check {$url1 ne $url2 && [getBytes $path1] eq $one && [getBytes [file join $output [file tail $url2]]] eq $two} {CRC hint collision never replaces different existing asset}
    check {[spectral_html_copyAsset $output $one bin 0] eq $url1 && [dict get $before identity] eq [dict get [::spectral_tk_source_guard::rawSnapshot $path1 0 9999] identity]} {exact existing external file reused untouched}
    check {[catch {fullMedia [list window .unmapped 1.0] $output}]} {unmapped attachment refuses export instead of dropping content}
    if {$::tcl_platform(platform) eq "unix"} {
        set linked [file join $dir linked.png];file link -symbolic $linked $png
        check {[catch {spectral_html_assetBytes $linked}]} {symlink asset refused before reading}
        set pipe [file join $dir {|literal [error MUST_NOT_EXECUTE].txt}]
        putBytes $pipe {ordinary bytes}
        set cwd [pwd];cd $dir
        try {check {[spectral_html_assetBytes [file tail $pipe]] eq "ordinary bytes"} {leading pipe filename read as literal file, not Tcl pipeline}} finally {cd $cwd}
    }
    set start [expr {[string first {<script type="text/javascript">} $html]+[string length {<script type="text/javascript">}]}]
    set stop [string first {</script>} $html $start]
    set jsFile [file join $dir actual.js]
    putBytes $jsFile [encoding convertto utf-8 [string range $html $start [expr {$stop-1}]]]
    set fullFile [file join $dir actual.html]
    putBytes $fullFile [encoding convertto utf-8 $html]
    set result [exec node [file join $here test_html_media_contract.cjs] $jsFile $fullFile]
    check {[contains $result "actual inert media and preview JS contract passed"]} {actual generated viewer tested in isolated VM}
} finally {file delete -force $dir}
puts "Tk HTML media: $checks assertions (actual exporter and isolated generated preview contract)."
