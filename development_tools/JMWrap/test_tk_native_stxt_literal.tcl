# Actual native Tk Text and actual production STXT records.
# Modal confirmation and file chooser are test-controlled; no real user files.
package require Tk
wm withdraw .
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
set fp [open [file join $here spectral_on_barebones.tk] r]
fconfigure $fp -encoding utf-8;set code [read $fp];close $fp
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "incomplete $name"
}
foreach name {hlt:tagOptions hlt:tagSpecification hlt:parseTagSpec hlt:configureTag
    stxt:exportStyle text:save stxt:index stxt:name stxt:tagName stxt:normalizeStyle
    stxt:parseRecords stxt:allTags stxt:checkDestination stxt:canonicalIndex stxt:applyPlan
    stxt:prepare text:restore stxt:verifyArchiveDraft saveToFile loadFromFile} {loadActual $name}
set checks 0
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc putBytes {file bytes} {set f [open $file wb];puts -nonewline $f $bytes;close $f}
proc getBytes {file} {set f [open $file rb];set bytes [read $f];close $f;return $bytes}
rename tk_messageBox actualTkMessage
proc tk_messageBox args {set ::warning $args;return ok}
rename tk_getOpenFile actualTkOpen
rename tk_getSaveFile actualTkSave
proc tk_getOpenFile args {return $::chosen}
proc tk_getSaveFile args {return $::chosen}
proc checkForSave {} {return $::allowReplace}
proc beginProgrammaticTextChange {} {}
proc endProgrammaticTextChange {w clean} {set ::cleanMode $clean}
proc markTextModified {w} {set ::modified 1}
proc reset_metadata {} {}
set title_prefix Spectral
set current_file "";set file_lastmod "";set cmd_to_editor 1;set allowReplace 1;set modified 0
text .t
text .source
text .restored
.t insert 1.0 {compiler source}
set doc "one\n\u03b8two"
.source insert 1.0 $doc
set tag {literal [name] "$value" %W}
.source tag configure $tag -foreground #123456 -font {Courier 10}
.source tag add $tag 1.1 2.2
.source mark set insert 2.1
.source mark gravity insert left
set archive [text:save .source 1.0 [.source index end-1c]]
check {[text:restore .restored $archive] && [.restored get 1.0 end-1c] eq $doc && [.t get 1.0 end-1c] eq {compiler source}} {native exact source and target isolation}
check {[.restored tag ranges $tag] eq {1.1 2.2} && [.restored tag cget $tag -foreground] eq "#123456" && [.restored mark gravity insert] eq "left"} {native literal tag ranges/style/mark}
set segment [text:save .source 1.2 2.1]
check {[lsearch -exact $segment tagon]>=0 && [lsearch -exact $segment tagoff]>=0} {native selection crossing style has balanced export events}
set old [.restored get 1.0 end-1c]
set invalid [list exec [list {$w} tag configure a -foreground invalid-native-colour] {} text x 1.0]
check {[catch {text:restore .restored $invalid}] && [.restored get 1.0 end-1c] eq $old} {invalid native style preflight, live text unchanged}
check {[catch {text:restore .restored [list window .t 1.0]}] && [.restored get 1.0 end-1c] eq $old} {native foreign widget refused before mutation}
set dir [file normalize [file join [pwd] "native-stxt-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set current_file [file join $dir source.js]
    putBytes $current_file {compiler source}
    ::spectral_tk_source_guard::bindOpened .t [::spectral_tk_source_guard::snapshot $current_file]
    set orig $current_file
    set chosen [file join $dir import.stxt]
    putBytes $chosen [encoding convertto utf-8 $archive]
    set allowReplace 0
    check {![loadFromFile .t] && $current_file eq $orig && [.t get 1.0 end-1c] eq {compiler source}} {native canceled main restore preserves old text and path}
    set allowReplace 1
    check {[loadFromFile .t] && $current_file eq "" && [::spectral_tk_source_guard::boundPath] eq "" && $modified && !$cleanMode && [getBytes $orig] eq "compiler source" && [.t get 1.0 end-1c] eq $doc} {native main STXT import untitled dirty source}
    set chosen [file join $dir roundtrip.stxt]
    check {[saveToFile .t] && [file exists $chosen]} {native guarded STXT archive write}
    set content [encoding convertfrom utf-8 [getBytes $chosen]]
    check {[text:restore .restored $content] && [.restored get 1.0 end-1c] eq $doc} {native actual saved STXT source roundtrip excludes sentinel}
    puts "Native Tk literal STXT: $checks assertions."
} finally {file delete -force $dir}
exit 0
