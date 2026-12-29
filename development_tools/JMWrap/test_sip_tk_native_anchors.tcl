# Native Tk parity test, run with a working display. No actual Spectral
# application session or user files; disposable widget/source fixture.
package require Tk
source [file join [file dirname [info script]] spectral_sip_tk_native_notes.tcl]
proc s {x} {list string $x}
proc o {args} {list object $args}
proc target {index affinity} {o kind [s index] space [s source] index [s $index] affinity [s $affinity]}
proc check {condition message} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $message"};incr ::checks}
set checks 0
set dir [file normalize [file join [pwd] "sip-native-anchor-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
set path [file join $dir "native source.js"]
try {
    text .t -undo 1
    pack .t
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set source "abcdefghij$owl\t  \nline 2"
    .t insert 1.0 $source
    button .t.leading -text N
    .t window create 1.0 -window .t.leading
    set leadingImage [image create photo -width 1 -height 1]
    .t image create 1.0 -image $leadingImage
    button .t.middle -text N
    .t window create 1.6 -window .t.middle
    button .t.trailing -text N
    .t window create "end - 1 chars" -window .t.trailing
    update idletasks
    check {[.t get 1.0 "end - 1 chars"] eq $source} {native embedded windows and image are source-neutral}
    set bytes [encoding convertto utf-8 [string map [list "\n" "\r\n"] $source]]
    set f [open $path wb];puts -nonewline $f $bytes;close $f
    set snap [::spectral_tk_anchor::capture .t $path]
    check {[dict get $snap bytes] eq $bytes && [dict get $snap text] eq $source} {native logical projection and exact raw bytes}
    set startBefore [::spectral_tk_anchor::resolve .t $snap [target 1.0 before-rich]]
    set startAfter [::spectral_tk_anchor::resolve .t $snap [target 1.0 after-rich]]
    check {$startBefore eq "1.0" && [.t compare $startAfter > $startBefore] && [.t get 1.0 $startAfter] eq ""} {leading rich group affinity}
    set endBefore [::spectral_tk_anchor::resolve .t $snap [target end before-rich]]
    set endAfter [::spectral_tk_anchor::resolve .t $snap [target end after-rich]]
    check {[.t compare $endBefore < $endAfter] && $endAfter eq [.t index "end - 1 chars"]} {trailing rich affinity/no sentinel}
    # Independent scalar enumeration with complete expected prefix/suffix.
    set base 0;set line 1
    foreach lineText [split $source "\n"] {
        set unit 0;set col 0;set n [string length $lineText]
        while {1} {
            set offset [expr {$base+$unit}]
            foreach affinity {before-rich after-rich} {
                set at [::spectral_tk_anchor::resolve .t $snap [target "$line.$col" $affinity]]
                check {[.t get 1.0 $at] eq [string range $source 0 [expr {$offset-1}]] && [.t get $at "end - 1 chars"] eq [string range $source $offset end]} "native scalar $line.$col $affinity"
            }
            if {$unit==$n} break
            scan [string index $lineText $unit] %c cp;incr unit
            if {$cp>=0xd800 && $cp<=0xdbff} {incr unit}
            incr col
        }
        incr base [expr {$n+1}];incr line
    }
    # Rich insertion does not write source even if attached to an index.
    set at [::spectral_tk_anchor::resolve .t $snap [target 2.2 after-rich]]
    set stage [::spectral_tk_sidecar::Stage new $snap [string repeat a 32]]
    set item [o target [target 2.2 after-rich] payload [o kind [s note] id [s localnote] text [s {literal [error EXECUTED]}]]]
    set paths [$stage stage [list $item]]
    set notePath [dict get [lindex $paths 0] path]
    # Native test uses a fixed data-only callback, never executes the
    # note text or interprets a remote file path.
    proc showFixtureNote {file} {set ::shown [dict get [::spectral_tk_anchor::readBoundSource $file] bytes]}
    button .t.inserted -text N -command [list showFixtureNote $notePath]
    .t window create $at -window .t.inserted
    set ::general_filenames(.t.inserted) $notePath
    check {[.t get 1.0 "end - 1 chars"] eq $source} {actual Tk note window insertion exact source}
    .t.inserted invoke
    check {$::shown eq {literal [error EXECUTED]}} {native fixed callback reads literal sidecar}
    $stage commit
    $stage destroy
    check {[catch {::spectral_tk_anchor::resolve .t $snap [target 2.2 after-rich]}]} {old snapshot refuses changed visible widget}
    set current [::spectral_tk_anchor::capture .t $path]
    check {[dict get $current bytes] eq $bytes} {disk still exact after native note window}
    # Candidate transaction against actual native widget and fixed
    # button hooks. Fixture-owned evidence excludes only proven new
    # widgets; this is not yet full production Spectral rich revision.
    proc fixtureEvidence {exclude} {
        set children {};foreach child [lsort [winfo children .t]] {
            if {$child ni $exclude} {lappend children [list $child [$child configure]]}
        }
        set map {};foreach n [lsort [array names ::general_filenames]] {
            if {$n ni $exclude} {lappend map $n $::general_filenames($n)}
        }
        list open-fixture $children $map [lsort [.t image names]]
    }
    proc fixtureItem {index affinity id literal} {
        o target [target $index $affinity] payload [o kind [s note] id [s $id] text [s $literal]]
    }
    set h [::spectral_tk_native::Notes new .t showFixtureNote ::general_filenames]
    set items [list [fixtureItem 1.0 before-rich alpha one] [fixtureItem 2.2 after-rich beta {literal [error EXECUTED]}] [fixtureItem 2.2 after-rich gamma 000]]
    set nonce [string repeat b 32]
    set result [::spectral_tk_transaction::execute .t $current $items $nonce {localnote} [fixtureEvidence {}] fixtureEvidence [list $h place] [list $h owns] [list $h remove]]
    check {[dict get $result insertedIds] eq {alpha beta gamma}} {native transaction receipt order}
    set second ".t.sip_${nonce}_2";set third ".t.sip_${nonce}_3"
    check {[.t compare [.t index $second] < [.t index $third]]} {same-anchor native transaction order}
    $second invoke
    check {$::shown eq {literal [error EXECUTED]}} {native transactional callback literal}
    set refreshed [::spectral_tk_anchor::capture .t $path]
    check {[dict get $refreshed bytes] eq $bytes && [dict get $refreshed text] eq $source} {native transaction exact source}
    proc failClean {hooks rec} {
        incr ::placeCount
        if {$::placeCount==2} {error {clean fixture refusal}}
        $hooks place $rec
    }
    set ::placeCount 0
    set nonce [string repeat c 32]
    check {[catch {::spectral_tk_transaction::execute .t $refreshed $items $nonce {} [fixtureEvidence {}] fixtureEvidence [list failClean $h] [list $h owns] [list $h remove]} msg opts] && [dict get $opts -errorcode] eq {SIPTK TRANSACTION_REFUSED}} {native clean refusal rollback}
    check {[catch {::spectral_tk_anchor::verifyCurrent .t $refreshed}]==0 && ![llength [glob -nocomplain -directory [file join $dir .spectral] "sip-$nonce-*"]]} {native exact pretransaction state and staged files restored}
    $h destroy
    puts "Native Tk SIP anchor parity: $checks assertions."
} finally {
    catch {destroy .}
    file delete -force $dir
}
