# Headless checks for secondary text-widget undo setup and deferred baselines.
set fp [open [file join [file dirname [info script]] spectral_on_barebones.tk] r]
set source_text [read $fp]
close $fp
if {![info complete $source_text]} { error "Incomplete editor script" }
set wanted {enable_text_undo prepare_results_undo remove_results_undo_tag begin_results_undo}
set definition ""
foreach line [split $source_text \n] {
    if {$definition eq ""} {
        if {![regexp {^proc ([^ ]+) } $line -> name] || $name ni $wanted} continue
    }
    append definition $line \n
    if {[info complete $definition]} {
        eval $definition
        set definition ""
    }
}
proc check {condition} {
    if {![uplevel 1 [list expr $condition]]} {error "Failed: $condition"}
}
proc bind {tag args} {
    if {[llength $args] == 0} {
        set events {}
        foreach key [array names ::bindings] {
            if {[lindex $key 0] eq $tag} {lappend events [lindex $key 1]}
        }
        return $events
    }
    lassign $args event script
    set key [list $tag $event]
    if {$script eq ""} {unset -nocomplain ::bindings($key)} else {set ::bindings($key) $script}
}
proc bindtags {widget args} {
    if {[llength $args]} {set ::tags [lindex $args 0]}
    return $::tags
}
proc .sample {command args} {
    switch $command {
        configure {set ::options $args}
        edit {
            switch [lindex $args 0] {
                reset {incr ::resets}
                undo {incr ::undos; error "Empty history"}
                redo {incr ::redos; error "Empty history"}
                default {error "Unexpected edit command"}
            }
        }
        default {error "Unexpected widget command"}
    }
}
set resets 0
set undos 0
set redos 0
set tags {.sample Text . all}
prepare_results_undo .sample
check {$options eq {-undo 1 -autoseparators 1 -maxundo -1}}
check {$resets == 1}
set tag [lindex $tags 0]
check {$tag eq "spectral_undo_baseline_.sample"}
# Generated result text is discarded from history only on first interaction.
eval $bindings([list $tag <KeyPress>])
check {$resets == 2}
check {$tags eq {.sample Text . all}}
check {[llength [bind $tag]] == 0}
foreach key {<Control-z> <Control-y> <Control-Z>} {
    set script [string map {%W .sample} $bindings([list .sample $key])]
    check {[catch {eval $script}] == 3}
}
check {$undos == 1 && $redos == 2}
prepare_results_undo .sample
eval $bindings([list $tag <Destroy>])
check {[llength [bind $tag]] == 0}
puts "Secondary text undo setup checks passed"
