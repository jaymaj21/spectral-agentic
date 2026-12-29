# Headless candidate transaction against independently modeled widget.
source [file join [file dirname [info script]] spectral_sip_tk_transaction.tcl]
source [file join [file dirname [info script]] test_sip_tk_widget_model.tcl]
proc s {x} {list string $x}
proc o {args} {list object $args}
proc note {index affinity id text} {
    o target [o kind [s index] space [s source] index [s $index] affinity [s $affinity]] payload [o kind [s note] id [s $id] text [s $text]]
}
proc check {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAILED: $message"}
    incr ::checks
}
proc writeBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
namespace eval ::fixture {variable mapping {};variable gen open1;variable style old-style;variable fault {};variable count 0;variable calls {}}
proc ::fixture::inspect {owned} {
    variable mapping;variable gen;variable style
    set existing $mapping
    foreach n $owned {dict unset existing $n}
    list $gen $style $existing
}
proc ::fixture::place {rec} {
    variable mapping;variable fault;variable count;variable calls;variable style
    incr count; lappend calls [dict get $rec id]
    if {$fault eq "clean" && $count==2} {error {clean refusal}}
    set n [dict get $rec name];set at [dict get $rec at]
    if {$fault eq "wrong" && $count==2} {set at 1.0}
    ::model::insertWindow $at $n
    dict set mapping $n [dict get $rec path]
    if {$fault eq "partial" && $count==2} {error {partial mutation}}
    if {$fault eq "source" && $count==2} {writeBytes $::path {external-source-edit}}
    if {$fault eq "sidecar" && $count==2} {writeBytes [dict get $rec path] {external-note-edit}}
    if {$fault eq "style" && $count==2} {set style changed}
    if {$fault eq "ownership" && $count==2} {dict set mapping $n other}
    if {$fault eq "rollback" && $count==2} {
        # Return clean refusal *after* undoing only this local operation.
        ::model::removeWindow $n;dict unset mapping $n
        error {clean refusal, later remove fails}
    }
}
proc ::fixture::owns {rec} {
    variable mapping
    set n [dict get $rec name]
    expr {[dict exists $mapping $n] && [dict get $mapping $n] eq [dict get $rec path] &&
        [llength [lsearch -all -exact $::model::cells [list window $n]]]==1}
}
proc ::fixture::remove {rec} {
    variable mapping;variable fault
    if {$fault eq "rollback"} {error {remove failed}}
    if {![owns $rec]} {error {not owned}}
    set n [dict get $rec name]
    ::model::removeWindow $n;dict unset mapping $n
}
set dir [file normalize [file join [pwd] "sip-transaction-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
set checks 0
try {
    set path [file join $dir "source.js"]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set original [list [list image leading] [list window old1] [list text "abc$owl"] [list window old2] [list text "\nxyz"] [list image trailing]]
    set source "abc$owl\nxyz"
    set bytes "[binary decode hex efbbbf][encoding convertto utf-8 [string map [list "\n" "\r\n"] $source]]"
    writeBytes $path $bytes
    set batch [list [note 1.0 before-rich a {literal [error EXECUTED]}] [note 1.0 after-rich b 000] [note 1.0 after-rich c "unicode $owl"] [note 2.1 before-rich d four] [note end after-rich e five] [note 1.4 before-rich f six] [note 1.4 after-rich g seven]]
    set serial 0
    foreach mode {scalar unit} {
        foreach fault {{} clean partial wrong style ownership rollback duplicate target stale source sidecar} {
            incr serial;set nonce [format %032x $serial]
            set ::fixture::mapping [dict create old1 old1.txt old2 old2.txt];set initialMap $::fixture::mapping
            set ::fixture::fault $fault;set ::fixture::count 0;set ::fixture::calls {};set ::fixture::style old-style
            ::model::build $original $mode
            set snap [::spectral_tk_anchor::capture ::model::widget $path]
            set items $batch
            if {$fault eq "duplicate"} {lset items end [note 1.0 after-rich a duplicate]}
            if {$fault eq "target"} {lset items end [note 99.0 after-rich h bad]}
            set evidence [::fixture::inspect {}]
            if {$fault eq "stale"} {set ::fixture::gen "reopened-$serial"}
            set beforeFiles [glob -nocomplain -directory [file join $dir .spectral] sip-*]
            set failed [catch {
                ::spectral_tk_transaction::execute ::model::widget $snap $items $nonce old1 $evidence ::fixture::inspect ::fixture::place ::fixture::owns ::fixture::remove
            } result options]
            set afterFiles [glob -nocomplain -directory [file join $dir .spectral] "sip-$nonce-*"]
            if {$fault eq "source"} {
                check {$failed && [dict get $options -errorcode] eq {SIPTK TRANSACTION_UNCERTAIN}} {mid-placement external source edit uncertain}
                check {[dict get [::spectral_tk_anchor::readBoundSource $path] bytes] eq "external-source-edit"} {external source not overwritten}
                check {[llength $afterFiles]==7} {all possibly referenced staged files retained}
                writeBytes $path $bytes
                continue
            }
            set current [::spectral_tk_anchor::capture ::model::widget $path]
            check {[dict get $current bytes] eq $bytes && [dict get $current text] eq $source} {source always exact}
            if {$fault eq ""} {
                check {!$failed} "success $mode: $result"
                check {[dict get $result insertedIds] eq {a b c d e f g}} {receipt retains request order}
                check {$::fixture::calls eq {e d g f c b a}} {descending native order, equal reversed}
                set names [lmap j {1 2 3 4 5 6 7} {format "::model::widget.sip_%s_%d" $nonce $j}]
                lassign $names a b c d e f g
                # Independent expected media order and exact source-unit offsets.
                set afterOwl [string length "abc$owl"]
                set expected [list [list 0 window $a] {0 image leading} {0 window old1} [list 0 window $b] [list 0 window $c]                     [list $afterOwl window $f] [list $afterOwl window old2] [list $afterOwl window $g]                     [list [expr {$afterOwl+2}] window $d] [list [string length $source] image trailing] [list [string length $source] window $e]]
                check {[::spectral_tk_transaction::media $current] eq $expected} {exact native media sequence and anchors}
                check {[llength $afterFiles]==7} {committed note files}
                foreach rec [dict get $result localRecords] {
                    check {[file exists [dict get $rec path]]} {local note exists}
                }
                set bpath [dict get [lindex [dict get $result localRecords] 1] path]
                check {[dict get [::spectral_tk_anchor::readBoundSource $bpath] bytes] eq "000"} {literal note preserved}
            } elseif {$fault in {clean duplicate target stale}} {
                check {$failed} {invalid or refused batch}
                check {[::spectral_tk_transaction::media $current] eq [::spectral_tk_transaction::media $snap] && $::fixture::mapping eq $initialMap} {exact old rich state restored}
                check {[llength $afterFiles]==0} {no staged files after safe rollback}
                if {$fault eq "clean"} {check {[dict get $options -errorcode] eq {SIPTK TRANSACTION_REFUSED}} {proven clean refusal}}
                if {$fault in {duplicate target stale}} {check {$::fixture::count==0} {preflight before mutation}}
            } elseif {$fault eq "sidecar"} {
                check {$failed && [dict get $options -errorcode] eq {SIPTK TRANSACTION_UNCERTAIN}} {changed sidecar refuses commit}
                check {[::spectral_tk_transaction::media $current] eq [::spectral_tk_transaction::media $snap]} {widget restored on sidecar conflict}
                check {[llength $afterFiles]==1 && [dict get [::spectral_tk_anchor::readBoundSource [lindex $afterFiles 0]] bytes] eq "external-note-edit"} {modified sidecar retained; only proven unmodified files removed}
            } else {
                check {$failed && [dict get $options -errorcode] eq {SIPTK TRANSACTION_UNCERTAIN}} "uncertain $fault"
                check {[llength $afterFiles]==7} {all candidate note files retained}
                check {[dict get $::fixture::mapping old1] eq "old1.txt" && [dict get $::fixture::mapping old2] eq "old2.txt"} {old attachments untouched}
                check {[catch {set ignored [::spectral_tk_anchor::verifyCurrent ::model::widget $snap]}]} {uncertainty not hidden by prior snapshot}
            }
            foreach prior $beforeFiles {check {[file exists $prior]} {prior note files never deleted}}
        }
    }
    # A pre-placement proof can fail after staging, before any widget
    # references exist. If an independently changed staged file has
    # to be retained, this must be uncertainty, not clean refusal.
    proc ::fixture::inspectPrePlacement {owned} {
        set files [glob -nocomplain -directory [file join $::dir .spectral] "sip-$::prePlacementNonce-*"]
        if {[llength $files]} {
            set ::prePlacementChanged [lindex [lsort $files] 0]
            writeBytes $::prePlacementChanged {external staged edit}
            return [list changed [::fixture::inspect $owned]]
        }
        ::fixture::inspect $owned
    }
    set prePlacementNonce [string repeat 8 32]
    set prePlacementChanged {}
    set ::fixture::mapping [dict create old1 old1.txt old2 old2.txt]
    set ::fixture::fault {};set ::fixture::count 0;set ::fixture::style old-style
    ::model::build $original scalar
    set snap [::spectral_tk_anchor::capture ::model::widget $path]
    set evidence [::fixture::inspectPrePlacement {}]
    check {[catch {::spectral_tk_transaction::execute ::model::widget $snap $batch $prePlacementNonce {} $evidence ::fixture::inspectPrePlacement ::fixture::place ::fixture::owns ::fixture::remove} result opts] && [dict get $opts -errorcode] eq {SIPTK TRANSACTION_UNCERTAIN}} {pre-placement failure with preserved sidecar explicitly uncertain}
    check {$::fixture::count==0 && [::spectral_tk_transaction::media [::spectral_tk_anchor::capture ::model::widget $path]] eq [::spectral_tk_transaction::media $snap]} {no widget insertion before proof}
    set remaining [glob -nocomplain -directory [file join $dir .spectral] "sip-$prePlacementNonce-*"]
    check {$remaining eq [list $prePlacementChanged] && [dict get [::spectral_tk_anchor::readBoundSource $prePlacementChanged] bytes] eq "external staged edit"} {preserve changed staged file, rollback exact unmodified files}

    # Independent deterministic ordering oracle: enumerate native cell
    # boundaries directly, insert candidate events before each original
    # cell, then compare the resulting partial/full source-neutral
    # sequence with the planner without using its sorting comparator.
    foreach mode {scalar unit} {
        ::model::build $original $mode
        set snap [::spectral_tk_anchor::capture ::model::widget $path]
        set legal [list [list 1.0 0] [list 1.1 1] [list 1.2 2] [list 1.3 3] [list 1.4 [string length "abc$owl"]] \
            [list 2.0 [expr {[string length "abc$owl"]+1}]] [list 2.1 [expr {[string length "abc$owl"]+2}]] [list end [string length $source]]]
        for {set trial 0} {$trial<24} {incr trial} {
            set items {};set names {};set byPosition {};set selected {}
            for {set j 0} {$j<8} {incr j} {
                lassign [lindex $legal [expr {($trial*7+$j*$j+3*$j)%[llength $legal]}]] index offset
                if {($trial+$j)%2==0} {set affinity before-rich} else {set affinity after-rich}
                set name "n$j"
                lappend items [note $index $affinity $name test]
                lappend names $name
                if {($trial+$j)%3!=0} {lappend selected $name}
                set position [::model::at [::model::expected $offset $affinity]]
                dict lappend byPosition $position [list $offset window $name]
            }
            set plan [::spectral_tk_transaction::plan ::model::widget $snap $items $names]
            foreach active [list $names $selected {}] {
                set expected {};set offset 0
                for {set p 0} {$p<=[llength $::model::cells]} {incr p} {
                    if {[dict exists $byPosition $p]} {
                        foreach atom [dict get $byPosition $p] {
                            if {[lindex $atom 2] in $active} {lappend expected $atom}
                        }
                    }
                    if {$p<[llength $::model::cells]} {
                        lassign [lindex $::model::cells $p] kind value
                        if {$kind eq "text"} {incr offset [string length $value]} else {lappend expected [list $offset $kind $value]}
                    }
                }
                check {[::spectral_tk_transaction::expected $plan $active] eq $expected} {independent event-order oracle}
            }
        }
    }
    puts "Tk SIP candidate transaction: $checks assertions (ordered notes, literal data, clean rollback and uncertain retention)."
} finally {file delete -force $dir}
