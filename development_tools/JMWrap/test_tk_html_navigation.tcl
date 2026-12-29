# Actual full legacy Tcl HTML navigation exporter with disposable local
# references, fixed JS handlers and independently parsed output fixtures.
# No user PC access, network requests, native browser execution or scripts
# from embedded inputs executed.
set here [file dirname [file normalize [info script]]]
set f [open [file join $here spectral_on_barebones.tk] r]
fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "incomplete actual $name"
}
foreach name {html_preproc spectral_html_className spectral_html_cssString spectral_html_cssColor spectral_html_cssDistance
    hlt:tagOptions hlt:parseTagSpec transform_css create_css text:toHtmlGeneral lremove K read_file_contents
    spectral_html_attr spectral_html_jsString spectral_html_anchorId spectral_html_urlPath spectral_html_localURL
    spectral_html_safeLink spectral_html_sameDocument spectral_html_navKind spectral_html_lineNumber spectral_html_navPlan spectral_html_imageAltPlan
    spectral_html_navTargetOpen spectral_html_navWrap spectral_html_navLineOpen spectral_html_navText
    spectral_html_assetType spectral_html_rasterType spectral_html_assetBytes spectral_html_assetKey spectral_html_assetId spectral_html_encodeBytes
    spectral_html_copyAsset spectral_html_assetURL spectral_html_atomAttrs spectral_html_mediaAtom spectral_html_noteAtom} {loadActual $name}
set checks 0
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc contains {hay needle} {expr {[string first $needle $hay]>=0}}
set default_font {Courier 10};set default_background white;set default_foreground black
set embedNotes 1;set doExportButtonsToHtml 1
array set external_hyperrefs {}
proc get_current_filename {} {return $::current}
set current fixture.js
proc addToStatus args {}
proc tk_messageBox args {set ::warning $args;return ok}
proc winfo args {error "native colour lookup unavailable"}
namespace eval base64 {}
proc base64::encode {data} {binary encode base64 $data}
proc fullExport {save {walk 0}} {return [text:toHtmlGeneral $save . fixture.html 0 0 0 0 $walk]}
proc editorHtml {out} {
    set opening {<div id="editor" contenteditable=true><pre id='vimCodeElement'><!--Spectral source begins-->}
    set end {</pre></div>}
    set a [string first $opening $out];if {$a<0} {error "missing editor opening"};incr a [string length $opening]
    set z [string first $end $out $a];return [string range $out $a [expr {$z-1}]]
}
proc putBytes {p b} {set f [open $p wb];puts -nonewline $f $b;close $f}
proc savePair {name html expected} {
    if {![info exists ::audit]} {return}
    putBytes [file join $::audit "$name.html"] [encoding convertto utf-8 $html]
    putBytes [file join $::audit "$name.txt"] [encoding convertto utf-8 $expected]
}
if {[llength $argv]} {set audit [file normalize [lindex $argv 0]];file mkdir $audit}
# Actual former source-loss/injection regression: invalid URL remains
# literal text, never placed in an attribute.
set malicious {https://example.test/" data-fixture="injected}
set bad [fullExport [list tagon link 1.0 text $malicious 1.0 tagoff link 1.43]]
check {[contains $bad {data-spectral-nav-state="unsafe-url"}] && ![contains $bad {href="https://example.test/}] && [contains [editorHtml $bad] [html_preproc $malicious]]} {unsafe direct URL inert and literal source visible}
savePair injected-link $bad $malicious
set safe {https://example.test/a?x=1&y=2#part}
set split [string range $safe 0 12];set rest [string range $safe 13 end]
set good [fullExport [list tagon link 1.0 text $split 1.0 tagon keyword 1.13 text $rest 1.13 tagoff keyword 1.40 tagoff link 1.40]]
check {[contains $good "href=\"[spectral_html_attr $safe]\""] && [contains $good {class="keyword"}] && [contains [editorHtml $good] [html_preproc $split]] && [contains [editorHtml $good] [html_preproc $rest]]} {actual safe URL clickable across ordinary style boundaries with intact code}
savePair safe-link $good $safe
foreach url {javascript:alert(1) data:text/html,x {http://} {https://user@evil.test/x} {https://a.test/a b} {https://a.test/\x} {https://a.test/"x}} {
    check {[spectral_html_safeLink $url] eq ""} {non-HTTP scheme, invalid or credential/unsafe URLs refused}
}
check {[spectral_html_safeLink HTTPS://example.test/path] eq "HTTPS://example.test/path"} {case-insensitive HTTPS allowed}
# Target name is an opaque ID, not markup or JS. Split fragments share
# one id and data group. A local href uses that same mapped identifier.
set word {example data-fixture=injected "><script data-fixture=anchor>}
set mapped [spectral_html_anchorId $word]
set targetTag "target_$word";set hyperTag "hyperref_$word"
set source "alpha beta\nrefer"
set marked [fullExport [list tagon $targetTag 1.0 text {alpha } 1.0 tagon style 1.6 text "beta\n" 1.6 tagoff style 2.0 tagoff $targetTag 2.0 tagon $hyperTag 2.0 text refer 2.0 tagoff $hyperTag 2.5]]
check {[contains $marked "id=\"$mapped\""] && [contains $marked "href=\"#$mapped\""] &&
    [contains $marked "data-spectral-go=\"$mapped\""] && [contains $marked {onclick="return spectralNavigation(this);"}] &&
    ![contains $marked {<script data-fixture=anchor>}]} {target and local hyperref use same encoded ID and fixed handler}
check {[regexp -all -- " id=\"$mapped\"" [editorHtml $marked]]==1 &&
    [regexp -all -- "data-spectral-target-id=\"$mapped\"" [editorHtml $marked]]==2} {one ID, grouped split target fragments}
savePair mapped-target $marked $source
set a [spectral_html_anchorId editor];set b [spectral_html_anchorId $a]
check {$a ne "editor" && $a ne $b && [spectral_html_anchorId normalAnchor] eq "normalAnchor"} {reserved/document IDs escaped injectively, safe anchor familiar}
set duplicate [fullExport [list tagon target_dup 1.0 text A 1.0 tagoff target_dup 1.1 tagon target_dup 1.1 text B 1.1 tagoff target_dup 1.2 tagon hyperref_dup 1.2 text C 1.2 tagoff hyperref_dup 1.3]]
check {![contains [editorHtml $duplicate] {id="dup"}] && ![contains [editorHtml $duplicate] {href="#dup"}] && [regexp -all {data-spectral-nav-state="ambiguous-target"} [editorHtml $duplicate]]==3} {duplicate target and reference explicit ambiguity without duplicate IDs}
savePair duplicate $duplicate ABC
set missing [fullExport [list tagon hyperref_missing 1.0 text absent 1.0 tagoff hyperref_missing 1.6]]
check {[contains $missing {data-spectral-nav-state="missing-target"}] && ![contains [editorHtml $missing] {href="#missing"}]} {missing target inert rather than guessed}
savePair missing $missing absent
# Multiple navigation links crossing ordinary text: no nested anchors
# or guessed priority at the overlap. The literal URL remains source.
set overlap [fullExport [list tagon target_here 1.0 text T 1.0 tagoff target_here 1.1 tagon link 1.1 text https:// 1.1 tagon hyperref_here 1.9 text example.test 1.9 tagoff hyperref_here 1.21 text /x 1.21 tagoff link 1.23]]
check {[contains [editorHtml $overlap] {data-spectral-nav-state="overlap"}] && [regexp -all {<a } [editorHtml $overlap]]==2} {overlap inert while unambiguous link fragments remain clickable}
savePair overlap $overlap {Thttps://example.test/x}
# Empty targets and local grep line links get safe anchors without
# adding source text. Trailing actual newline has an empty line marker.
set lineDoc "go\nnext\n"
set localLine [fullExport [list tagon target_empty 1.0 tagoff target_empty 1.0 tagon hyperref_line_abc_3 1.0 text go 1.0 tagoff hyperref_line_abc_3 1.2 text "\nnext\n" 1.2]]
check {[contains [editorHtml $localLine] {id="empty"}] && [contains [editorHtml $localLine] {href="#spectral_line_3"}] && [contains [editorHtml $localLine] {id="spectral_line_3"}] && [contains [editorHtml $localLine] {data-spectral-line-id="spectral_line_2"}]} {empty target and local valid grep line markers without invented text}
savePair local-line $localLine $lineDoc
set invalidLine [fullExport [list tagon hyperref_line_abc_bad 1.0 text x 1.0 tagoff hyperref_line_abc_bad 1.1 tagon hyperref_line_abc_999 1.1 text y 1.1 tagoff hyperref_line_abc_999 1.2]]
check {[contains [editorHtml $invalidLine] {data-spectral-nav-state="invalid-reference"}] && [contains [editorHtml $invalidLine] {data-spectral-nav-state="missing-line"}]} {invalid or out-of-range grep line explicit refusal}
savePair invalid-line $invalidLine xy
set longURL "https://example.test/[string repeat x 8192]"
set long [fullExport [list tagon link 1.0 text $longURL 1.0 tagoff link 1.9999]]
check {[contains [editorHtml $long] {data-spectral-nav-state="unsafe-url"}] && [contains [editorHtml $long] $longURL]} {oversized direct link inert without dropping its source}
set richLinkPlan [spectral_html_navPlan [list tagon link 1.0 text https://example.test 1.0 window .note 1.1 tagoff link 1.2] fixture.js 0]
check {[dict get $richLinkPlan items 1 state] eq "rich-link"} {direct link spanning a rich atom is not guessed as a URL}

# External paths are expressed as local URLs, not raw attributes or
# scheme interpretation. Percent-encoding retains names on a click.
set external_hyperrefs(ext) {relative d'ir/a #b&.js}
set ext [fullExport [list tagon hyperref_ext 1.0 text outside 1.0 tagoff hyperref_ext 1.7]]
check {[contains [editorHtml $ext] {href="./relative%20d%27ir/a%20%23b%26.js.html#ext"}] && ![contains [editorHtml $ext] {data-spectral-action=}]} {external normal anchor safe percent-encoded relative file path}
savePair external-path $ext outside
set external_hyperrefs(line_g_12) {dir/file &.js}
set grep [fullExport [list tagon hyperref_line_g_12 1.0 text grep 1.0 tagoff hyperref_line_g_12 1.4]]
check {[contains [editorHtml $grep] {href="./dir/file%20%26.js#12"}]} {external grep numeric fragment retained}
savePair external-grep $grep grep
set external_hyperrefs(badpath) {javascript:evil}
set pathbad [fullExport [list tagon hyperref_badpath 1.0 text source 1.0 tagoff hyperref_badpath 1.6]]
check {[contains [editorHtml $pathbad] {data-spectral-nav-state="unsafe-path"}] && ![contains [editorHtml $pathbad] {href="javascript:}]} {scheme/raw path cannot appear as href}
foreach path {//server/share {\\server\share} {https://example.test/x} {C:relative}} {
    check {[spectral_html_localURL $path] eq ""} {network schemes/UNC or volume-relative path inert}
}
check {[spectral_html_localURL {C:\A B\file#x.html}] eq "file:///C:/A%20B/file%23x.html"} {Windows drive file URL safely encoded}
check {[spectral_html_localURL {/tmp/a b#x}] eq "file:///tmp/a%20b%23x"} {POSIX local file URL safely encoded}
check {[spectral_html_jsString {<script>"'\&}] eq {"\u003cscript\u003e\u0022\u0027\u005c\u0026"}} {raw-text JS context safe literal string}
# Actual walkthrough external map includes only referenced local files;
# script keys/values must survive adversarial literal filenames as data.
set dir [file normalize [file join [pwd] "html-nav-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set src [file join $dir {doc ' & ` name.js}]
    set key "$src.html"
    set grepPath [file join $dir {grep ' & ` name.js}]
    putBytes $key [encoding convertto utf-8 {<html><div id="editor">embedded target</div></html>}]
    putBytes $grepPath [encoding convertto utf-8 "one\ntwo\n"]
    array unset external_hyperrefs;array set external_hyperrefs [list $word $src line_g_2 $grepPath unused [file join $dir missing]]
    set walk [fullExport [list tagon $hyperTag 1.0 text walk 1.0 tagoff $hyperTag 1.4 tagon hyperref_line_g_2 1.4 text grep 1.4 tagoff hyperref_line_g_2 1.8] 1]
    check {$walk ne "" && [contains $walk "externalContent\[[spectral_html_jsString $key]\]"] && [contains $walk "externalContent\[[spectral_html_jsString $grepPath]\]"] &&
        ![contains $walk [file join $dir missing]]} {walkthrough reads only referenced local keys, literal JS serialized}
    check {[contains [editorHtml $walk] "data-spectral-key=\"[spectral_html_attr $key]\""] &&
        [contains [editorHtml $walk] "data-spectral-go=\"$mapped\""] &&
        [contains [editorHtml $walk] {data-spectral-action="walkthrough"}] &&
        [contains [editorHtml $walk] {data-spectral-action="grep"}] &&
        [contains [editorHtml $walk] {data-spectral-go="2"}]} {walkthrough uses data attributes with fixed handler and validated line}
    savePair walk $walk walkgrep
    # Extract generated script to isolated Node VM syntax/runtime check.
    set start [string first {<script type="text/javascript">} $walk]
    if {$start<0} {error "missing generated script"}
    set start [expr {$start+[string length {<script type="text/javascript">}]}]
    set stop [string first {</script>} $walk $start]
    set js [string range $walk $start [expr {$stop-1}]]
    set jsFile [file join $dir contract.js];putBytes $jsFile [encoding convertto utf-8 $js]
    set result [exec node [file join $here test_html_navigation_contract.cjs] $jsFile $key $grepPath $mapped]
    check {[contains $result "actual navigation JS contract passed"]} {actual generated JS syntax/data dispatch/range selection checked in isolated VM}
    if {$::tcl_platform(platform) eq "unix"} {
        # The real key contains literal </script> across a POSIX directory
        # boundary and a quote; no arbitrary JS markup comes from it.
        file mkdir [file join $dir <]
        set hostileSource [file join $dir < {script>" data-fixture="injected.js}]
        set hostileKey "$hostileSource.html"
        putBytes $hostileKey [encoding convertto utf-8 {<html><div id="editor">embedded target</div></html>}]
        set external_hyperrefs($word) $hostileSource
        set hostileWalk [fullExport [list tagon $hyperTag 1.0 text walk 1.0 tagoff $hyperTag 1.4 tagon hyperref_line_g_2 1.4 text grep 1.4 tagoff hyperref_line_g_2 1.8] 1]
        set start [expr {[string first {<script type="text/javascript">} $hostileWalk]+[string length {<script type="text/javascript">}]}]
        set stop [string first {</script>} $hostileWalk $start]
        putBytes $jsFile [encoding convertto utf-8 [string range $hostileWalk $start [expr {$stop-1}]]]
        set result [exec node [file join $here test_html_navigation_contract.cjs] $jsFile $hostileKey $grepPath $mapped]
        check {[contains $result "actual navigation JS contract passed"] && [contains [editorHtml $hostileWalk] "data-spectral-key=\"[spectral_html_attr $hostileKey]\""] && ![contains [editorHtml $hostileWalk] { data-fixture="injected.js}]} {actual adversarial closing-script filename is safe in JS and HTML attribute contexts}
        savePair hostile-walk $hostileWalk walkgrep
    }
} finally {file delete -force $dir}
check {[catch {fullExport [list tagoff target_x 1.0]}]} {unmatched rich navigation record rejected before partial output}
puts "Tk HTML navigation: $checks assertions (actual full exporter and isolated generated script)."
