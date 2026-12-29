# Optional actual native Tk fixture. No Spectral app activation,
# no server, no user files. Execute under a real Tk display.
package require Tk
source [file join [file dirname [info script]] spectral_sip_tk_native_notes.tcl]
source [file join [file dirname [info script]] spectral_sip_tk_protected_state.tcl]
proc check {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAIL: $message"}
    incr ::checks
}
proc writeBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
proc s {v} {list string $v}
proc o {args} {list object $args}
proc item {index id} {o target [o kind [s index] space [s source] index [s $index] affinity [s after-rich]] payload [o kind [s note] id [s $id] text [s {literal [error MUST_NOT_EVAL]}]]}
proc evidence {exclude} {
    $::lease inspect $exclude
}
proc showFixture {path} {set ::shown [dict get [::spectral_tk_source_guard::rawSnapshot $path 0 1000] bytes]}
set dir [file normalize [file join [pwd] "sip-native-protected-[pid]-[clock clicks]"]]
file mkdir $dir
set checks 0
try {
    set path [file join $dir source.js];set notePath [file join $dir retained.txt]
    set pngPath [file join $dir retained.png]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "alpha$owl\nsecond"
    writeBytes $path [encoding convertto utf-8 [string map [list "\n" "\r\n"] $logical]]
    writeBytes "$path.hlt" fake-old-hlt;writeBytes $notePath original-note
    frame .t
    text .t.l -width 5
    text .t.t -undo 1 -width 40 -height 10
    pack .t.l .t.t -side left
    pack .t
    .t.t insert 1.0 $logical
    button .t.old -text N -command [list showFixture $notePath]
    .t.t window create 1.1 -window .t.old
    set photo [image create photo -width 2 -height 2]
    $photo put red -to 0 0 2 2
    $photo write $pngPath -format png
    .t.t image create 2.1 -image $photo
    array set ::general_filenames [list .t.old $notePath]
    array set ::image_filenames [list $photo $pngPath]
    array set ::sound_filenames {}
    array set ::comment_checksums {.t.old abc}
    .t.t tag configure hot -foreground red
    .t.t tag add hot 1.0 1.4
    .t.t tag configure noteStyle -underline 1
    .t.t tag add noteStyle 1.1 1.2
    .t.t tag bind hot <Button-1> {error MUST_NOT_EVAL}
    .t.t mark set anchor 2.1
    .t.t mark gravity anchor left
    update idletasks
    set bound [::spectral_tk_source_guard::openSnapshot $path]
    ::spectral_tk_source_guard::bindOpened .t.t [dict get $bound source] [dict get $bound companion]
    proc currentNativePath {} {return $::path}
    set ::lease [::spectral_tk_protected::Lease new .t.t $path {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} currentNativePath]
    set original [evidence {}]
    check {[evidence {}] eq $original} {deterministic native full evidence}
    .t.t tag configure hot -foreground blue
    check {[evidence {}] ne $original} {native tag attribute change}
    .t.t tag configure hot -foreground red
    check {[evidence {}] eq $original} {native tag restored}
    $photo put blue -to 0 0 1 1
    check {[evidence {}] ne $original} {native pixel mutation, unchanged mapped file}
    $photo put red -to 0 0 1 1
    check {[evidence {}] eq $original} {native pixels restored}
    .t.old configure -text X
    check {[evidence {}] ne $original} {native button mutation}
    .t.old configure -text N
    check {[evidence {}] eq $original} {native button restored}
    button .t.orphan -text orphan
    check {[catch {evidence {}}]} {native unknown sibling is not structural}
    destroy .t.orphan
    check {[evidence {}] eq $original} {native composite inventory restored}
    set hooks [::spectral_tk_native::Notes new .t.t showFixture ::general_filenames]
    set snap [::spectral_tk_anchor::capture .t.t $path]
    set nonce [string repeat a 32]
    set items [list [item 1.0 first] [item 1.2 second] [item end third]]
    set result [::spectral_tk_transaction::execute .t.t $snap $items $nonce {} $original evidence [list $hooks place] [list $hooks owns] [list $hooks remove]]
    check {[dict get $result insertedIds] eq {first second third}} {native transaction receipts}
    set names [lmap i {1 2 3} {format ".t.t.sip_%s_%d" $nonce $i}]
    check {[evidence $names] eq $original} {native old protected evidence invariant through insertion}
    check {[.t.t get 1.0 end-1c] eq $logical} {native source exact}
    set data [dict get [::spectral_tk_source_guard::snapshot $path] bytes]
    check {$data eq [encoding convertto utf-8 [string map [list "\n" "\r\n"] $logical]]} {disk source exact}
    $hooks destroy
    # Optional real Text proof of the same candidate adapter callbacks
    # used by strict Session; no actual application's grant or socket.
    source [file join [file dirname [info script]] spectral_sip_tk_adapter.tcl]
    proc markNativeFixtureDirty {} {
        .t.t edit modified 1
        expr {[.t.t edit modified] ? 1 : 0}
    }
    set hooks [::spectral_tk_native::Notes new .t.t showFixture ::general_filenames]
    set adapter [::spectral_tk_adapter::Adapter new .t.t $path {::general_filenames ::image_filenames ::sound_filenames ::comment_checksums} currentNativePath [list $hooks place] [list $hooks owns] [list $hooks remove] markNativeFixtureDirty .native-notes]
    set session [::spectral_sip_session::Session new [list $adapter getState] [list $adapter insert] {positionKinds {editor-edge source index}}]
    set c [$session credentials]
    set h [o v [list integer 1] id [s hello] op [s hello] token [s [dict get $c token]]]
    set h [::spectral_sip::readJson [$session handle [encoding convertto utf-8 [::spectral_sip::canonical $h]]]]
    check {[::spectral_sip_session::val $h ok]} {native strict session hello}
    set rev [::spectral_sip_session::val [::spectral_sip::field $h result] revision]
    set q [o v [list integer 1] id [s insert] op [s insert] token [s [dict get $c token]] doc [s [dict get $c doc]] baseRevision [s $rev] items [list array [list [item 1.3 actual]]]]
    set r [::spectral_sip::readJson [$session handle [encoding convertto utf-8 [::spectral_sip::canonical $q]]]]
    check {[::spectral_sip_session::val $r ok] && [::spectral_sip_session::val [::spectral_sip::field $r result] sourceChanged]==0} {native strict typed note receipt}
    check {[.t.t edit modified] && [.t.t get 1.0 end-1c] eq $logical && [llength [glob -nocomplain -directory [file join $dir .native-notes] sip-*]]==1} {native dirty, literal source and local sidecar}
    $session destroy;$adapter destroy;$hooks destroy
    # A lazy window has no verified identity; do not update or invoke
    # its deferred script. Refuse without running the creation callback.
    set ::lazyRan 0
    .t.t window create 1.0 -create {set ::lazyRan 1; button .t.lazy}
    check {[catch {evidence {}}] && !$::lazyRan} {lazy native window refused without executing script}
    $::lease destroy
    puts "Native Tk protected-rich evidence: $checks assertions."
} finally {catch {destroy .};file delete -force $dir}
