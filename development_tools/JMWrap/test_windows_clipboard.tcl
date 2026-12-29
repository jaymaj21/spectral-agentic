# Headless regression tests: no system clipboard contents are changed.
set installation [interp create]
try {
    $installation eval {
        set tcl_platform(platform) windows
        proc clipboard {args} {return tk}
        proc bind {args} {set ::cleanupBinding [lindex $args end]}
    }
    $installation eval [list source [file join [file dirname [file normalize [info script]]] spectral_windows_clipboard.tcl]]
    if {[$installation eval {interp alias {} ::clipboard}] ne "::spectral_windows_clipboard::clipboard"} {
        error "Clipboard wrapper was not installed"
    }
    if {[$installation eval {string index $cleanupBinding 0}] ne "+"} {
        error "Cleanup binding must append to existing bindings"
    }
} finally {interp delete $installation}
set originalPlatform $::tcl_platform(platform)
set ::tcl_platform(platform) unix
try {
    source [file join [file dirname [info script]] spectral_windows_clipboard.tcl]
} finally {set ::tcl_platform(platform) $originalPlatform}
rename ::spectral_windows_clipboard::snapshot ::spectral_windows_clipboard::native_snapshot
proc ::spectral_windows_clipboard::snapshot {} {
    if {$::nativeFailure} {error "Clipboard is busy"}
    return $::nativeResult
}
proc ::spectral_tk_clipboard {args} {
    lappend ::tkCalls $args
    if {[lindex $args 0] eq "get"} {return {OLD TK CONTENT}}
    return delegated
}
proc check {condition} {
    if {![uplevel 1 [list expr $condition]]} {error "Failed: $condition"}
}
set tkCalls {}
set nativeFailure 0
set nativeResult OWN
check {[::spectral_windows_clipboard::clipboard get -type HLT] eq {OLD TK CONTENT}}
check {[llength $tkCalls] == 1}
check {[::spectral_windows_clipboard::clipboard get -type SPECTRAL_LINEWISE] eq {OLD TK CONTENT}}
check {[llength $tkCalls] == 2}

foreach text [list "new Notepad text\r\nnext line\r\n" "\u03bb\U0001f642\n" "" "   " {OLD TK CONTENT}] {
    set nativeResult "TEXT [binary encode base64 -maxlen 0 [encoding convertto utf-8 $text]]"
    set tkCalls {}
    set expected [string map [list "\r\n" "\n"] $text]
    check {[::spectral_windows_clipboard::clipboard get -type STRING] eq $expected}
    check {[::spectral_windows_clipboard::clipboard get] eq $expected}
    check {[::spectral_windows_clipboard::clipboard get -displayof . -type STRING] eq $expected}
    # Even identical text copied by an external app invalidates cached HLT.
    check {[catch {::spectral_windows_clipboard::clipboard get -type HLT}] == 1}
    check {[catch {::spectral_windows_clipboard::clipboard get -type SPECTRAL_LINEWISE}] == 1}
    check {$tkCalls eq {}}
}
set nativeResult NONE
check {[catch {::spectral_windows_clipboard::clipboard get -type SPECTRAL_LINEWISE}] == 1}
check {[catch {::spectral_windows_clipboard::clipboard get -type STRING}] == 1}
check {[catch {::spectral_windows_clipboard::clipboard get -type HLT}] == 1}
check {$tkCalls eq {}}
set nativeFailure 1
check {[catch {::spectral_windows_clipboard::clipboard get -type SPECTRAL_LINEWISE} message] == 1 && $message eq "Clipboard is busy"}
check {[catch {::spectral_windows_clipboard::clipboard get -type STRING} message] == 1}
check {$message eq "Clipboard is busy" && $tkCalls eq {}}
check {[::spectral_windows_clipboard::clipboard clear] eq "delegated"}
check {[::spectral_windows_clipboard::clipboard append -type STRING -- text] eq "delegated"}
check {[llength $tkCalls] == 2}
check {[lindex $tkCalls 0] eq {clear}}
check {[lindex $tkCalls 1] eq {append -type STRING -- text}}
puts "Windows clipboard freshness checks passed"
