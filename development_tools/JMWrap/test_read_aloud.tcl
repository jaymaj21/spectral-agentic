# Headless regression checks. Speech playback is verified separately under wish.
set fp [open [file join [file dirname [info script]] spectral_on_barebones.tk] r]
set source_text [read $fp]
close $fp
if {![info complete $source_text]} {error "Incomplete editor script"}
set first [string first {proc spectralSpeechCommand } $source_text]
set last [string first {proc enumerate } $source_text $first]
eval [string range $source_text $first [expr {$last - 1}]]
proc check {condition} {
    if {![uplevel 1 [list expr $condition]]} {error "Failed: $condition"}
}
proc addToStatus {message} {lappend ::messages $message}

# Paths containing spaces, Unicode and PowerShell punctuation must round-trip
# as data rather than become executable PowerShell or CMD syntax.
set paths [list {C:/speech test/é'$[x]&.txt} {C:/speech test/status.txt}]
set command [spectralSpeechCommand {*}$paths]
set matches [regexp -all -inline {FromBase64String\('([^']*)'\)} $command]
foreach {whole encoded} $matches expected $paths {
    check {[encoding convertfrom utf-8 [binary decode base64 $encoded]] eq [file nativename $expected]}
}
check {[llength $matches] == 4}
set messages {}
readTextAloud {   }
check {$messages eq {{Read aloud: no text selected.}}}

# Process completion must surface errors and silent early exits, and remove
# temporary input/status files even when speech failed.
foreach {status expected} {
    DONE {Read aloud: speech completed.}
    {ERROR: voice unavailable} {Read aloud: ERROR: voice unavailable}
    {} {Read aloud: speech process exited without completing.}
} {
    set fp [file tempfile textFile]; close $fp
    set fp [file tempfile statusFile]
    fconfigure $fp -encoding utf-8
    puts -nonewline $fp $status
    close $fp
    set pipe [file tempfile pipeFile]; close $pipe
    set pipe [open $pipeFile r]
    set messages {}
    try {
        spectralSpeechOutput $pipe $textFile $statusFile
        check {$messages eq [list $expected]}
        check {![file exists $textFile] && ![file exists $statusFile]}
        check {$pipe ni [chan names]}
    } finally {
        catch {close $pipe}
        foreach path [list $pipeFile $textFile $statusFile] {
            if {[file exists $path]} {file delete $path}
        }
    }
}
puts "Read-aloud regression checks passed"
