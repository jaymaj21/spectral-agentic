set fp [open ".spectral_diag_search.log" w]
proc l {s} {global fp; puts $fp $s; flush $fp}
proc tk_messageBox {args} { return yes }
source spectral_on_barebones.tk
update
catch {openFile .t [file normalize "fickle.tcl"]} om
l "OPEN_MSG:$om"
catch {[.searchFrame.search3 component entry] delete 0 end}
catch {[.searchFrame.search3 component entry] insert end "foreach"}
set q ""
catch {set q [.searchFrame.search3 component entry get]}
l "Q:$q"
catch {searchString 1 3 ""} sm
l "SEARCH_MSG:$sm"
set st ""
catch {set st [.status get 1.0 end]}
l "STATUS_BEGIN"
l $st
l "STATUS_END"
set rw {}
catch {set rw [lindex $allResultWindows end]}
l "RW:$rw"
if {$rw ne ""} {
  set rt ""
  catch {set rt [$rw.results get 1.0 end]}
  l "RESULTS_BEGIN"
  l $rt
  l "RESULTS_END"
}
close $fp
catch {destroy .}
exit
