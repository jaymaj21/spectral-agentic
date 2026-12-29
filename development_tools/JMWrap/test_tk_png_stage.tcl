# Actual source guard, strict typed canonicalizer and exclusive local
# PNG sidecar stage, disposable source-only widget model. No GUI.
source [file join [file dirname [info script]] spectral_tk_png_stage.tcl]
proc s x {list string $x}
proc o args {list object $args}
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc writeBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
proc readBytes {path} {set f [open $path rb];set b [read $f];close $f;return $b}
proc ::stageWidget {op args} {if {$op ne "get"} {error {unexpected model op}};return $::logical}
proc item {id alt bytes {digest {}}} {
    if {$digest eq ""} {set digest [::spectral_sip_digest::hashBytes $bytes]}
    set asset [o kind [s inline] mime [s image/png] base64 [s [binary encode base64 -maxlen 0 $bytes]] sha256 [s $digest]]
    set p [o kind [s media] presentation [s image] alt [s $alt] asset $asset]
    if {$id ne ""} {set d [::spectral_sip::data $p];dict set d id [s $id];set p [list object $d]}
    o target [o kind [s index] index [s 2.0] space [s source] affinity [s after-rich]] payload $p
}
proc bindStage {} {
    set b [::spectral_tk_source_guard::openSnapshot $::path]
    ::spectral_tk_source_guard::bindOpened ::stageWidget [dict get $b source] [dict get $b companion]
    set ::bound $b;set ::generation [::spectral_tk_source_guard::bindingGeneration $::path]
}
proc stage {nonce {subfolder .spectral}} {
    ::spectral_tk_png_stage::Stage new $::path $::generation [dict get $::bound source] [dict get $::bound companion] $nonce $subfolder
}
if {[info exists ::spectral_tk_png_stage_fixture_only] && $::spectral_tk_png_stage_fixture_only} {return}
set checks 0
set dir [file normalize [file join [pwd] "png-stage-[pid]-[clock clicks]"]]
file mkdir $dir
set st {}
try {
    set path [file join $dir {source with spaces.js}]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set logical "a$owl\nb";set bytes [encoding convertto utf-8 "a$owl\r\nb"]
    writeBytes $path $bytes;writeBytes "$path.hlt" existing-hlt
    bindStage
    set png [binary decode base64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==]
    set nonce [string repeat a 32]
    set st [stage $nonce]
    set r [$st stage [list [item photo-1 "literal $owl & label" $png] [item {} {} $png]]]
    set a [lindex $r 0];set b [lindex $r 1]
    set p1 [dict get $a path];set p2 [dict get $b path]
    check {[file tail $p1] eq "sip-$nonce-0001.png" && [file tail $p2] eq "sip-$nonce-0002.png"} {only trusted local nonce chooses PNG filenames}
    check {[dict get $a id] eq "photo-1" && [dict get $b id] eq "spectral-image-$nonce-2"} {explicit and generated logical IDs}
    check {[readBytes $p1] eq [dict get $a prepared bytes] && [readBytes $p2] eq [dict get $b prepared bytes] && [dict get $a snapshot bytes] eq [readBytes $p1]} {actual canonical exact binary readback}
    check {[dict get [::spectral_tk_image_alt::decode [dict get $a tag]] alt] eq "literal $owl & label"} {literal alt persisted in local stage record}
    check {[$st commit] eq $r} {local transfer exact records};$st destroy;set st {}
    check {[file exists $p1] && [file exists $p2]} {commit retains staged assets}
    set st [stage [string repeat b 32]]
    set r [$st stage [list [item clean {} $png]]];set p [dict get [lindex $r 0] path]
    set outcome [$st rollback]
    check {[$st rollback] eq $outcome} {idempotent explicit rollback}
    # Platforms without trustworthy inode evidence deliberately retain.
    if {[lindex [dict get [lindex $r 0] snapshot identity] 1] ne "0"} {check {![file exists $p] && [dict get $outcome removed] eq [list $p]} {owned exact stage removed}}
    $st destroy;set st {}
    set nonce [string repeat c 32]
    set collision [file join $dir .spectral "sip-$nonce-0002.png"];writeBytes $collision foreign
    set st [stage $nonce]
    check {[catch {$st stage [list [item first {} $png] [item second {} $png]]}]} {exclusive second sibling collision refuses batch}
    check {[readBytes $collision] eq "foreign"} {foreign preexisting sibling unchanged}
    $st destroy;set st {}
    set st [stage [string repeat d 32]]
    set r [$st stage [list [item changed {} $png]]];set p [dict get [lindex $r 0] path]
    writeBytes $p changed
    check {[catch {$st commit}]} {staged drift refuses commit}
    set outcome [$st rollback];$st destroy;set st {}
    check {[dict get $outcome preserved] eq [list $p] && [readBytes $p] eq "changed"} {modified PNG never deleted}
    set st [stage [string repeat e 32]]
    set r [$st stage [list [item recover {} $png]]];set p [dict get [lindex $r 0] path]
    $st destroy;set st {}
    check {[file exists $p]} {destructor does not delete assets potentially referenced by widget}
    set st [stage [string repeat f 32] .preflight]
    check {[catch {$st stage [list [item same {} $png] [item same {} $png]]}]} {duplicate IDs refused}
    check {![file exists [file join $dir .preflight]]} {whole batch preflight does not create folder};$st destroy;set st {}
    set st [stage [string repeat f 32] .preflight]
    check {[catch {$st stage [list [item first {} $png] [item bad {} $png [string repeat 0 64]]]}]} {wrong source digest of later PNG refused}
    check {![file exists [file join $dir .preflight]]} {bad later PNG leaves no staged files};$st destroy;set st {}
    set st [stage [string repeat f 32] .preflight]
    check {[catch {$st stage [list [item used {} $png]] {used}}]} {existing local image ID refused};$st destroy;set st {}
    set st [stage [string repeat 1 32]]
    set r [$st stage [list [item stale {} $png]]];set p [dict get [lindex $r 0] path]
    writeBytes "$path.hlt" changed-hlt
    check {[catch {$st commit}]} {companion drift refuses stage commit}
    check {[$st preserve] eq $r && [catch {$st rollback}]} {uncertainty explicitly retained}
    $st destroy;set st {}
    check {[file exists $p] && [readBytes "$path.hlt"] eq "changed-hlt"} {no accidental companion overwrite}
    writeBytes "$path.hlt" existing-hlt;bindStage
    set st [stage [string repeat 4 32]]
    set r [$st stage [list [item drift-source {} $png]]];set p [dict get [lindex $r 0] path]
    writeBytes $path changed-source
    check {[catch {$st commit}]} {source byte drift refuses stage transfer}
    $st preserve;$st destroy;set st {}
    check {[readBytes $path] eq "changed-source" && [file exists $p]} {source drift remains intact and uncertain asset preserved}
    writeBytes $path $bytes;bindStage
    set st [stage [string repeat 5 32]]
    set r [$st stage [list [item replaced {} $png]]];set p [dict get [lindex $r 0] path]
    set expected [readBytes $p]
    file rename $p "$p.prior";writeBytes $p $expected
    if {[lindex [dict get [lindex $r 0] snapshot identity] 1] ne "0"} {
        check {[catch {$st commit}]} {same-byte inode replacement not mistaken for owned file}
        set outcome [$st rollback]
        check {[dict get $outcome preserved] eq [list $p] && [readBytes $p] eq $expected} {same-byte foreign replacement preserved}
    } else {$st preserve}
    $st destroy;set st {}
    set st [stage [string repeat 2 32]]
    set r [$st stage [list [item stale2 {} $png]]];set p [dict get [lindex $r 0] path]
    bindStage
    check {[catch {$st commit}]} {same-byte reopen generation refuses commit};$st destroy;set st {}
    if {$::tcl_platform(platform) eq "unix"} {
        file mkdir [file join $dir external]
        file link -symbolic [file join $dir .linked] [file join $dir external]
        set st [stage [string repeat 3 32] .linked]
        check {[catch {$st stage [list [item link {} $png]]}]} {symlink folder refused}
        check {![llength [glob -nocomplain -directory [file join $dir external] *]]} {no external side effect}
        $st destroy;set st {}
        set st [stage [string repeat 6 32] .move]
        set r [$st stage [list [item moved {} $png]]];set p [dict get [lindex $r 0] path]
        file rename [file join $dir .move] [file join $dir moved-old]
        file mkdir [file join $dir .move];writeBytes $p foreign
        check {[catch {$st commit}]} {directory replacement refuses stage transfer}
        set outcome [$st rollback]
        check {[dict get $outcome preserved] eq [list $p] && [readBytes $p] eq "foreign" &&
            [file exists [file join $dir moved-old [file tail $p]]]} {foreign replacement and moved original preserved}
        $st destroy;set st {}

    }
    check {[readBytes $path] eq $bytes && [readBytes "$path.hlt"] eq "existing-hlt" && [file exists $p1] && [file exists $p2]} {source, companion and prior committed stages untouched}
    puts "Tk typed PNG exclusive stage: $checks assertions, no widget or grant."
} finally {
    if {$st ne ""} {$st destroy}
    file delete -force $dir
}
