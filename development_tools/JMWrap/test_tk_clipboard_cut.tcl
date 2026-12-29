# Actual application clipboard procedures + real HLT serializer, independent
# literal Text-widget/clipboard model; no native display or OS clipboard.
set fp [open [file join [file dirname [info script]] spectral_on_barebones.tk] r]
set app [read $fp]; close $fp
set a [string first {# BEGIN GUARDED TCL CLIPBOARD} $app]
set b [string first {# END GUARDED TCL CLIPBOARD} $app $a]
if {$a<0 || $b<0} {error "Clipboard code missing"}
eval [string range $app $a [expr {$b-1}]]
set a [string first {proc hlt:save {w args}} $app]
set b [string first {proc randomRangeString} $app $a]
eval [string range $app $a [expr {$b-1}]]
set count 0
proc check {condition} {
    incr ::count
    if {![uplevel 1 [list expr $condition]]} {error "Failed: $condition"}
}
proc chars {s} {set out {};foreach c [split $s ""] {lappend out [list T $c]};return $out}
proc setup {{s ABCDEFGHIJ} {ranges {1.0 1.2 1.4 1.6}}} {
    array unset ::cells;array unset ::selections;array unset ::ids;array unset ::states
    array set ::cells [list .t [chars $s] .secondary [chars abcdefghij]]
    array set ::selections [list .t $ranges .secondary {1.1 1.3}]
    array set ::ids {.t 44 .secondary 55}
    array set ::states {.t normal .secondary normal}
    set ::events {};set ::messages {};set ::failFormat "";set ::badRead "";set ::hook {};set ::deleteFail "";set ::deleteNoop 0;set ::resetCount 0
    array unset ::clip
    unset -nocomplain ::spectral_last_cut_recovery
    set ::do_embed_images 0;set ::embedded_content_on_single_line 0
    array unset ::image_filenames;array unset ::general_filenames;array unset ::sound_filenames
    set ::general_filenames(.note) /fixture/note.txt
    set ::sound_filenames(.audio) /fixture/audio.wav
}
proc offset {w index} {
    set n [llength $::cells($w)]
    if {$index eq "end"} {return [expr {$n+1}]}
    if {[regexp {^(.*) - 1 chars?$} $index -> base]} {return [expr {[offset $w $base]-1}]}
    if {![regexp {^1\.([0-9]+)$} $index -> i]} {error "Unsupported model index $index"}
    return [expr {min($i,$n+1)}]
}
proc valueAt {w i} {
    if {$i==[llength $::cells($w)]} {return [list T "\n"]}
    return [lindex $::cells($w) $i]
}
proc widget {w command args} {
    switch -- $command {
        index {return 1.[offset $w [lindex $args 0]]}
        tag {
            if {[lrange $args 0 1] eq {ranges sel}} {return $::selections($w)}
            error "Selection should not be mutated for copy"
        }
        get {
            lassign $args a b;set out "";for {set i [offset $w $a]} {$i<[offset $w $b]} {incr i} {
                lassign [valueAt $w $i] k v;if {$k eq "T"} {append out $v}
            };return $out
        }
        dump {
            set a [lindex $args end-1];set b [lindex $args end];set modes [lrange $args 0 end-2]
            set out {};set all [expr {"-all" in $modes}]
            if {$all} {lappend out tagon sel $a}
            for {set i [offset $w $a]} {$i<[offset $w $b]} {incr i} {
                lassign [valueAt $w $i] k v
                if {$k eq "T" && $all} {lappend out text $v 1.$i}
                if {$k eq "W"} {lappend out window $v 1.$i}
                if {$k eq "I"} {lappend out image $v 1.$i}
            }
            if {$all} {lappend out tagoff sel $b}
            return $out
        }
        cget {
            switch -- [lindex $args 0] {
                -state {return $::states($w)}
                -background {return white}
                -font {return Courier}
                default {error "Unsupported config"}
            }
        }
        edit {lappend ::events [list separator $w];return}
        fastdelete - delete {
            lassign $args a b
            lappend ::events [list delete $w $a $b]
            if {$::deleteFail eq $a} {error "Fixture deletion failed"}
            if {$::deleteNoop} {return}
            set ::cells($w) [lreplace $::cells($w) [offset $w $a] [expr {[offset $w $b]-1}]]
        }
        default {error "Unexpected widget command $command"}
    }
}
# Tcl expr does not substitute a binary operator from a variable in braced
# expr, so use explicit comparisons instead of evaluation of an operator.
rename widget widgetImpl
proc widget {w command args} {
    if {$command eq "compare"} {
        lassign $args a op b
        set x [offset $w $a];set y [offset $w $b]
        switch -- $op {< {return [expr {$x<$y}]} > {return [expr {$x>$y}]} == {return [expr {$x==$y}]} <= {return [expr {$x<=$y}]} >= {return [expr {$x>=$y}]}}
        error "bad comparison"
    }
    return [widgetImpl $w $command {*}$args]
}
proc .t {cmd args} {widget .t $cmd {*}$args}
proc .secondary {cmd args} {widget .secondary $cmd {*}$args}
proc .note {cmd arg} {if {$cmd eq "cget" && $arg eq "-text"} {return N};error note}
proc hlt:tagSpecification {w tag} {return [list $tag -foreground red]}
proc winfo {cmd w} {
    if {$cmd eq "exists"} {return [info exists ::ids($w)]}
    if {$cmd eq "id"} {return $::ids($w)}
    error unsupported
}
proc addToStatus {message} {lappend ::messages $message}
proc resetOverpaintedStuff {} {incr ::resetCount}
proc clipboard {args} {
    lappend ::events $args
    switch -- [lindex $args 0] {
        clear {array unset ::clip;return}
        append {
            set type [lindex $args 2]
            if {$::failFormat eq $type} {error "fixture clipboard busy"}
            set ::clip($type) [lindex $args end]
            if {$type eq "STRING" && $::hook ne ""} {set hook $::hook;set ::hook {};uplevel #0 $hook}
        }
        get {
            set type [lindex $args 2]
            if {$::badRead eq $type} {return "tampered"}
            if {![info exists ::clip($type)]} {error "clipboard unavailable"}
            return $::clip($type)
        }
        default {error clipboard}
    }
}
proc sourceText {w} {$w get 1.0 "end - 1 chars"}
proc deletes {} {lsearch -all -inline -index 0 $::events delete}

setup
# Actual hlt serializer keeps selection metadata ordinarily, excludes exactly
# sel on clipboard path with source content untouched.
check {[lsearch -exact [hlt:save .t 1.0 1.2] sel]>=0}
check {[lsearch -exact [hlt:save .t 1.0 1.2 clipboardCopy] sel]<0}
check {[dict get [copySelection .t cut] status] eq "cut"}
check {$clip(STRING) eq "AB\nEF" && $clip(HLT) eq {M {T A T B} {T E T F}}}
check {[sourceText .t] eq "CDGHIJ"}
check {[deletes] eq {{delete .t 1.4 1.6} {delete .t 1.0 1.2}}}
check {[lsearch -exact $events {get -type HLT}] < [lsearch -exact $events {delete .t 1.4 1.6}]}
check {[lsearch -exact $events {get -type STRING}] < [lsearch -exact $events {delete .t 1.4 1.6}]}
check {$resetCount==1 && [dict get $::spectral_last_cut_recovery rich] eq $clip(HLT)}

foreach fmt {HLT STRING} {
    setup;set failFormat $fmt
    check {[dict get [copySelection .t cut] status] eq "refused"}
    check {[sourceText .t] eq "ABCDEFGHIJ" && [deletes] eq {}}
    setup;set badRead $fmt
    check {[dict get [copySelection .t cut] status] eq "refused"}
    check {[sourceText .t] eq "ABCDEFGHIJ" && [deletes] eq {}}
}
setup
check {[dict get [copySelection .secondary cut] status] eq "cut"}
check {[sourceText .t] eq "ABCDEFGHIJ" && [sourceText .secondary] eq "adefghij"}
check {[deletes] eq {{delete .secondary 1.1 1.3}}}
check {$clip(STRING) eq "bc"}

foreach change {
    {set ::cells(.t) [chars ZBCDEFGHIJ]}
    {set ::selections(.t) {1.1 1.3 1.4 1.6}}
    {set ::ids(.t) 99}
    {set ::states(.t) disabled}
} {
    setup;set ::hook $change
    check {[dict get [copySelection .t cut] status] eq "refused" && [deletes] eq {}}
}
setup;set ::states(.t) disabled
check {[dict get [copySelection .t cut] status] eq "refused" && [deletes] eq {}}
setup ABC {1.3 1.4}
check {[dict get [copySelection .t cut] status] eq "none" && $events eq {} && [sourceText .t] eq "ABC"}
setup "x\n" {1.0 1.3}
check {[dict get [copySelection .t] status] eq "copied" && $clip(STRING) eq "x\n"}
check {[dict get [copyPlainTextSelection .t] status] eq "copied" && $clip(STRING) eq "x\n"}
setup [format "  \u03bb %s\n  " {{[x]}}] {1.0 end}
check {[dict get [copyPlainTextSelection .t] status] eq "copied" && $clip(STRING) eq [sourceText .t]}

setup "" {1.0 1.1}
set cells(.t) {{W .audio}}
check {[dict get [copySelection .t] status] eq "copied"}
check {$clip(HLT) eq {T {} M /fixture/audio.wav} && $clip(STRING) eq ""}
setup "" {1.0 1.2}
set cells(.t) {{W .note} {T A}}
check {[dict get [copySelection .t] status] eq "copied"}
check {$clip(HLT) eq {N /fixture/note.txt T A} && $clip(STRING) eq "A"}
setup "" {1.0 1.2}
set cells(.t) {{W .note} {T A} {W .audio} {T B}}
check {[dict get [copySelection .t cut] status] eq "cut"}
check {$clip(HLT) eq {N /fixture/note.txt T A} && [sourceText .t] eq "B" && [spectralClipboardGlyphIdentity .t 1.0 "end - 1 chars"] eq {{window .audio}}}
setup "" {1.0 1.2}
set cells(.t) {{W .unknown} {T A}}
check {[dict get [copySelection .t cut] status] eq "refused" && $events eq {} && [sourceText .t] eq "A"}

setup;set deleteNoop 1
set r [copySelection .t cut]
check {[dict get $r status] eq "incomplete" && [dict get $r deleted]==0 && [sourceText .t] eq "ABCDEFGHIJ"}
check {[dict get [spectralCopyLastCutRecovery] status] eq "copied"}
setup;set deleteFail 1.0
set r [copySelection .t cut]
check {[dict get $r status] eq "incomplete" && [dict get $r deleted]==1}
check {[sourceText .t] eq "ABCDGHIJ"}
array unset clip
check {[dict get [spectralCopyLastCutRecovery] status] eq "copied"}
check {$clip(STRING) eq "AB\nEF" && $clip(HLT) eq {M {T A T B} {T E T F}}}
puts "Tk clipboard/cut: $count assertions (actual application and HLT serializer; independent widget and clipboard model)."
