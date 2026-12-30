#!/usr/bin/env wish

# Regression test for variable-height glyph alignment in hltdiff panes.
# Run:
#   wish test_hltdiff_alignment.tcl

set ::hltdiff_skip_main 1
source [file join [file dirname [info script]] .. hltdiff.tcl]

proc assert_true {cond msg} {
    if {!$cond} {
        puts stderr "FAIL: $msg"
        exit 1
    }
}

proc map-move-thumb {args} {
    # no-op for test harness
}

proc max_height_mismatch {from to} {
    global w
    set worst 0
    for {set ln $from} {$ln <= $to} {incr ln} {
        set dlt [$w(LeftText) dlineinfo "$ln.0"]
        set dli [$w(LeftInfo) dlineinfo "$ln.0"]
        set dlc [$w(LeftCB) dlineinfo "$ln.0"]
        set drt [$w(RightText) dlineinfo "$ln.0"]
        set dri [$w(RightInfo) dlineinfo "$ln.0"]
        set drc [$w(RightCB) dlineinfo "$ln.0"]
        if {$dlt eq "" || $dli eq "" || $dlc eq "" || $drt eq "" || $dri eq "" || $drc eq ""} {
            continue
        }
        set hlt [lindex $dlt 3]
        set hli [lindex $dli 3]
        set hlc [lindex $dlc 3]
        set hrt [lindex $drt 3]
        set hri [lindex $dri 3]
        set hrc [lindex $drc 3]
        foreach h [list [expr {abs($hlt-$hli)}] [expr {abs($hlt-$hlc)}] \
                         [expr {abs($hrt-$hri)}] [expr {abs($hrt-$hrc)}] \
                         [expr {abs($hlt-$hrt)}]] {
            if {$h > $worst} {
                set worst $h
            }
        }
    }
    return $worst
}

wm withdraw .
set f [frame .f]
pack $f -fill both -expand 1

# Build the six widgets needed by sync-line-heights/vscroll-sync.
set w(LeftText)  [text .f.lt -width 80 -height 24 -font {Courier 10} -wrap none]
set w(LeftInfo)  [text .f.li -width 6  -height 24 -font {Courier 10} -wrap none]
set w(LeftCB)    [text .f.lc -width 2  -height 24 -font {Courier 10} -wrap none]
set w(RightText) [text .f.rt -width 80 -height 24 -font {Courier 10} -wrap none]
set w(RightInfo) [text .f.ri -width 6  -height 24 -font {Courier 10} -wrap none]
set w(RightCB)   [text .f.rc -width 2  -height 24 -font {Courier 10} -wrap none]

set w(LeftVSB)  [scrollbar .f.lv]
set w(RightVSB) [scrollbar .f.rv]

grid $w(LeftInfo)  -row 0 -column 0 -sticky ns
grid $w(LeftText)  -row 0 -column 1 -sticky nsew
grid $w(LeftCB)    -row 0 -column 2 -sticky ns
grid $w(RightInfo) -row 0 -column 3 -sticky ns
grid $w(RightText) -row 0 -column 4 -sticky nsew
grid $w(RightCB)   -row 0 -column 5 -sticky ns
grid rowconfigure .f 0 -weight 1
grid columnconfigure .f 1 -weight 1
grid columnconfigure .f 4 -weight 1

for {set i 1} {$i <= 250} {incr i} {
    set t [format "line %03d lorem ipsum dolor sit amet\n" $i]
    $w(LeftText) insert end $t
    $w(RightText) insert end $t
    $w(LeftInfo) insert end [format "%6d\n" $i]
    $w(RightInfo) insert end [format "%6d\n" $i]
    $w(LeftCB) insert end " \n"
    $w(RightCB) insert end " \n"
}

# Insert a tall glyph only on the right side.
set img [image create photo]
$img configure -width 320 -height 180
$img put #5d7cff -to 0 0 320 180
$w(RightText) image create "80.0" -image $img

array set opts {syncscroll 1 autoselect 0}
array set g {count 0 pos 0}
set reports 0
proc reportScroll {widgets side y0 y1} {
    incr ::reports
    if {$::reports>500} {puts stderr "FAIL: recursive scroll callback storm";exit 1}
    vscroll-sync $widgets $side $y0 $y1
}
foreach {role side other} {LeftText 1 {LeftInfo LeftCB} RightText 2 {RightInfo RightCB} LeftInfo 1 {LeftCB LeftText} RightInfo 2 {RightCB RightText} LeftCB 1 {LeftInfo LeftText} RightCB 2 {RightInfo RightText}} {
    $w($role) configure -yscrollcommand [list reportScroll [lmap r $other {set w($r)}] $side]
}
proc settle {} {
    unset -nocomplain ::settled
    after 120 {set ::settled 1}
    vwait ::settled
    update idletasks
}
$w(LeftText) tag configure materialSpacing -spacing3 5
$w(LeftText) tag add materialSpacing 80.0 81.0

wm deiconify .
update

# 1) Top-of-file alignment
sync-line-heights
settle
set worstTop [max_height_mismatch 1 120]
assert_true [expr {$worstTop <= 2}] "top alignment mismatch too large ($worstTop px)"

# 2) Scroll down and verify again
$w(RightText) yview 70
foreach ww [list $w(RightInfo) $w(RightCB)] { $ww yview 70 }
set yv [$w(RightText) yview]
vscroll-sync "$w(RightInfo) $w(RightCB)" 2 [lindex $yv 0] [lindex $yv 1]
settle
set worstMid [max_height_mismatch 40 170]
assert_true [expr {$worstMid <= 2}] "mid alignment mismatch too large ($worstMid px)"

# 3) Top visible line should remain matched across left/right text panes
set topL [expr {int([$w(LeftText) index @0,0])}]
set topR [expr {int([$w(RightText) index @0,0])}]
assert_true [expr {abs($topL - $topR) <= 1}] "top visible lines diverged (L=$topL R=$topR)"

# Repeated measurements of the same tall line must settle rather than
# alternate between padded and unpadded heights. Material spacing stays.
set tallBefore [$w(LeftText) dlineinfo 80.0]
assert_true [expr {$tallBefore ne ""}] "tall line not visible for fixed point test"
set tallHeight [lindex $tallBefore 3]
for {set i 0} {$i<6} {incr i} {
    sync-line-heights
    settle
    assert_true [expr {[lindex [$w(LeftText) dlineinfo 80.0] 3]==$tallHeight}] "line height oscillated on pass $i"
}
assert_true [expr {[$w(LeftText) tag cget materialSpacing -spacing3]==5}] "material spacing altered"
assert_true [expr {$reports<500}] "scroll callback count not bounded"
# An image taller than the viewport forces Tk dlineinfo to clip the
# bottom line. It must not be treated as a full intrinsic measurement.
set oversized [image create photo -width 64 -height [expr {[winfo height $w(RightText)]+100}]]
$oversized put #5d7cff
$w(RightText) image create 145.0 -image $oversized
$w(RightText) yview 145.0
settle
assert_true [expr {[hlt:measureNaturalLine $w(RightText) rpt 145] eq {}}] "bottom-clipped oversized line was measured as full height"
set clippedTop [hlt:topline $w(RightText)]
for {set i 0} {$i<4} {incr i} {sync-line-heights;settle}
assert_true [expr {[hlt:topline $w(RightText)]==$clippedTop}] "oversized clipped line caused repeated scrolling"
puts "PASS: hltdiff variable-height alignment and fixed-point scroll regression with clipped-line guard"

after 50 {exit 0}
vwait forever

