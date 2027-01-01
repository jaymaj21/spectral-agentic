# Actual HLT diff semantic view/token helpers, headless widget model.
# No wish, native GUI, user file accesses or remote commands.
set app [file join [file dirname [info script]] hltdiff.tcl]
if {[llength $argv]} {set app [lindex $argv 0]}
set app [file normalize $app]
source [file join [file dirname [info script]] spectral_tk_source_guard.tcl]
source [file join [file dirname [info script]] spectral_hlt_reference_review.tcl]
set f [open $app r];fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name {required 1}} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {if {$required} {error "Missing $name"};return}
    set b ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {append b $line "\n";if {[info complete $b]} {uplevel #0 $b;return}}
    error "Incomplete $name"
}
foreach n {hlt:segment_plain hlt:segment_hlt hlt:placeholder hlt:to_plain_for_diff hlt:window_tokens_from_widget hlt:get_file_button_payload hlt:get_embedded_payload hlt:file_token_from_payload hlt:embedded_token_from_payload hlt:relativize_path hlt:save hlt:resetRenderedStyles hlt:materialTokens hlt:renderedSerialization hlt:nativeStyleSpec hlt:reconcileRenderedMetadata hlt:renderReviewAtom hlt:renderPassiveReference hlt:recoverReviewAtom hlt:restore hlt:validate_span_structure hlt:resolve_path hlt:insert_file_button hlt:insert_embedded_button hlt:insert_thumbnail_image hlt:insert_image_file hlt:read_utf8_file hlt:write_utf8_file hlt:revisionContext hlt:historicalPathTokens hlt:historicalReviewBlocked hlt:is_file hlt:file_line_count hlt:file_line_chunk hlt:extract_lines_from_stream hlt:text_lines_slice diff-size merge-is-hlt-mode merge-build-hlt-stream merge-write-file merge-rendered-live merge-rendered-can-replace merge-confirm-raw-replace merge-confirm-abandon merge-confirm-exit hlt:reviewPaths hlt:documentMetadata hlt:captureMetadata hlt:metadataReviewPlan hlt:metadataChanged hlt:metadataPending hlt:metadataStatus hlt:verifyMetadataEvidence hlt:metadataRequireResolution hlt:chosenMetadata hlt:attachMetadata hlt:stylePriorities hlt:effectiveActiveStyle hlt:mergeStyledMaterial hlt:wholeMaterial merge-select-document-metadata hlt:beginReview hlt:verifyReviewInputs hlt:reviewSnapshot hlt:readReviewInput hlt:reviewTempInput hlt:materializeReviewBytes hlt:verifyEffectiveInputs hlt:paddingCount hlt:paddingRanges hlt:plainSideProjection hlt:sealReview hlt:bindMergeTarget hlt:verifySideDrafts hlt:capturedReferenceDeps hlt:verifyMergePrecommit hlt:commitMerge hlt:sideData hlt:verifySidePrecommit hlt:commitSide save-panel hlt:previewRecoveryStream hlt:recoverMalformedList merge-rendered-refresh merge-sync-rendered-to-raw merge-sync-raw-to-rendered merge-raw-reset-history merge-refresh-hlt-text merge-select-version popup-merge do-new-diff} {loadActual $n}
foreach n {hlt:atomToken hlt:atomOrigin hlt:referenceToken hlt:rebaseStream hlt:projectionIdentity hlt:insert_opaque_button hlt:show_opaque_popup hlt:popupTextLimit hlt:literalPopupBytes hlt:show_file_popup hlt:show_embedded_popup hlt:decodeEmbedded hlt:insert_embedded_record hlt:rememberOriginal hlt:insert_image_record hlt:show_image_at hlt:tagOptions hlt:parseTagSpec hlt:configureTag hlt:tagSpecification hlt:validate_style_consistency hlt:heal_span_structure hlt:to_review_projection} {loadActual $n 0}
proc beginTestReview {target} {
    set ::g(ancfileset) 0
    set ::g(mergefileset) 0
    hlt:beginReview
    hlt:sealReview
    hlt:bindMergeTarget $target
}
set checks 0
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
set png iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=
array set hlt_img_token [list fixturePhoto [list EI $png]]
array set hlt_file_payload {}
array set hlt_embedded_payload {}
array set hlt_embedded_token {}
array set hlt_opaque_token {}
array set hlt_atom_original {}
array set hlt_atom_origin {}
array set hlt_projection_collisions {}
array set hlt_projection_cache {}
array set finfo {}
proc fixture {op args} {
    if {$op eq "index"} {
        if {[lindex $args 0] eq "end"} {return 2.0}
        if {[lindex $args 0] eq "end-1c"} {return 1.3}
        return [lindex $args 0]
    }
    if {$op ne "dump"} {error "unsupported widget $op"}
    set out {text a 1.0}
    if {"-image" in $args || "-all" in $args} {lappend out image fixturePhoto 1.1}
    lappend out text b 1.2
    return $out
}
set expected [list T a EI $png T b]
set actual [hlt:segment_hlt fixture 1.0 1.3]
check {$actual eq $expected} {segment HLT must preserve exact embedded image token}
check {[hlt:segment_plain fixture 1.0 1.3] eq [hlt:to_plain_for_diff $expected]} {rendered segment plain and raw HLT projection agree}
# Deterministic exact-content distinctions and real CRC collision
# regression. CRC/length signature is not an equality authority.
set c1 a15a9472a61c2e0a;set c2 c08e5825aeabb135
check {[zlib crc32 [encoding convertto utf-8 [list EI $c1 {}]]] == [zlib crc32 [encoding convertto utf-8 [list EI $c2 {}]]]} {real same-length CRC collision fixture}
set id1 [hlt:projectionIdentity EI $c1];set id2 [hlt:projectionIdentity EI $c2]
check {$id1 ne $id2 && [hlt:projectionIdentity EI $c1] eq $id1} {exact collision interning never equates distinct data}
check {[hlt:to_plain_for_diff {T code EN YQ==}] ne [hlt:to_plain_for_diff {T code EN Yg==}]} {same source, changed embedded note visible}
check {[hlt:to_plain_for_diff [list T code EI $png]] ne [hlt:to_plain_for_diff [list T code EI other]]} {same source, changed embedded image visible}
set ::fixtureDir [file normalize [file join [pwd] "hlt-diff-fixture-[pid]-[clock clicks]"]]
set left [file join $::fixtureDir project left.hlt]
set right [file join $::fixtureDir project2 right.hlt]
set sharedRel [file join assets diagram.png]
check {[hlt:to_plain_for_diff [list I $sharedRel] $left] ne [hlt:to_plain_for_diff [list I $sharedRel] $right]} {same relative text, different document provenance}
check {[hlt:relativize_path $left [file join $::fixtureDir project2 sibling.txt]] eq [file join $::fixtureDir project2 sibling.txt]} {sibling prefix is not a child directory}
check {[hlt:relativize_path $left [file join $::fixtureDir project assets x.txt]] eq [file join assets x.txt]} {within base directory exact relative path}
check {[llength [split [hlt:placeholder "unknown\nkey" "hostile\nvalue"] "\n"]]==1} {opaque labels never inject source lines}

# Model actual native widget cells. Embedded image name intentionally
# differs from generated photo name to test retained native identity.
namespace eval ::fixture {
    variable cells {}
    variable buttons {}
    variable photos {}
    variable nextPhoto 0
    variable nextNativeImage 0
    variable imageMap {}
    variable tagBindings {}
    variable tags {}
    variable tagConfigs {}
    variable background white
    variable font {Courier 10}
    variable popup {}
}
set hlt_widget_seq 0;array set hlt_img_keep {};array set hlt_img_popup {}
set all_tags {}
proc getBytes {p} {set f [open $p rb];set b [read $f];close $f;return $b}
proc writeBytes {p bytes} {file mkdir [file dirname $p];set f [open $p wb];puts -nonewline $f $bytes;close $f}
proc button {name args} {
    dict set ::fixture::buttons $name $args
    interp alias {} $name {} ::fixture::button $name
    return $name
}
proc ::fixture::button {name op args} {
    if {$op eq "cget"} {return [dict get $::fixture::buttons $name [lindex $args 0]]}
    if {$op eq "invoke"} {return [{*}[dict get $::fixture::buttons $name -command]]}
    error "unexpected button $op"
}
proc destroy {name} {
    if {[dict exists $::fixture::buttons $name]} {dict unset ::fixture::buttons $name;rename $name {}}
}
proc image {op args} {
    if {$op eq "create"} {
        set name ::fixture::photo[incr ::fixture::nextPhoto]
        lassign $args type option value
        if {$type ne "photo"} {error {expected photo}}
        if {$option eq "-data"} {set bytes $value} elseif {$option eq "-file"} {
            set f [open $value rb];set bytes [read $f];close $f
        } else {set bytes ""}
        if {$bytes eq "invalid photo"} {error {synthetic decoder failure}}
        dict set ::fixture::photos $name $bytes
        interp alias {} $name {} ::fixture::photo $name
        return $name
    }
    if {$op eq "delete"} {foreach name $args {dict unset ::fixture::photos $name;rename $name {}};return}
    error "unexpected photo command $op"
}
proc ::fixture::photo {name op args} {
    switch -- $op {
        data {return [dict get $::fixture::photos $name]}
        cget {return ""}
        default {error "unexpected photo $op"}
    }
}
proc hlt:image_target_height {w} {return 30}
proc hlt:image_thumbnail {img height} {image create photo -data [$img data -format png]}
proc hlt:popup_text {title text} {set ::fixture::popup [list $title $text]}
proc hlt:show_image_popup {img title} {set ::fixture::popup [list $img $title]}
proc hltdiff_is_internal_tag {tag} {expr {[string first hlt_image_ $tag]==0 || [string first hltdiff_ $tag]==0}}
proc lremove {listVar value} {
    upvar 1 $listVar values
    set pos [lsearch -exact $values $value]
    if {$pos>=0} {set values [lreplace $values $pos $pos]}
}
proc .review {op args} {
    switch -- $op {
        index {
            set ix [lindex $args 0]
            if {$ix in {insert 1.0} || [string first @ $ix]==0} {return 1.0}
            if {$ix eq "end"} {return 2.0}
            if {$ix eq "end-1c"} {return "1.[llength $::fixture::cells]"}
            if {[regexp {^1[.]([0-9]+) [+] ([0-9]+) (?:char|indices)$} $ix -> col n]} {return "1.[expr {$col+$n}]"}
            if {[regexp {^1[.]([0-9]+)$} $ix]} {return $ix}
            error "unexpected review index $ix"
        }
        insert {
            lassign $args at text
            set cells [lmap ch [split $text ""] {list text $ch}]
            set ix [lindex [split $at .] 1]
            set ::fixture::cells [linsert $::fixture::cells $ix {*}$cells]
        }
        delete {
            if {$args eq {1.0 end}} {set ::fixture::cells {};return}
            set a [lindex [split [.review index [lindex $args 0]] .] 1]
            set b [lindex [split [.review index [lindex $args 1]] .] 1]
            set ::fixture::cells [lreplace $::fixture::cells $a [expr {$b-1}]]
        }
        count {
            if {$args ne {-indices 1.0 end-1c}} {error "unexpected Text count $args"}
            return [llength $::fixture::cells]
        }
        get {
            lassign $args a b
            set start [lindex [split [.review index $a] .] 1]
            set stop [lindex [split [.review index $b] .] 1]
            set out ""
            foreach atom [lrange $::fixture::cells $start [expr {$stop-1}]] {
                if {[lindex $atom 0] eq "text"} {append out [lindex $atom 1]}
            }
            return $out
        }
        compare {
            lassign $args a op b
            set x [lindex [split [.review index $a] .] 1]
            set y [lindex [split [.review index $b] .] 1]
            if {$op eq "<"} {return [expr {$x<$y}]}
            if {$op eq ">"} {return [expr {$x>$y}]}
            error "unexpected comparison $op"
        }
        cget {
            if {[lindex $args 0] eq "-background"} {return $::fixture::background}
            if {[lindex $args 0] eq "-font"} {return $::fixture::font}
            error "unsupported native fixture option $args"
        }
        configure {
            foreach {option val} $args {
                if {$option eq "-background"} {set ::fixture::background $val}
                if {$option eq "-font"} {set ::fixture::font $val}
            }
            return
        }
        window {
            lassign $args sub pos option name
            if {$sub ne "create" || $option ne "-window"} {error {unexpected window creation}}
            set ix [lindex [split $pos .] 1]
            set ::fixture::cells [linsert $::fixture::cells $ix [list window $name]]
            return $name
        }
        image {
            lassign $args sub pos option photo
            if {$sub ne "create" || $option ne "-image"} {error {unexpected image creation}}
            set name nativePhoto[incr ::fixture::nextNativeImage]
            set ix [lindex [split $pos .] 1]
            dict set ::fixture::imageMap $name $photo
            set ::fixture::cells [linsert $::fixture::cells $ix [list image $name]]
            return $name
        }
        tag {
            lassign $args sub tag
            switch -- $sub {
                add {if {$tag ni $::fixture::tags} {lappend ::fixture::tags $tag}}
                bind {dict set ::fixture::tagBindings $tag [lindex $args 3]}
                names {return $::fixture::tags}
                delete {
                    foreach name [lrange $args 1 end] {
                        set ix [lsearch -exact $::fixture::tags $name]
                        if {$ix>=0} {set ::fixture::tags [lreplace $::fixture::tags $ix $ix]}
                        dict unset ::fixture::tagConfigs $name
                    }
                }
                raise {
                    set ix [lsearch -exact $::fixture::tags $tag]
                    if {$ix>=0} {set ::fixture::tags [lreplace $::fixture::tags $ix $ix];lappend ::fixture::tags $tag}
                }
                ranges {
                    if {$tag eq "hltdiff_padding" && [info exists ::fixture::padding]} {return $::fixture::padding}
                    return {}
                }
                cget {
                    set option [lindex $args 2]
                    if {[dict exists $::fixture::tagConfigs $tag $option]} {return [dict get $::fixture::tagConfigs $tag $option]}
                    return ""
                }
                configure {
                    if {$tag ni $::fixture::tags} {lappend ::fixture::tags $tag}
                    foreach {option val} [lrange $args 2 end] {dict set ::fixture::tagConfigs $tag $option $val}
                }
                default {error "unexpected tag $sub"}
            }
        }
        dump {
            set out {};set col 0;set run "";set start 0
            foreach atom $::fixture::cells {
                lassign $atom kind val
                if {$kind eq "text"} {
                    if {$run eq ""} {set start $col}
                    append run $val
                } else {
                    if {$run ne ""} {lappend out text $run "1.$start";set run ""}
                    if {"-all" in $args || "-$kind" in $args} {lappend out $kind $val "1.$col"}
                }
                incr col
            }
            if {$run ne ""} {lappend out text $run "1.$start"}
            # A whole-widget native end includes a terminal sentinel.
            if {[lindex $args end] eq "end" || [lindex $args end] eq "2.0"} {lappend out text "\n" "1.$col"}
            return $out
        }
        default {error "unexpected review op $op"}
    }
}
try {
    set ::fixture::cells {}
    set relImage [file join assets original.png]
    writeBytes [file join [file dirname $left] $relImage] [binary decode base64 $png]
    set ref [file join notes {path [error MUST_NOT_EVAL] %W.txt}]
    set wrapped "Y Q= =\n"
    set opaqueValue {literal [error MUST_NOT_EVAL]; "$x" %W}
    set stream [list T a I $relImage T b EI $png T c N $ref T d EN $wrapped T e OTHER $opaqueValue T f EXT [list file.js target] T g EN YR== T h EI {bad!} T i I missing.png T j]
    hlt:restore .review $stream loadingFromFile $left
    set plain [hlt:segment_plain .review 1.0 1.20]
    check {$plain eq [hlt:to_plain_for_diff $stream $left]} {actual rendered atom projection equals raw including opaque, links, malformed payloads and images}
    check {[hlt:segment_hlt .review 1.0 1.20] eq $stream} {actual rendered segment roundtrip exact original key/value including base64 whitespace}
    set full [hlt:save .review 1.0 end]
    check {[lrange $full 4 end] eq $stream} {actual full rendered save exact tokens and no added terminal newline}
    set saved [hlt:save .review 1.0 end savingToFile $right]
    set expected [list T a I [file join [file dirname $left] $relImage] T b EI $png T c N [file join [file dirname $left] $ref] T d EN $wrapped T e OTHER $opaqueValue T f EXT [list [file join [file dirname $left] file.js] target] T g EN YR== T h EI {bad!} T i I [file join [file dirname $left] missing.png] T j]
    check {[lrange $saved 4 end] eq $expected} {explicit other-folder export rebases known references, opaque exact data otherwise}
    set same [hlt:save .review 1.0 end savingToFile $left]
    check {[lrange $same 4 end] eq $stream} {same-directory output retains relative raw reference exactly}
    check {[hlt:rebaseStream $stream $left $right] eq $expected} {whole raw merge stream explicit target rebase agrees with rendered save}
    check {[hlt:rebaseStream $stream $left [file join [file dirname $left] another.hlt]] eq $stream} {same-folder raw stream not rewritten}

    # Real thumbnail widget ID, not photo handle, carries token.
    set native [lindex [lindex $::fixture::cells 1] 1]
    check {[string first nativePhoto $native]==0 && [hlt:atomToken image $native] eq [list I $relImage]} {native image ID retains exact original reference}
    foreach script [dict values $::fixture::tagBindings] {check {$script eq {hlt:show_image_at %W %x %y; break}} {static image popup binding}}
    set opaque [lindex [lindex $::fixture::cells 9] 1]
    check {[hlt:atomToken window $opaque] eq [list OTHER $opaqueValue]} {unknown token visible as exact opaque atom}
    $opaque invoke
    check {[lindex $::fixture::popup 0] eq "Opaque HLT record" && [string first $opaqueValue [lindex $::fixture::popup 1]]>=0} {opaque popup displays literal original data}
    # Unmapped native atom cannot silently disappear during save.
    set ::fixture::cells [linsert $::fixture::cells 0 [list window unmapped]]
    check {[catch {hlt:save .review 1.0 end}] && [catch {hlt:segment_hlt .review 1.0 1.20}]} {unknown native widget serialization fails closed}
    set ::fixture::cells [lrange $::fixture::cells 1 end]
    set rawLeft [list T {left } N [file join notes left.txt] T "\nTail\n"]
    set rawRight [list T {right } I $relImage T "\nTail\n"]
    writeBytes $left [encoding convertto utf-8 $rawLeft]
    writeBytes $right [encoding convertto utf-8 $rawRight]
    set output [file join $::fixtureDir output merged.hlt]
    file mkdir [file dirname $output]
    set finfo(pth,1) $left;set finfo(pth,2) $right
    array set g [list count 1 merge1 2 pdiff,1 [list d1 1 1 1 1 c] mergefile $output]
    set w(mergeText) .mergeRaw
    set ::rawPane ""
    set ::rawResets 0
    proc .mergeRaw {op args} {
        switch -- $op {
            get {return $::rawPane}
            cget {if {$args eq {-undo}} {return 1};error "unexpected raw cget"}
            edit {if {$args ne {reset}} {error "unexpected raw edit"};incr ::rawResets;return}
            configure {return}
            delete {set ::rawPane ""}
            insert {set ::rawPane [lindex $args end]}
            default {error "unexpected raw pane $op"}
        }
    }
    proc winfo {op widget} {expr {$op eq "exists" && $widget eq ".mergeRaw"}}
    proc do-error {message} {error $message}
    proc show-info args {}
    beginTestReview $output
    set merged [merge-build-hlt-stream]
    set mergedTokens [dict create {*}$merged]
    check {[dict get $mergedTokens I] eq [file join [file dirname $right] $relImage] && ![dict exists $mergedTokens N]} {actual right-side raw choice retains right document attachment provenance}
    set ::rawPane $merged
    merge-write-file
    set written [hlt:read_utf8_file $output]
    check {[dict get [dict create {*}$written] I] eq [file join [file dirname $right] $relImage] && [hlt:read_utf8_file $left] eq $rawLeft && [hlt:read_utf8_file $right] eq $rawRight} {actual final merge target never rebases right attachment to left or modifies inputs}

} finally {file delete -force $::fixtureDir}
set styleTag {tag [literal] "$name" %W}
set styleFont {Font [literal] "$name" \slash}
set ::fixture::cells {}
set ::fixture::tagConfigs {}
hlt:restore .review [list P [list $styleTag -font $styleFont -foreground blue] T x] loadingFromFile $left
check {[dict exists $::fixture::tagConfigs $styleTag] && [dict get $::fixture::tagConfigs $styleTag] eq [list -font $styleFont -foreground blue]} {actual HLT diff literal tag style survives}
# Exact crossing ranges are legal native Text geometry; only
# duplicate starts/unmatched closes are ambiguous. The legacy editor
# may leave a tag active to the end of a document.
set crossing [list S a T A S b T B /S a T C /S b]
check {[lindex [hlt:validate_span_structure $crossing] 0]} {fully closed crossing ranges valid}
set openTail [list S a T X]
check {![lindex [hlt:validate_span_structure $openTail] 0] && [lindex [hlt:validate_span_structure $openTail 1] 0]} {open final range supported on read, full canonical save closes}
lassign [hlt:heal_span_structure [list S a S b T X /S a]] healed fixes
check {$healed eq [list S a S b T X /S a /S b] && [llength $fixes]==1 && [lindex [hlt:validate_span_structure $healed] 0]} {safe end closure never truncates crossing range}
foreach invalid [list {S a /S b} {S a S a T x /S a /S a} {S a T}] {
    lassign [hlt:heal_span_structure $invalid] repaired fixes
    check {$repaired eq $invalid && ![lindex [hlt:validate_span_structure $invalid] 0]} {ambiguous span/odd token never silently repaired}
}
# Actual style serialization includes literal names/values and closes
# open-to-end tags while preserving legal overlapping end order.
proc styleWidget {op args} {
    switch -- $op {
        index {
            if {[lindex $args 0] eq "end"} {return 2.0}
            if {[lindex $args 0] eq "end-1c"} {return 1.3}
            return [lindex $args 0]
        }
        cget {return [expr {[lindex $args 0] eq "-background" ? "white" : "Courier 10"}]}
        tag {
            if {[lindex $args 0] ne "cget"} {error {unexpected style widget operation}}
            set key [lindex $args 2]
            if {$key eq "-font"} {return $::styleFont}
            if {$key eq "-foreground"} {return blue}
            return ""
        }
        dump {
            return [list tagon $::styleTag 1.0 text A 1.0 tagon overlap 1.1 text B 1.1 tagoff $::styleTag 1.2 text C 1.2]
        }
    }
}
set styles [hlt:save styleWidget 1.0 end]
check {[lindex [hlt:validate_span_structure $styles] 0] && [lrange $styles end-1 end] eq {/S overlap}} {whole rendered save closes active range at true source end}
set specs [lmap {k v} $styles {if {$k eq "P"} {set v} else continue}]
check {[lindex [lindex $specs 0] 0] eq $styleTag && [dict get [lrange [lindex $specs 0] 1 end] -font] eq $styleFont} {actual style serializer literal list, exact punctuation}
set red [list P {tag -foreground red -font {Courier 10}} S tag T "same source\n" /S tag]
set blue [list P {tag -foreground blue -font {Courier 10}} S tag T "same source\n" /S tag]
set sameRed [list P {tag -font {Courier 10} -foreground red} S tag T "same source\n" /S tag]
check {[hlt:to_plain_for_diff $red] eq [hlt:to_plain_for_diff $blue] && [hlt:to_review_projection $red] ne [hlt:to_review_projection $blue]} {style-only range change visible in review, not compiler text}
check {[hlt:to_review_projection $red] eq [hlt:to_review_projection $sameRed] && [llength [split [hlt:to_review_projection $red] "\n"]]==2} {effective style order normalized and source line count unchanged}
check {![lindex [hlt:validate_style_consistency [concat $red $blue]] 0] && [lindex [hlt:validate_style_consistency [concat $red $sameRed]] 0]} {conflicting same-tag style refuses, identical styles combine}
# Actual failed style restore must not become a lossy rendered save.
set ::fixture::cells {}
check {[catch {hlt:restore .review [list P {tag -command bad} T x] loadingFromFile $left}] && [catch {hlt:save .review 1.0 end}]} {invalid literal style blocks rendered save}
hlt:restore .review $crossing loadingFromFile $left
check {[llength [hlt:save .review 1.0 end]]>0} {verified successful restore clears unsafe rendered flag}
# Actual automatic branch-local definitions retain both appearances.
set conflictDir [file normalize [file join [pwd] "style-merge-fixture-[pid]-[clock clicks]"]]
file mkdir $conflictDir
try {
    set leftFile [file join $conflictDir left.hlt];set rightFile [file join $conflictDir right.hlt]
    set output [file join $conflictDir output.hlt]
    writeBytes $leftFile [encoding convertto utf-8 $red]
    writeBytes $rightFile [encoding convertto utf-8 $blue]
    writeBytes $output {must remain unchanged}
    set finfo(pth,1) $leftFile;set finfo(pth,2) $rightFile
    array set g [list count 1 merge1 12 pdiff,1 [list d1 1 1 1 1 c] mergefile $output]
    set w(mergeText) .mergeRaw
    proc do-error {message} {set ::lastMergeError $message}
    set ::lastMergeError ""
    beginTestReview $output
    set ::rawPane [merge-build-hlt-stream]
    set styles [dict get [hlt:documentMetadata $::rawPane] styles]
    check {[dict get $styles tag -foreground] eq "red" && [dict get $styles tag__merge_right -foreground] eq "blue"} {actual automatic merge preserves both colors}
    check {[merge-write-file] && [hlt:read_utf8_file $output] eq $::rawPane} {automatic merge writes verified independent styles}
} finally {file delete -force $conflictDir}
# Exact reported demo: exercise the actual renderer/restore on old conflicting
# raw input and then a style-preserving automatic candidate.
set demo [file join [file dirname $app] hltdiff_demo_3way]
set finfo(pth,1) [file join $demo yours.hlt]
set finfo(pth,2) [file join $demo theirs.hlt]
set l [hlt:read_utf8_file $finfo(pth,1)]
set r [hlt:read_utf8_file $finfo(pth,2)]
set pre [dict get [hlt:documentMetadata $l] pairs]
set g(ancfileset) 0
set w(mergeText) .mergeRaw;set w(mergeRenderedText) .review
proc winfo {op widget} {expr {$op eq "exists" && $widget in {".mergeRaw" ".review"}}}
hlt:beginReview;hlt:sealReview
unset -nocomplain g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
set ::rawPane [hlt:attachMetadata $pre [hlt:wholeMaterial $r]]
lassign [hlt:validate_style_consistency $::rawPane] strictOk diagnostic
check {!$strictOk && [string match {*Conflicting style definitions for tag 'todo'*} $diagnostic]} {exact user's prior rich preview refusal reproduced}
set unresolved $::rawPane
check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [string match {*Best effort*} $g(mergeRenderedStatus)] && $::rawPane eq $unresolved} {conflicting raw renders best effort without rewriting}
check {[hlt:segment_plain .review 1.0 end-1c] eq [hlt:to_plain_for_diff $r $finfo(pth,2)] && ![merge-sync-rendered-to-raw] && ![merge-write-file]} {all later demo text/media recovered; cannot sync or save provisional}
set plan [hlt:mergeStyledMaterial $pre [dict create left $l right $r] [list [list right [hlt:wholeMaterial $r]]]]
set ::rawPane [dict get $plan stream]
check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "verified"} {actual demo rendered preview verified instead of fallback}
check {[.review tag cget todo -background] eq "#d9ead3" && [.review tag cget todo__merge_right -background] eq "#f4cccc" && [.review tag cget code -background] eq "#eef7ff" && [.review tag cget code__merge_right -background] eq "#fff2cc"} {actual native-facing renderer configures both palettes}
check {[hlt:segment_plain .review 1.0 end-1c] eq [hlt:to_plain_for_diff $r $finfo(pth,2)]} {actual rendered demo projection includes exact text and original rich atoms}
set rawBroken [list P {bad -command literal -foreground purple} /S missing S bad T before S bad T middle /S bad /S bad P {good -foreground green} S good T after /S good]
set ::rawPane $rawBroken
check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [.review get 1.0 end-1c] eq "beforemiddleafter" && [.review tag cget good -foreground] eq "green" && $::rawPane eq $rawBroken} {malformed style and span recover at next pair and retain later valid style}
check {![merge-sync-rendered-to-raw] && ![merge-write-file]} {provisional malformed draft cannot replace raw or write}
# Earliest independently parseable newline-delimited suffix is a
# heuristic display only; preserve the broken raw gap visibly and never
# dereference recovered media or execute a Tcl-looking literal.
set brokenSyntax [join [list [list T before] "P \{unclosed" [list T {later [set ::unexpectedEval 1]}] [list N missing-note.txt] [list P {resume -foreground green}] [list S resume T after /S resume]] "\n"]
check {[catch {llength $brokenSyntax}]} {actual malformed Tcl list fixture}
set ::rawPane $brokenSyntax
set repaired [hlt:recoverMalformedList $brokenSyntax]
check {[llength $repaired]>0 && [llength $repaired]%2==0} {bounded grammar heuristic finds parseable prefix/suffix}
check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [string match {*Heuristic syntax recovery*} $g(mergeRenderedStatus)] && $::rawPane eq $brokenSyntax} {actual dock renders recovered suffix read-only without rewriting original}
set display [.review get 1.0 end-1c]
check {[string first before $display]>=0 && [string first {Unparsed HLT syntax damage} $display]>=0 && [string first {later [set ::unexpectedEval 1]} $display]>=0 && [string first {after} $display]>=0 && ![info exists ::unexpectedEval]} {literal before/gap/later text intact, no Tcl execution}
check {[string first {[unrendered N]} $display]>=0 && [.review tag cget resume -foreground] eq "green"} {attachments omitted, later safe style recovers}
check {![merge-sync-rendered-to-raw] && ![merge-write-file]} {heuristic syntax recovery cannot sync or save}
check {[hlt:recoverMalformedList "T \{unclosed"] eq {}} {no independent suffix retains raw-only fallback}
set twice [join [list [list T first] "P \{bad1" [list P {mid -foreground purple} S mid T middle /S mid] "E \{bad2" [list P {tail -foreground blue} S tail T last /S tail]] "\n"]
set ::rawPane $twice
check {[catch {llength $twice}] && [merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional"} {multiple malformed intervals still produce provisional preview}
set text [.review get 1.0 end-1c]
check {[regexp -all {Unparsed HLT syntax damage} $text]==2 && [string first middle $text]>=0 && [string first last $text]>=0} {recovers independently valid middle and last material after separate errors}
check {[.review tag cget mid -foreground] eq "purple" && [.review tag cget tail -foreground] eq "blue" && $::rawPane eq $twice && ![merge-write-file]} {later styled blocks recovered; original and strict save fence intact}


# Inject failures both before mutation and after a one-index partial
# native atom. The next valid rich atom and styled text must still render.
rename hlt:insert_file_button hlt:insert_file_button_original
proc hlt:insert_file_button {w pos ftype fname args} {
    if {[file tail $fname] eq "fail-first.txt"} {error "simulated native reference failure"}
    if {[file tail $fname] eq "fail-partial.txt"} {
        hlt:insert_file_button_original $w $pos $ftype $fname {*}$args
        error "simulated native partial atom failure"
    }
    if {[file tail $fname] eq "fail-ambiguous.txt"} {
        hlt:insert_file_button_original $w $pos $ftype $fname {*}$args
        hlt:insert_file_button_original $w $pos $ftype $fname {*}$args
        error "simulated ambiguous native partial atom failure"
    }
    hlt:insert_file_button_original $w $pos $ftype $fname {*}$args
}
set rawAtoms [list T a N fail-first.txt T b N fail-partial.txt T c N good-note.txt P {good -foreground green} S good T after /S good]
set ::rawPane $rawAtoms
check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [.review get 1.0 end-1c] eq "abcafter" && [.review tag cget good -foreground] eq "green"} {native atom failures recover at exact next material index and later rich style remains}
check {[hlt:materialTokens [hlt:segment_hlt .review 1.0 end-1c]] eq [hlt:materialTokens $rawAtoms] || [hlt:to_plain_for_diff [hlt:segment_hlt .review 1.0 end-1c] $finfo(pth,1)] eq [hlt:to_plain_for_diff $rawAtoms $finfo(pth,1)]} {opaque replacement retains exact source and atom evidence}
check {$::rawPane eq $rawAtoms && ![merge-sync-rendered-to-raw] && ![merge-write-file]} {recovery never authorizes output}
set rawUnproved [list T a N fail-ambiguous.txt T b N good-note.txt T after]
set ::rawPane $rawUnproved
check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && [string first "recovered text" $g(mergeRenderedStatus)]>=0 && [.review get 1.0 end-1c] eq "a\[unrendered N\]b\[unrendered N\]after"} {ambiguous extra native indices fall back to text rather than shifting later rich offsets}
check {$::rawPane eq $rawUnproved && ![merge-write-file]} {ambiguous atom evidence preserves original raw and blocks save}
rename hlt:insert_file_button {};rename hlt:insert_file_button_original hlt:insert_file_button
set ::rawPane [list T repaired P {good -foreground green} S good T valid /S good]
check {![merge-write-file]} {editing provisional raw does not authorize save until successful refresh}
check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "verified" && [.review get 1.0 end-1c] eq "repairedvalid"} {corrected raw recovers into verified editable render}
unset -nocomplain w(mergeRenderedText) g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
proc winfo {op widget} {expr {$op eq "exists" && $widget eq ".mergeRaw"}}
# A reviewed raw edit is authoritative; old Save silently rebuilds
# automatic merge choices, losing the user's explicit correction.
set manualDir [file normalize [file join [pwd] "manual-merge-fixture-[pid]-[clock clicks]"]]
file mkdir $manualDir
try {
    set leftFile [file join $manualDir left.hlt];set rightFile [file join $manualDir right.hlt]
    set target [file join $manualDir merged.hlt]
    set leftData [list T "left\n" N noteL.txt]
    set rightData [list T "right\n" N noteR.txt]
    writeBytes $leftFile [encoding convertto utf-8 $leftData]
    writeBytes $rightFile [encoding convertto utf-8 $rightData]
    set finfo(pth,1) $leftFile;set finfo(pth,2) $rightFile
    array set g [list count 1 merge1 2 pdiff,1 [list d1 1 1 1 1 c] mergefile $target]
    set w(mergeText) .mergeRaw
    beginTestReview $target
    set automatic [merge-build-hlt-stream]
    set ::rawPane [list T "reviewed manual correction\n" UNKNOWN {literal retained}]
    set reviewed $::rawPane
    check {[merge-write-file] && [hlt:read_utf8_file $target] eq $reviewed} {actual Save preserves reviewed raw including unknown token}
    check {$::rawPane eq $reviewed} {Save never rewrites the reviewed raw pane}
    # Exact last character/whitespace and empty list are intentional.
    set ::rawPane "T x  "
    check {[merge-write-file] && [hlt:read_utf8_file $target] eq $::rawPane} {same-folder save includes complete raw pane without Tk sentinel}
    set ::rawPane ""
    check {[merge-write-file] && [hlt:read_utf8_file $target] eq ""} {intentional empty raw draft saved, not auto-reconstructed}
    set prior [list T prior]
    writeBytes $target [encoding convertto utf-8 $prior]
    beginTestReview $target
    set ::rawPane [list S open T x]
    check {![merge-write-file] && [hlt:read_utf8_file $target] eq $prior && $::rawPane eq [list S open T x]} {invalid raw refuses without auto-healing, output and draft unchanged}
    set ::rawPane [concat $red $blue]
    check {![merge-write-file] && [hlt:read_utf8_file $target] eq $prior} {manual conflicting style refuses}
    set ::rawPane [concat $red $sameRed]
    check {[merge-write-file] && [hlt:read_utf8_file $target] eq $::rawPane} {manual style correction can be saved, no automatic conflicting rebuild}
    proc tk_messageBox args {incr ::prompts;return $::answer}
    set ::answer no;set ::prompts 0
    set g(mergeRawAutomatic) $automatic
    set ::rawPane $reviewed
    check {![merge-select-version 1 2 1] && $g(merge1)==2 && $::rawPane eq $reviewed && $::prompts==1} {cancel choice retains raw and original choices}
    set ::answer yes
    check {[merge-select-version 1 2 1] && $g(merge1)==1 && $::rawPane eq [merge-build-hlt-stream] && $::prompts==2} {explicit confirmed replacement refreshes automatic choice}
    set g(mergefile) $target
    # Actual rendered and raw procedures (native Text headless model).
    proc winfo {op widget} {expr {$op eq "exists" && $widget in {".mergeRaw" ".review"}}}
    set w(mergeRenderedText) .review
    unset -nocomplain g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
    set ::rawPane [list T x UNKNOWN opaque]
    check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "verified" && [lindex [merge-rendered-live] 0] eq "clean"} {verified rendered snapshot after raw load}
    set oldDest [hlt:read_utf8_file $target]
    set ::fixture::cells [linsert $::fixture::cells 0 [list text Z]]
    set edited [lindex [merge-rendered-live] 1]
    check {[lindex [merge-rendered-live] 0] eq "dirty" && ![merge-write-file] && [hlt:read_utf8_file $target] eq $oldDest} {save rejects unsynchronized rendered draft}
    check {![merge-rendered-refresh] && [lindex [merge-rendered-live] 1] eq $edited} {ordinary refresh preserves rendered draft}
    set expectedSync [hlt:materialTokens $edited]
    set beforeSyncResets $::rawResets
    check {[merge-sync-rendered-to-raw] && $::rawPane eq $expectedSync && [lindex [merge-rendered-live] 0] eq "clean"} {explicit rendered sync updates authoritative raw without inserting absent native defaults}
    check {$::rawResets==$beforeSyncResets+1} {explicit rich-to-raw replacement resets old undo generation}
    check {[merge-write-file] && [hlt:read_utf8_file $target] eq $expectedSync} {save commits explicit reconciled rendered-to-raw sync}
    set ::rawPane [list T manual UNKNOWN kept]
    set beforeNoopResets $::rawResets
    check {[merge-sync-rendered-to-raw] && $::rawPane eq [list T manual UNKNOWN kept]} {clean rendered sync cannot erase newer raw edits}
    check {$::rawResets==$beforeNoopResets} {no-op rich synchronization preserves manual raw undo history}
    set ::fixture::cells [linsert $::fixture::cells 0 [list text Q]]
    set twoDrafts [lindex [merge-rendered-live] 1]
    set ::answer no
    check {![merge-sync-rendered-to-raw] && $::rawPane eq [list T manual UNKNOWN kept] && [lindex [merge-rendered-live] 1] eq $twoDrafts} {dual-draft conflict cancellation preserves both}
    check {![merge-sync-raw-to-rendered] && [lindex [merge-rendered-live] 1] eq $twoDrafts} {raw-to-render discard cancellation preserves rendered edits}
    set ::answer yes
    check {[merge-sync-raw-to-rendered] && [lindex [merge-rendered-live] 0] eq "clean" && $::rawPane eq [list T manual UNKNOWN kept]} {explicit confirmed raw-to-render selection}
    set ::rawPane [list S open T x /S wrong]
    check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "provisional" && ![merge-sync-rendered-to-raw] && ![merge-write-file]} {fallback read-only and cannot become a saved draft}
    set ::rawPane [list T repaired]
    check {[merge-rendered-refresh] && $g(mergeRenderedMode) eq "verified" && [merge-write-file]} {corrected raw reestablishes verified preview and saves}
    # Manual draft is distinct from the last successfully saved state.
    set ::rawPane [list T unsaved]
    set ::answer no
    check {![merge-confirm-exit]} {ordinary quit requires confirmation of unsaved manual draft}
    set ::answer yes
    check {[merge-confirm-exit]} {explicit discard permits ordinary quit}
    check {[merge-write-file] && [merge-confirm-exit]} {saved raw no longer counts as an unsaved manual draft}
    # New comparison cancellation retains input identity and raw review.
    set oldInput $finfo(pth,1);set oldOutput $g(mergefile);set oldRaw $::rawPane
    proc debug-info args {}
    proc newDiffDialog {} {set ::finfo(pth,1) other.hlt;return 0}
    do-new-diff
    check {$finfo(pth,1) eq $oldInput && $g(mergefile) eq $oldOutput && $::rawPane eq $oldRaw} {cancelled new comparison preserves previous paths and draft}
    # Save & Exit must not exit on cancellation or refusal (actual popup).
    set g(mergefileset) 0;set opts(filetypes) {}
    proc debug-info args {}
    proc tk_getSaveFile args {return $::chosenFile}
    set ::chosenFile ""
    check {![popup-merge merge-write-file]} {cancelled file chooser reports unsuccessful save}
    set ::chosenFile $target
    set ::rawPane [list S broken T x]
    check {![popup-merge merge-write-file]} {invalid merge result reports unsuccessful save}
    set ::rawPane [list T finished]
    check {[popup-merge merge-write-file]} {successful save explicitly permits Save and Exit}
} finally {file delete -force $manualDir}

# Guarded actual merge revision and output authorization regressions.
set guardDir [file normalize [file join [pwd] "hlt-review-guard-[pid]-[clock clicks]"]]
file mkdir $guardDir
try {
    set finfo(pth,1) [file join $guardDir left.hlt]
    set finfo(pth,2) [file join $guardDir right.hlt]
    set target [file join $guardDir output.hlt]
    set g(mergefile) $target
    set leftData [list T "left\n"]
    set rightData [list T "right\n"]
    writeBytes $finfo(pth,1) [encoding convertto utf-8 $leftData]
    writeBytes $finfo(pth,2) [encoding convertto utf-8 $rightData]
    writeBytes $target [list T original]
    unset -nocomplain w(mergeRenderedText) w(LeftText) w(RightText) g(mergeRenderedMode)
    set ::rawPane [list T reviewed UNKNOWN retained]
    set intended $::rawPane
    set g(count) 1;set g(merge1) 2;set g(pdiff,1) [list d1 1 1 1 1 c]
    beginTestReview $target
    # Exact old target version captured and later external edits detected.
    set other [list T "someone else's change"]
    writeBytes $target $other
    check {![merge-write-file] && [hlt:read_utf8_file $target] eq $other && $::rawPane eq $intended} {stale selected output preserved}
    check {[catch {hlt:bindMergeTarget $target}]} {reselecting stale same target cannot silently rebind}
    # Different explicit output is permitted, existing target remains untouched.
    set newTarget [file join $guardDir new.hlt]
    hlt:bindMergeTarget $newTarget
    set g(mergefile) $newTarget
    check {[merge-write-file] && [hlt:read_utf8_file $newTarget] eq $intended && [hlt:read_utf8_file $target] eq $other} {distinct explicitly bound Save As}
    set snap [::spectral_tk_source_guard::rawSnapshot $newTarget 0 9999]
    check {[merge-write-file] && [::spectral_tk_source_guard::same $snap [::spectral_tk_source_guard::rawSnapshot $newTarget 0 9999]] && [dict get $snap identity] eq [dict get [::spectral_tk_source_guard::rawSnapshot $newTarget 0 9999] identity]} {identical guarded output remains same physical file and timestamps}
    set absent [file join $guardDir absent.hlt]
    hlt:bindMergeTarget $absent
    writeBytes $absent [list T "created externally"]
    set g(mergefile) $absent
    check {![merge-write-file] && [hlt:read_utf8_file $absent] eq [list T "created externally"]} {absent-to-created output refused}
    set g(mergefile) [file join $guardDir unbound.hlt]
    check {![merge-write-file] && ![file exists $g(mergefile)]} {unbound output cannot be written}
    set plainPath [file join $guardDir compiler.java]
    writeBytes $plainPath "int x = 1;\n"
    set g(mergefile) $plainPath
    check {[catch {hlt:bindMergeTarget $plainPath}] && ![merge-write-file] && [hlt:read_utf8_file $plainPath] eq "int x = 1;\n"} {rich merge refuses compiler-visible destination}
    check {[catch {hlt:bindMergeTarget $finfo(pth,1)}] && [catch {hlt:bindMergeTarget $finfo(pth,2)}]} {merge refuses either input as destination}
    # Hardlink alias is also a reviewed input; not merely path equality.
    if {$::tcl_platform(platform) eq "unix"} {
        set alias [file join $guardDir alias.hlt]
        file link -hard $alias $finfo(pth,1)
        check {[catch {hlt:bindMergeTarget $alias}]} {hardlink aliases input refused}
        set symlink [file join $guardDir symlink.hlt]
        file link -symbolic $symlink $newTarget
        check {[catch {hlt:bindMergeTarget $symlink}]} {symlink output refused}
    }
    set g(mergefile) $newTarget
    writeBytes $finfo(pth,2) [list T externallyChanged]
    check {[catch {merge-build-hlt-stream}] && ![merge-write-file] && [hlt:read_utf8_file $newTarget] eq $intended} {changed review input blocks choice and output}
    check {[hlt:readReviewInput $finfo(pth,2)] eq $rightData} {review reads immutable captured right data, never later file}
    # New comparison with actual ancestor captures the third input too.
    writeBytes $finfo(pth,2) $rightData
    set g(ancfileset) 1;set g(ancfile) [file join $guardDir base.hlt]
    writeBytes $g(ancfile) [list T base]
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $newTarget
    writeBytes $g(ancfile) [list T mutatedBase]
    check {![merge-write-file] && [hlt:read_utf8_file $newTarget] eq $intended} {ancestor drift blocks HLT merge}
    set g(ancfileset) 0;hlt:beginReview
    writeBytes $finfo(pth,1) [list T duringReview]
    check {[catch {hlt:sealReview}] && !$g(hltReviewReady)} {input drift during initial review refuses sealing}
    # Mixed source literal data that looks like HLT is not parsed as tokens.
    set finfo(pth,1) [file join $guardDir sample.java]
    set plain "T surprise UNKNOWN literal\nint x = 1;\n"
    writeBytes $finfo(pth,1) $plain
    set g(count) 0
    beginTestReview $newTarget
    set mixed [merge-build-hlt-stream]
    check {$mixed eq [list T $plain] && [hlt:to_plain_for_diff $mixed] eq $plain} {mixed plain content imported into HLT as literal text}
    set ::rawPane $mixed
    check {[merge-write-file] && [hlt:read_utf8_file $finfo(pth,1)] eq $plain && [hlt:read_utf8_file $newTarget] eq $mixed} {mixed merge writes only HLT, plain code unchanged}
    # A fixed output path is captured at review start, not first Save.
    set g(mergefile) $target;set g(mergefileset) 1
    hlt:beginReview;hlt:sealReview
    writeBytes $target [list T afterFixedSelection]
    check {![merge-write-file] && [hlt:read_utf8_file $target] eq [list T afterFixedSelection]} {fixed output captured before review}
    # Input temp used for external comparison has exact reviewed bytes.
    proc tmpfile {name} {set f [file join $::guardDir "$name-[clock clicks]"];writeBytes $f "";return $f}
    set temp [hlt:reviewTempInput $finfo(pth,1)]
    set f [open $temp rb];set bytes [read $f];close $f
    check {$bytes eq [encoding convertto utf-8 $plain]} {mixed plain effective diff file uses reviewed snapshot bytes}
    # Production guard rechecks target and inputs after staging, not
    # just once at selection. Test wrap only the actual precommit callback.
    set g(mergefileset) 0;set g(mergefile) $newTarget
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $newTarget
    set ::rawPane [list T stagedCandidate]
    rename hlt:verifyMergePrecommit hlt:verifyMergePrecommitOriginal
    proc hlt:verifyMergePrecommit {target raw} {
        writeBytes $target [list T concurrentTarget]
        hlt:verifyMergePrecommitOriginal $target $raw
    }
    check {![merge-write-file] && [hlt:read_utf8_file $newTarget] eq [list T concurrentTarget]} {actual target change between staging and final replacement refused}
    rename hlt:verifyMergePrecommit {}
    rename hlt:verifyMergePrecommitOriginal hlt:verifyMergePrecommit
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $newTarget
    rename hlt:verifyMergePrecommit hlt:verifyMergePrecommitOriginal
    proc hlt:verifyMergePrecommit {target raw} {
        writeBytes $::finfo(pth,2) [list T concurrentInput]
        hlt:verifyMergePrecommitOriginal $target $raw
    }
    check {![merge-write-file] && [hlt:read_utf8_file $newTarget] eq [list T concurrentTarget]} {actual input change during staging refuses output}
    rename hlt:verifyMergePrecommit {}
    rename hlt:verifyMergePrecommitOriginal hlt:verifyMergePrecommit
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $newTarget
    rename ::spectral_tk_source_guard::replaceRaw ::spectral_tk_source_guard::replaceRawReal
    proc ::spectral_tk_source_guard::replaceRaw args {return -code error -errorcode {SPECTRAL SAVE_UNCONFIRMED} "Simulated uncertain replacement receipt"}
    check {![merge-write-file] && !$g(hltReviewReady) && $::rawPane eq [list T stagedCandidate]} {uncertain save preserves draft and revokes review}
    rename ::spectral_tk_source_guard::replaceRaw {}
    rename ::spectral_tk_source_guard::replaceRawReal ::spectral_tk_source_guard::replaceRaw
    # Actual side Save: plain compiler source with BOM, CRLF, no final
    # newline, mixed with a right HLT input. No-op bytes/identity exact.
    set finfo(tmp,1) 0;set finfo(tmp,2) 0
    set sourceBytes [encoding convertto utf-8 "\ufeffalpha\r\nbeta"]
    writeBytes $finfo(pth,1) $sourceBytes
    set ::plainSide "\ufeffalpha\nbeta"
    proc .plainSide {op args} {if {$op eq "get"} {return $::plainSide};error unexpected}
    proc winfo {op widget} {expr {$op eq "exists" && $widget in {".plainSide" ".review" ".mergeRaw"}}}
    set w(LeftText) .plainSide
    set w(RightText) .review
    set rightRaw "P {unused -foreground blue}  T {right}  \r\n"
    writeBytes $finfo(pth,2) [encoding convertto utf-8 $rightRaw]
    set ::fixture::cells {}
    hlt:restore .review $rightRaw loadingFromFile $finfo(pth,2)
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $newTarget
    set lhs [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 9999]
    set rhs [::spectral_tk_source_guard::rawSnapshot $finfo(pth,2) 0 9999]
    check {[save-panel left] && [save-panel right] &&
        [dict get $lhs identity] eq [dict get [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 9999] identity] &&
        [dict get $rhs identity] eq [dict get [::spectral_tk_source_guard::rawSnapshot $finfo(pth,2) 0 9999] identity] &&
        [dict get [::spectral_tk_source_guard::rawSnapshot $finfo(pth,2) 0 9999] bytes] eq [dict get $rhs bytes]} {actual side no-ops preserve exact plain and legacy HLT bytes and identities}
    set ::plainSide "\ufeffALPHA\nbeta"
    check {![merge-write-file] && [catch {merge-build-hlt-stream}]} {unsaved side draft blocks choices and writes}
    check {[save-panel left] && !$g(hltReviewReady) && [dict get [::spectral_tk_source_guard::rawSnapshot $finfo(pth,1) 0 9999] bytes] eq [encoding convertto utf-8 "\ufeffALPHA\r\nbeta"]} {actual mixed plain side edit preserves BOM CRLF and final-newline state, invalidates old review}
    check {![merge-write-file]} {changed side requires new comparison before merge}
    hlt:beginReview;hlt:sealReview
    writeBytes $finfo(pth,2) [list T outsider]
    set ::fixture::cells [linsert $::fixture::cells 0 [list text X]]
    check {![save-panel right] && [hlt:read_utf8_file $finfo(pth,2)] eq [list T outsider]} {actual HLT side external edit preserved}
    set ::fixture::cells {}
    hlt:restore .review [list T outsider] loadingFromFile $finfo(pth,2)
    hlt:beginReview;hlt:sealReview
    set ::fixture::cells [linsert $::fixture::cells 0 [list text Z]]
    check {[save-panel right] && !$g(hltReviewReady) &&
        [hlt:to_plain_for_diff [hlt:read_utf8_file $finfo(pth,2)]] eq "Zoutsider"} {actual explicit verified HLT side edit persists and invalidates old review}
    # A rich rendered side with alignment LFs may no-op but cannot
    # serialize edited layout until source/material exclusion is proven.
    set richBytes [getBytes $finfo(pth,2)]
    set ::fixture::cells {}
    hlt:restore .review [hlt:read_utf8_file $finfo(pth,2)] loadingFromFile $finfo(pth,2)
    hlt:beginReview
    set ::fixture::cells [linsert $::fixture::cells 1 [list text "\n"]]
    set ::fixture::padding {1.1 1.2}
    dict set g(hltReviewPadding) .review 1
    hlt:sealReview
    check {[save-panel right] && [getBytes $finfo(pth,2)] eq $richBytes} {padded rich unchanged side no-op preserves exact file}
    set ::fixture::cells [lreplace $::fixture::cells 0 0 [list text Q]]
    check {![save-panel right] && [getBytes $finfo(pth,2)] eq $richBytes} {edited padded rich side refuses unproven material serialization}
    set ::fixture::cells [lreplace $::fixture::cells 1 1 [list text X]]
    check {![save-panel right] && [getBytes $finfo(pth,2)] eq $richBytes} {changed padded rich placeholder refuses}
    unset ::fixture::padding
    # Verify no sibling temp leaked from normal or refused writes.
    check {[llength [glob -nocomplain -directory $guardDir .spectral-save-*]]==0} {guarded writes clean their own temporary files}
} finally {file delete -force $guardDir}

# End-to-end historical HLT input: real VCS blob (if Git available),
# actual prepare-side/restore in existing Text model, exact embedded
# tokens, external reference raw fallback without dereferencing.
foreach name {tmpfile hlt:validateArgv hlt:ownedCapture hlt:readCapture hlt:releaseCapture hlt:run-command-argv
    hlt:vcsExecutable hlt:vcsRevision hlt:vcsOperand hlt:findRepository hlt:repoRelativePath hlt:run-in-directory hlt:bkRoot
    hlt:revisionSpec hlt:normalizePvcsBytes hlt:writeRevisionCapture hlt:clearcasePredecessor get-file-rev get-file hlt:prepare_side_for_diff} {loadActual $name}
set histDir [file normalize [file join [pwd] "historic-hlt-[pid]-[clock clicks]"]]
file mkdir $histDir
set opts(tmpdir) $histDir;set uniq 0;set g(tempfiles) {}
proc debug-info args {}
set g(mergefileset) 0;set g(ancfileset) 0;set g(count) 0
set g(mergefile) [file join $histDir output.hlt]
set finfo(userlbl,1) "";set finfo(userlbl,2) ""
set original [file join $histDir {walk [rich].hlt}]
set embedded [list T "code\n" EN YQ==]
set external [list T "code\n" I missing.png N note.txt EXT [list file.js target]]
set git [auto_execok git]
try {
    if {$git ne ""} {
        exec -- {*}$git -C $histDir init -q
        exec -- {*}$git -C $histDir config core.autocrlf false
        exec -- {*}$git -C $histDir config user.name {Spectral Fixture}
        exec -- {*}$git -C $histDir config user.email fixture@spectral.invalid
        writeBytes $original [encoding convertto utf-8 $embedded]
        exec -- {*}$git -C $histDir add -- [file tail $original]
        exec -- {*}$git -C $histDir commit -qm embedded
        check {[get-file-rev $original 1 HEAD]==0} {real local Git historical embedded HLT}
    } else {
        puts "SKIPPED actual local Git in semantic historical fixture; explicit bound predecessor still tested."
        set capture [tmpfile 1 .hlt];writeBytes $capture [encoding convertto utf-8 $embedded]
        set finfo(pth,1) $capture;set finfo(tmp,1) 1
        set finfo(revision,1) [dict create physical [file normalize $capture] locator $original revision HEAD backend fixture]
    }
    set finfo(pth,2) [file join $histDir plain.txt];set finfo(tmp,2) 0
    set ::plainSide "plain";writeBytes $finfo(pth,2) plain
    set w(LeftText) .review;set w(RightText) .plainSide
    unset -nocomplain w(mergeRenderedText) g(mergeRenderedMode) g(mergeRenderedSnapshot)
    set ::fixture::cells {}
    hlt:beginReview
    set prepared [hlt:prepare_side_for_diff .review $finfo(pth,1)]
    check {[lindex $prepared 1] && [lindex $prepared 2] eq "" && [hlt:segment_hlt .review 1.0 end-1c] eq $embedded} {historical embedded-only HLT actually restored exact model tokens and semantic projection}
    hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    set ::rawPane [merge-build-hlt-stream]
    check {$::rawPane eq $embedded && [merge-write-file] && [hlt:read_utf8_file $g(mergefile)] eq $embedded} {historical self-contained HLT can write distinct exact reviewed HLT output}
    check {![save-panel left]} {historical input remains nonwritable in place}
    dict set finfo(revision,1) revision OTHER
    check {[catch {hlt:verifyReviewInputs}]} {bound provenance change without byte change refuses review}
    if {$git ne ""} {
        writeBytes $original [encoding convertto utf-8 $external]
        exec -- {*}$git -C $histDir add -- [file tail $original]
        check {[get-file-rev $original 1]==0} {real Git index external-reference HLT capture}
    } else {
        set capture [tmpfile 1 .hlt];writeBytes $capture [encoding convertto utf-8 $external]
        set finfo(pth,1) $capture;set finfo(tmp,1) 1
        set finfo(revision,1) [dict create physical [file normalize $capture] locator $original revision BASE backend fixture]
    }
    # Restore must never be invoked for this raw evidence, including
    # the merge rendered-preview route (which previously could retry).
    rename hlt:restore hlt:restoreHistoricalReal
    set ::unexpectedRestores 0
    proc hlt:restore args {incr ::unexpectedRestores;error "historical path dereference attempted"}
    set ::fixture::cells {}
    hlt:beginReview
    set prepared [hlt:prepare_side_for_diff .review $finfo(pth,1)]
    check {[lindex $prepared 1] && [string first "Historical HLT" [lindex $prepared 2]]>=0 &&
        $::unexpectedRestores==0 && [.review get 1.0 end-1c] eq $external} {historical references show exact raw evidence without attachment restore}
    check {[catch {hlt:sealReview}] && !$g(hltReviewReady) && [catch {merge-build-hlt-stream}]} {historical unresolved references block review and all automatic choices}
    hlt:bindMergeTarget $g(mergefile);set ::rawPane $external
    set w(mergeRenderedText) .review
    check {[merge-rendered-refresh 1] && $g(mergeRenderedMode) eq "fallback" && $::unexpectedRestores==0} {rendered merge retry cannot dereference historical reference}
    check {![merge-write-file] && [hlt:read_utf8_file $g(mergefile)] eq $embedded} {historical unresolved merge preserves prior output}
    rename hlt:restore {};rename hlt:restoreHistoricalReal hlt:restore
} finally {file delete -force $histDir}

# Actual full native metadata evidence + raw reconciliation paths.
# Text model tracks real style options/defaults and native tag order.
set renderMetaDir [file normalize [file join [pwd] "rendered-meta-[pid]-[clock clicks]"]]
file mkdir $renderMetaDir
set opts(tmpdir) $renderMetaDir;set g(tempfiles) {};set uniq 0
try {
    set finfo(pth,1) [file join $renderMetaDir left.hlt];set finfo(pth,2) [file join $renderMetaDir right.hlt]
    unset -nocomplain finfo(revision,1) finfo(revision,2)
    set finfo(tmp,1) 0;set finfo(tmp,2) 0
    set original [list BG red DF {Courier 11} E {unused -foreground blue} T source]
    writeBytes $finfo(pth,1) [encoding convertto utf-8 $original]
    writeBytes $finfo(pth,2) [list T other]
    unset -nocomplain w(LeftText) w(RightText)
    set g(ancfileset) 0;set g(mergefileset) 0;set g(count) 0
    set g(mergefile) [file join $renderMetaDir out.hlt]
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    set w(mergeText) .mergeRaw;set w(mergeRenderedText) .review
    unset -nocomplain g(hltRenderDefaults,.review)
    set ::fixture::background white;set ::fixture::font {Courier 10}
    set ::fixture::cells {};set ::fixture::tags {};set ::fixture::tagConfigs {}
    set ::rawPane $original
    check {[merge-rendered-refresh 1] && [lindex [merge-rendered-live] 0] eq "clean" &&
        [dict exists [hlt:documentMetadata [lindex [merge-rendered-live] 1]] styles unused]} {actual complete native rendered evidence includes unused global tag config}
    check {$::fixture::background eq "red" && $::fixture::font eq "Courier 11"} {actual restored document font/background in Text model}
    set ::fixture::cells [linsert $::fixture::cells 0 [list text X]]
    set materialOnly [list BG red DF {Courier 11} E {unused -foreground blue} T Xsource]
    check {[merge-sync-rendered-to-raw] && $::rawPane eq $materialOnly && [lindex [merge-rendered-live] 0] eq "clean"} {actual material-only rendered sync preserves exact original unused E and settings}
    check {[merge-write-file] && [getBytes $g(mergefile)] eq [encoding convertto utf-8 $materialOnly]} {actual synced material commit exact with unused style}
    .review configure -background green
    .review tag configure unused -underline 1
    check {[lindex [merge-rendered-live] 0] eq "dirty" && ![merge-write-file]} {native metadata-only edits are dirty and cannot auto-save}
    check {[merge-sync-rendered-to-raw] && $::rawPane eq [list BG green DF {Courier 11} P {unused -foreground blue -underline 1} T Xsource]} {actual explicit rendered metadata edit applied per option}
    check {[merge-write-file]} {reconciled native metadata edit commits}
    # Internal navigation/data selection tags are never material;
    # resetting source styles keeps them and clears previous doc config.
    .review tag configure hltdiff_padding -foreground red
    .review tag configure sel -foreground black
    set ::rawPane [list T fresh]
    check {[merge-rendered-refresh 1] && $::fixture::background eq "white" && $::fixture::font eq "Courier 10" &&
        ![dict exists $::fixture::tagConfigs unused] && [dict exists $::fixture::tagConfigs hltdiff_padding] &&
        [dict exists $::fixture::tagConfigs sel]} {actual following preview resets old document defaults/tags only}
    check {![dict exists [hlt:documentMetadata [lindex [merge-rendered-live] 1]] styles hltdiff_padding] &&
        ![dict exists [hlt:documentMetadata [lindex [merge-rendered-live] 1]] styles sel]} {layout and selection tags not serialized as metadata}
    set ::fixture::cells [linsert $::fixture::cells 0 [list text Q]]
    check {[merge-sync-rendered-to-raw] && $::rawPane eq [list T Qfresh]} {actual no raw defaults inserted on native material edit}
    # User/raw draft changes during a dual-draft prompt cannot be lost.
    set ::fixture::cells [linsert $::fixture::cells 0 [list text Z]]
    set ::rawPane [list T manual]
    rename tk_messageBox tk_messageBoxRenderMetaReal
    proc tk_messageBox args {append ::rawPane " T newer";return yes}
    check {![merge-sync-rendered-to-raw] && $::rawPane eq [list T manual T newer] && [lindex [merge-rendered-live] 0] eq "dirty"} {actual raw changes during rendered-to-raw confirmation prevent overwrite}
    check {![merge-sync-raw-to-rendered] && $::rawPane eq [list T manual T newer T newer] && [lindex [merge-rendered-live] 0] eq "dirty"} {actual raw changes during reverse confirmation prevent discard}
    rename tk_messageBox {};rename tk_messageBoxRenderMetaReal tk_messageBox
    # Actual side commit uses the same native reconciliation.
    unset -nocomplain w(mergeRenderedText) g(mergeRenderedMode) g(mergeRenderedRaw) g(mergeRenderedSnapshot)
    set w(RightText) .review
    set side [list DF {Courier 12} E {unused -foreground blue} T side]
    writeBytes $finfo(pth,2) [encoding convertto utf-8 $side]
    set ::fixture::cells {}
    hlt:beginReview
    set p [hlt:prepare_side_for_diff .review $finfo(pth,2)]
    check {[lindex $p 2] eq "" && $::fixture::font eq "Courier 12" && $::fixture::background eq "white"} {actual side fresh restore resets default background}
    hlt:sealReview
    set before [::spectral_tk_source_guard::rawSnapshot $finfo(pth,2) 0 9999]
    check {[save-panel right] && [::spectral_tk_source_guard::same $before [::spectral_tk_source_guard::rawSnapshot $finfo(pth,2) 0 9999]]} {actual complete native metadata no-op side remains exact file identity}
    set ::fixture::cells [linsert $::fixture::cells 0 [list text Y]]
    check {[save-panel right] && [getBytes $finfo(pth,2)] eq [encoding convertto utf-8 [list DF {Courier 12} E {unused -foreground blue} T Yside]] && !$g(hltReviewReady)} {actual material-only HLT side save preserves unused original and absent BG}
    # Native tag-only deletion is now observable, not a material no-op.
    set ::fixture::cells {}
    hlt:beginReview;hlt:prepare_side_for_diff .review $finfo(pth,2);hlt:sealReview
    .review tag delete unused
    check {[save-panel right] && [getBytes $finfo(pth,2)] eq [encoding convertto utf-8 [list DF {Courier 12} T Yside]]} {actual intentional native unused tag deletion persisted}
} finally {file delete -force $renderMetaDir}
# Actual button callbacks for a bounded, inert Unicode note preview.
# Preserve both the native material token and the referenced disk bytes.
set popupDir [file normalize [file join [pwd] "hlt-popup-fixture-[pid]-[clock clicks]"]]
file mkdir $popupDir
try {
    set doc [file join $popupDir view.hlt]
    set filename {note [error NOT_EVAL] with spaces.txt}
    set filepath [file join $popupDir $filename]
    set note "  \u09ac\u09be\u0982\u09b2\u09be \u03b1\r\n\t"
    append note [encoding convertfrom utf-8 [binary decode hex f09fa689]] { [error NOT_EVAL] ; $x <script>} "\r\n  tail  "
    set noteBytes [encoding convertto utf-8 $note]
    set expectedNote [string map [list "\r\n" "\n" "\r" "\n"] $note]
    writeBytes $filepath $noteBytes
    set embedded [binary encode base64 $noteBytes]
    set binaryPayload [binary decode hex 0001ff]
    set fileAtom [list F bin [binary encode base64 $binaryPayload]]
    set stream [list T before N $filename T middle EN $embedded T after EF $fileAtom]
    set ::fixture::cells {}
    hlt:restore .review $stream loadingFromFile $doc
    set buttonIds {}
    foreach cell $::fixture::cells {if {[lindex $cell 0] eq "window"} {lappend buttonIds [lindex $cell 1]}}
    lassign $buttonIds external internal binaryButton
    set before [hlt:segment_hlt .review 1.0 end-1c]
    check {$before eq $stream && [llength $buttonIds]==3} {popup native raw material exact before any click}
    $external invoke
    check {[lindex $::fixture::popup 1] eq $expectedNote && [lindex $::fixture::popup 0] eq "N $filepath"} {actual local note popup displays literal Unicode including indents and line breaks}
    $internal invoke
    check {[lindex $::fixture::popup 1] eq $expectedNote && [lindex $::fixture::popup 0] eq {N embedded}} {actual embedded UTF8 note correctly decoded rather than byte mojibake}
    $binaryButton invoke
    check {[string match {*not supported UTF-8 text*3 bytes*Full original payload retained*} [lindex $::fixture::popup 1]]} {actual binary attachment gives truthful inert preview status}
    check {[hlt:segment_hlt .review 1.0 end-1c] eq $before && [getBytes $filepath] eq $noteBytes} {actual popup never edits raw atoms or referenced file}
    # Exact preview capacity and malformed/control bytes.
    set cap [hlt:popupTextLimit]
    check {$cap==262144 && [hlt:literalPopupBytes [string repeat a $cap]] eq [string repeat a $cap]} {exact byte cap accepts valid literal UTF8}
    check {[string match {*exceeds*limit*} [hlt:literalPopupBytes [string repeat a [expr {$cap+1}]]]]} {embedded over limit refused with clear bound}
    foreach malformed {c0af eda080 f4908080 00 1b 80 c2} {
        check {[string match {*not supported UTF-8 text*} [hlt:literalPopupBytes [binary decode hex $malformed]]]} {malformed or nontext bytes never coerced}
    }
    check {[hlt:literalPopupBytes {}] eq {}} {valid empty note remains empty}
    set huge [file join $popupDir huge.txt];writeBytes $huge [string repeat x [expr {$cap+1}]]
    set bin [file join $popupDir bin.dat];writeBytes $bin $binaryPayload
    set absent [file join $popupDir absent.txt]
    rename ::spectral_tk_source_guard::rawSnapshot ::spectral_tk_source_guard::popupActualSnapshot
    set ::popupReads 0
    proc ::spectral_tk_source_guard::rawSnapshot {path missing limit} {
        incr ::popupReads
        return [::spectral_tk_source_guard::popupActualSnapshot $path $missing $limit]
    }
    try {
        foreach rejected [list $absent $popupDir $huge {relative.txt} {//not-a-local-host/ignored} {\\server\share\note.txt}] {
            hlt:show_file_popup N $rejected
            check {[string match {*Text preview unavailable*Original reference retained*} [lindex $::fixture::popup 1]]} {ineligible reference produces bounded error}
        }
        hlt:show_file_popup N "[file join $popupDir [string repeat x 9000]]"
        check {[string length [lindex $::fixture::popup 0]]<530 && [string match {*preview unavailable*} [lindex $::fixture::popup 1]]} {overlong hostile path and title bounded before disk read}
        check {$::popupReads==0} {ineligible references are refused before snapshot read}
        if {$::tcl_platform(platform) eq "unix"} {
            set link [file join $popupDir link.txt]
            if {![catch {file link -symbolic $link $filepath}]} {
                hlt:show_file_popup N $link
                check {$::popupReads==0 && [string match {*not a regular file*} [lindex $::fixture::popup 1]]} {symlink refused before content read}
            }
            if {[auto_execok mkfifo] ne ""} {
                set fifo [file join $popupDir pipe]
                exec {*}[auto_execok mkfifo] $fifo
                hlt:show_file_popup N $fifo
                check {$::popupReads==0 && [string match {*not a regular file*} [lindex $::fixture::popup 1]]} {FIFO refused without opening or blocking}
            }
        }
        hlt:show_file_popup F $bin
        check {$::popupReads==1 && [string match {*not supported UTF-8 text*Original reference retained; file not embedded or copied*} [lindex $::fixture::popup 1]]} {binary regular file read within byte budget then refused as text; no claim payload copied}
        rename ::spectral_tk_source_guard::rawSnapshot {}
        proc ::spectral_tk_source_guard::rawSnapshot args {error {simulated input drift}}
        hlt:show_file_popup N $filepath
        check {[string match {*could not be read consistently*Original reference retained*} [lindex $::fixture::popup 1]]} {late snapshot failure gives truthful popup without data loss}
    } finally {
        rename ::spectral_tk_source_guard::rawSnapshot {}
        rename ::spectral_tk_source_guard::popupActualSnapshot ::spectral_tk_source_guard::rawSnapshot
    }
    set prior $::fixture::popup
    hlt:show_embedded_popup missingWidget N
    check {$::fixture::popup eq $prior} {stale embedded callback cannot show another payload}
    check {[hlt:segment_hlt .review 1.0 end-1c] eq $before && [getBytes $filepath] eq $noteBytes} {all unexpected popup outcomes leave original source evidence intact}
} finally {file delete -force $popupDir}

# The shipped native HLT AI/human showcase: real offline CLI generation,
# actual diff projections/ancestor choices/guarded merge builder and output.
# The only UI substituted here is the physical widget refresh.
foreach n {hlt:validateArgv hlt:ownedCapture hlt:readCapture hlt:releaseCapture hlt:run-command-argv hlt:diffArgv hlt:diffLineCount hlt:normalDiffHeaders hlt:runNormalDiff hlt:recordAncestorHeaders extract merge-add-marks} {loadActual $n}
set demo [file join [file dirname $app] hltdiff_demo_ai_human]
set demoTmp [file normalize [file join [pwd] "hlt-ai-human-demo-[pid]-[clock clicks]"]]
file mkdir $demoTmp
try {
    check {[string match {*Verified seven deterministic native AI/human fixture files.*} [exec [info nameofexecutable] [file join $demo build-demo.tcl] --check]]} {actual offline batch generator reproduces shipped fixture}
    unset -nocomplain w(LeftText) w(RightText) w(mergeRenderedText)
    set w(mergeText) .mergeRaw
    set snapshots {}
    set projections {}
    set records {}
    foreach role {base left right} {
        foreach f {lesson.js lesson.js.hlt} {
            set p [file join $demo $role $f]
            set bytes [getBytes $p]
            dict set snapshots $p $bytes
            writeBytes [file join $demoTmp $role $f] $bytes
        }
        set input [file join $demoTmp $role lesson.js.hlt]
        set stream [::spectral_tk_source_guard::logical [::spectral_tk_source_guard::decode [getBytes $input]]]
        dict set records $role $stream
        set src ""
        foreach {key value} $stream {if {$key eq "T"} {append src $value}}
        check {[encoding convertto utf-8 $src] eq [getBytes [file join $demoTmp $role lesson.js]]} {each shipped HLT projects exactly to its actual plain source file}
        set projection [file join $demoTmp $role projection.txt]
        writeBytes $projection [encoding convertto utf-8 [hlt:to_review_projection $stream $input]]
        dict set projections $role $projection
    }
    check {[getBytes [file join $demoTmp base lesson.js]] eq [getBytes [file join $demoTmp right lesson.js]] && [getBytes [file join $demoTmp base lesson.js]] ne [getBytes [file join $demoTmp left lesson.js]]} {AI branch source unchanged, human branch intentionally changed}
    set finfo(pth,1) [file join $demoTmp left lesson.js.hlt]
    set finfo(pth,2) [file join $demoTmp right lesson.js.hlt]
    set finfo(tmp,1) 0;set finfo(tmp,2) 0
    set g(ancfileset) 1;set g(ancfile) [file join $demoTmp base lesson.js.hlt]
    set g(mergefileset) 0;set g(mergefile) [file join $demoTmp merged.js.hlt]
    unset -nocomplain g(mergeRenderedRaw) g(mergeRenderedMode) g(mergeRenderedSnapshot) g(mergeRawAutomatic)
    array unset g diff3l*;array unset g diff3r*
    set opts(tmpdir) $demoTmp;set opts(diffcmd) [list diff];set opts(ignoreblanks) 0
    # On platforms where the optional command is not installed retain the
    # static fixture headers; native HLTdiff itself also needs normal diff.
    set headers {2c2 4,6c4,6};set leftHeaders {2c2};set rightHeaders {4,6c4,6}
    if {[auto_execok diff] ne ""} {
        check {[hlt:runNormalDiff [dict get $projections left] [dict get $projections right]] eq [list 1 $headers]} {actual semantic diff has two non-overlapping hunks}
        check {[hlt:runNormalDiff [dict get $projections left] [dict get $projections base]] eq [list 1 $leftHeaders]} {actual human/ancestor diff}
        check {[hlt:runNormalDiff [dict get $projections right] [dict get $projections base]] eq [list 1 $rightHeaders]} {actual AI/ancestor diff}
    } else {puts {Native showcase actual normal diff skipped: local diff executable unavailable.}}
    hlt:recordAncestorHeaders l $leftHeaders
    hlt:recordAncestorHeaders r $rightHeaders
    set g(count) 2
    foreach i {1 2} h $headers {set g(pdiff,$i) [extract $h];set g(merge$i) 1}
    rename merge-refresh-hlt-text nativeShowcaseRealRefresh
    proc merge-refresh-hlt-text {} {return 1}
    try {merge-add-marks} finally {rename merge-refresh-hlt-text {};rename nativeShowcaseRealRefresh merge-refresh-hlt-text}
    check {$g(merge1)==1 && $g(merge2)==2} {actual ancestor choices keep the human change and AI walkthrough}
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $g(mergefile)
    set merged [merge-build-hlt-stream]
    set source "";set atoms {}
    foreach {key value} $merged {
        if {$key eq "T"} {append source $value}
        if {$key in {EN EI}} {lappend atoms $key $value}
    }
    check {[encoding convertto utf-8 $source] eq [getBytes [file join $demoTmp left lesson.js]]} {actual reviewed merged HLT exact human source}
    set expectedAtoms {}
    foreach {role keys} {left EN right {EN EI}} {
        foreach {key value} [dict get $records $role] {
            if {$key in $keys && [lsearch -exact $expectedAtoms $value]<0} {lappend expectedAtoms $key $value}
        }
    }
    check {$atoms eq $expectedAtoms && [llength $atoms]==10} {original and human notes plus both AI notes and PNG retained once, in order}
    check {[lindex [hlt:validate_span_structure $merged] 0] && [lindex [hlt:validate_style_consistency $merged] 0]} {merged material structurally valid}
    # Verify the actual native material serialization and note callbacks
    # in the existing headless Text/image/button model.
    set ::fixture::cells {}
    hlt:restore .review $merged loadingFromFile $g(mergefile)
    set rendered [hlt:segment_hlt .review 1.0 end-1c]
    set projected "";set renderedAtoms {};set keys {}
    foreach {key value} $rendered {
        if {$key eq "T"} {append projected $value}
        if {$key in {EN EI}} {lappend renderedAtoms $key $value;lappend keys $key}
    }
    check {$projected eq $source && $renderedAtoms eq $atoms && $keys eq {EN EN EN EI EN}} {actual native modeled restore retains source, note order, and exact PNG carrier}
    set popups {}
    foreach cell $::fixture::cells {
        if {[lindex $cell 0] eq "window"} {
            set btn [lindex $cell 1]
            $btn invoke
            lappend popups [lindex $::fixture::popup 1]
        }
    }
    check {[llength $popups]==4 && [string match {Human review:*} [lindex $popups 0]] && [string match {subtotal is*} [lindex $popups 1]] && [string match {The rate is*} [lindex $popups 2]] && [string match {Round the final*} [lindex $popups 3]]} {all four merged note popup callbacks read their own content}
    set ::rawPane $merged
    check {[hlt:commitMerge $merged] eq "saved" && [getBytes $g(mergefile)] eq [encoding convertto utf-8 $merged]} {actual guarded HLT merge publishes distinct exact output}
    dict for {p before} $snapshots {
        set rel [join [lrange [file split $p] end-1 end] /]
        check {[getBytes $p] eq $before && [getBytes [file join $demoTmp $rel]] eq $before} {shipped and copied original source/rich inputs unchanged}
    }
} finally {file delete -force $demoTmp}

puts "HLT diff review guard and semantic projection: $checks assertions."
