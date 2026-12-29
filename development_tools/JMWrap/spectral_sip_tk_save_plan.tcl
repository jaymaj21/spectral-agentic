# Experimental, isolated proof of a current-name HLT save candidate.
# No socket, write, file chooser, event pump, editor mutation or eval.
# Trust only complete local lease evidence + application's fixed serializer.
source [file join [file dirname [file normalize [info script]]] spectral_sip_tk_style_proof.tcl]
if {![llength [info commands ::spectral_tk_image_alt_versioned::planHlt]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_tk_image_alt_versioned.tcl]
}
namespace eval ::spectral_tk_sip_save {
    variable MAX_BYTES 8388608
}
proc ::spectral_tk_sip_save::refuse {} {
    return -code error -errorcode {SIPTK SAVE_REQUIRES_USER} {Local HLT save requires review.}
}
# All path candidates come from the fixed local serializer. Before
# reading a path, match its normalized name to the independently
# captured attachment; never examine a different local file.
proc ::spectral_tk_sip_save::reference {source value attachment} {
    variable MAX_BYTES
    if {[file pathtype $value] eq "relative"} {
        set ref [file join [file dirname $source] $value]
    } elseif {[file pathtype $value] eq "absolute"} {set ref $value} else {refuse}
    if {[file normalize $ref] ne [dict get $attachment path] ||
        [catch {set actual [::spectral_tk_source_guard::rawSnapshot $ref 0 $MAX_BYTES]}] ||
        ![::spectral_tk_source_guard::same $attachment $actual]} {refuse}
}
proc ::spectral_tk_sip_save::mapKind {maps name} {
    set found {}
    for {set slot 0} {$slot<3} {incr slot} {
        foreach pair [lindex $maps $slot 1] {
            if {[lindex $pair 0] eq $name} {lappend found $slot}
        }
    }
    if {[llength $found]!=1} {refuse}
    return [lindex $found 0]
}
proc ::spectral_tk_sip_save::fixedCommand {name procName path} {
    set command [$name cget -command]
    if {[llength $command]!=2 ||
        [lindex $command 0] ni [list $procName "::$procName"] ||
        [lindex $command 1] ne $path} {refuse}
}
proc ::spectral_tk_sip_save::photoEvidence {name native} {
    # HLT restores a default embedded Text image, not arbitrary geometry.
    # The protected lease captures the actual displayed photo bytes.
    if {[llength $native]!=2} {refuse}
    set cfg [dict create {*}[concat {*}[lindex $native 0]]]
    lassign [lindex $native 1] photo w h png
    if {$photo ne $name || [dict get $cfg -image] ne $photo ||
        [dict get $cfg -align] ne "center" ||
        [dict get $cfg -padx] ne "0" || [dict get $cfg -pady] ne "0" ||
        ![string is integer -strict $w] || ![string is integer -strict $h] ||
        $w<1 || $h<1 || $w*$h>1048576 || [string length $png]<33 ||
        [binary encode hex [string range $png 0 15]] ne "89504e470d0a1a0a0000000d49484452" ||
        [binary encode hex [string range $png 16 23]] ne [format %08x%08x $w $h]} {refuse}
    return $png
}
# HLT restores ordinary passive windows, not custom placement or
# an edited F/M button presentation. Require app-owned basic geometry
# and the explicit F/M button presentation emitted by restore.
proc ::spectral_tk_sip_save::passiveWindow {native name kind} {
    set win [dict create {*}[concat {*}[lindex $native 0]]]
    set btn [dict create {*}[concat {*}[lindex $native 1]]]
    foreach {key expected} [list -window $name -create {} -align center -padx 0 -pady 0 -stretch 0] {
        if {[dict get $win $key] ne $expected} {refuse}
    }
    if {[dict get $btn -relief] ne "flat" || [dict get $btn -state] ne "normal"} {refuse}
    if {$kind eq "F"} {
        foreach {key expected} {-background #ccd3f7 -activebackground #a78737 -padx 0 -pady 0 -font {Consolas 10}} {
            if {[dict get $btn $key] ne $expected} {refuse}
        }
    }
}
proc ::spectral_tk_sip_save::classify {maps atom} {
    lassign $atom offset kind name attachment native
    if {![dict get $attachment exists]} {refuse}
    set slot [mapKind $maps $name]
    set path [dict get $attachment path]
    if {$kind eq "image" && $slot==1} {
        return [list I [photoEvidence $name $native]]
    }
    if {$kind ne "window" || ![winfo exists $name] || [winfo class $name] ne "Button"} {refuse}
    if {$slot==0 && [$name cget -text] in {N F} && [$name cget -image] eq ""} {
        # Existing note and passive file buttons are only persistence
        # data. Their callback is never invoked here.
        fixedCommand $name showFile $path
        set label [$name cget -text]
        if {$label eq "F"} {passiveWindow $native $name F}
        return [list $label {}]
    }
    if {$slot==2 && [info exists ::play_image] &&
        [$name cget -image] eq $::play_image && [$name cget -text] eq ""} {
        fixedCommand $name playMedia $path
        passiveWindow $native $name M
        # Legacy playMedia sometimes prefers a sibling .mp3. Do not
        # persist a different payload than the actual current playback.
        if {![catch {file lstat "$path.mp3" alt} _ opts] ||
            [lrange [dict get $opts -errorcode] 0 1] ne {POSIX ENOENT}} {refuse}
        return [list M {}]
    }
    refuse
}
proc ::spectral_tk_sip_save::plan {widget path evidence hlt} {
    variable MAX_BYTES
    if {[llength $evidence]!=9 || [dict get [lindex $evidence 2] path] ne $path ||
        [string length $hlt]>$MAX_BYTES} {refuse}
    if {[catch {hlt:preflight $hlt 0}]} {refuse}
    set retained [lindex $evidence 7]
    set kinds [lmap atom $retained {classify [lindex $evidence 6] $atom}]
    set semanticPlan {}
    foreach {token value} $hlt {
        if {($token in {S /S} && [string match spectral_media_v2.* $value]) ||
            ($token in {P E} && [string match spectral_media_v2.* [lindex $value 0]])} {
            if {[catch {set semanticPlan [::spectral_tk_image_alt_versioned::planHlt $hlt]}]} {refuse}
            break
        }
    }
    set source {};set units 0;set ordinal 0;set pair 0
    foreach {kind value} $hlt {
        incr pair
        switch -- $kind {
            T {append source $value;incr units [string length $value]}
            N - EN - F - EF - M - EM - I - EI {
                if {$ordinal >= [llength $retained]} {refuse}
                lassign [lindex $retained $ordinal] offset atom name attachment native
                lassign [lindex $kinds $ordinal] expected png
                if {$units != $offset || $kind ni [list $expected "E$expected"]} {refuse}
                switch -- $kind {
                    N - F - M {reference $path $value $attachment}
                    EN {
                        if {[catch {set bytes [hlt:decodeEmbedded $value 1]}] || $bytes ne [dict get $attachment bytes]} {refuse}
                    }
                    EF - EM {
                        if {[llength $value]!=3 || [lindex $value 0] ne $expected ||
                            [catch {set ext [hlt:embeddedExtension [dict get $attachment path]]}] ||
                            [lindex $value 1] ne $ext ||
                            [catch {set bytes [hlt:decodeEmbedded [lindex $value 2] 1]}] ||
                            $bytes ne [dict get $attachment bytes]} {refuse}
                    }
                    I {
                        reference $path $value $attachment
                        # Exact native PNG equality is a strong, bounded
                        # sufficient proof for reference images. Never
                        # read/decode another image or guess equivalence.
                        if {$semanticPlan ne {} && [dict exists $semanticPlan images $pair] &&
                            [dict get $semanticPlan images $pair version]==2} {
                            set tag [dict get $semanticPlan images $pair tag]
                            if {[catch {
                                ::spectral_tk_image_alt_versioned::verifyBytes $tag [dict get $attachment bytes]
                                ::spectral_tk_image_alt_versioned::verifyBytes $tag $png
                            }]} {refuse}
                        } elseif {[dict get $attachment bytes] ne $png} {refuse}
                    }
                    EI {
                        if {[catch {set bytes [hlt:decodeEmbedded $value 1]}] || $bytes ne $png} {refuse}
                        if {$semanticPlan ne {} && [dict exists $semanticPlan images $pair] &&
                            [dict get $semanticPlan images $pair version]==2 &&
                            [catch {::spectral_tk_image_alt_versioned::verifyBytes [dict get $semanticPlan images $pair tag] $png}]} {refuse}
                    }
                }
                incr ordinal;incr units
            }
            P - E - S - /S - BG - DF {}
            default {
                # Unproved external links and executable legacy
                # metadata remain outside the local Save grant.
                refuse
            }
        }
    }
    if {$ordinal != [llength $retained] || $source ne [dict get [lindex $evidence 2] logical] ||
        $source ne [::spectral_tk_source_guard::widgetText $widget]} {refuse}
    if {![::spectral_tk_sip_style::prove $evidence $hlt $units]} {refuse}
    # Match the ordinary platform HLT save channel exactly.
    set raw "$hlt\n"
    if {$::tcl_platform(platform) eq "windows"} {set raw [string map [list "\n" "\r\n"] $raw]}
    set bytes [encoding convertto utf-8 $raw]
    if {[string length $bytes]>$MAX_BYTES} {refuse}
    return $bytes
}
# Compare complete prior rich and source evidence before actual commit.
proc ::spectral_tk_sip_save::prove {widget path lease ready priorEvidence priorSnapshot} {
    if {[{*}$ready] ne "1" || [$lease inspect {}] ne $priorEvidence} {refuse}
    set candidate [::spectral_tk_anchor::capture $widget $path]
    if {$candidate ne $priorSnapshot || [$lease inspect {}] ne $priorEvidence ||
        [{*}$ready] ne "1"} {refuse}
}
# Revalidate the exact serialized candidate at the final local
# precommit gate as well as the rich lease (e.g. legacy M fallback
# sibling may have appeared since the candidate was planned).
proc ::spectral_tk_sip_save::provePlan {widget path lease ready priorEvidence priorSnapshot hlt bytes} {
    prove $widget $path $lease $ready $priorEvidence $priorSnapshot
    if {[plan $widget $path $priorEvidence $hlt] ne $bytes} {refuse}
    prove $widget $path $lease $ready $priorEvidence $priorSnapshot
}
