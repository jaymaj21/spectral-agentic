# Real shipped hlt procs, trusted headless widget/button fixtures and
# actual local disposable files. No Tk display or user files.
set app [file join [file dirname [info script]] spectral_on_barebones.tk]
if {[llength $argv]} {set app [lindex $argv 0]}
set app [file normalize $app]
set f [open $app r];fconfigure $f -encoding utf-8;set editorCode [read $f];close $f
proc loadActual {name} {
    set pattern [format {(?m)^[ \t]*proc %s \{} $name]
    if {![regexp -indices -- $pattern $::editorCode index]} {error "Actual proc $name unavailable."}
    set body ""
    foreach line [split [string range $::editorCode [lindex $index 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "Actual proc $name incomplete."
}
foreach name {K lremove hlt:tagOptions hlt:tagSpecification hlt:parseTagSpec hlt:configureTag hlt:decodeEmbedded hlt:validExtension hlt:resolveReference hlt:preflight hlt:followAt hlt:bindHyperref hlt:save hlt:strictScalarCount hlt:strictAdvanceText hlt:strictAdvanceAtom hlt:restorePosition hlt:restore hlt:writeEmbeddedFile hlt:embeddedExtension relativizeFileName read_file_contents write_to_file get_current_folder absolutizeFileNameAux absolutizeFileName insertGeneralFile bind_note_button_context_menu} {loadActual $name}
namespace eval ::base64 {}
proc ::base64::encode {bytes} {binary encode base64 -maxlen 76 -wrapchar "\n" $bytes}
proc ::base64::decode {data} {binary decode base64 $data}
namespace eval ::fixture {
    variable dump {}
    variable types {}
    variable buttons {}
    variable bindings {}
    variable windows {}
    variable createFault 0
    variable randQueue {}
    variable tagValues {}
    variable tagConfigs {}
    variable tagBindings {}
    variable photoSeq 0
    variable photos {}
}
proc check {condition label} {if {![uplevel 1 [list expr $condition]]} {error "FAIL: $label"};incr ::checks}
proc writeBytes {p bytes} {
    file mkdir [file dirname $p];set ch [open $p wb];puts -nonewline $ch $bytes;close $ch
}
proc ::fixture::saveWidget {op args} {
    switch -- $op {
        index {
            if {[lindex $args 0] eq "end"} {return 3.0}
            if {[lindex $args 0] eq "end - 1 char"} {return 2.0}
            return 1.0
        }
        dump {return $::fixture::dump}
        cget {return [expr {[lindex $args 0] eq "-background" ? "white" : "Consolas 10"}]}
        tag {
            if {[lindex $args 0] ne "cget"} {error {unexpected fixture tag}}
            if {[dict exists $::fixture::tagValues [lindex $args 1] [lindex $args 2]]} {return [dict get $::fixture::tagValues [lindex $args 1] [lindex $args 2]]}
            if {[lindex $args 2] eq "-foreground"} {return #112233}
            return ""
        }
        default {error "unexpected saveWidget $op"}
    }
}
proc ::fixture::label {name op opt} {
    if {$op ne "cget" || $opt ne "-text"} {error {unexpected fixture label}}
    dict get $::fixture::types $name
}
proc ::fixture::buttonCommand {name op args} {
    if {$op eq "cget"} {return [dict get $::fixture::buttons $name [lindex $args 0]]}
    if {$op eq "invoke"} {return [{*}[dict get $::fixture::buttons $name -command]]}
    error {unexpected button operation}
}
proc button {name args} {
    if {[dict exists $::fixture::buttons $name]} {error {button collision}}
    dict set ::fixture::buttons $name $args
    interp alias {} $name {} ::fixture::buttonCommand $name
    return $name
}
proc winfo {op name} {
    if {$op ne "exists"} {error {unexpected winfo}}
    dict exists $::fixture::buttons $name
}
proc bind {btn event script} {dict set ::fixture::bindings $btn $event $script}
proc setTooltip args {}
proc showFile {fname} {set ::shown $fname;return $fname}
proc showNoteMenu args {}
proc destroy {btn} {
    if {[dict exists $::fixture::buttons $btn]} {
        dict unset ::fixture::buttons $btn;rename $btn {}
    }
    if {[dict exists $::fixture::windows $btn]} {dict unset ::fixture::windows $btn}
}
proc randString {} {
    if {![llength $::fixture::randQueue]} {error {fixture random names exhausted}}
    set n [lindex $::fixture::randQueue 0]
    set ::fixture::randQueue [lrange $::fixture::randQueue 1 end]
    return $n
}
proc .restore {op args} {
    if {$op ne "window"} {error {unexpected restore widget}}
    if {[lindex $args 0] eq "names"} {return [dict keys $::fixture::windows]}
    lassign $args sub pos option value
    if {$sub ne "create"} {error {unexpected restore create}}
    if {$::fixture::createFault} {error {synthetic placement refusal}}
    # Record, but NEVER evaluate, a legacy lazy script.
    if {$option eq "-create"} {dict set ::fixture::windows legacy $value;return}
    if {$option ne "-window" || ![winfo exists $value]} {error {expected materialized button}}
    dict set ::fixture::windows $value $pos
}
# Independent native-cell model for actual two-pass hlt:restore. We
# deliberately test only single-line source/notes in this fixture;
# full native Tk coordinate parity remains optional.
set ::fixture::restoredCells {}
set ::fixture::status {}
proc addToStatus {message} {lappend ::fixture::status $message}
proc .restore2 {op args} {
    switch -- $op {
        delete {set ::fixture::restoredCells {};return}
        index {
            set ix [lindex $args 0]
            if {$ix in {insert 1.0} || [string first @ $ix]==0} {return 1.0}
            if {$ix eq "end"} {return 2.0}
            if {$ix eq "end - 1 char"} {return "1.[llength $::fixture::restoredCells]"}
            if {[regexp {^1[.]([0-9]+) [+] ([0-9]+) (?:char|indices)$} $ix -> col n]} {return "1.[expr {min([llength $::fixture::restoredCells],$col+$n)}]"}
            if {[regexp {^1[.]([0-9]+)$} $ix]} {return $ix}
            error "unexpected restore index $ix"
        }
        insert {
            lassign $args at text
            set cells [lmap ch [split $text ""] {list text $ch}]
            set ix [lindex [split $at .] 1]
            set ::fixture::restoredCells [linsert $::fixture::restoredCells $ix {*}$cells]
        }
        get {
            lassign $args start stop
            set lo [expr {$start eq "1.0" ? 0 : [lindex [split $start .] 1]}]
            set hi [expr {$stop in {end 2.0} ? [llength $::fixture::restoredCells] : [lindex [split $stop .] 1]}]
            set out "";foreach atom [lrange $::fixture::restoredCells $lo [expr {$hi-1}]] {if {[lindex $atom 0] eq "text"} {append out [lindex $atom 1]}}
            return $out
        }
        window {
            if {[lindex $args 0] eq "names"} {
                return [lmap atom $::fixture::restoredCells {if {[lindex $atom 0] eq "window"} {lindex $atom 1} else continue}]
            }
            lassign $args sub pos opt btn
            if {$sub ne "create" || $opt ne "-window" || ![winfo exists $btn]} {error {expected materialized restore note}}
            set ix [lindex [split $pos .] 1]
            set ::fixture::restoredCells [linsert $::fixture::restoredCells $ix [list window $btn]]
            dict set ::fixture::windows $btn $pos
        }
        tag {
            lassign $args sub tag
            switch -- $sub {
                configure {dict set ::fixture::tagConfigs $tag [lrange $args 2 end]}
                add {return}
                bind {dict set ::fixture::tagBindings $tag [lindex $args 3]}
                names {return [dict keys $::fixture::tagBindings]}
                default {error "unexpected restore tag $sub"}
            }
        }
        configure {return}
        image {
            lassign $args sub pos opt photo
            if {$sub ne "create" || $opt ne "-image"} {error {bad modeled image}}
            set ix [lindex [split $pos .] 1]
            set ::fixture::restoredCells [linsert $::fixture::restoredCells $ix [list image $photo]]
        }
        cget {return [expr {[lindex $args 0] eq "-background" ? "white" : "Consolas 10"}]}
        dump {
            set start [lindex $args end-1];set stop [lindex $args end]
            set lo [expr {$start eq "1.0" ? 0 : [lindex [split $start .] 1]}]
            set hi [expr {$stop in {end 2.0} ? [llength $::fixture::restoredCells] : [lindex [split $stop .] 1]}]
            set out {};set col $lo
            foreach atom [lrange $::fixture::restoredCells $lo [expr {$hi-1}]] {
                lappend out {*}$atom "1.$col";incr col
            }
            return $out
        }
        default {error "unsupported restore model $op"}
    }
}
proc image {sub args} {
    if {$sub eq "create"} {
        if {[lindex $args 0] ne "photo"} {error {expected modeled photo}}
        set name ::fixture::photo[incr ::fixture::photoSeq]
        set data ""
        if {[llength $args]>1 && [lindex $args 1] eq "-data"} {set data [lindex $args 2]}
        dict set ::fixture::photos $name $data
        interp alias {} $name {} ::fixture::photo $name
        return $name
    }
    if {$sub eq "delete"} {
        foreach name $args {dict unset ::fixture::photos $name;rename $name {}}
        return
    }
    error "unexpected image $sub"
}
proc ::fixture::photo {name sub args} {
    switch -- $sub {
        copy {dict set ::fixture::photos $name [dict get $::fixture::photos [lindex $args 0]]}
        data {dict get $::fixture::photos $name}
        write {writeBytes [lindex $args 0] [dict get $::fixture::photos $name]}
        default {error "unexpected photo $sub"}
    }
}
proc followTarget {tag} {set ::followed $tag}
proc plain {hlt} {set out "";foreach {k v} $hlt {if {$k eq "T"} {append out $v}};return $out}
# Allow the independent SIP persistence bridge fixture to reuse only
# these real proc loaders and model helpers, without running this suite.
if {[info exists ::spectral_hlt_fixture_only] && $::spectral_hlt_fixture_only} {return}
set cwd [pwd];set checks 0
set dir [file normalize [file join [pwd] "hlt-note-fixture-[pid]-[clock clicks]"]]
file mkdir $dir
try {
    set sourceDir [file join $dir {project [literal] with space}]
    set decoyDir [file join $dir decoy]
    file mkdir $sourceDir $decoyDir
    set current_file [file join $sourceDir source.js]
    set originalSource "let x=1;\r\n"
    writeBytes $current_file $originalSource
    set embedded_content_on_single_line 1
    set do_embed_images 1
    array set general_filenames {}
    array set sound_filenames {}
    array set image_filenames {}
    array set external_hyperrefs {}
    array set comment_tags {}
    array set comment_checksums {}
    array set global_all_verifiers {}
    array set global_all_generators {}
    array set global_verifier_tags {}
    array set global_generator_tags {}
    array set global_verifier_names {}
    array set global_generator_names {}
    set files {}
    set owl [encoding convertfrom utf-8 [binary decode hex f09fa689]]
    set literal [encoding convertto utf-8 "literal \[set ::ran 1\] \$notAVariable $owl\r\n  "]
    set ::ran 0
    foreach {symbol name bytes} [list N {note [set ::ran 1] $x.txt} $literal C comment.txt "literal comment" V verify.txt "literal verify" G gen.txt "literal generator" F file.bin [binary decode hex 00ffca] M media.wav [binary decode hex 01020380]] {
        set fname [file join $sourceDir .spectral $name]
        writeBytes $fname $bytes
        writeBytes [file join $decoyDir .spectral $name] "CWD DECOY $symbol"
        set btn ::fixture::old$symbol
        dict set files $symbol [list $fname $bytes]
        if {$symbol eq "M"} {set sound_filenames($btn) $fname} else {
            set general_filenames($btn) $fname
            dict set ::fixture::types $btn $symbol
            interp alias {} $btn {} ::fixture::label $btn
        }
        if {$symbol eq "C"} {set comment_tags($btn) commenttag;set comment_checksums($btn) checksum}
        if {$symbol eq "V"} {set global_verifier_tags($btn) veriftag;set global_verifier_names($btn) verifier}
        if {$symbol eq "G"} {set global_generator_tags($btn) gentag;set global_generator_names($btn) generator}
    }
    set ::fixture::dump [list tagon hot 1.0 text "let " 1.0 window ::fixture::oldN 1.4 window ::fixture::oldC 1.5 window ::fixture::oldV 1.6 window ::fixture::oldG 1.7 window ::fixture::oldF 1.8 window ::fixture::oldM 1.9 text "x=1;\n" 1.10 tagoff hot 2.0]
    cd $decoyDir
    set hlt [hlt:save ::fixture::saveWidget savingToFile]
    set serialized [dict create {*}$hlt]
    # Dict is used only for distinct non-text token types. T has
    # multiple runs; reconstruct source from all T records instead.
    check {[plain $hlt] eq "let x=1;\n"} {exact compiler-visible source projection}
    check {[::base64::decode [dict get $serialized EN]] eq [lindex [dict get $files N] 1]} {embedded note reads mapped source file, not CWD decoy}
    foreach {tag symbol index} {EC C 2 EV V 2 EG G 2 EF F 2 EM M 2} {
        check {[::base64::decode [lindex [dict get $serialized $tag] $index]] eq [lindex [dict get $files $symbol] 1]} "embedded $symbol exact mapped bytes"
    }
    check {[lrange [dict get $serialized EC] 0 1] eq {commenttag checksum} && [lrange [dict get $serialized EV] 0 1] eq {verifier veriftag} && [lrange [dict get $serialized EG] 0 1] eq {generator gentag}} {comment/verifier/generator metadata retained}
    set do_embed_images 0
    set ref [hlt:save ::fixture::saveWidget savingToFile]
    set serialized [dict create {*}$ref]
    foreach tag {N F M} {
        check {[dict get $serialized $tag] eq [file join .spectral [file tail [lindex [dict get $files $tag] 0]]]} "reference $tag relative to named source"
    }
    foreach tag {C V G} {
        check {[lindex [dict get $serialized $tag] 2] eq [file join .spectral [file tail [lindex [dict get $files $tag] 0]]]} "reference $tag metadata path"
    }
    check {[plain $ref] eq "let x=1;\n" && [read_file_contents $current_file] eq $originalSource} {no source mutation}
    # Real insertGeneralFile must materialize a fixed button without
    # evaluating interpolated filename, and bind context menu now.
    set notePath [lindex [dict get $files N] 0]
    set ::fixture::randQueue {fresh}
    set btn [insertGeneralFile .restore 1.4 $notePath N]
    check {$btn eq ".restore.fresh" && [winfo exists $btn] && [dict exists $::fixture::windows $btn]} {actual restored note is materialized}
    check {$general_filenames($btn) eq $notePath && [$btn cget -command] eq [list showFile $notePath]} {literal callback and mapped file}
    $btn invoke
    check {$::shown eq $notePath && !$::ran} {literal metacharacters do not evaluate}
    check {[dict get $::fixture::bindings $btn <ButtonPress-3>] eq {spectral_note_menu_for_widget %W}} {context menu literal path}
    set ::fixture::randQueue {fresh another}
    set next [insertGeneralFile .restore 1.5 $notePath G]
    check {$next eq ".restore.another" && [$btn cget -text] eq "N" && [$next cget -text] eq "G"} {existing button collision never overwrites}
    set ::fixture::createFault 1;set ::fixture::randQueue {failed}
    check {[catch {insertGeneralFile .restore 1.6 $notePath N}] && ![winfo exists .restore.failed] && ![info exists general_filenames(.restore.failed)]} {failed placement cleans only its uncommitted new button}
    check {[winfo exists $btn] && [winfo exists $next] && [read_file_contents $notePath] eq $literal} {old notes and sidecar bytes preserved}
    # Actual two-pass hlt:restore from reference and embedded note
    # tokens, all literal attachment bytes; then actual hlt:save
    # again, proving ordered source projection and persistent labels.
    set ::fixture::createFault 0
    set global_tagsonly 0;set all_tags {};set update_frozen 0
    set spectral_subfolder .spectral
    set collision [file join $sourceDir .spectral existing-note.txt]
    writeBytes $collision {existing unrelated note}
    set ::fixture::randQueue {refbtn existing-note embedded-note embbtn embedded-gen genbtn}
    set ::fixture::status {}
    set stream [list T a N [file join .spectral [file tail $notePath]] T b EN [::base64::encode $literal] T c EG [list genName genTag [::base64::encode {generator body}]] T d]
    hlt:restore .restore2 $stream loadingFromFile
    check {$::fixture::status eq {} && [.restore2 get 1.0 end] eq "abcd"} {actual two-pass restore exact source, no error}
    set expected {{text a} {window .restore2.refbtn} {text b} {window .restore2.embbtn} {text c} {window .restore2.genbtn} {text d}}
    check {$::fixture::restoredCells eq $expected} {reference and embedded note order/exact anchors}
    check {$general_filenames(.restore2.refbtn) eq $notePath && [read_file_contents $general_filenames(.restore2.embbtn)] eq $literal} {reference and embedded note exact bytes after actual restore}
    check {[read_file_contents $collision] eq "existing unrelated note" && [file tail $general_filenames(.restore2.embbtn)] eq "embedded-note.txt"} {embedded restore collision cannot overwrite old note}
    check {[.restore2.genbtn cget -text] eq "G" && $global_generator_names(.restore2.genbtn) eq "genName" && $global_generator_tags(.restore2.genbtn) eq "genTag"} {embedded generator restores its own type and metadata}
    set do_embed_images 1
    set again [hlt:save .restore2 savingToFile]
    set notes {}
    foreach {k v} $again {if {$k eq "EN"} {lappend notes [::base64::decode $v]}}
    check {[plain $again] eq "abcd" && $notes eq [list $literal $literal]} {actual restore and reserialize exact source and both notes}
    set gen [dict get [dict create {*}$again] EG]
    check {[lrange $gen 0 1] eq {genName genTag} && [::base64::decode [lindex $gen 2]] eq "generator body"} {actual embedded generator roundtrip}
    # Actual helper must reject HLT-controlled path components,
    # missing and overlong extensions before a new file is made.
    foreach ext {../escape {/outside} {a/b} {a\b} {x.y} {a b} {} } {
        check {[catch {hlt:writeEmbeddedFile $ext literal}]} "unsafe embedded extension refused: $ext"
    }
    set ::fixture::randQueue {freshfile}
    set binary [binary decode hex 00ffca80]
    set out [hlt:writeEmbeddedFile wav $binary]
    check {[file dirname $out] eq [file join $sourceDir .spectral] && [read_file_contents $out] eq $binary} {exclusive binary sidecar exact bytes}
    # Main named-source open cannot accept incomplete rich state.
    # Strict actual hlt:restore must propagate missing/unsupported/
    # malformed attachment errors instead of only writing a status.
    set priorSlaves [lsort [interp slaves]]
    foreach broken [list [list T abc N [file join .spectral missing.txt]] [list T abc UNRECOGNIZED token] [list T abc N] [list T abc EF [list F ../escape [::base64::encode bad]]]] {
        set ::fixture::restoredCells {};set ::fixture::status {}
        check {[catch {hlt:restore .restore2 $broken loadingFromFile strictRestore} msg] && [llength $::fixture::status]} {strict actual HLT restore propagates incomplete rich state}
        check {!$update_frozen && [lsort [interp slaves]] eq $priorSlaves} {strict failure cleans safe Tcl interpreter and frozen flag}
    }
    check {[read_file_contents $notePath] eq $literal && [read_file_contents $collision] eq "existing unrelated note" && [read_file_contents $current_file] eq $originalSource} {failed restore never overwrites source or previous attachment}
    check {[hlt:embeddedExtension [file join $sourceDir no_extension]] eq "bin" && [hlt:embeddedExtension "file.tar.gz"] eq "gz"} {embedded serializer emits portable extension even without original suffix}
    check {[catch {hlt:embeddedExtension "file.bad suffix"}]} {serializer refuses invalid extension before writing an unreadable companion}
    # HLT tag specifications are literal Tcl list data, never
    # scripts. The old sanitizer strips literal punctuation and
    # allows Tcl substitution in unbraced list words.
    set literalTag {tag [set ::ran 1] "$x" %W}
    set literalFont {Font [literal] "$name" \dash}
    set ::fixture::tagConfigs {}
    set ::fixture::restoredCells {}
    set ::fixture::status {}
    hlt:restore .restore2 [list P [list $literalTag -font $literalFont -foreground #112233] S $literalTag T abc /S $literalTag] loadingFromFile strictRestore
    check {[dict exists $::fixture::tagConfigs $literalTag] && [dict get $::fixture::tagConfigs $literalTag] eq [list -font $literalFont -foreground #112233] && !$::ran} {actual P restore retains literal tag and value, no substitutions}
    check {[.restore2 get 1.0 end] eq "abc"} {tag restoration preserves source}
    dict set ::fixture::tagValues $literalTag -font $literalFont
    set ::fixture::dump [list tagon $literalTag 1.0 text z 1.0]
    set tagged [hlt:save ::fixture::saveWidget savingToFile]
    check {[plain $tagged] eq "z" && [lindex [dict get [dict create {*}$tagged] P] 0] eq $literalTag && [dict get [lrange [dict get [dict create {*}$tagged] P] 1 end] -font] eq $literalFont} {open-to-end tag serialized as literal list with exact format values}
    # Hostile-looking hyperlink name must not enter a Tk event script.
    set hyperlink {hyperref_[set ::ran 1] %W}
    set ::fixture::restoredCells {}
    set ::fixture::tagBindings {}
    hlt:restore .restore2 [list S $hyperlink T link /S $hyperlink] loadingFromFile strictRestore
    check {[dict get $::fixture::tagBindings $hyperlink] eq {hlt:followAt %W %x %y; break}} {fixed hyperlink event script}
    hlt:followAt .restore2 4 6
    check {$::followed eq [string range $hyperlink 9 end] && !$::ran} {fixed hyperlink passes literal word once}
    # Invalid E/P, malformed token fields and noncanonical base64
    # must fail preflight before any earlier valid note gets staged.
    set ::fixture::randQueue {unused1 unusedbutton}
    set before [lsort [glob -nocomplain -directory [file join $sourceDir .spectral] *]]
    foreach broken [list [list P [list tag -command bad]] [list P {tag -font}] [list E [list tag -foreground red -foreground blue]] [list EN YQ] [list EN YR==] [list EN Y!==] [list EF [list F txt]] [list EM [list X wav YQ==]] [list C {missing metadata}] [list EXT {missing}]] {
        set ::fixture::restoredCells {}
        check {[catch {hlt:restore .restore2 [concat [list EN YQ==] $broken] loadingFromFile strictRestore}]} {strict preflight rejects ambiguous/corrupt token before staging}
        check {[lsort [glob -nocomplain -directory [file join $sourceDir .spectral] *]] eq $before} {no earlier valid attachment written on invalid stream}
    }
    # Legacy wrapped canonical base64 is supported.
    set ::fixture::randQueue {wrapped wrappedbtn}
    set ::fixture::restoredCells {}
    hlt:restore .restore2 [list EN "Y Q= =
"] loadingFromFile strictRestore
    check {[read_file_contents $general_filenames(.restore2.wrappedbtn)] eq "a"} {wrapped canonical base64 exact bytes}
    # Embedded photo restores through exclusive verified local file
    # allocation, not image write to a collision. This headless photo
    # model represents PNG data; native Tk validation remains optional.
    set png [binary decode base64 iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=]
    set oldPhoto [file join $sourceDir .spectral photoCollision.png]
    writeBytes $oldPhoto {unrelated image bytes}
    set ::fixture::randQueue {photoCollision photoFresh}
    set ::fixture::restoredCells {}
    array set image_shrunk {}
    hlt:restore .restore2 [list T x EI [binary encode base64 $png] T y] loadingFromFile strictRestore
    set photo [lindex [lindex $::fixture::restoredCells 1] 1]
    check {[.restore2 get 1.0 end] eq "xy" && [read_file_contents $oldPhoto] eq "unrelated image bytes" && [read_file_contents $image_filenames($photo)] eq $png && [file tail $image_filenames($photo)] eq "photoFresh.png"} {embedded photo collision safe, exact payload and source}
    # The shipped three-way HLT demonstration contains legacy P/E
    # values; all must remain valid under the literal parser.
    foreach fixture [glob -nocomplain -directory [file join [file dirname $app] hltdiff_demo_3way] *.hlt] {
        set f [open $fixture r];fconfigure $f -encoding utf-8;set legacy [read $f];close $f
        check {![catch {hlt:preflight $legacy}]} "shipped legacy HLT fixture preflight: [file tail $fixture]"
    }
    check {[hlt:decodeEmbedded {} 1] eq ""} {empty embedded payload is valid}
    set ::fixture::restoredCells {}
    set ::fixture::status {}
    hlt:restore .restore2 [list P [list tag -command {set ::ran 99}] T safe] loadingFromFile
    check {[.restore2 get 1.0 end] eq "safe" && [llength $::fixture::status] && !$::ran} {lenient restoration skips invalid style without evaluating it}
    set missingRef [file join .spectral missing-reference.txt]
    writeBytes [file join $decoyDir $missingRef] {wrong CWD relative note}
    set before [lsort [glob -nocomplain -directory [file join $sourceDir .spectral] *]]
    set ::fixture::randQueue {wrongEmbedded wrongButton wrongRef}
    set ::fixture::restoredCells {}
    check {[catch {hlt:restore .restore2 [list EN YQ== N $missingRef] loadingFromFile strictRestore}]} {strict reference must resolve against named HLT folder, never CWD decoy}
    check {[lsort [glob -nocomplain -directory [file join $sourceDir .spectral] *]] eq $before && $::fixture::restoredCells eq {}} {missing reference preflight stages nothing}
    set mediaBase [file join $sourceDir .spectral {voice recording}]
    writeBytes "$mediaBase.mp3" {local media bytes}
    check {[hlt:resolveReference [file join .spectral {voice recording}] 1 1 1] eq "$mediaBase.mp3"} {document-local omitted media suffix allowed}
    check {[catch {hlt:resolveReference [file join .spectral {voice recording}] 1 1 0}]} {non-media reference never guesses suffix}
    set alternate [file join $dir alternate]
    set alternateNote [file join $alternate .spectral [file tail $notePath]]
    writeBytes $alternateNote {alternate document bytes}
    set ::spectral_hlt_restore_path [file join $alternate source.js.hlt]
    check {[hlt:resolveReference [file join .spectral [file tail $notePath]] 1 1] eq $alternateNote} {explicit HLT load folder outranks main file}
    unset ::spectral_hlt_restore_path
    check {[hlt:resolveReference [file join .spectral [file tail $notePath]] 1 1] eq $notePath} {main document relative reference exact}
    # Literal-list property sweep: exact tag and style values with
    # Tcl punctuation and Unicode, through actual serializer/parser
    # and fixed widget configure. This tests data fidelity, not
    # whether each arbitrary value is a valid native Tk font/color.
    set parts [list {a b} {x[y]} {q"r} {s;t} {d$k} {m%W} {br{ace}} {back\slash} "newline\ntext" "🦉"]
    for {set trial 0} {$trial<256} {incr trial} {
        set tag "t$trial:[lindex $parts [expr {$trial%[llength $parts]}]]"
        set font "[lindex $parts [expr {($trial*3+1)%[llength $parts]}]] [lindex $parts [expr {($trial*7+2)%[llength $parts]}]]"
        dict set ::fixture::tagValues $tag -font $font
        set spec [hlt:tagSpecification ::fixture::saveWidget $tag]
        check {[lindex $spec 0] eq $tag && [dict get [lrange $spec 1 end] -font] eq $font} {literal actual tag specification}
        hlt:configureTag .restore2 $spec
        check {[dict get [dict get $::fixture::tagConfigs $tag] -font] eq $font} {literal configure value exact}
    }
    puts "Tk actual HLT note persistence: $checks assertions (headless real serializer and fixed restore buttons)."
} finally {
    cd $cwd
    foreach btn [dict keys $::fixture::buttons] {catch {destroy $btn}}
    file delete -force $dir
}
