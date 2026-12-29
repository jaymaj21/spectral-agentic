# Actual Session + bounded real SIP loopback + trusted candidate
# adapter/lease/transaction with independently modeled Tk rich cells.
# No actual editor/UI activation, no remote Save, no user paths.
source [file join [file dirname [info script]] spectral_sip_tk_adapter.tcl]
source [file join [file dirname [info script]] spectral_sip_loopback.tcl]
source [file join [file dirname [info script]] test_sip_tk_rich_model.tcl]
namespace eval ::atfixture {
    variable dirtyCalls 0
    variable dirtyMode ok
    variable path {}
    variable adapter {}
    variable nestedRefused 0
}
proc ::atfixture::currentPath {} {return $::atfixture::path}
proc ::atfixture::markDirty {} {
    variable dirtyCalls;variable dirtyMode;variable adapter;variable nestedRefused
    incr dirtyCalls
    switch -- $dirtyMode {
        fail {return 0}
        mutate {dict set ::richmodel::tagConfig hot unexpected;return 1}
        reenter {set nestedRefused [catch {$adapter getState}];return 1}
        default {return 1}
    }
}
proc i {x} {::spectral_sip_session::i $x}
proc val {tree key} {::spectral_sip_session::val $tree $key}
proc field {tree key} {::spectral_sip::field $tree $key}
proc put {tree key value} {
    set d [::spectral_sip::data $tree];dict set d $key $value;return [list object $d]
}
proc wire {tree} {encoding convertto utf-8 [::spectral_sip::canonical $tree]}
proc hello {session id} {
    o v [i 1] id [s $id] op [s hello] token [s [dict get [$session credentials] token]]
}
proc item {index id literal} {
    set p [o kind [s note] text [s $literal]]
    if {$id ne ""} {set p [put $p id [s $id]]}
    o payload $p target [o kind [s index] space [s source] index [s $index] affinity [s after-rich]]
}
proc insertion {session id rev items} {
    set q [hello $session $id]
    set q [put $q op [s insert]]
    set q [put $q doc [s [dict get [$session credentials] doc]]]
    set q [put $q baseRevision [s $rev]]
    put $q items [list array $items]
}
proc readable {ch} {
    if {[catch {set chunk [read $ch 65536]}] || [eof $ch] && $chunk eq ""} {set ::tcpDone error;return}
    append ::tcpBuffer $chunk
    set end [string first \x00 $::tcpBuffer]
    if {$end>=0} {
        set ::tcpDone [expr {$end==[string length $::tcpBuffer]-1 ? "ok" : "error"}]
    }
}
proc ask {server session tree} {
    set ch [socket 127.0.0.1 [$server port]]
    set timer {}
    try {
        fconfigure $ch -blocking 0 -translation binary -encoding binary -buffering none
        set ::tcpBuffer {};set ::tcpDone {}
        fileevent $ch readable [list readable $ch]
        set timer [after 30000 {set ::tcpDone timeout}]
        puts -nonewline $ch "[wire $tree]\x00";flush $ch
        if {$::tcpDone eq ""} {vwait ::tcpDone}
        if {$::tcpDone ne "ok"} {error "Loopback fixture failed: $::tcpDone"}
        set raw [string range $::tcpBuffer 0 end-1]
        set response [::spectral_sip::readJson $raw]
        check {[::spectral_sip::isResponse $response]} {strict real loopback response shape}
        check {[string first [dict get [$session credentials] token] $raw]<0} {no credential in response}
        check {[string first $::dir $raw]<0} {no local paths in response}
        return $response
    } finally {
        if {$timer ne {}} {after cancel $timer}
        catch {fileevent $ch readable {}}
        catch {close $ch}
    }
}
proc err {server session tree code} {
    set r [ask $server $session $tree]
    check {![val $r ok] && [val [field $r error] code] eq $code} "expected $code, got [::spectral_sip::canonical $r]"
    return $r
}
proc revision {server session id} {
    set r [ask $server $session [hello $session $id]]
    check {[val $r ok]} {hello succeeded}
    val [field $r result] revision
}
proc bindFixture {} {
    ::richmodel::restore
    set ::richmodel::fault {}
    set ::atfixture::dirtyCalls 0;set ::atfixture::dirtyMode ok;set ::atfixture::nestedRefused 0
    set ::atfixture::path $::path
    set binding [::spectral_tk_source_guard::openSnapshot $::path]
    ::spectral_tk_source_guard::bindOpened ::richmodel::widget [dict get $binding source] [dict get $binding companion]
}
proc fresh {{folder .notes-today}} {
    set a [::spectral_tk_adapter::Adapter new ::richmodel::widget $::path {::general ::pictures ::sounds ::checksums} ::atfixture::currentPath ::richmodel::place ::richmodel::owns ::richmodel::undo ::atfixture::markDirty $folder ::richmodel::inspectAtom ::richmodel::children]
    set ::atfixture::adapter $a
    set s [::spectral_sip_session::Session new [list $a getState] [list $a insert] {positionKinds {editor-edge source index}}]
    set l [::spectral_sip_session::Loopback new $s {timeoutMs 30000}]
    return [list $a $s $l]
}
# Fixed local test-only execution trace: emulate a file edit strictly
# after Stage commit and before Adapter's independent final read.
# This is not a remote message or production callback.
proc changeCommittedNote {command code result op} {
    if {$code==0 && [dict exists $result localRecords]} {
        set f [dict get [lindex [dict get $result localRecords] 0] path]
        writeBytes $f {external post-commit note edit}
    }
}
proc closeFixture {a s l} {
    $l stop;$l destroy;$s destroy;$a destroy
}
proc files {folder} {glob -nocomplain -directory [file join $::dir $folder] sip-*}
set dir [file normalize [file join [pwd] "sip-adapter-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
set handles {}
try {
    set path [file join $dir source.js]
    set note1 [file join $dir note1.txt];set note2 [file join $dir note2.txt];set pic [file join $dir pic.bin]
    writeBytes $path "abc\r\n";writeBytes "$path.hlt" old-rich
    writeBytes $note1 old-note;writeBytes $note2 second-note;writeBytes $pic [binary decode hex 00ffca]
    bindFixture
    foreach bad {../escape {bad name} NUL COM1.txt aux. LPT9} {
        check {[catch {fresh $bad}]} "unsafe trusted subfolder refused: $bad"
    }
    check {![llength [files .notes-today]]} {no sidecars before grant}
    set handles [fresh];lassign $handles adapter session server
    set local [$adapter getState]
    check {$local eq [$adapter getState] && [dict get $local name] eq "source.js"} {opaque stable local revision and file tail}
    check {[dict get $local sourceHash] eq [::spectral_tk_anchor::hashBytes "abc\r\n"]} {exact source digest}
    set h [ask $server $session [hello $session hello1]]
    check {[val $h ok] && [val [field $h result] payloadKinds] eq {{string note}} && [val [field $h result] grants] eq {{string rich.insert}}} {note-only grant}
    set rev [val [field $h result] revision]
    set originalRevision $rev
    err $server $session [put [hello $session eval] op [s eval]] BAD_REQUEST
    err $server $session [put [hello $session auth] token [s [string repeat A 43]]] UNAUTHORIZED
    set q [o v [i 1] id [s save] op [s save] doc [s [dict get [$session credentials] doc]] baseRevision [s $rev] token [s [dict get [$session credentials] token]]]
    err $server $session $q FORBIDDEN
    err $server $session [insertion $session stale wrong [list [item 1.0 preflight test]]] STALE_REVISION
    err $server $session [insertion $session invalid $rev [list [item 99.0 no-target test]]] UNMAPPABLE_TARGET
    check {![file exists [file join $dir .notes-today]] && $::atfixture::dirtyCalls==0} {invalid request has no stage or dirty mutation}
    set oversized {}
    for {set n 0} {$n<65} {incr n} {lappend oversized [item 1.0 "bulk$n" note]}
    err $server $session [insertion $session capacity $rev $oversized] LIMIT
    check {![file exists [file join $dir .notes-today]] && $::atfixture::dirtyCalls==0} {native capacity rejected before staging}
    # Exact remaining retained file/photo budget is part of evidence.
    set ev [::richmodel::evidence {}]
    check {[::spectral_tk_protected::canFitNotes $ev 1 1]} {normal note capacity}
    lset ev 8 4
    check {[::spectral_tk_protected::canFitNotes $ev 1 4] && ![::spectral_tk_protected::canFitNotes $ev 1 5]} {byte budget boundary before stage}
    lset ev 7 [lrepeat 512 old]
    check {![::spectral_tk_protected::canFitNotes $ev 1 1]} {retained atom capacity boundary}

    set literal {literal [error MUST_NOT_EVAL] $env(HOME) 🦉}
    set q [insertion $session insert1 $rev [list [item 1.1 requested $literal] [item end {} 000]]]
    set r [ask $server $session $q];set result [field $r result]
    check {[val $r ok] && [val $result applied]==2 && [val $result sourceBytesAdded]==0 && ![val $result sourceChanged] && ![val $result saveRequested]} {typed neutral batch and receipt}
    check {$::atfixture::dirtyCalls==1 && [llength [files .notes-today]]==2 && ![file exists [file join $dir .spectral]]} {exact locally configured folder and dirty mark}
    set rev [val $result revision]
    check {$rev ne $originalRevision && $rev eq [dict get [$adapter getState] revision]} {new verified opaque revision}
    set contents [lmap f [files .notes-today] {dict get [::spectral_tk_source_guard::rawSnapshot $f 0 100000] bytes}]
    check {[encoding convertto utf-8 $literal] in $contents && "000" in $contents} {literal note bytes, no expression evaluation}
    check {[dict get [::spectral_tk_source_guard::snapshot $path] bytes] eq "abc\r\n" && [dict get [::spectral_tk_source_guard::companionSnapshot $path] bytes] eq "old-rich"} {no source or HLT save}
    check {[ask $server $session $q] eq $r && $::atfixture::dirtyCalls==1 && [llength [files .notes-today]]==2} {exact request replay no repeated insertion}
    err $server $session [put $q baseRevision [s $rev]] ID_CONFLICT
    err $server $session [insertion $session duplicate $rev [list [item end requested repeat]]] UNSAFE_CONTENT
    check {[llength [files .notes-today]]==2 && $::atfixture::dirtyCalls==1} {session logical identity reuse never stages}
    # Observe a local style edit and return. Both observed transitions
    # must get new revisions rather than reuse an old byte hash.
    dict set ::richmodel::tagConfig hot purple
    set styleRevision [revision $server $session hello2]
    check {$styleRevision ne $rev} {local annotation style changes revision}
    dict set ::richmodel::tagConfig hot red
    set returned [revision $server $session hello3]
    check {$returned ne $styleRevision && $returned ne $rev} {observed return to previous material has new revision}
    err $server $session [insertion $session stale2 $rev [list [item end new stale]]] STALE_REVISION
    set ::atfixture::dirtyMode reenter
    set r [ask $server $session [insertion $session insert2 $returned [list [item 1.0 third another]]]]
    check {[val $r ok] && $::atfixture::nestedRefused && $::atfixture::dirtyCalls==2 && [llength [files .notes-today]]==3} {fresh note after local revision, reentrant adapter read refused}
    set rev [val [field $r result] revision]
    set ::richmodel::fault clean;set ::richmodel::calls 0
    err $server $session [insertion $session rollback $rev [list [item 1.0 fourth a] [item end fifth b]]] UNSAFE_CONTENT
    check {![$session isRevoked] && [llength [files .notes-today]]==3 && $::atfixture::dirtyCalls==2 && [dict get [$adapter getState] revision] eq $rev} {proven clean rollback, session remains usable}
    set ::richmodel::fault style;set ::richmodel::calls 0
    err $server $session [insertion $session uncertain $rev [list [item 1.0 fourth a] [item end fifth b]]] STATE_UNCERTAIN
    check {[$session isRevoked] && [llength [files .notes-today]]==5 && $::atfixture::dirtyCalls==2} {uncertain transaction retains stage files, no false success}
    # Listener may stop itself at monitor after session expiry;
    # explicitly close every fixture before starting another one.
    closeFixture {*}$handles;set handles {}

    foreach fault {reopen source hlt path dirty-fail dirty-mutate committed-payload} {
        writeBytes $path "abc\r\n";writeBytes "$path.hlt" old-rich
        bindFixture
        set folder ".fault-$fault"
        set handles [fresh $folder];lassign $handles adapter session server
        set rev [revision $server $session start]
        set q [insertion $session attempt $rev [list [item end new payload]]]
        switch -- $fault {
            reopen {
                set b [::spectral_tk_source_guard::openSnapshot $path]
                ::spectral_tk_source_guard::bindOpened ::richmodel::widget [dict get $b source] [dict get $b companion]
            }
            source {writeBytes $path "external\r\n"}
            hlt {writeBytes "$path.hlt" external-hlt}
            path {set ::atfixture::path [file join $dir wrong.js]}
            dirty-fail {set ::atfixture::dirtyMode fail}
            dirty-mutate {set ::atfixture::dirtyMode mutate}
            committed-payload {trace add execution ::spectral_tk_transaction::execute leave changeCommittedNote}
        }
        try {err $server $session $q STATE_UNCERTAIN} finally {
            if {$fault eq "committed-payload"} {trace remove execution ::spectral_tk_transaction::execute leave changeCommittedNote}
        }
        check {[$session isRevoked]} "session revoked after $fault"
        if {$fault in {dirty-fail dirty-mutate}} {
            check {[llength [files $folder]]==1 && $::atfixture::dirtyCalls==1} {post-commit dirty failure leaves note recoverable}
        } elseif {$fault eq "committed-payload"} {
            check {[llength [files $folder]]==1 && $::atfixture::dirtyCalls==0 &&
                [dict get [::spectral_tk_source_guard::rawSnapshot [lindex [files $folder] 0] 0 100000] bytes] eq "external post-commit note edit"} {post-commit payload mismatch is uncertain, altered file retained}
        } else {
            check {![llength [files $folder]] && $::atfixture::dirtyCalls==0} {binding failure before staging}
        }
        closeFixture {*}$handles;set handles {}
    }
    # Local-only undo of the newest exact committed note transaction.
    writeBytes $path "abc\r\n";writeBytes "$path.hlt" old-rich
    bindFixture
    set handles [fresh .local-undo];lassign $handles adapter session server
    check {[dict get [$adapter undoLastNotes] status] eq "none"} {nothing to undo before any transaction}
    set rev [revision $server $session undoHello]
    set first [ask $server $session [insertion $session undoFirst $rev [list [item 1.1 first-kept {first stays}]]]]
    check {[val $first ok]} {first note transaction}
    set beforeLast [::richmodel::evidence {}];set beforeSnap [::spectral_tk_anchor::capture ::richmodel::widget $path]
    set rev [val [field $first result] revision]
    set secondReq [insertion $session undoSecond $rev [list [item 1.2 second-a {second a}] [item end second-b {second b}]]]
    set second [ask $server $session $secondReq];check {[val $second ok]} {second note transaction}
    set secondRev [val [field $second result] revision]
    err $server $session [put [hello $session remoteUndo] op [s undo]] BAD_REQUEST
    set allPaths [lsort [files .local-undo]]
    set outcome [$adapter undoLastNotes]
    check {[dict get $outcome status] eq "undone" && [dict get $outcome undone]==2 && [dict get $outcome retainedSidecars]==2} {trusted local latest batch undo reports two exact atoms, retained sidecars}
    check {[::richmodel::evidence {}] eq $beforeLast && [::spectral_tk_anchor::capture ::richmodel::widget $path] eq $beforeSnap} {undo restores prior exact full protected state and source snapshot}
    check {$::atfixture::dirtyCalls==3 && [lsort [files .local-undo]] eq $allPaths} {local undo marks dirty; committed sidecars never deleted}
    check {[dict get $outcome revision] ne $rev && [dict get $outcome revision] ne $secondRev} {undo advances opaque revision}
    check {[dict get [$adapter undoLastNotes] status] eq "none"} {one latest batch only; does not undo older note}
    check {[ask $server $session $secondReq] eq $second} {replay remains historical and does not reinsert undone notes}
    set afterUndo [revision $server $session postUndo]
    check {$afterUndo eq [dict get $outcome revision]} {remote hello sees new local undo revision}
    err $server $session [insertion $session staleUndo $secondRev [list [item end other stale]]] STALE_REVISION
    err $server $session [insertion $session usedUndo $afterUndo [list [item end second-a reused]]] UNSAFE_CONTENT
    check {[lsort [files .local-undo]] eq $allPaths} {stale and reused identity after undo cannot stage}
    closeFixture {*}$handles;set handles {}
    # Observed local style change-and-revert is an ABA revision, not
    # authorization to take out notes using the earlier local proof.
    bindFixture
    set handles [fresh .undo-stale];lassign $handles adapter session server
    set rev [revision $server $session beforeStale]
    set r [ask $server $session [insertion $session staleBatch $rev [list [item end old-batch x]]]]
    check {[val $r ok]} {stale test insert succeeds}
    dict set ::richmodel::tagConfig hot purple;revision $server $session styleChange
    dict set ::richmodel::tagConfig hot red;revision $server $session styleRevert
    set before [::richmodel::evidence {}];set cells $::model::cells
    check {[dict get [$adapter undoLastNotes] status] eq "stale" && $::model::cells eq $cells && [::richmodel::evidence {}] eq $before} {stale local undo refuses without any widget mutation}
    check {[llength [files .undo-stale]]==1 && $::atfixture::dirtyCalls==1} {stale local undo retains literal sidecar and prior dirty status}
    closeFixture {*}$handles;set handles {}
    # A local callback that becomes uncertain after the first owned
    # removal cannot claim a clean rollback; committed files stay.
    bindFixture
    set handles [fresh .undo-uncertain];lassign $handles adapter session server
    set rev [revision $server $session beforeUncertain]
    set r [ask $server $session [insertion $session undoFail $rev [list [item 1.1 ua a] [item end ub b]]]]
    check {[val $r ok]} {uncertain undo test batch}
    set ::undoCalls 0
    rename ::richmodel::undo ::richmodel::originalUndo
    proc ::richmodel::undo {rec} {
        incr ::undoCalls
        if {$::undoCalls==2} {error {local removal failure}}
        ::richmodel::originalUndo $rec
    }
    try {
        check {[catch {$adapter undoLastNotes} e] && $::undoCalls==2} {partial local undo propagates uncertainty after only exact owned removal}
    } finally {rename ::richmodel::undo {};rename ::richmodel::originalUndo ::richmodel::undo}
    check {[llength [files .undo-uncertain]]==2 && [catch {$adapter getState}]} {uncertain undo revoked candidate and never deletes sidecars}
    err $server $session [hello $session afterUndoFault] STATE_UNCERTAIN
    check {[$session isRevoked] && [dict get [::spectral_tk_source_guard::snapshot $path] bytes] eq "abc\r\n"} {session subsequently revoked and original source exact}
    closeFixture {*}$handles;set handles {}
    # Ownership can be lost independently from protected text/attachment
    # observations. Dirty-marker failure after exact removal is also
    # uncertain. Neither may erase a committed sidecar.
    foreach fault {ownership companion dirty} {
        writeBytes $path "abc\r\n";writeBytes "$path.hlt" old-rich
        bindFixture
        set folder ".undo-$fault-extra"
        set handles [fresh $folder];lassign $handles adapter session server
        set rev [revision $server $session beforeLocal]
        set r [ask $server $session [insertion $session localBatch $rev [list [item 1.1 one payload]]]]
        check {[val $r ok]} "local $fault test typed insertion"
        set cells $::model::cells
        switch -- $fault {
            ownership {
                set owner [lindex [dict keys $::richmodel::owned] 0]
                dict unset ::richmodel::owned $owner
            }
            companion {writeBytes "$path.hlt" {external rich replacement}}
            dirty {set ::atfixture::dirtyMode fail}
        }
        check {[catch {$adapter undoLastNotes}]} "local $fault undo uncertain/refused"
        check {[llength [files $folder]]==1 && [catch {$adapter getState}]} {sidecar retained and candidate revoked}
        if {$fault ne "dirty"} {check {$::model::cells eq $cells} {preflight refusal leaves all rich cells untouched}} else {check {$::model::cells ne $cells && $::atfixture::dirtyCalls==2} {after-removal dirty failure does not claim success}}
        err $server $session [hello $session revokedUndo] STATE_UNCERTAIN
        check {[$session isRevoked] && [dict get [::spectral_tk_source_guard::snapshot $path] bytes] eq "abc\r\n"} {uncertain local action preserves source and ends old session}
        closeFixture {*}$handles;set handles {}
    }
    check {[::spectral_command_mode::current] eq "none"} {all real fixture listeners closed}
    puts "Tk SIP candidate adapter: $checks assertions (actual Session, real loopback, exact local revision, safe note-only transactions)."
} finally {
    if {[llength $handles]} {catch {closeFixture {*}$handles}}
    file delete -force $dir
}
