# Actual HLT metadata capture, material merge, conflict/choice/commit.
# Headless raw Text model only; disposable real local source files.
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
source [file join [file dirname [info script]] spectral_hlt_reference_review.tcl]
set fp [open [file join $here hltdiff.tcl] r];fconfigure $fp -encoding utf-8
set code [read $fp];close $fp
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {
        append body $line "\n"
        if {[info complete $body]} {uplevel #0 $body;return}
    }
    error "incomplete actual $name"
}
foreach name {tmpfile hlt:is_file hlt:revisionContext hlt:historicalPathTokens hlt:historicalReviewBlocked merge-is-hlt-mode
    hlt:tagOptions hlt:parseTagSpec hlt:documentMetadata hlt:validate_style_consistency hlt:validate_span_structure
    hlt:captureMetadata hlt:metadataReviewPlan hlt:metadataChanged hlt:metadataPending hlt:metadataStatus hlt:verifyMetadataEvidence
    hlt:metadataRequireResolution hlt:chosenMetadata hlt:attachMetadata hlt:stylePriorities hlt:effectiveActiveStyle hlt:mergeStyledMaterial hlt:wholeMaterial merge-select-document-metadata
    hlt:reviewPaths hlt:beginReview hlt:verifyReviewInputs hlt:reviewSnapshot hlt:readReviewInput hlt:reviewTempInput
    hlt:materializeReviewBytes hlt:verifyEffectiveInputs hlt:sealReview hlt:bindMergeTarget hlt:verifySideDrafts
    hlt:capturedReferenceDeps hlt:verifyMergePrecommit hlt:commitMerge hlt:projectionIdentity hlt:placeholder hlt:to_plain_for_diff
    hlt:to_review_projection hlt:file_line_count hlt:file_line_chunk hlt:text_lines_slice hlt:extract_lines_from_stream
    hlt:relativize_path hlt:referenceToken hlt:rebaseStream diff-size extract merge-build-hlt-stream
    merge-rendered-live merge-rendered-can-replace merge-confirm-raw-replace merge-confirm-abandon merge-confirm-exit
    hlt:previewRecoveryStream merge-rendered-refresh merge-raw-reset-history merge-refresh-hlt-text merge-write-file merge-select-version hlt:resetRenderedStyles hlt:materialTokens hlt:renderedSerialization hlt:nativeStyleSpec hlt:reconcileRenderedMetadata hlt:prepare_side_for_diff} {loadActual $name}
set checks 0
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label (last error: $::lastError)"};incr ::checks}
proc put {p text} {set f [open $p wb];puts -nonewline $f [encoding convertto utf-8 $text];close $f}
proc get {p} {set f [open $p rb];set b [read $f];close $f;return [encoding convertfrom utf-8 $b]}
proc do-error args {set ::lastError $args}
proc debug-info args {}
proc winfo {op path} {expr {$op eq "exists" && $path eq ".raw"}}
set ::rawResets 0
proc .raw {op args} {
    switch -- $op {
        configure {return}
        cget {if {$args eq {-undo}} {return 1};return [expr {[lindex $args 0] eq "-background" ? "white" : "Courier 10"}]}
        edit {if {$args ne {reset}} {error "unexpected raw edit"};incr ::rawResets;return}
        tag {if {[lindex $args 0] eq "names"} {return {}};error "unexpected tag op"}
        get {return $::raw}
        delete {set ::raw ""}
        insert {set ::raw [lindex $args 1]}
        default {error "unexpected raw widget op $op"}
    }
}
proc tk_messageBox args {
    incr ::prompts
    if {$::mutateOnPrompt} {append ::raw " changed during prompt"}
    return $::answer
}
set prompts 0;set answer no;set mutateOnPrompt 0;set lastError ""
set dir [file normalize [file join [pwd] "metadata-[pid]-[clock clicks]"]]
file mkdir $dir
set opts(tmpdir) $dir;set uniq 0;set g(tempfiles) {}
set w(mergeText) .raw
set dest [file join $dir output.hlt]
proc review {left right {ancestor ""} {mixed 0} {header ""}} {
    global finfo g dir dest raw
    set finfo(pth,1) [file join $dir [expr {$mixed ? "left.txt" : "left.hlt"}]]
    set finfo(pth,2) [file join $dir right.hlt]
    put $finfo(pth,1) $left;put $finfo(pth,2) $right
    set g(ancfileset) [expr {$ancestor ne ""}]
    if {$g(ancfileset)} {set g(ancfile) [file join $dir base.hlt];put $g(ancfile) $ancestor}
    set g(mergefileset) 0;set g(mergefile) $dest
    set g(count) [expr {$header ne ""}]
    if {$g(count)} {set g(pdiff,1) $header;set g(merge1) 1}
    set raw "";unset -nocomplain g(mergeRawAutomatic) g(mergeRawSaved) g(mergeChoiceTouched)
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $dest
    if {![merge-refresh-hlt-text]} {error "initial merge failed $::lastError"}
    check {$::rawResets>=1} {automatic merge generation resets manual raw undo}
}
try {
    set l [list BG red DF {Courier 11} P {unused -foreground blue -underline 1} T "source\n" UNKNOWN {literal [not evaluated]}]
    set r [list DF {Courier 14} BG green E {unused -foreground orange} T "source\n" UNKNOWN {literal [not evaluated]}]
    set same [list DF {Courier 11} BG red E {unused -underline 1 -foreground blue} T different]
    check {[dict get [hlt:documentMetadata $same] signature] eq [dict get [hlt:documentMetadata $l] signature]} {canonical option order P/E and global order equivalence}
    check {[dict get [hlt:documentMetadata $l] pairs] eq [lrange $l 0 5]} {raw ordered metadata preserved}
    set pri1 [list P {a -foreground blue} P {b -foreground red}]
    set pri2 [list P {b -foreground red} P {a -foreground blue}]
    check {[dict get [hlt:documentMetadata $pri1] signature] ne [dict get [hlt:documentMetadata $pri2] signature]} {tag priority creation order remains meaningful}
    check {[catch {hlt:documentMetadata {BG red BG blue}}] && [catch {hlt:documentMetadata {DF a DF b}}]} {conflicting global document settings refuse}
    check {[catch {hlt:documentMetadata {P {tag -command bad}}}] && [catch {hlt:documentMetadata {P {x -foreground red} E {x -foreground blue}}}]} {malformed/conflicting literal tag definitions refuse}
    check {[dict get [hlt:documentMetadata [list T {BG red P arbitrary} UNKNOWN literal]] pairs] eq ""} {literal source and opaque record never global metadata}
    check {[hlt:to_review_projection $l] eq [hlt:to_review_projection $r]} {document settings separate from material coordinates}
    set original [list BG red DF {Courier 11} E {unused -foreground blue -underline 1} P {other -foreground green} T code]
    set native [list BG #ff0000 DF {Courier 11 normal} P {unused -foreground #0000ff -underline 1} P {other -foreground #00ff00} T code]
    set edited [concat [lrange $native 0 7] [list T changed]]
    check {[hlt:reconcileRenderedMetadata $original $native $edited] eq [concat [lrange $original 0 7] [list T changed]]} {native normalization and material edit preserve literal original metadata including unused}
    set absent [list T code]
    set nativeDefault [list BG white DF {Courier 10} T code]
    check {[hlt:reconcileRenderedMetadata $absent $nativeDefault [list BG white DF {Courier 10} T changed]] eq [list T changed]} {unchanged native defaults do not materialize absent raw settings}
    check {[hlt:reconcileRenderedMetadata $absent $nativeDefault [list BG blue DF {Courier 10} T changed]] eq [list BG blue T changed]} {actual native background edit adds only changed setting}
    set altered [list BG #ff0000 DF {Courier 11 normal} P {unused -foreground #0000ff -underline 0} P {other -foreground #00ff00} T changed]
    set expected [list BG red DF {Courier 11} P {unused -foreground blue -underline 0} P {other -foreground green} T changed]
    check {[hlt:reconcileRenderedMetadata $original $native $altered] eq $expected} {explicit per-option native change retains untouched literal raw options}
    set deleted [list BG #ff0000 DF {Courier 11 normal} P {other -foreground #00ff00} T changed]
    check {[hlt:reconcileRenderedMetadata $original $native $deleted] eq [list BG red DF {Courier 11} P {other -foreground green} T changed]} {actual native tag deletion removes corresponding raw declaration}
    set added [concat [lrange $native 0 7] [list P {new -font {Courier 14}} T changed]]
    check {[hlt:reconcileRenderedMetadata $original $native $added] eq [concat [lrange $original 0 7] [list P {new -font {Courier 14}} T changed]]} {new native tag appended after unchanged original priority}
    set reordered [list BG #ff0000 DF {Courier 11 normal} P {other -foreground #00ff00} P {unused -foreground #0000ff -underline 1} T code]
    check {[catch {hlt:reconcileRenderedMetadata $original $native $reordered}]} {native priority reordering refuses ambiguous raw reconstruction}
    check {[catch {hlt:documentMetadata {P {hltdiff_padding -foreground blue}}}] && ![lindex [hlt:validate_span_structure {S hltdiff_padding T code /S hltdiff_padding}] 0]} {internal alignment tag cannot be declared as material style}
    check {[catch {hlt:documentMetadata {P {sel -foreground red}}}] && ![lindex [hlt:validate_span_structure {S sel T x /S sel}] 0]} {native selection tag reserved}

    review "$l  \n" $r
    check {[hlt:metadataChanged] && ![hlt:metadataPending] && $g(hltMetadataChoice) eq "left"} {two-way differing document metadata visible; default left}
    check {[string first "differs" $g(hltMetadataStatus)]>=0 && $g(count)==0} {metadata-only difference without invented source hunks}
    check {$raw eq "$l  \n"} {actual whole-left merge exact raw logical spelling, unused tag definitions and opaque material retained}
    check {[merge-write-file] && [get $dest] eq "$l  \n"} {actual commit preserves exact original same-folder raw metadata}
    check {[merge-select-document-metadata right] && $g(hltMetadataChoice) eq "right" && $g(mergeChoiceTouched)} {explicit right document metadata selection}
    check {[dict get [hlt:documentMetadata $raw] pairs] eq [dict get [hlt:documentMetadata $r] pairs]} {selected right global records, no leftover unused left records}
    check {[hlt:to_plain_for_diff $raw] eq [hlt:to_plain_for_diff $l]} {global choices leave code and opaque material unchanged}
    check {[merge-write-file] && [get $dest] eq $raw} {right metadata choice exact guarded commit}
    set oldRaw $raw
    append raw " T manual"
    set edited $raw;set answer no
    check {![merge-select-document-metadata left] && $raw eq $edited && $g(hltMetadataChoice) eq "right"} {cancel metadata choice preserves manual draft and old choice}
    set answer yes;set mutateOnPrompt 1
    check {![merge-select-document-metadata left] && $g(hltMetadataChoice) eq "right" && [string match "*changed during prompt" $raw]} {raw changes during modal confirmation refuse replacement}
    set mutateOnPrompt 0
    check {[merge-select-document-metadata left] && $raw eq "$l  \n"} {explicit confirmed replacement restores full left}
    # No material lines whatsoever; do not lose global metadata.
    set onlyL [list BG red DF {Courier 11} P {unused -foreground blue}]
    set onlyR [list BG green DF {Courier 14} P {another -underline 1}]
    review $onlyL $onlyR
    check {$raw eq $onlyL && [merge-write-file] && [get $dest] eq $onlyL} {metadata-only document preserved even without material text}
    check {[merge-select-document-metadata right] && $raw eq $onlyR && [merge-write-file]} {metadata-only right selection exact}
    # Mixed plain left is source data even if it looks like HLT tokens.
    set literal "BG not-metadata\nP literal\n"
    review $literal $onlyR "" 1
    check {$g(hltMetadataChoice) eq "right" && $raw eq [concat $onlyR [list T $literal]]} {mixed plain material uses HLT side global defaults}
    check {[merge-select-document-metadata left] && $raw eq [list T $literal]} {explicit plain metadata choice retains literal code}
    # Three-way metadata decisions: one-sided auto; divergent blocked.
    set base [list BG white T code]
    set left [list BG red T code]
    set right [list BG blue T code]
    review $base $right $base
    check {$g(hltMetadataChoice) eq "right" && ![hlt:metadataPending] && $raw eq $right} {one-sided right three-way metadata change}
    review $left $base $base
    check {$g(hltMetadataChoice) eq "left" && ![hlt:metadataPending] && $raw eq $left} {one-sided left three-way metadata change}
    review $left $left $base
    check {![hlt:metadataPending] && ![hlt:metadataChanged]} {identical changes no conflict}
    review $left $right $base
    set prior [get $dest]
    check {[hlt:metadataPending] && $raw eq $left && [string first "Unresolved" $g(hltMetadataStatus)]>=0} {divergent ancestor document defaults visible provisional left}
    check {![merge-write-file] && [get $dest] eq $prior} {unresolved metadata conflict cannot commit}
    check {[merge-select-document-metadata right] && ![hlt:metadataPending] && [merge-write-file] && [get $dest] eq $right} {explicit right resolves ancestor conflict}
    review $left $right $base
    set raw [list BG purple DF {Courier 12} T code]
    set answer no
    check {![merge-select-document-metadata raw] && [hlt:metadataPending] && ![merge-write-file]} {unaccepted manual raw metadata not silently treated as conflict resolution}
    set answer yes
    check {[merge-select-document-metadata raw] && ![hlt:metadataPending] && $g(hltMetadataChoice) eq "raw" && $raw eq [list BG purple DF {Courier 12} T code]} {explicit raw metadata acceptance leaves draft exact}
    check {[merge-write-file] && [get $dest] eq $raw} {manual raw conflict solution writes exact reviewed output}
    # Branch-local style variants preserve the material while keeping
    # the selected global document settings unchanged.
    set left [list P {tag -foreground red} P {unused -underline 1} S tag T "left\n" /S tag]
    set right [list P {tag -foreground blue} S tag T "right\n" /S tag]
    review $left $right "" 0 {1c1 1 1 1 1 c}
    check {[merge-select-version 1 1 2] && [lindex [hlt:validate_style_consistency $raw] 0]} {automatic selected material uses independent style alias}
    set styles [dict get [hlt:documentMetadata $raw] styles]
    check {[dict get $styles tag -foreground] eq "red" && [dict get $styles tag__merge_right -foreground] eq "blue" && [lsearch -exact $raw tag__merge_right]>=0} {original and branch-local color preserved}
    check {[merge-write-file] && [get $dest] eq $raw} {exact style-separated automatic merge commits}
    check {[merge-select-document-metadata right] && [lindex [hlt:validate_style_consistency $raw] 0] && $raw eq $right && [merge-write-file]} {choose matching metadata resolves and deduplicates style definition}
    # Manual raw metadata used as preamble for subsequent choices.
    set raw [list BG purple P {tag -foreground blue} S tag T "right\n" /S tag]
    check {[merge-select-document-metadata raw]} {accept customized metadata}
    check {[merge-select-version 1 2 1] && [dict get [hlt:documentMetadata [list BG purple]] defaults BG] eq "purple" && [lindex $raw 0] eq "BG" && [lindex $raw 1] eq "purple"} {manual accepted preamble persists on material choice}
    check {[lindex [hlt:validate_style_consistency $raw] 0] && [dict get [hlt:documentMetadata $raw] styles tag__merge_left -foreground] eq "red" && [merge-write-file]} {manual chosen metadata remains and other material uses independent style}
    # Priority is global in Tk, so aliasing only a changed background
    # must not move it above an otherwise shared overlapping style.
    set a [list P {a -foreground red} P {b -foreground blue}]
    set b [list P {b -foreground green} P {a -foreground red} S b S a T BOTH /S b /S a]
    set plan [hlt:mergeStyledMaterial $a [dict create left $a right $b] [list [list right $b]]]
    set candidate [dict get $plan stream]
    set variants [dict get $plan aliases]
    check {[llength $variants]==2 && [lindex [lindex $variants 0] 1] eq "b" && [lindex [lindex $variants 1] 1] eq "a"} {fallback branch namespace preserves original relative tag priority}
    check {[hlt:to_plain_for_diff $candidate] eq "BOTH" && [lindex [hlt:validate_style_consistency $candidate] 0]} {overlap proof and exact material}
    set a [list P {todo -background red} P {todo__merge_right -background black}]
    set b [list P {todo -background blue} S todo T B /S todo UNKNOWN {literal [do not execute]}]
    set plan [hlt:mergeStyledMaterial $a [dict create left $a right $b] [list [list right $b] [list right $b]]]
    set variant [lindex [dict get $plan aliases] 0 2]
    check {$variant eq "todo__merge_right_2" && [llength [dict get $plan aliases]]==1} {unique deterministic collision-safe reused style alias}
    check {[hlt:to_plain_for_diff [dict get $plan stream]] eq [hlt:to_plain_for_diff [concat $b $b]]} {opaque records and text unchanged}
    set a [list P {hyperref_target -foreground blue}]
    set b [list P {hyperref_target -foreground red} S hyperref_target T link /S hyperref_target]
    set plan [hlt:mergeStyledMaterial $a [dict create left $a right $b] [list [list right $b]]]
    check {![lindex [hlt:validate_style_consistency [dict get $plan stream]] 0] && [dict get $plan aliases] eq "" && [string first "hyperref_target" [dict get $plan stream]]>=0} {semantic link identity stays exact and unresolved raw remains review-only}
    # Many distinct formatting regions: rank only active styles, retain
    # every source text and branch definition, and avoid quadratic scans.
    set largeMeta {};set largeBody {};set largeText ""
    for {set i 0} {$i<1000} {incr i} {
        set tag "custom_$i"
        lappend largeMeta P [list $tag -foreground red]
        lappend largeBody S $tag T "x" /S $tag
        append largeText x
    }
    set began [clock milliseconds]
    set large [hlt:mergeStyledMaterial $largeMeta [dict create left [concat $largeMeta $largeBody] right {}] [list [list left $largeBody]]]
    check {[hlt:to_plain_for_diff [dict get $large stream]] eq $largeText && [dict size [dict get [hlt:documentMetadata [dict get $large stream]] styles]]==1000} {1000 independently styled material intervals exact}
    puts "1000 distinct style intervals proof: [expr {[clock milliseconds]-$began}] ms (informational, no wall-clock assertion)."
    # The user's exact inclosed Lunar Data Pipeline demo: actual GNU diff of
    # original rich projections, captured snapshots, real automatic choices.
    set demo [file join $here hltdiff_demo_3way]
    set finfo(pth,1) [file join $demo yours.hlt];set finfo(pth,2) [file join $demo theirs.hlt]
    set g(ancfileset) 1;set g(ancfile) [file join $demo ancestor.hlt]
    set g(mergefileset) 0;set g(mergefile) $dest
    hlt:beginReview;hlt:sealReview;hlt:bindMergeTarget $dest
    set leftRaw [hlt:readReviewInput $finfo(pth,1)]
    set rightRaw [hlt:readReviewInput $finfo(pth,2)]
    set lp [file join $dir left.projection];set rp [file join $dir right.projection]
    put $lp [hlt:to_review_projection $leftRaw $finfo(pth,1)]
    put $rp [hlt:to_review_projection $rightRaw $finfo(pth,2)]
    set g(count) 0
    set nativeDiff [auto_execok diff]
    if {$nativeDiff ne ""} {
        if {[catch {exec {*}$nativeDiff -- $lp $rp} diffout diffOpts]} {
            check {[lindex [dict get $diffOpts -errorcode] 0] eq "CHILDSTATUS" && [lindex [dict get $diffOpts -errorcode] end]==1} {real normal diff reports differences}
        }
    } else {
        # HLTdiff allows configuring a non-PATH diff executable. The core
        # headless regression remains available on such Windows systems:
        # pinned fixture hunks were obtained from the same actual rich
        # projections using GNU normal diff; no claim of native diff run.
        foreach {path crc size} [list $finfo(pth,1) 1a1ca939 1427 $finfo(pth,2) c11c1956 1409] {
            set channel [open $path rb];set bytes [read $channel];close $channel
            check {[format %08x [zlib crc32 $bytes]] eq $crc && [string length $bytes]==$size} {recorded hunks bound to shipped exact demo}
        }
        set diffout [join {2c2 7,8c7,8 10,11c10,11 15,21c15,20 23c22 25,28c24,27 30,31c29,30} "\n"]
        puts "GNU diff not on PATH; using recorded normal-diff hunks for the shipped original fixture."
    }
    foreach line [split $diffout "\n"] {
        if {[regexp {^[0-9]+(,[0-9]+)?[acd][0-9]+(,[0-9]+)?$} $line]} {
            incr g(count);set g(pdiff,$g(count)) [extract $line];set g(merge$g(count)) 2
        }
    }
    check {$g(count)>0 && [hlt:metadataPending]} {actual three-way fixture has material and metadata differences}
    set raw [merge-build-hlt-stream]
    set styles [dict get [hlt:documentMetadata $raw] styles]
    check {[dict get $styles todo -background] eq "#d9ead3" && [dict get $styles todo__merge_right -background] eq "#f4cccc" && [dict get $styles code -background] eq "#eef7ff" && [dict get $styles code__merge_right -background] eq "#fff2cc"} {exact reported todo/code conflicting colors preserved}
    check {[lindex [hlt:validate_span_structure $raw] 0] && [lindex [hlt:validate_style_consistency $raw] 0]} {actual demo becomes structurally valid renderable automatic stream}
    check {[hlt:to_plain_for_diff $raw $finfo(pth,1)] eq [hlt:to_plain_for_diff $rightRaw $finfo(pth,2)]} {all-right demo choice preserves exact source projection and media paths}
    check {![merge-write-file]} {unresolved document metadata still prevents save}
    # Rebuild compound selections and make sure both independent identities
    # and all material tokens are retained; no duplicate reserved aliases.
    for {set i 1} {$i<=$g(count)} {incr i} {set g(merge$i) 12}
    set raw [merge-build-hlt-stream]
    check {[lindex [hlt:validate_style_consistency $raw] 0] && [lindex [hlt:validate_span_structure $raw] 0]} {all compound demo selections remain style-valid}
    check {[string first "hyperref_traceability" $raw]>=0 && [string first "spectral2.png" $raw]>=0 && [string first "spectral1.png" $raw]>=0} {original link and both images survive compound merge}
    # Independent physical-line oracle for mixed choices across the exact
    # demo and each selected metadata branch. No chunk extractor is used
    # by the expected projection.
    set leftLines [regexp -all -inline {[^\n]*\n|[^\n]+$} [hlt:to_plain_for_diff $leftRaw $finfo(pth,1)]]
    set rightLines [regexp -all -inline {[^\n]*\n|[^\n]+$} [hlt:to_plain_for_diff $rightRaw $finfo(pth,2)]]
    foreach metadataRole {left right} {
        set g(hltMetadataChoice) $metadataRole
        for {set pattern 0} {$pattern<32} {incr pattern} {
            set expected "";set cursor 1
            for {set i 1} {$i<=$g(count)} {incr i} {
                lassign $g(pdiff,$i) header s1 e1 s2 e2 typ
                set before [expr {$typ eq "a" ? $s1 : $s1-1}]
                if {$cursor<=$before} {append expected [join [lrange $leftLines [expr {$cursor-1}] [expr {$before-1}]] ""];set cursor [expr {$before+1}]}
                set n1 [expr {$typ eq "a" ? 0 : $e1-$s1+1}]
                set n2 [expr {$typ eq "d" ? 0 : $e2-$s2+1}]
                set lchunk [expr {$n1 ? [join [lrange $leftLines [expr {$s1-1}] [expr {$e1-1}]] ""] : ""}]
                set rchunk [expr {$n2 ? [join [lrange $rightLines [expr {$s2-1}] [expr {$e2-1}]] ""] : ""}]
                set choice [lindex {1 2 12 21} [expr {($pattern+($i*$i)+($pattern/4)*$i)%4}]]
                set g(merge$i) $choice
                switch -- $choice {1 {append expected $lchunk} 2 {append expected $rchunk} 12 {append expected $lchunk $rchunk} 21 {append expected $rchunk $lchunk}}
                incr cursor $n1
            }
            append expected [join [lrange $leftLines [expr {$cursor-1}] end] ""]
            set candidate [merge-build-hlt-stream]
            check {[lindex [hlt:validate_style_consistency $candidate] 0] && [lindex [hlt:validate_span_structure $candidate] 0] && [hlt:to_plain_for_diff $candidate $finfo(pth,1)] eq $expected} "actual demo mixed choice $pattern $metadataRole matches independent physical-line oracle"
        }
    }
    # Reestablish disposable input review for stale evidence checks below.
    review [list P {tag -foreground red} S tag T "left\n" /S tag] [list P {tag -foreground blue} S tag T "right\n" /S tag] "" 0 {1c1 1 1 1 1 c}
    # Exact guard on input drift; raw acceptance never weakens it.
    put $finfo(pth,2) [list T outsider]
    set before $raw
    check {![merge-select-document-metadata left] && $raw eq $before && ![merge-write-file]} {stale captured input blocks metadata choices and commit}
    # Invalid source metadata never reaches restore: actual raw fallback.
    put $finfo(pth,1) [list BG red BG blue T x]
    put $finfo(pth,2) [list T y]
    set g(count) 0;set g(mergefileset) 0;set g(ancfileset) 0
    hlt:beginReview;set raw ""
    set result [hlt:prepare_side_for_diff .raw $finfo(pth,1)]
    check {[string first "Unverified document metadata" [lindex $result 2]]>=0 && $raw eq [get $finfo(pth,1)]} {invalid source global metadata shows raw evidence before native rendering}
    check {[catch {hlt:sealReview}] && !$g(hltReviewReady) && ![merge-write-file]} {invalid input cannot seal or write}
    check {![llength [glob -nocomplain -directory $dir .spectral-save-*]]} {guarded output staging files cleaned}
} finally {file delete -force $dir}
puts "HLT global document metadata review: $checks assertions (actual capture, semantic merge, choice and exact commit)."
