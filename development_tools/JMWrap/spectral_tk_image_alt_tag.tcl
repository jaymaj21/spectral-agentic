# Experimental pure semantic metadata codec and protected-coordinate proof.
# No editor hook, widget mutation, HLT migration, listener or new grant.
if {![llength [info commands ::spectral_sip::decodeUtf8]]} {
    source [file join [file dirname [file normalize [info script]]] spectral_sip_protocol.tcl]
}
namespace eval ::spectral_tk_image_alt {
    variable prefix spectral_media_v1
}
proc ::spectral_tk_image_alt::fail {} {
    return -code error -errorcode {SIPTK MEDIA_METADATA_REFUSED} {Unverified native image semantic metadata.}
}
proc ::spectral_tk_image_alt::encodePart {s} {
    set bytes [encoding convertto utf-8 $s]
    if {[::spectral_sip::decodeUtf8 $bytes] ne $s} {fail}
    string trimright [string map {+ - / _} [binary encode base64 -maxlen 0 $bytes]] =
}
proc ::spectral_tk_image_alt::decodePart {part} {
    if {[string length $part]>5464 || ![regexp {\A[A-Za-z0-9_-]*\Z} $part] || [string length $part]%4==1} {fail}
    set pad [expr {(4-[string length $part]%4)%4}]
    set s [::spectral_sip::decodeUtf8 [binary decode base64 -strict [string map {- + _ /} $part][string repeat = $pad]]]
    if {[encodePart $s] ne $part} {fail}
    return $s
}
proc ::spectral_tk_image_alt::validate {id alt sha} {
    if {![regexp {\A[A-Za-z][A-Za-z0-9_.:-]{0,127}\Z} $id] || ![regexp {\A[0-9a-f]{64}\Z} $sha] ||
        [::spectral_sip::scalarLength $alt]>1024 || [string length [encoding convertto utf-8 $alt]]>4096 ||
        [regexp {[\x00-\x1f\x7f-\x9f\u00a0<>]} $alt]} {fail}
}
proc ::spectral_tk_image_alt::encode {id alt sha} {
    variable prefix
    validate $id $alt $sha
    return "$prefix.[encodePart $id].[encodePart $alt].$sha"
}
proc ::spectral_tk_image_alt::decode {tag} {
    variable prefix
    if {[string length $tag]>6000 || [llength [split $tag .]]!=4} {fail}
    lassign [split $tag .] version id64 alt64 sha
    if {$version ne $prefix} {fail}
    set id [decodePart $id64];set alt [decodePart $alt64]
    validate $id $alt $sha
    if {[encode $id $alt $sha] ne $tag} {fail}
    return [dict create id $id alt $alt canonicalSha256 $sha]
}
# Fixed local modes, not a remotely supplied callback. V1 entrypoints
# retain exact previous outputs and conservative rejection of v2.
proc ::spectral_tk_image_alt::decodeForMode {mode tag} {
    switch -- $mode {
        v1 {return [decode $tag]}
        versioned {return [::spectral_tk_image_alt_versioned::decode $tag]}
        default {fail}
    }
}
proc ::spectral_tk_image_alt::digestMatches {mode metadata evidence} {
    switch -- $mode {
        v1 {return [expr {$evidence eq [dict get $metadata canonicalSha256]}]}
        versioned {
            set kind [dict get $metadata digestKind]
            set key [expr {$kind eq "transport" ? "canonicalSha256" : "pixelSha256"}]
            if {$kind ni {transport rgba256} || ![dict exists $evidence $kind]} {return 0}
            return [expr {[dict get $evidence $kind] eq [dict get $metadata $key]}]
        }
        default {fail}
    }
}
proc ::spectral_tk_image_alt::verifyTags {tagRecords retainedAtoms canonicalHashes} {
    verifyTagsMode v1 $tagRecords $retainedAtoms $canonicalHashes
}
proc ::spectral_tk_image_alt::verifyTagsMode {mode tagRecords retainedAtoms canonicalHashes} {
    if {$mode ni {v1 versioned}} {fail}
    # Trusted protected coordinates count all retained source units and
    # rich atoms independently of Tk's column representation. The
    # Caller must provide version-matching independently obtained digests
    # from the retained actual photos, not guesses or file names.
    if {[llength $tagRecords]>4096 || [llength $retainedAtoms]>512 || [dict size $canonicalHashes]>512} {fail}
    set atoms {};set names {};set ids {};set result {}
    foreach atom $retainedAtoms {
        if {[llength $atom]<3} {fail}
        lassign $atom at kind name
        if {![string is entier -strict $at] || $at<0 || $kind ni {image window} || $name eq "" ||
            [dict exists $atoms $at] || $name in $names} {fail}
        dict set atoms $at [list $kind $name]
        lappend names $name
    }
    foreach record $tagRecords {
        if {[llength $record]!=4} {fail}
        lassign $record tag rows ranges binds
        if {![string match spectral_media_* $tag]} continue
        set metadata [decodeForMode $mode $tag]
        if {[llength $binds] || [llength $ranges]!=2} {fail}
        foreach row $rows {
            if {[llength $row]!=2 || [lindex $row 1] ne ""} {fail}
        }
        lassign $ranges lo hi
        if {![string is entier -strict $lo] || ![string is entier -strict $hi] || $lo<0 || $hi!=$lo+1 ||
            ![dict exists $atoms $lo]} {fail}
        lassign [dict get $atoms $lo] kind name
        set id [dict get $metadata id]
        if {$kind ne "image" || $id in $ids || [dict exists $result $name] || ![dict exists $canonicalHashes $name] ||
            ![digestMatches $mode $metadata [dict get $canonicalHashes $name]]} {fail}
        lappend ids $id
        dict set result $name $metadata
    }
    return $result
}

# Interpret only complete observed dump spans. Never infer semantic
# metadata from a clipped range, a generic style or a filename.
proc ::spectral_tk_image_alt::reserved {tag} {string match spectral_media_* $tag}
proc ::spectral_tk_image_alt::followingIndex {a b} {
    if {![regexp {\A([1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\Z} $a -> ar ac] ||
        ![regexp {\A([1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\Z} $b -> br bc]} {fail}
    expr {$ar==$br && $bc==$ac+1}
}
proc ::spectral_tk_image_alt::planDump {dump} {planDumpMode v1 $dump}
proc ::spectral_tk_image_alt::planDumpMode {mode dump} {
    if {$mode ni {v1 versioned}} {fail}
    if {[llength $dump]%3 || [llength $dump]>150000} {fail}
    set active {};set tags {};set definitions {};set ids {};set names {};set images {};set ordinal 0
    foreach {kind value at} $dump {
        incr ordinal
        switch -- $kind {
            exec {
                if {[llength $value]>=4 && [lindex $value 0] eq {$w} && [lrange $value 1 2] eq {tag configure} && [reserved [lindex $value 3]]} {
                    set tag [lindex $value 3];decodeForMode $mode $tag
                    if {[llength $value]!=4 || $tag in $definitions} {fail}
                    lappend definitions $tag
                    dict set tags $tag 1
                }
            }
            tagon {
                if {![reserved $value]} continue
                if {$active ne {}} {fail}
                set d [decodeForMode $mode $value];set id [dict get $d id]
                if {$id in $ids || [llength $ids]>=16} {fail}
                lappend ids $id
                dict set tags $value 1
                set active [dict create tag $value start $at metadata $d image {}]
            }
            image {
                if {$active eq {}} continue
                if {[dict get $active image] ne {} || $at ne [dict get $active start] || $value in $names || $value eq ""} {fail}
                lappend names $value
                dict set active image [list $ordinal $value]
            }
            tagoff {
                if {![reserved $value]} continue
                if {$active eq {} || [dict get $active tag] ne $value || [dict get $active image] eq {} ||
                    ![followingIndex [dict get $active start] $at]} {fail}
                lassign [dict get $active image] atOrdinal name
                set item [dict merge [dict get $active metadata] [dict create name $name]]
                if {$mode eq "versioned"} {dict set item tag $value}
                dict set images $atOrdinal $item
                set active {}
            }
            text {if {$active ne {} && $value ne ""} {fail}}
            window {if {$active ne {}} {fail}}
            mark {}
            default {if {$active ne {}} {fail}}
        }
    }
    if {$active ne {}} {fail}
    return [dict create images $images tags $tags]
}

# HLT grammar remains generic. Return only complete semantic bindings by
# pair ordinal, never modify material tokens or infer a new tag.
proc ::spectral_tk_image_alt::planHlt {stream} {planHltMode v1 $stream}
proc ::spectral_tk_image_alt::planHltMode {mode stream} {
    if {$mode ni {v1 versioned}} {fail}
    if {[llength $stream]%2} {fail}
    set active {};set definitions {};set tags {};set ids {};set images {};set ordinal 0
    foreach {key value} $stream {
        incr ordinal
        switch -- $key {
            P - E {
                set tag [lindex $value 0]
                if {![reserved $tag]} continue
                decodeForMode $mode $tag
                if {[llength $value]!=1 || $tag in $definitions || [llength $definitions]>=64} {fail}
                lappend definitions $tag
            }
            S {
                if {![reserved $value]} continue
                if {$active ne {}} {fail}
                set metadata [decodeForMode $mode $value];set id [dict get $metadata id]
                if {$id in $ids || [llength $ids]>=16} {fail}
                lappend ids $id
                set active [dict create tag $value start $ordinal metadata $metadata image {}]
            }
            I - EI {
                if {$active eq {}} continue
                if {[dict get $active image] ne {} || $value eq ""} {fail}
                dict set active image [list $ordinal $key $value]
            }
            /S {
                if {![reserved $value]} continue
                if {$active eq {} || [dict get $active tag] ne $value || [dict get $active image] eq {}} {fail}
                lassign [dict get $active image] at kind raw
                set d [dict merge [dict get $active metadata] [dict create tag $value start [dict get $active start] end $ordinal kind $kind raw $raw]]
                dict set images $at $d
                dict set tags [dict get $active start] $d
                dict set tags $ordinal $d
                set active {}
            }
            T {if {$active ne {} && $value ne ""} {fail}}
            BG - DF {}
            default {if {$active ne {}} {fail}}
        }
    }
    if {$active ne {}} {fail}
    if {([dict size $images] || [llength $definitions]) && [llength $stream]>200000} {fail}
    return [dict create images $images tags $tags definitions $definitions]
}
