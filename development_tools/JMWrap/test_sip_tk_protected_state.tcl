# Actual protected-state provider and candidate transaction regressions.
source [file join [file dirname [info script]] test_sip_tk_rich_model.tcl]
set dir [file normalize [file join [pwd] "sip-protected-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set path [file join $dir source.js]
    set note1 [file join $dir note1.txt];set note2 [file join $dir note2.txt];set pic [file join $dir pic.bin]
    writeBytes $path "abc\r\n";writeBytes "$path.hlt" old-rich
    writeBytes $note1 old-note;writeBytes $note2 second-note;writeBytes $pic [binary decode hex 00ffca]
    ::richmodel::restore
    set binding [::spectral_tk_source_guard::openSnapshot $path]
    ::spectral_tk_source_guard::bindOpened ::richmodel::widget [dict get $binding source] [dict get $binding companion]
    set baseline [::richmodel::evidence {}]
    check {$baseline eq [::richmodel::evidence {}]} {deterministic repeated full evidence}
    # Position proof: insert at every native boundary before sentinel,
    # then compare every protected tag, mark, media and mapping.
    set positions [lrange $::model::positions 0 end-1]
    foreach at $positions {
        ::richmodel::restore
        set name fresh
        ::richmodel::insert $at $name
        set ::general($name) $note1
        check {[::richmodel::evidence [list $name]] eq $baseline} "new atom exclusion preserves all old evidence at $at"
        check {[catch {::richmodel::evidence {}}]} {unproved new attachment is never silently ignored}
        ::richmodel::remove $name;unset ::general($name)
        check {[::richmodel::evidence {}] eq $baseline} {exact normalized roundtrip}
    }
    foreach mutation {
        {dict set ::richmodel::tagConfig hot purple}
        {set ::richmodel::tagOrder {sel code hot}}
        {dict set ::richmodel::bindings hot new-link}
        {lset ::richmodel::tagCells 0 {}}
        {lset ::richmodel::tagCells 4 {hot}}
        {dict set ::richmodel::markPositions anchor {7 right}}
        {dict set ::richmodel::markPositions anchor {8 left}}
        {set ::richmodel::widgetConfig white}
        {set ::general(orphan) unexpected}
        {set ::checksums(old1) changed}
        {set ::general(old1) $note2}
        {set ::richmodel::generation reopened}
        {dict set ::richmodel::signatures pic altered-pixels}
        {dict set ::richmodel::signatures old1 altered-button}
        {writeBytes $note1 new-note}
        {writeBytes "$path.hlt" changed-rich}
        {writeBytes $path "abX\r\n"}
        {set ::richmodel::dumpMode lazy}
        {set ::richmodel::dumpMode unknown}
        {set ::richmodel::dumpMode missing}
        {unset ::general(old1)}
        {set ::sounds(old1) $note1}
        {dict unset ::richmodel::signatures old1}
        {set ::richmodel::orphanChild {orphan}}
    } {
        ::richmodel::restore
        # Ordinary file writes may alter mtime; use fresh reference
        # each trial, with guard bound to exact current bytes.
        set binding [::spectral_tk_source_guard::openSnapshot $path]
        ::spectral_tk_source_guard::bindOpened ::richmodel::widget [dict get $binding source] [dict get $binding companion]
        set prior [::richmodel::evidence {}]
        eval $mutation
        check {[catch {::richmodel::evidence {}} next] || $next ne $prior} "detect $mutation"
        writeBytes $note1 old-note;writeBytes "$path.hlt" old-rich;writeBytes $path "abc\r\n"
    }
    # Unknown exclusion and wrong kind cannot be used to hide an atom.
    ::richmodel::restore
    set binding [::spectral_tk_source_guard::openSnapshot $path]
    ::spectral_tk_source_guard::bindOpened ::richmodel::widget [dict get $binding source] [dict get $binding companion]
    check {[catch {::richmodel::evidence {missing}}]} {exclude unknown rejected}
    check {[catch {::richmodel::evidence {pic}}]} {exclude image rejected}
    check {[catch {::richmodel::evidence {old1 old1}}]} {duplicate exclusion rejected}
    # Composite ctext inventory distinguishes the real nested Text
    # and structural line map from legacy sibling buttons and new
    # direct Text children. Unknown siblings remain visible to the
    # inventory comparison, never silently filtered.
    set composite ::spectral_tk_protected::compositeInventory
    check {[{*}$composite .t.t .t Frame {.t.t.new} {.t.t .t.l .t.old} Text] eq {.t.old .t.t.new}} {ctext composite Text and old/new rich children}
    check {[{*}$composite .t.t .t Ctext {} {.t.t .t.l .t.orphan} Canvas] eq {.t.orphan}} {unknown sibling not exempted}
    check {[{*}$composite .t.t .t Frame {} {.t.t .t.old} {}] eq {.t.old}} {optional absent line-map}
    foreach args [list [list .t.t .t Frame {} {.t.l .t.old} Text] [list .t.t .t Frame {} {.t.t .t.l} Button] [list .t.t .t Frame {.t.old} {.t.t .t.old} {}] [list .other .t Frame {} {.t.t} {}]] {
        check {[catch {{*}$composite {*}$args}]} {malformed composite inventory refused}
    }
    # A lease must observe the actual guarded generation and current
    # local document path, not a remembered caller-supplied token.
    proc currentLeasePath {} {return $::leasePath}
    set leasePath $path
    set lease [::spectral_tk_protected::Lease new ::richmodel::widget $path {::general ::pictures ::sounds ::checksums} currentLeasePath ::richmodel::inspectAtom ::richmodel::children]
    set leased [$lease inspect {}]
    check {[$lease inspect {}] eq $leased} {unchanged actual binding lease}
    set leasePath [file join $dir other.js]
    check {[catch {$lease inspect {}}]} {path mismatch refuses lease}
    set leasePath $path
    check {[catch {$lease inspect {}}]} {observed wrong path permanently revokes lease}
    $lease destroy
    set lease [::spectral_tk_protected::Lease new ::richmodel::widget $path {::general ::pictures ::sounds ::checksums} currentLeasePath ::richmodel::inspectAtom ::richmodel::children]
    # Same exact bytes and same file inode, actual guard rebinds.
    set binding [::spectral_tk_source_guard::openSnapshot $path]
    ::spectral_tk_source_guard::bindOpened ::richmodel::widget [dict get $binding source] [dict get $binding companion]
    check {[catch {$lease inspect {}}]} {same-file same-byte reopen invalidates old lease}
    $lease destroy
    set lease [::spectral_tk_protected::Lease new ::richmodel::widget $path {::general ::pictures ::sounds ::checksums} currentLeasePath ::richmodel::inspectAtom ::richmodel::children]
    check {[$lease inspect {}] ne $leased} {new lease has new guarded generation}
    writeBytes "$path.hlt" changed-rich
    check {[catch {$lease inspect {}}]} {external companion drift rejects lease}
    writeBytes "$path.hlt" old-rich
    ::spectral_tk_source_guard::clear
    check {[catch {$lease inspect {}}]} {clear revokes lease}
    $lease destroy
    set binding [::spectral_tk_source_guard::openSnapshot $path]
    ::spectral_tk_source_guard::bindOpened ::richmodel::widget [dict get $binding source] [dict get $binding companion]
    # Exercise existing candidate transaction through the new evidence
    # provider, including uncertain sidecar retention and clean rollback.
    set items [list [note 1.0 before-rich a] [note 1.1 after-rich b] [note end after-rich c]]
    set serial 0
    foreach fault {{} clean style} {
        ::richmodel::restore;set ::richmodel::fault $fault
        set lease [::spectral_tk_protected::Lease new ::richmodel::widget $path {::general ::pictures ::sounds ::checksums} currentLeasePath ::richmodel::inspectAtom ::richmodel::children]
        set inspector [list $lease inspect]
        set original [{*}$inspector {}]
        set snap [::spectral_tk_anchor::capture ::richmodel::widget $path]
        set nonce [format %032x [incr serial]]
        set failed [catch {::spectral_tk_transaction::execute ::richmodel::widget $snap $items $nonce {} $original $inspector ::richmodel::place ::richmodel::owns ::richmodel::undo} result opts]
        set files [glob -nocomplain -directory [file join $dir .spectral] "sip-$nonce-*"]
        if {$fault eq ""} {
            check {!$failed} "protected transaction: $result"
            check {[dict get $result insertedIds] eq {a b c} && [llength $files]==3} {complete note receipt}
            set names [dict keys $::richmodel::owned]
            check {[{*}$inspector $names] eq $original} {protected rich evidence after batch}
        } elseif {$fault eq "clean"} {
            check {$failed && [dict get $opts -errorcode] eq {SIPTK TRANSACTION_REFUSED} && ![llength $files]} {verified rollback}
            check {[{*}$inspector {}] eq $original} {no mutation after clean refusal}
        } else {
            check {$failed && [dict get $opts -errorcode] eq {SIPTK TRANSACTION_UNCERTAIN} && [llength $files]==3} {old style drift preserves recovery}
        }
        check {[dict get [::spectral_tk_source_guard::snapshot $path] bytes] eq "abc\r\n"} {source unmodified}
        $lease destroy
    }
    puts "Tk protected-rich evidence: $checks assertions (exact source, retained styling/media/marks, guard binding and candidate rollback)."
} finally {file delete -force $dir}
