# Test the actual shipped saveToTextFile proc in isolation.
# Default uses a text-widget sentinel model plus real disposable disk files.
# --native uses an actual Tk Text with embedded zero-source note windows.
# Never source the entire Windows editor or open user files.
set scriptPath [file join [file dirname [file normalize [info script]]] spectral_on_barebones.tk]
set ch [open $scriptPath r];fconfigure $ch -encoding utf-8
set source [read $ch];close $ch
set first [string first "\nproc saveToTextFile {w fname} {" $source]
set last [string first "\nproc sendRecentFileListToEditor" $source $first]
if {$first < 0 || $last < 0} {error {Actual source save procedure not found.}}
set implementation [string trim [string range $source $first [expr {$last - 1}]]]
if {![info complete $implementation]} {error {Source save fixture extraction incomplete.}}
# Only the trusted repository procedure is sourced; no received inputs.
eval $implementation
set native [expr {"--native" in $argv}]
if {$native} {
    package require Tk
    wm withdraw .
    text .saveFixture
    set widget .saveFixture
} else {
    proc fakeWidget {op first last} {
        if {$op ne "get" || $first ni {0.0 1.0}} {error {Unexpected source widget operation.}}
        switch -- $last {
            end {return "$::loaded\n"}
            end-1c {return $::loaded}
            default {error {Unexpected source widget index.}}
        }
    }
    set widget fakeWidget
}
set checks 0
set failures 0
proc verify {value label} {
    incr ::checks
    if {!$value} {incr ::failures;puts stderr "FAILED: $label"}
}
proc readBytes {path} {
    set f [open $path rb];fconfigure $f -encoding binary -translation binary
    set bytes [read $f];close $f;return $bytes
}
proc loadAsEditor {path} {
    set f [open $path r];fconfigure $f -encoding utf-8
    set text [read $f];close $f;return $text
}
proc setWidget {text} {
    set ::loaded $text
    if {$::native} {
        catch {destroy .saveFixture.n1};catch {destroy .saveFixture.n2}
        .saveFixture delete 1.0 end
        .saveFixture insert 1.0 $text
        button .saveFixture.n1 -text N
        button .saveFixture.n2 -text N
        .saveFixture window create 1.0 -window .saveFixture.n1
        .saveFixture window create end-1c -window .saveFixture.n2
        verify [expr {[.saveFixture get 1.0 end-1c] eq $text}] {Actual embedded windows excluded from source}
    }
}
proc createFile {hex} {
    set ch [file tempfile filename]
    fconfigure $ch -encoding binary -translation binary
    puts -nonewline $ch [binary decode hex $hex];close $ch
    return $filename
}
try {
    foreach {name hex} {
        empty {}
        no-final-newline 616263
        one-final-newline 6162630a
        crlf 6162630d0a6465660d0a
        mixed-eol 6162630d0a6465660a6768690d
        unicode-no-final-newline e697a5e69cace8aa9ef09fa689
        bom-crlf efbbbf6162630d0a
        tabs-trailing-blank 0961626320200a0a
        decimal-looking 3031
    } {
        set file [createFile $hex]
        try {
            file mtime $file [expr {[clock seconds]-180}]
            set before [file mtime $file]
            setWidget [loadAsEditor $file]
            saveToTextFile $widget $file
            set actual [binary encode hex [readBytes $file]]
            verify [expr {$actual eq $hex}] "$name unchanged annotation-only source bytes (got $actual)"
            verify [expr {[file mtime $file] == $before}] "$name original mtime unchanged (no write)"
        } finally {file delete -force $file}
    }
    foreach {name original edited expected} {
        numeric-edit 3031 1 31
        numeric-float-edit 312e30 1 31
        hex-looking-edit 30783130 16 3136
        literal-edit 616263 xyz 78797a
        intentional-remove-final-newline 6162630a abc 616263
        unicode-edit 616263 🦉 f09fa689
    } {
        set file [createFile $original]
        try {
            setWidget $edited
            saveToTextFile $widget $file
            set actual [binary encode hex [readBytes $file]]
            verify [expr {$actual eq $expected}] "$name deliberate edit exactly persisted (got $actual)"
        } finally {file delete -force $file}
    }
    set path [createFile {}];file delete $path
    try {
        setWidget "new source\n"
        saveToTextFile $widget $path
        set expected [expr {$::tcl_platform(platform) eq "windows"?"6e657720736f757263650d0a":"6e657720736f757263650a"}]
        verify [expr {[binary encode hex [readBytes $path]] eq $expected}] {New named file retains exactly one intentional terminal newline}
    } finally {file delete -force $path}
    if {$failures} {error "$failures of $checks source save assertions failed"}
    puts "Tk source save: $checks actual-proc assertions passed ([expr {$native?{native Tk embedded windows}:{headless text-sentinel model}}]); unchanged files byte-identical and untouched."
} finally {if {$native} {destroy .}}
