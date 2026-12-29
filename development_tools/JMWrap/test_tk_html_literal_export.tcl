# Actual shipped Tcl HTML exporter; no browser or native Tk claim.
# Full original text:toHtmlGeneral body executes on synthetic literal
# source/style records with no external assets or remote service.
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
set f [open [file join $here spectral_on_barebones.tk] r]
fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {append body $line "\n";if {[info complete $body]} {uplevel #0 $body;return}}
    error "incomplete actual $name"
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
set default_font {Courier 10};set default_foreground black;set default_background white
set embedNotes 1;set doExportButtonsToHtml 1
array set external_hyperrefs {}
proc get_current_filename {} {return fixture.js}
proc addToStatus args {}
proc winfo args {error "native colour lookup unavailable"}
proc fullExport {save {name fixture.html}} {return [text:toHtmlGeneral $save . $name 0 0 0 0 0]}
proc contains {haystack needle} {expr {[string first $needle $haystack]>=0}}
proc editorHtml {out} {
    set opening {<div id="editor" contenteditable=true><pre id='vimCodeElement'><!--Spectral source begins-->}
    set end {</pre></div>}
    set a [string first $opening $out]
    if {$a<0} {error "missing exact editor opening"}
    incr a [string length $opening]
    set z [string first $end $out $a]
    if {$z<0} {error "missing exact editor closing"}
    return [string range $out $a [expr {$z-1}]]
}
# Old actual emitter decoded source entities and injected raw style metadata.
set tag {hostile "><script data-fixture=style>NO_EXECUTION</script>}
set font [list {family ";</style><script data-fixture=font>NO_EXECUTION</script>} 10 bold underline]
set data "\n\t literal &lt; &amp; &#60; < > \u03b8\u6f22\r\ntrailing  "
set style [list {$w} tag configure $tag -foreground blue -font $font -elide 1 -tabs {8 16} -underline 0 -overstrike 0]
set save [list exec $style {} tagon $tag 1.0 text $data 1.0 tagoff $tag 3.10]
set html [fullExport $save]
set mapped [spectral_html_className $tag]
check {[contains $html {&amp;lt; &amp;amp; &amp;#60; &lt; &gt;}] && [contains $html {&#13;}]} {actual text escapes literal entities, angle brackets and CR once}
check {![contains $html {<script data-fixture=style>}] && ![contains $html {<script data-fixture=font>}] && [contains $html "class=\"$mapped\""] && [contains $html ".$mapped \{"]} {hostile style metadata cannot become raw markup; same CSS/class identity}
check {[editorHtml $html] eq "<span class=\"$mapped\">[html_preproc $data]</span>"} {editor contains exactly source and style span, no template whitespace}
check {![contains $html "display: none"] && [contains $html "font-weight: bold;"] && [contains $html "text-decoration-line: underline;"] && [contains $html "color: blue;"]} {valid native styles retained while elide/native-only styles cannot hide source}
foreach name [list keyword #abc cabc spectral_cls_23616263 {x y} {x"y} {\u03b8} {1lead} {}] {
    set id [spectral_html_className $name]
    check {[regexp {\A[A-Za-z_][A-Za-z0-9_-]*\Z} $id]} {CSS identifier safe}
    lappend ids $id
}
check {[llength $ids]==[llength [lsort -unique $ids]] && [spectral_html_className keyword] eq "keyword"} {identifier mapping collision-free and familiar safe names retained}
check {[transform_css -foreground {red; }] eq ""} {untrusted CSS colour refused}
check {[transform_css -background #123456] eq "background-color: #123456;" && [transform_css -borderwidth 2] eq "border-width: 2px;" && [transform_css -relief raised] eq "border-style: outset;"} {valid colour/distance/relief mapped to CSS}
check {[transform_css -font {Courier -12 bold italic}] eq {font-family: "Courier"; font-size: 12px; font-weight: bold; font-style: italic;}} {negative native pixel font size and weight mapped safely}
check {[transform_css -offset -2p] eq "vertical-align: -2pt;" && [transform_css -lmargin1 08] eq "margin-left: 08px;" && [transform_css -underline 0] eq "" && [transform_css -tabs 8] eq ""} {negative offset and leading-zero dimensions parsed without crash, unsupported/false styles omitted}
check {[transform_css -foreground {red;display:none}] eq "" && [transform_css -borderwidth {1px;display:none}] eq "" && [transform_css -font {Courier 12;display:none}] ne ""} {CSS value boundaries cannot create declarations from invalid inputs}
set textOnly [fullExport [list text "\nabc\n  " 1.0]]
check {[editorHtml $textOnly] eq "\nabc\n  " && ![contains $textOnly ".$mapped \{"]} {new plain export has exact leading/trailing whitespace and no prior tag CSS}
set two [list exec [list {$w} tag configure zlow -foreground red] {} exec [list {$w} tag configure ahigh -foreground blue] {} tagon zlow 1.0 tagon ahigh 1.0 text x 1.0 tagoff zlow 1.1 tagoff ahigh 1.1]
set ordered [fullExport $two]
set decorated [fullExport [list exec [list {$w} tag configure decorated -font {Courier 10 underline} -overstrike 1] {} text x 1.0]]
check {[contains $decorated "text-decoration-line: line-through underline;"]} {combined font and tag decoration retained}
check {[string first {.zlow} $ordered]>=0 && [string first {.zlow} $ordered]<[string first {.ahigh} $ordered]} {CSS low then high exactly}
# Safe defaults/title (still no rich media/nav claims).
set default_font [list {default "</style><script data-fixture=default>NO_EXECUTION</script>} 12]
set default_background {white; </script><script data-fixture=background>NO_EXECUTION</script>}
set default_foreground {black; </style><script data-fixture=foreground>NO_EXECUTION</script>}
set name {title </title><script data-fixture=title>NO_EXECUTION</script>}
# Exporter receives path-like output; title is derived from last slash.
set name {fixture "><script data-fixture=title>}
set defaults [fullExport [list text source 1.0] $name]
foreach marker {default background foreground title} {
    check {![contains $defaults "<script data-fixture=$marker>"]} {defaults/title cannot expose raw markup}
}
check {[contains $defaults {&lt;script data-fixture=title&gt;}] && [editorHtml $defaults] eq "source"} {title/source escaped and defaults use safe fallbacks}
# Actual live note branch still selects the mapped style class. Test a
# literal note asset, not untrusted rich navigation/path interpolation.
set noteDir [file normalize [file join [pwd] "html-note-fixture-[pid]-[clock clicks]"]]
file mkdir $noteDir
try {
    set notePath [file join $noteDir note.txt]
    set f [open $notePath wb];puts -nonewline $f {literal note};close $f
    array set general_filenames [list .fixture.note $notePath]
    array set sound_filenames {}
    array set comment_tags [list .fixture.note $tag]
    array set global_generator_tags {}
    array set global_verifier_tags {}
    namespace eval base64 {}
    proc base64::encode {data} {binary encode base64 $data}
    proc guid {} {return fixtureuid}
    set rich [fullExport [list exec $style {} tagon $tag 1.0 text x 1.0 tagoff $tag 1.1 window .fixture.note 1.1]]
    set encoded [binary encode base64 {literal note}]
    check {[contains $rich "data-spectral-select=\"$mapped\""] && [contains $rich {onclick="return spectralNote(this);"}] && [contains $rich $encoded] && ![contains $rich {<script data-fixture=style>}]} {actual note selection references mapped CSS style and literal note data preserved}
} finally {file delete -force $noteDir}
check {[catch {html_preproc "bad\x00text"}]} {NUL source refuses lossy HTML projection}
# Optional independent HTML parser fixture written only to caller's
# disposable audit path; core invocation has no additional output file.
if {[llength $argv]} {
    set dir [lindex $argv 0]
    file mkdir $dir
    set f [open [file join $dir styled.html] w];fconfigure $f -encoding utf-8 -translation lf;puts -nonewline $f $html;close $f
    set f [open [file join $dir expected.txt] wb];puts -nonewline $f [encoding convertto utf-8 $data];close $f
}
puts "Tk literal HTML source/style export: $checks assertions (actual full legacy exporter)."
