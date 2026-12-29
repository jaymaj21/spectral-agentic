# Actual shipped STXT serializer/importer with independent in-memory
# Text widget model. Real archive files and shared local file guard.
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
set app [file join $here spectral_on_barebones.tk]
if {[llength $argv]} {set app [lindex $argv 0]}
set f [open $app r];fconfigure $f -encoding utf-8;set code [read $f];close $f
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
namespace eval ::model {variable state {};variable destroyed {};variable calls {}}
proc text {w args} {
    if {[dict exists $::model::state $w]} {error "duplicate test widget"}
    dict set ::model::state $w [dict create text "" tags {} marks {} gravity {} state normal dumps {}]
    interp alias {} $w {} ::model::dispatch $w
    return $w
}
proc destroy {w} {
    if {[dict exists $::model::state $w]} {
        dict unset ::model::state $w;rename $w {};lappend ::model::destroyed $w
    }
}
proc winfo {op w} {if {$op ne "exists"} {error "unexpected winfo"};return [dict exists $::model::state $w]}
proc ::model::indexFromOffset {s at} {
    if {$at<0} {set at 0}
    if {$at>[string length $s]+1} {set at [expr {[string length $s]+1}]}
    set all "$s\n"
    set prefix [string range $all 0 [expr {$at-1}]]
    set lines [split $prefix "\n"]
    if {![llength $lines]} {set lines [list ""]}
    return "[llength $lines].[string length [lindex $lines end]]"
}
proc ::model::offset {w idx} {
    set s [dict get $::model::state $w text]
    if {$idx eq "end"} {return [expr {[string length $s]+1}]}
    if {$idx eq "end-1c"} {return [string length $s]}
    if {[dict exists $::model::state $w marks $idx]} {
        set idx [dict get $::model::state $w marks $idx]
    }
    if {![regexp {^([0-9]+)\.([0-9]+)$} $idx -> line col]} {error "unexpected Text index $idx"}
    set lines [split "$s\n" "\n"]
    if {$line<1} {return 0}
    if {$line>[llength $lines]} {return [expr {[string length $s]+1}]}
    set off 0
    for {set i 0} {$i<$line-1} {incr i} {incr off [expr {1+[string length [lindex $lines $i]]}]}
    return [expr {$off+min($col,[string length [lindex $lines [expr {$line-1}]]])}]
}
proc ::model::ensureTag {w tag} {
    if {![dict exists $::model::state $w tags $tag]} {
        dict set ::model::state $w tags $tag [dict create style {} ranges {} binding {}]
    }
}
proc ::model::dispatch {w op args} {
    variable state;variable calls
    set s [dict get $state $w text]
    switch -- $op {
        cget {if {[lindex $args 0] eq "-state"} {return [dict get $state $w state]};error "unsupported cget"}
        index {return [indexFromOffset $s [offset $w [lindex $args 0]]]}
        compare {
            lassign $args a rel b;set x [offset $w $a];set y [offset $w $b]
            if {$rel ni {> < == <= >= !=}} {error "bad comparison"}
            return [expr "$x $rel $y"]
        }
        delete {
            lappend calls [list $w delete]
            lassign $args a z
            set i [offset $w $a];set j [expr {min([offset $w $z],[string length $s])}]
            dict set state $w text "[string range $s 0 [expr {$i-1}]][string range $s $j end]"
            return
        }
        insert {
            lappend calls [list $w insert]
            lassign $args at value
            set p [expr {min([offset $w $at],[string length $s])}]
            dict set state $w text "[string range $s 0 [expr {$p-1}]]$value[string range $s $p end]"
            return
        }
        get {
            lassign $args a z;set i [offset $w $a];set j [offset $w $z]
            return [string range "$s\n" $i [expr {$j-1}]]
        }
        dump {
            if {[dict get $state $w dumps] ne ""} {return [dict get $state $w dumps]}
            set a [lindex $args end-1];set z [lindex $args end]
            set value [$w get $a $z]
            if {$value eq ""} {return {}}
            return [list text $value [$w index $a]]
        }
        tag {
            lassign $args sub tag
            if {$sub eq "names"} {
                if {[llength $args]==1} {return [dict keys [dict get $state $w tags]]}
                set matches {};set p [offset $w $tag]
                dict for {name desc} [dict get $state $w tags] {
                    foreach range [dict get $desc ranges] {
                        lassign $range a z
                        if {$p>=[offset $w $a] && $p<[offset $w $z]} {lappend matches $name;break}
                    }
                }
                return $matches
            }
            if {$sub eq "delete"} {dict unset state $w tags $tag;return}
            ensureTag $w $tag
            switch -- $sub {
                configure {
                    set options [lrange $args 2 end]
                    foreach {k v} $options {
                        if {$v eq "INVALID_NATIVE_VALUE"} {error "native style validator rejected value"}
                        if {[info exists ::liveFault] && $w eq ".other" && $v eq $::liveFault} {unset ::liveFault;error "simulated live-only Tk failure"}
                        dict set state $w tags $tag style $k $v
                    }
                }
                cget {
                    set k [lindex $args 2]
                    if {[dict exists $state $w tags $tag style $k]} {return [dict get $state $w tags $tag style $k]}
                    return ""
                }
                bind {
                    if {[llength $args]==2} {return [dict get $state $w tags $tag binding]}
                    dict set state $w tags $tag binding [list [lindex $args 2]]
                }
                remove {dict set state $w tags $tag ranges {}}
                add {
                    set range [lrange $args 2 end]
                    set ranges [dict get $state $w tags $tag ranges]
                    lappend ranges $range
                    dict set state $w tags $tag ranges $ranges
                }
                default {error "unexpected tag $sub"}
            }
            return
        }
        mark {
            lassign $args sub name value
            if {$sub eq "set"} {dict set state $w marks $name $value;return}
            if {$sub eq "gravity"} {
                if {[llength $args]==2} {
                    if {[dict exists $state $w gravity $name]} {return [dict get $state $w gravity $name]}
                    return right
                }
                dict set state $w gravity $name $value;return
            }
            error "unsupported mark"
        }
        default {error "unexpected widget op $op"}
    }
}
proc checkForSave {} {incr ::asked;return $::checkSave}
proc beginProgrammaticTextChange {} {incr ::program}
proc endProgrammaticTextChange {w clean} {incr ::program -1;set ::cleanMode $clean}
proc markTextModified {w} {set ::modified 1}
proc reset_metadata {} {incr ::reset}
proc wm args {set ::lastTitle $args}
proc after args {}
proc tk_messageBox args {set ::warning $args;return ok}
proc tk_getSaveFile args {return $::chosen}
proc tk_getOpenFile args {return $::chosen}
proc putBytes {p b} {set f [open $p wb];puts -nonewline $f $b;close $f}
proc getBytes {p} {set f [open $p rb];set b [read $f];close $f;return $b}
set program 0;set asked 0;set checkSave 1;set reset 0;set modified 0
set title_prefix Spectral
set current_file "";set file_lastmod "";set cmd_to_editor 1
text .t;text .other
.t insert 1.0 compiler-visible
.other insert 1.0 "secondary original"
set protected [.t get 1.0 end-1c]
set literalName {style [literal] "$x" %W}
set literalFont {Font [literal] "$x" \slash}
set value "alpha\nbeta \\\nlast \u03b8"
set end [::model::indexFromOffset $value [string length $value]]
set stream [list mark insert 1.0 exec [list {$w} mark gravity insert left] {}     exec [list {$w} tag configure $literalName -font $literalFont -foreground blue] {}     tagon $literalName 1.0 text $value 1.0 tagoff $literalName $end mark insert 1.0]
check {[text:restore .other $stream] && [.other get 1.0 end-1c] eq $value && [.t get 1.0 end-1c] eq $protected} {actual STXT restores only selected destination and exact literal source}
check {[.other tag cget $literalName -font] eq $literalFont && [.other tag cget $literalName -foreground] eq "blue" && [dict get $::model::state .other tags $literalName ranges] eq [list [list 1.0 $end]]} {actual literal style value and range retained}
check {[.other mark gravity insert] eq "left"} {legacy duplicate mark and literal gravity restored}
check {$::asked==0} {secondary restore never changes or prompts to rebind main document}
set cross [list tagon a 1.0 text A 1.0 tagon b 1.1 text B 1.1 tagoff a 1.2 text C 1.2 tagoff b 1.3]
check {[text:restore .other $cross] && [dict get $::model::state .other tags a ranges] eq {{1.0 1.2}} && [dict get $::model::state .other tags b ranges] eq {{1.1 1.3}}} {crossing native tag ranges allowed}
check {[text:restore .other [list tagon a 1.0 text end 1.0]] && [dict get $::model::state .other tags a ranges] eq {{1.0 1.3}}} {legacy open-to-end style closed at actual end}
set original [.other get 1.0 end-1c]
set cases [list     [list exec [list {$w} delete 1.0 end] {}]     [list exec [list .t tag configure a -foreground blue] {}]     [list exec [list {$w} tag configure a -command {error MUST_NOT_EVAL}] {}]     [list exec [list {$w} tag configure a -bgstipple @foreign-file] {}] \
    [list exec [list {$w} mark set insert 1.0] {}]     [list exec [list {$w} window configure 1.0 -create {error MUST_NOT_EVAL}] {}]     [list image foreignPhoto 1.0]     [list window .t 1.0]     [list unknown x 1.0]     [list text bad {1.0 + 1c}]     [list text bad 2.0]     [list text x 1.0 mark insert 1.99]     [list tagoff a 1.0]     [list tagon a 1.0 tagon a 1.0 text x 1.0]     [list text abc 1.0 tagon x 1.3 tagoff x 1.1]     [list exec [list {$w} tag configure a -foreground red] {} exec [list {$w} tag configure a -foreground blue] {}]     [list exec [list {$w} mark gravity missing left] {}]     [list text x 1.0 mark insert 1.0 mark insert 1.1]     [list exec [list {$w} tag configure a -foreground INVALID_NATIVE_VALUE] {} text x 1.0]     [list tagon hyperref_go 1.0 text x 1.0 tagoff hyperref_go 1.1]     [list text "bad\x00" 1.0] {text incomplete}]
foreach bad $cases {
    set count [llength $::model::calls]
    check {[catch {text:restore .other $bad}] && [.other get 1.0 end-1c] eq $original && [.t get 1.0 end-1c] eq $protected &&
        [llength [lsearch -all -inline -index 0 [lrange $::model::calls $count end] .other]]==0} {bad STXT refused before live widget mutation}
}
check {![llength [lsearch -all -inline [dict keys $::model::state] .spectral_stxt_stage*]]} {all disposable staging widgets destroyed}
.other tag bind reserved <Button-1> {error NEVER_RUN}
check {[catch {text:restore .other [list tagon reserved 1.0 text A 1.0 tagoff reserved 1.1]}] && [.other get 1.0 end-1c] eq $original} {bound live application tag collision refused}
# Live-only error after successful native preflight rolls a compatible
# previous draft back. A rich secondary target is not disposable.
set ::liveFault blue
set badLive [list exec [list {$w} tag configure fresh -foreground blue] {} tagon fresh 1.0 text new 1.0 tagoff fresh 1.3]
check {[catch {text:restore .other $badLive} error] && [string first "Previous plain draft restored" $error]>=0 && [.other get 1.0 end-1c] eq $original} {actual live-only failure restores portable previous plain draft}
dict set ::model::state .other dumps [list window .other.embedded 1.0]
check {[catch {text:restore .other [list text new 1.0]}] && [.other get 1.0 end-1c] eq $original} {secondary live rich target refused without recoverable rollback}
dict set ::model::state .other dumps {}
# Live export snapshot still exposes old exporter-compatible list data
# and current image/window handles, but no executable -create string.
.other delete 1.0 end
.other insert 1.0 abc
.other tag configure $literalName -font $literalFont
.other tag add $literalName 1.0 1.3
.other mark set cursor 1.1
.other mark gravity cursor left
dict set ::model::state .other dumps [list tagon $literalName 1.0 text a 1.0 mark cursor 1.1 image localPhoto 1.1 window .other.live 1.2 text b 1.3 tagoff $literalName 1.4]
set exported [text:save .other]
set foundStyle 0;set foundMark 0
foreach {key item index} $exported {
    if {$key eq "exec" && [lrange $item 1 2] eq {tag configure}} {
        set opts [dict create {*}[lrange $item 4 end]]
        if {[lindex $item 3] eq $literalName && [dict get $opts -font] eq $literalFont} {set foundStyle 1}
    }
    if {$key eq "exec" && $item eq [list {$w} mark gravity cursor left]} {set foundMark 1}
}
check {$foundStyle && $foundMark && [lsearch -exact $exported localPhoto]>=0 && [lsearch -exact $exported .other.live]>=0 && [string first "-create" $exported]<0} {export-compatible list style and live rich handles retained, no window script}
# Selection starts within an active tag; synthetic tag endpoints close.
dict set ::model::state .other dumps [list text b 1.1]
set partial [text:save .other 1.1 1.2]
check {[lsearch -exact $partial tagon]>=0 && [lsearch -exact $partial tagoff]>=0 && [lrange $partial end-2 end] eq [list tagoff $literalName 1.2]} {partial text export explicitly balances active style}
dict set ::model::state .other dumps {}
# Actual loadFromFile main import is not a named compiler source.
set dir [file normalize [file join [pwd] "stxt-regression-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set current_file [file join $dir old.js]
    putBytes $current_file $protected
    ::spectral_tk_source_guard::bindOpened .t [::spectral_tk_source_guard::snapshot $current_file]
    set old $current_file
    set file_lastmod [file mtime $old]
    set chosen [file join $dir import.stxt]
    putBytes $chosen [encoding convertto utf-8 [list text {new import} 1.0]]
    set checkSave 0
    check {![loadFromFile .t] && [.t get 1.0 end-1c] eq $protected && $current_file eq $old && [::spectral_tk_source_guard::boundPath] eq $old} {cancel main STXT import leaves previous proof and draft}
    set checkSave 1
    check {[loadFromFile .t] && [.t get 1.0 end-1c] eq "new import" && $current_file eq "" && [::spectral_tk_source_guard::boundPath] eq "" && $modified && !$cleanMode && !$program && [getBytes $old] eq $protected} {actual main import becomes untitled dirty draft with original compiler source unchanged}
    set chosen [file join $dir plain.stxt]
    check {[saveToFile .t] && [getBytes $chosen] eq [encoding convertto utf-8 [list text {new import} 1.0]]} {actual archive save excludes sentinel and exact literal triple data}
    set before [getBytes $chosen]
    dict set ::model::state .t dumps [list window .foreign 1.0]
    check {![saveToFile .t] && [getBytes $chosen] eq $before} {actual persisted STXT refuses live rich handle, existing archive untouched}
    dict set ::model::state .t dumps {}
    set current_file $chosen
    check {![saveToFile .t] && [getBytes $chosen] eq $before} {archive save refuses current named compiler source}
    set current_file ""
    # Modify chosen output during preflight after initial snapshot.
    rename stxt:prepare stxt:prepareReal
    proc stxt:prepare {save} {putBytes $::chosen {external correction};return [stxt:prepareReal $save]}
    try {
        check {![saveToFile .t] && [getBytes $chosen] eq "external correction"} {archive target drift during preflight preserved}
    } finally {rename stxt:prepare {};rename stxt:prepareReal stxt:prepare}
} finally {file delete -force $dir}
puts "Tk literal STXT: $checks assertions (actual serializer, staged import, guarded archive files)."
