proc tk_messageBox {args} {
  set m ""
  for {set i 0} {$i < [llength $args]} {incr i} {
    if {[lindex $args $i] eq "-message"} { set m [lindex $args [expr {$i+1}]] }
  }
  puts "MSG:$m"
  if {[lsearch -exact $args -type] >= 0} { return yes }
  return ok
}
source spectral_on_barebones.tk
after 1200 {
  .t delete 1.0 end
  .t insert 1.0 "alpha beta alpha gamma alpha"
  highlightCurrent .t 1.1
  set tags [.t tag names 1.1]
  set ranges [.t tag ranges [lindex $tags end]]
  puts "TAGS:$tags"
  puts "RANGES:$ranges"
  puts "OVW_W:[[.textFrame.overview component text] cget -width]"
  catch {destroy .}
  exit 0
}
vwait forever
