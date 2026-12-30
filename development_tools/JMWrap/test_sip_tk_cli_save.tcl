# Cross-language real external CLI -> actual native controller TCP.
# Independent headless Text/Button model, actual HLT and source files,
# explicit mock consent. No native desktop or remote user data.
set ::spectral_sip_bridge_fixture_only 1
source [file join [file dirname [info script]] test_sip_tk_persistence_bridge.tcl]
unset ::spectral_sip_bridge_fixture_only
set ::spectral_module_dir [file dirname [file normalize [info script]]]
loadActual spectralTkSipAction
loadActual spectralMarkSipSaved
loadActual spectralMarkSipSaveUncertain
source [file join $::spectral_module_dir spectral_sip_tk_local_control.tcl]
namespace eval ::cliFixture {
    variable clip {};variable consent yes;variable count 0
    variable buffer {};variable done {};variable limit 1048576
}
proc tk_messageBox {args} {
    set k [lsearch -exact $args -type]
    if {$k>=0 && [lindex $args [expr {$k+1}]] eq "yesno"} {return $::cliFixture::consent}
    return ok
}
proc clipboard {op args} {
    if {$op eq "clear"} {set ::cliFixture::clip {};return}
    if {$op eq "append" && [lrange $args 0 2] eq {-type STRING --}} {
        set ::cliFixture::clip [lindex $args 3];return
    }
    error {Only fixed literal clipboard append is supported in fixture.}
}
proc ::cliFixture::readable {ch} {
    if {[catch {set chunk [read $ch 65536]}]} {set ::cliFixture::done error;return}
    append ::cliFixture::buffer $chunk
    if {[string length $::cliFixture::buffer]>$::cliFixture::limit} {set ::cliFixture::done error;return}
    if {[eof $ch]} {set ::cliFixture::done eof}
}
proc ::cliFixture::call {client port token tree expected} {
    # Local test-generated paths, fixed executables/flags. The generated
    # credential is passed only to the child environment during start.
    # Never written to template, command argv, or test output.
    set template [file join $::dir "request with space [incr ::cliFixture::count].json"]
    set bytes [encoding convertto utf-8 [::spectral_sip::canonical $tree]]
    if {[string first $token $bytes]>=0} {error {Test template unexpectedly contains credential.}}
    set f [open $template {WRONLY CREAT EXCL}]
    try {
        fconfigure $f -encoding binary -translation binary
        puts -nonewline $f $bytes
    } finally {close $f}
    if {$client eq "Tcl"} {
        set exe [list [info nameofexecutable] [file join $::spectral_module_dir sip_client.tcl]]
    } elseif {$client eq "Node"} {
        set node [auto_execok node]
        if {![llength $node]} {error {Node executable unavailable.}}
        set exe [list {*}$node [file normalize [file join $::spectral_module_dir .. SpectralHtmlEditor Spectralweb_vscode sip_client.cjs]]]
    } else {error {Unknown test client.}}
    set argv [list {*}$exe $port --json $template --timeout-ms 15000]
    set had [info exists ::env(SPECTRAL_SESSION_TOKEN)]
    if {$had} {set old $::env(SPECTRAL_SESSION_TOKEN)}
    set ::env(SPECTRAL_SESSION_TOKEN) $token
    set ch {}
    try {
        # Tcl's literal-list child argv, no shell or evaluator.
        set ch [open [list | {*}$argv 2>@1] r]
    } finally {
        if {$had} {set ::env(SPECTRAL_SESSION_TOKEN) $old} else {unset -nocomplain ::env(SPECTRAL_SESSION_TOKEN)}
    }
    set timer {}
    try {
        fconfigure $ch -blocking 0 -translation binary -encoding binary
        set ::cliFixture::buffer {};set ::cliFixture::done {}
        fileevent $ch readable [list ::cliFixture::readable $ch]
        set timer [after 20000 {set ::cliFixture::done timeout}]
        if {$::cliFixture::done eq ""} {vwait ::cliFixture::done}
        check {$::cliFixture::done eq "eof"} "$client child completed within bound"
        fileevent $ch readable {}
        # EOF means stdout closed. Blocking close collects true exit code
        # for normal completion, including typed refusals (code 2).
        fconfigure $ch -blocking 1
        set code 0
        if {[catch {close $ch} _ opts]} {
            set ec [dict get $opts -errorcode]
            if {[lindex $ec 0] eq "CHILDSTATUS"} {set code [lindex $ec 2]} else {set code -1}
        }
        set ch {}
        check {$code==$expected} "$client exact expected exit status"
        set wire $::cliFixture::buffer
        check {[string first $token $wire]<0 && [string first $::dir $wire]<0} "$client no credential or private path in response"
        check {[read_file_contents $template] eq $bytes} "$client leaves request template unchanged"
        # No debugging stderr mixed with receipt; strict JSON object only.
        set r [::spectral_sip::readJson $wire]
        check {[::spectral_sip::isResponse $r] && [v $r id] eq [v $tree id] && [v $r op] eq [v $tree op]} "$client strict correlated receipt"
        return $r
    } finally {
        if {$timer ne ""} {after cancel $timer}
        if {$ch ne ""} {catch {fileevent $ch readable {}};catch {fconfigure $ch -blocking 0};catch {close $ch}}
        set ::cliFixture::buffer {}
        file delete -force $template
    }
}
proc ::cliFixture::hello {id} {o v [list integer 1] id [s $id] op [s hello]}
proc ::cliFixture::save {id doc rev} {o v [list integer 1] id [s $id] op [s save] doc [s $doc] baseRevision [s $rev]}
proc ::cliFixture::settle {} {set ::cliFixture::idle 0;after idle {set ::cliFixture::idle 1};vwait ::cliFixture::idle}
if {[info exists ::spectral_cli_save_fixture_only] && $::spectral_cli_save_fixture_only} {return}
set checks 0;set cwd [pwd];set dir [file normalize [file join [pwd] "sip-cli-save-[pid]-[clock clicks]"]]
file mkdir $dir
set hadEnv [info exists ::env(SPECTRAL_EXPERIMENTAL_TK_SIP)]
if {$hadEnv} {set oldEnv $::env(SPECTRAL_EXPERIMENTAL_TK_SIP)}
try {
    set ::env(SPECTRAL_EXPERIMENTAL_TK_SIP) 1
    set current_file [file join $dir {cli actual named source.js}]
    set logical "\talpha\nbeta 🦉;";set raw [encoding convertto utf-8 "\talpha\r\nbeta 🦉;"]
    writeBytes $current_file $raw
    set sidecar [file join $dir {retained literal note.txt}];writeBytes $sidecar {existing note}
    set do_embed_images 0;set embedded_content_on_single_line 1
    set global_tagsonly 0;set all_tags {};set update_frozen 0;set spectral_subfolder .secure-notes
    set modified 0;set saving 0;set cmd_to_editor 0;set file_lastmod {}
    set suppress_modified_events 0;set suppress_clean_modified_events 0
    ::bridge::reset $logical
    set ::fixture::randQueue {prior}
    insertGeneralFile .t 1.2 $sidecar N
    set initial [hlt:save .t savingToFile]
    writeBytes "$current_file.hlt" [encoding convertto utf-8 "$initial\n"]
    set b [::spectral_tk_source_guard::openSnapshot $current_file]
    ::spectral_tk_source_guard::bindOpened .t [dict get $b source] [dict get $b companion]
    set original [::spectral_tk_source_guard::snapshot $current_file]
    set oldHlt [::spectral_tk_source_guard::companionSnapshot $current_file]
    set active [::spectral_tk_control::start]
    check {[dict get $active status] eq "active" && ![dict get $active saveGrant]} {note-only default starts}
    set port [dict get $active port];set token $::cliFixture::clip
    set h [::cliFixture::call Node $port $token [::cliFixture::hello default] 0]
    check {[v [f $h result] grants] eq {{string rich.insert}}} {default note-only grant through Node}
    set req [::cliFixture::save denied [v [f $h result] doc] [v [f $h result] revision]]
    set d [::cliFixture::call Node $port $token $req 2]
    check {![v $d ok] && [v [f $d error] code] eq "FORBIDDEN"} {Node default Save denied}
    check {[::cliFixture::call Tcl $port $token $req 2] eq $d} {Tcl default Save denied exact replay}
    check {[::spectral_tk_source_guard::snapshot $current_file] eq $original && [::spectral_tk_source_guard::companionSnapshot $current_file] eq $oldHlt} {denied grants do not write}
    ::spectral_tk_control::stop
    set active [::spectral_tk_control::start 1]
    check {[dict get $active status] eq "active" && [dict get $active saveGrant]} {fresh separate Save grant}
    set port [dict get $active port];set token $::cliFixture::clip
    set h [::cliFixture::call Tcl $port $token [::cliFixture::hello granted] 0]
    check {[lmap g [v [f $h result] grants] {::spectral_sip::data $g}] eq {rich.insert document.save}} {Tcl actual granted Save advertised}
    set doc [v [f $h result] doc];set rev [v [f $h result] revision]
    set literal {literal 🦉 [error MUST_NOT_EVAL] $token}
    set beforePumps $::bridge::pumps;set ::bridge::refusePump 1
    set req [o v [list integer 1] id [s note] op [s insert] doc [s $doc] baseRevision [s $rev] items [list array [list [noteItem 2.3 cli_note $literal]]]]
    set r [::cliFixture::call Tcl $port $token $req 0]
    check {[v $r ok] && $modified && ![v [f $r result] sourceChanged]} {actual Tcl CLI source-neutral note}
    set rev [v [f $r result] revision]
    set save [::cliFixture::save persist $doc $rev]
    set r [::cliFixture::call Node $port $token $save 0]
    check {[v $r ok] && [v [f $r result] source] eq "already-current" && [v [f $r result] rich] eq "saved" &&
        [v [f $r result] savedRevision] eq $rev && !$modified && $::bridge::pumps==$beforePumps} {Node real named companion Save receipt and clean state}
    set persisted [::spectral_tk_source_guard::companionSnapshot $current_file]
    check {[::spectral_tk_source_guard::snapshot $current_file] eq $original && [plain [readHltText "$current_file.hlt"]] eq $logical &&
        [::bridge::payloads] eq [list {existing note} [encoding convertto utf-8 $literal]]} {exact CRLF source and note sidecar after actual Save}
    check {[::cliFixture::call Tcl $port $token $save 0] eq $r && [::spectral_tk_source_guard::companionSnapshot $current_file] eq $persisted} {cross-language same-ID replay does not write}
    ::cliFixture::settle
    set noop [::cliFixture::save noOp $doc $rev]
    set r [::cliFixture::call Tcl $port $token $noop 0]
    check {[v [f $r result] status] eq "already-saved" && [::spectral_tk_source_guard::companionSnapshot $current_file] eq $persisted} {actual Tcl new-ID no-op}
    check {[::cliFixture::call Node $port $token $noop 0] eq $r && [::spectral_tk_source_guard::companionSnapshot $current_file] eq $persisted} {reverse cross-language replay}
    ::cliFixture::settle
    check {[dict get [::spectral_tk_control::undo] status] eq "none"} {old note undo invalidated}
    writeBytes "$current_file.hlt" {external unreviewed HLT}
    set r [::cliFixture::call Node $port $token [::cliFixture::save stale $doc $rev] 2]
    check {![v $r ok] && [read_file_contents "$current_file.hlt"] eq "external unreviewed HLT" &&
        [::spectral_tk_source_guard::snapshot $current_file] eq $original} {external HLT retained after actual CLI request}
    ::spectral_tk_control::stop
    check {[catch {set c [socket 127.0.0.1 $port]}] && [::spectral_command_mode::current] eq "none"} {actual loopback shut down}
    puts "Tk current-name Save actual Node/Tcl CLI cross-check: $checks assertions passed."
} finally {
    catch {::spectral_tk_control::discard}
    if {$hadEnv} {set ::env(SPECTRAL_EXPERIMENTAL_TK_SIP) $oldEnv} else {unset -nocomplain ::env(SPECTRAL_EXPERIMENTAL_TK_SIP)}
    cd $cwd
    foreach btn [dict keys $::fixture::buttons] {catch {destroy $btn}}
    file delete -force $dir
}
