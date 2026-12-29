# Independent headless widget model. No Tk GUI or actual user file access.
source [file join [file dirname [info script]] spectral_sip_tk_anchors.tcl]
source [file join [file dirname [info script]] test_sip_tk_widget_model.tcl]
proc check {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAILED: $message"}
    incr ::checks
}
proc s {x} {list string $x}
proc i {x} {list integer $x}
proc o {args} {list object $args}
proc target {index affinity} {o kind [s index] index [s $index] space [s source] affinity [s $affinity]}
proc writeBytes {path bytes} {
    set f [open $path wb];puts -nonewline $f $bytes;close $f
}
set checks 0
set temp [file normalize [file join [pwd] "sip-anchor-fixture-[pid]-[clock clicks]"]]
file mkdir $temp
set path [file join $temp "source with spaces.js"]
try {
    check {[::spectral_tk_anchor::hashBytes [binary decode hex 00c0af]] eq "b627498eed6e146f677f5a266b599b343bcc0e694da97e60aad3a62ae2c14a19"} {literal binary digest}
    foreach numericText {000 001 0001 1.0 1e2 -01} {
        check {[dict get [::spectral_tk_anchor::sourceProjection $numericText] text] eq $numericText} {numeric-looking source never coerced}
    }
    foreach h {c0af 00 eda080 f4908080 efbbbfefbbbf} {
        check {[catch {::spectral_tk_anchor::sourceProjection [binary decode hex $h]}]} {unsupported bytes refused}
    }
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    foreach mode {unit scalar} {
        set atoms [list [list window first] [list image second] [list text "abcdefghij$owl\t  "] \
            [list window w1] [list image i1] [list text "\n"] [list window middle] [list text "x$owl end"] [list image tail]]
        ::model::build $atoms $mode
        set source [::model::widget get 1.0 "end - 1 chars"]
        set disk [encoding convertto utf-8 [string map [list "\n" "\r\n"] $source]]
        set disk "[binary decode hex efbbbf]$disk"
        writeBytes $path $disk
        set snap [::spectral_tk_anchor::capture ::model::widget $path]
        check {[dict get $snap text] eq $source && [dict get $snap bytes] eq $disk && [dict get $snap bom]} {exact named source bytes and projection}
        set batch [list [target 1.0 before-rich] [target 1.0 after-rich] [target end before-rich] [target end after-rich]]
        set expectedBatch {}
        foreach t $batch {lappend expectedBatch [::spectral_tk_anchor::resolve ::model::widget $snap $t]}
        check {[::spectral_tk_anchor::resolveBatch ::model::widget $snap $batch] eq $expectedBatch} {ordered multi-anchor batch proof}
        check {[catch {::spectral_tk_anchor::resolveBatch ::model::widget $snap [lrepeat 129 [lindex $batch 0]]}]} {batch bound}
        set base 0;set line 1
        foreach lineText [split $source "\n"] {
            set units 0;set col 0;set n [string length $lineText]
            while {1} {
                foreach affinity {before-rich after-rich} {
                    set expected [::model::expected [expr {$base+$units}] $affinity]
                    set got [::spectral_tk_anchor::resolve ::model::widget $snap [target "$line.$col" $affinity]]
                    check {$got eq $expected} "exact $mode $line.$col $affinity"
                    set got2 [::spectral_tk_anchor::resolve ::model::widget $snap [o kind [s source] line [i $line] column [i $col] affinity [s $affinity]]]
                    check {$got2 eq $expected} {source target equivalent to index}
                }
                if {$units==$n} break
                scan [string index $lineText $units] %c cp
                incr units
                if {$cp>=0xd800 && $cp<=0xdbff} {incr units}
                incr col
            }
            foreach affinity {before-rich after-rich} {
                check {[::spectral_tk_anchor::resolve ::model::widget $snap [target "$line.end" $affinity]] eq [::model::expected [expr {$base+$n}] $affinity]} {line end exact}
            }
            incr base [expr {$n+1}];incr line
        }
        foreach affinity {before-rich after-rich} {
            check {[::spectral_tk_anchor::resolve ::model::widget $snap [target end $affinity]] eq [::model::expected [string length $source] $affinity]} {source end affinity}
        }
        check {[::spectral_tk_anchor::resolve ::model::widget $snap [o kind [s editor-edge] at [s start]]] eq "1.0"} {true editor start}
        check {[::spectral_tk_anchor::resolve ::model::widget $snap [o kind [s editor-edge] at [s end]]] eq [dict get $snap end]} {true editor end}
        foreach bad {3.0 1.99999999999999999999999 2.999 0.0 1.0+1c {1.0;exec}} {
            check {[catch {::spectral_tk_anchor::resolve ::model::widget $snap [target $bad before-rich]}]} {no clamp or expression indexes}
        }
        writeBytes $path [encoding convertto utf-8 $source]
        check {[catch {::spectral_tk_anchor::resolve ::model::widget $snap [target 1.0 before-rich]}]} {disk byte drift refused}
        writeBytes $path $disk
        set snap [::spectral_tk_anchor::capture ::model::widget $path]
        ::model::build [linsert $atoms 0 [list window external]] $mode
        check {[catch {::spectral_tk_anchor::resolve ::model::widget $snap [target 1.0 before-rich]}]} {widget rich drift refused}
        ::model::build $atoms $mode;set ::model::broken 1
        check {[catch {::spectral_tk_anchor::capture ::model::widget $path}]} {unknown dump component refused}
    }
    foreach atoms [list {} [list [list window lone]] [list [list image a] [list window b]]] {
        ::model::build $atoms scalar;writeBytes $path ""
        set snap [::spectral_tk_anchor::capture ::model::widget $path]
        check {[::spectral_tk_anchor::resolve ::model::widget $snap [target end before-rich]] eq "1.0"} {empty source before rich}
        check {[::spectral_tk_anchor::resolve ::model::widget $snap [target end after-rich]] eq [dict get $snap end]} {empty source after rich}
    }
    foreach text [list "a" "a\n" "a\n\n" "\t  \n"] {
        ::model::build [list [list text $text]] scalar;writeBytes $path [encoding convertto utf-8 $text]
        set snap [::spectral_tk_anchor::capture ::model::widget $path]
        check {[dict get $snap text] eq $text && [::spectral_tk_anchor::resolve ::model::widget $snap [target end after-rich]] eq [dict get $snap end]} {exact final newline and spaces}
    }
    writeBytes $path [encoding convertto utf-8 abc];::model::build {{text abcd}} scalar
    check {[catch {::spectral_tk_anchor::capture ::model::widget $path}]} {dirty source refused}
    if {$::tcl_platform(platform) eq "unix"} {
        set symlink [file join $temp symlink.js];file link -symbolic $symlink $path
        check {[catch {::spectral_tk_anchor::readBoundSource $symlink}]} {symlink refused}
    }
} finally {file delete -force $temp}
puts "Tk anchor proof: $checks assertions (headless independent text-unit/scalar models, exact clean source and media affinity)."
