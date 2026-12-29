source [file join [file dirname [info script]] spectral_sip_tk_sidecars.tcl]
proc s {x} {list string $x}
proc o {args} {list object $args}
proc item {id text} {
    set p [o kind [s note] text [s $text]]
    if {$id ne ""} {set d [::spectral_sip::data $p];dict set d id [s $id];set p [list object $d]}
    return [o target [o kind [s editor-edge] at [s end]] payload $p]
}
proc check {condition message} {
    if {![uplevel 1 [list expr $condition]]} {error "FAILED: $message"}
    incr ::checks
}
proc writeBytes {path bytes} {set f [open $path wb];puts -nonewline $f $bytes;close $f}
proc readBytes {path} {set f [open $path rb];set b [read $f];close $f;return $b}
set dir [file normalize [file join [pwd] "sip-sidecar-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
set path [file join $dir "source with spaces.js"]
set checks 0
try {
    set source [encoding convertto utf-8 "let x = 1;\r\n"]
    writeBytes $path $source
    set snap [::spectral_tk_anchor::readBoundSource $path]
    set local [string repeat a 32]
    set st [::spectral_tk_sidecar::Stage new $snap $local]
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set literal "literal \[error EXECUTED\] \$env(HOME) $owl\r\n  "
    set result [$st stage [list [item requested.note $literal] [item {} 000]]]
    set p1 [dict get [lindex $result 0] path];set p2 [dict get [lindex $result 1] path]
    check {[file tail $p1] eq "sip-$local-0001.txt" && [file tail $p2] eq "sip-$local-0002.txt"} {only local nonce chooses filenames}
    check {[dict get [lindex $result 0] id] eq "requested.note" && [dict get [lindex $result 1] id] eq "spectral-note-$local-2"} {logical identities}
    check {[readBytes $p1] eq [encoding convertto utf-8 $literal] && [readBytes $p2] eq "000"} {literal exact sidecar bytes including numeric and CRLF}
    check {[readBytes $path] eq $source} {source unchanged}
    set kept [$st commit];$st destroy
    check {$kept eq $result && [file exists $p1] && [file exists $p2]} {commit keeps sidecars}
    set st [::spectral_tk_sidecar::Stage new $snap [string repeat b 32]]
    set result [$st stage [list [item a new] [item b other]]]
    set rollback [$st rollback];check {[$st rollback] eq $rollback} {idempotent rollback decision};$st destroy
    check {[llength [dict get $rollback removed]]==2 && ![llength [dict get $rollback preserved]]} {rollback only own exact files}
    check {[file exists $p1] && [file exists $p2]} {prior committed files preserved}
    set nonce [string repeat c 32]
    set collision [file join $dir .spectral "sip-$nonce-0002.txt"]
    writeBytes $collision old
    set st [::spectral_tk_sidecar::Stage new $snap $nonce]
    check {[catch {$st stage [list [item x first] [item y second]]} msg opts] && [dict get $opts -errorcode] eq {SIPTK SIDECAR_REFUSED}} {exclusive collision refuses batch}
    check {[readBytes $collision] eq "old" && ![file exists [file join $dir .spectral "sip-$nonce-0001.txt"]]} {existing untouched, own first rolled back}
    $st destroy
    set st [::spectral_tk_sidecar::Stage new $snap [string repeat d 32]]
    set r [$st stage [list [item x before]]]
    set p [dict get [lindex $r 0] path]
    writeBytes $p changed
    check {[catch {$st commit}]} {externally changed sidecar refused commit}
    set outcome [$st rollback];$st destroy
    check {[dict get $outcome preserved] eq [list $p] && [readBytes $p] eq "changed"} {modified sidecar not deleted}
    set st [::spectral_tk_sidecar::Stage new $snap [string repeat e 32]]
    set r [$st stage [list [item x note]]]
    set p [dict get [lindex $r 0] path]
    writeBytes $path changed
    check {[catch {$st commit}]} {exact source byte drift refuses commit}
    set outcome [$st rollback];$st destroy
    check {![file exists $p] && [readBytes $path] eq "changed"} {rollback never overwrites changed source}
    writeBytes $path $source;set snap [::spectral_tk_anchor::readBoundSource $path]
    set nonce [string repeat f 32]
    set st [::spectral_tk_sidecar::Stage new $snap $nonce .new]
    check {[catch {$st stage [list [item dup a] [item dup b]]}]} {duplicate IDs preflight}
    check {![file exists [file join $dir .new]]} {preflight makes no folder}
    $st destroy
    set st [::spectral_tk_sidecar::Stage new $snap $nonce .new]
    check {[catch {$st stage [list [item used a]] {used}}]} {existing logical identity preflight refusal}
    $st destroy
    check {[catch {::spectral_tk_sidecar::Stage new $snap $nonce ../escape}]} {folder path traversal refused}
    foreach name {CON PRN AUX NUL com1 LPT9.txt {bad name} foo.} {
        check {[catch {::spectral_tk_sidecar::Stage new $snap $nonce $name}]} "unsafe portable folder refused: $name"
    }
    check {[::spectral_tk_sidecar::validateSubfolder .notes_2] eq ".notes_2"} {trusted custom folder validated}

    if {$::tcl_platform(platform) eq "unix"} {
        file mkdir [file join $dir other]
        file link -symbolic [file join $dir .linked] [file join $dir other]
        set st [::spectral_tk_sidecar::Stage new $snap $nonce .linked]
        check {[catch {$st stage [list [item x test]]}]} {symlink folder refused}
        $st destroy
        check {![llength [glob -nocomplain -directory [file join $dir other] *]]} {no writes outside bound folder}
    }
    set st [::spectral_tk_sidecar::Stage new $snap [string repeat 9 32]]
    set r [$st stage [list [item retained literal]]]
    set p [dict get [lindex $r 0] path]
    check {[$st preserve] eq $r && [catch {$st rollback}]} {uncertain widget reference prevents automatic rollback}
    $st destroy
    check {[readBytes $p] eq "literal"} {destructor retains uncertain staged file}
    check {[readBytes $path] eq $source} {source intact after all tests}
} finally {file delete -force $dir}
puts "Tk note sidecar staging: $checks assertions, exclusive writes and owned-only rollback."
