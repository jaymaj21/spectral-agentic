# Actual revision retrieval with real disposable local Git only;
# legacy backend arguments are inspected/faked, never contacted.
set here [file dirname [file normalize [info script]]]
source [file join $here spectral_tk_source_guard.tcl]
set f [open [file join $here hltdiff.tcl] r];fconfigure $f -encoding utf-8;set code [read $f];close $f
proc loadActual {name} {
    set pat [format {(?m)^ *proc %s \{} $name]
    if {![regexp -indices -- $pat $::code at]} {error "missing actual $name"}
    set body ""
    foreach line [split [string range $::code [lindex $at 0] end] "\n"] {append body $line "\n";if {[info complete $body]} {uplevel #0 $body;return}}
    error "incomplete actual $name"
}
foreach name {tmpfile hlt:validateArgv hlt:ownedCapture hlt:readCapture hlt:releaseCapture hlt:run-command-argv
    hlt:vcsExecutable hlt:vcsRevision hlt:vcsOperand hlt:findRepository hlt:repoRelativePath hlt:run-in-directory hlt:bkRoot
    hlt:revisionSpec hlt:normalizePvcsBytes hlt:writeRevisionCapture hlt:clearcasePredecessor get-file-rev get-file hlt:revisionContext hlt:is_file hlt:historicalPathTokens merge-is-hlt-mode assemble-args} {loadActual $name}
set checks 0
proc check {cond label} {if {![uplevel 1 [list expr $cond]]} {error "FAIL: $label"};incr ::checks}
proc putBytes {path bytes} {file mkdir [file dirname $path];set f [open $path wb];puts -nonewline $f $bytes;close $f}
proc getBytes {path} {set f [open $path rb];set b [read $f];close $f;return $b}
proc debug-info args {}
proc do-error args {set ::lastError $args}
proc do-usage args {}
proc fatal-error args {error "unexpected fatal exit"}
set oldCwd [pwd]
set dir [file normalize [file join $oldCwd "vcs-literal-[pid]-[clock clicks]"]]
file mkdir $dir
set opts(tmpdir) $dir;set uniq 0;set g(tempfiles) {}
set finfo(userlbl,1) "";set finfo(userlbl,2) ""
set savedEnv {}
foreach name {VCSCFG P4CLIENT P4CONFIG ACCUREV_BIN CLEARCASE_ROOT} {
    if {[info exists ::env($name)]} {dict set savedEnv $name $::env($name);unset ::env($name)}
}
try {
    set git [auto_execok git]
    if {$git ne ""} {
        set repo [file join $dir local-repo];file mkdir $repo
        exec -- {*}$git -C $repo init -q
        exec -- {*}$git -C $repo config core.autocrlf false
        exec -- {*}$git -C $repo config user.name {Spectral Fixture}
        exec -- {*}$git -C $repo config user.email fixture@spectral.invalid
        set relative "nested dir/source \[literal\] dollar\$ ; [format %c 125].txt"
        set path [file join $repo $relative]
        set committed [encoding convertto utf-8 "old \u03b8\r\nlast"]
        putBytes $path $committed
        set binpath [file join $repo nested {binary [literal].dat}]
        set binary [binary format H* 0000ff41420d0a]
        # Directory path follows actual local repo structure, not cwd.
        putBytes $binpath $binary
        exec -- {*}$git -C $repo add -- $relative nested
        exec -- {*}$git -C $repo commit -qm original
        set head [exec -- {*}$git -C $repo rev-parse HEAD]
        set indexed [encoding convertto utf-8 "indexed rocket \U0001f680\r\nunchanged-last"]
        putBytes $path $indexed
        exec -- {*}$git -C $repo add -- $relative
        set unsaved [encoding convertto utf-8 "working tree edit\n"]
        putBytes $path $unsaved
        set treeStatus [exec -- {*}$git -C $repo status --porcelain]
        cd $dir
        check {[get-file-rev $path 1]==0 && [getBytes $finfo(pth,1)] eq $indexed && $finfo(tmp,1)} {real local Git nested literal metachar path default index bytes exact outside repo cwd}
        set previous $finfo(pth,1)
        check {[get-file-rev $path 2 HEAD]==0 && [getBytes $finfo(pth,2)] eq $committed && $finfo(tmp,2)} {real local Git explicit HEAD CRLF/no LF exact}
        check {[get-file-rev $binpath 2 HEAD]==0 && [getBytes $finfo(pth,2)] eq $binary} {real local Git binary blob NUL/FF exact}
        set oldState [array get finfo]
        check {[get-file-rev $path 1 nonexistent-revision-314159]==1 && [array get finfo] eq $oldState && [getBytes $previous] eq $indexed} {real bad revision never rebinds prior comparison input}
        check {[getBytes $path] eq $unsaved && [exec -- {*}$git -C $repo rev-parse HEAD] eq $head && [exec -- {*}$git -C $repo status --porcelain] eq $treeStatus} {real Git retrieval leaves working source, index and branch unchanged}
        # Actual versioned rich input must not be mistaken for plain
        # source merely because its capture lives outside the repo.
        set rich [file join $repo nested {walk [rich].hlt}]
        set richStream [list T "covered code" EN YQ==]
        putBytes $rich [encoding convertto utf-8 $richStream]
        exec -- {*}$git -C $repo add -- [file join nested [file tail $rich]]
        check {[get-file-rev $rich 1] == 0 && [file extension $finfo(pth,1)] eq ".hlt" &&
            [hlt:is_file $finfo(pth,1)] && [merge-is-hlt-mode] && [getBytes $finfo(pth,1)] eq [encoding convertto utf-8 $richStream]} {real Git HLT index capture exact and typed}
        set ctx [hlt:revisionContext $finfo(pth,1)]
        check {[dict get $ctx locator] eq $rich && [dict get $ctx backend] eq "git" && [dict get $ctx revision] eq ""} {explicit version provenance not derived from user label or temp name}
        set old [array get finfo]
        check {[get-file-rev $rich 1 bad-revision-314]==1 && [array get finfo] eq $old} {failed historical retrieval preserves exact prior provenance}
        check {[get-file $rich 1]==0 && [hlt:revisionContext $rich] eq "" && ![info exists finfo(revision,1)]} {ordinary binding clears historical metadata}
        set finfo(f,1) $rich;set g(ancfile) "";set g(conflictset) 0;set g(mergefileset) 0
        set g(name) fixture;set g(version) 0
        proc wm args {}
        check {[assemble-args]==0 && [file tail $g(mergefile)] eq {walk [rich]-merge.hlt} &&
            [file dirname $g(mergefile)] eq [pwd]} {actual assemble-args defaults to original historical name outside capture}
        unset finfo(f,1)


    } else {
        puts "SKIPPED real local Git fixture: git unavailable in PATH; fake adapters still verified."
    }
    # Actual backend argv planning. No external VCS process is run.
    rename hlt:findRepository hlt:findRepositoryReal
    proc hlt:findRepository {directory} {
        set found [hlt:findRepositoryReal $directory]
        # Fixture is inside the checked-out toolkit; isolate its fake
        # legacy backend from the containing project's own repository.
        if {$found ne "" && [string first "$::dir/" "[lindex $found 1]/"]!=0} {return {}}
        return $found
    }
    rename hlt:bkRoot hlt:bkRootReal
    proc hlt:bkRoot dir {return $::useBK}
    set useBK 0
    set source [file join $dir {legacy [literal] $name.txt}]
    putBytes $source {unchanged}
    set cmdName [hlt:vcsExecutable cvs]
    file mkdir [file join $dir CVS]
    set cvs [hlt:revisionSpec $source {1.2.3}]
    check {[dict get $cvs argv] eq [list $cmdName update -p -r 1.2.3 "./[file tail $source]"] && [dict get $cvs directory] eq $dir} {CVS literal revision/path and local cwd}
    file delete -force [file join $dir CVS]
    file mkdir [file join $dir .svn]
    set svn [hlt:revisionSpec $source 42]
    check {[dict get $svn argv] eq [list [hlt:vcsExecutable svn] cat -r 42 -- $source]} {local SVN exact argv}
    set peg [file join $dir {path@name.txt}]
    check {[lindex [dict get [hlt:revisionSpec $peg ""] argv] end] eq "$peg@"} {SVN literal @ filename has empty peg}
    file delete -force [file join $dir .svn]
    set url {https://example.test/repo/a%20b@42}
    check {[dict get [hlt:revisionSpec $url 41] argv] eq [list [hlt:vcsExecutable svn] cat -r 41 -- $url]} {explicit SVN URL literal argument, not contacted}
    check {[catch {hlt:revisionSpec {javascript://example.test/a} ""}]} {unsupported URI scheme refused}
    file mkdir [file join $dir .hg]
    set hg [hlt:revisionSpec $source rev1]
    check {[dict get $hg argv] eq [list [hlt:vcsExecutable hg] --cwd $dir cat -r rev1 -- [file tail $source]]} {Mercurial repo-relative path and revision literal}
    file delete -force [file join $dir .hg]
    # Git worktree marker file rather than .git directory, no Git probe.
    putBytes [file join $dir .git] {gitdir: local-metadata}
    set gspec [hlt:revisionSpec $source HEAD~1]
    check {[dict get $gspec argv] eq [list [hlt:vcsExecutable git] -C $dir --no-pager show --no-ext-diff --no-textconv "HEAD~1:[file tail $source]" --]} {Git worktree marker and one ref:path argument}
    check {[catch {hlt:revisionSpec $source "HEAD:other"}]} {Git revision cannot smuggle a second blob path}
    file delete [file join $dir .git]
    set useBK 1
    check {[dict get [hlt:revisionSpec $source 3] argv] eq [list [hlt:vcsExecutable bk] get -p -r3 "./[file tail $source]"]} {BitKeeper literal argv no external command invoked}
    set useBK 0
    file mkdir [file join $dir SCCS]
    check {[dict get [hlt:revisionSpec $source 3] argv] eq [list [hlt:vcsExecutable sccs] get -p -r3 "./[file tail $source]"]} {SCCS literal argv}
    file delete -force [file join $dir SCCS]
    file mkdir [file join $dir RCS]
    check {[dict get [hlt:revisionSpec $source 1.2] argv] eq [list [hlt:vcsExecutable co] -p1.2 "./[file tail $source]"]} {RCS literal concatenated revision option}
    file delete -force [file join $dir RCS]
    putBytes "$source,v" fake
    check {[dict get [hlt:revisionSpec $source ""] argv] eq [list [hlt:vcsExecutable co] -p "./[file tail $source]"]} {RCS adjacent archive variant}
    file delete "$source,v"
    putBytes [file join $dir vcs.cfg] fake
    check {[dict get [hlt:revisionSpec $source 7] argv] eq [list [hlt:vcsExecutable get] -p -r7 $source]} {PVCS literal argv}
    file delete [file join $dir vcs.cfg]
    check {[hlt:normalizePvcsBytes "a\r\r\n\r\n\nlast"] eq "a\r\n\r\n\nlast"} {PVCS repair normalizes only historical CRCRLF preserves blank lines/no-final-LF}
    set ::env(P4CLIENT) fixture
    check {[dict get [hlt:revisionSpec $source 9] argv] eq [list [hlt:vcsExecutable p4] print -q "$source#9"]} {Perforce literal path#revision}
    check {[dict get [hlt:revisionSpec {//depot/folder [literal].txt} 9] argv] eq [list [hlt:vcsExecutable p4] print -q {//depot/folder [literal].txt#9}]} {Perforce explicit depot path stays literal not local UNC normalization}
    unset ::env(P4CLIENT)
    set ::env(ACCUREV_BIN) fixture
    check {[dict get [hlt:revisionSpec $source {some revision}] argv] eq [list [hlt:vcsExecutable accurev] cat -v {some revision} $source]} {AccuRev literal spaced revision one argument}
    unset ::env(ACCUREV_BIN)
    set ::env(CLEARCASE_ROOT) fixture
    set cc [hlt:revisionSpec $source ""]
    check {[dict get $cc argv] eq [list [hlt:vcsExecutable cleartool] ls -s $source]} {ClearCase direct literal initial argv}
    check {[catch {hlt:revisionSpec $source 7}]} {unsupported explicit ClearCase revision refused rather than mislabel predecessor}
    unset ::env(CLEARCASE_ROOT)
    foreach bad {-r --evil | {2>file} "bad\nvalue"} {check {[catch {hlt:revisionSpec $source $bad}]} {unsafe revision operand refused}}
    check {[hlt:vcsOperand {-name [literal]}] eq {./-name [literal]}} {option-looking filename prefixed literal path}
    rename hlt:bkRoot {};rename hlt:bkRootReal hlt:bkRoot
    rename hlt:findRepository {};rename hlt:findRepositoryReal hlt:findRepository
    # ClearCase lookup uses exact prefix, not regex made from pathname.
    rename hlt:run-command-argv hlt:run-command-argvReal
    set ccPath "vob/dir\[literal\]/branch"
    proc hlt:run-command-argv {argv args} {
        if {[lindex $argv 1] eq "ls"} {return [list [encoding convertto utf-8 "$::ccPath/CHECKEDOUT"] "" 0]}
        return [list [encoding convertto utf-8 "create version \"vob/dirl/branch/13\"\ncreate version \"$::ccPath/12\"\n"] "" 0]
    }
    check {[hlt:clearcasePredecessor $cc $source] eq "$ccPath/12"} {ClearCase predecessor compares literal path and rejects regex lookalike}
    rename hlt:run-command-argv {};rename hlt:run-command-argvReal hlt:run-command-argv
    # Suffixless backend predecessor uses original locator, never a
    # label or unrelated filename. Metadata and file must both bind.
    set predecessor [file join $dir predecessor-12];putBytes $predecessor [list T code]
    rename hlt:revisionSpec hlt:revisionSpecReal
    rename hlt:clearcasePredecessor hlt:clearcasePredecessorReal
    proc hlt:revisionSpec args {return [dict create backend clearcase label fixture]}
    proc hlt:clearcasePredecessor args {return $::predecessor}
    check {[get-file-rev original.HLT 1]==0 && $finfo(pth,1) eq $predecessor} {actual successful ClearCase binding on mocked predecessor}
    rename hlt:revisionSpec {};rename hlt:revisionSpecReal hlt:revisionSpec
    rename hlt:clearcasePredecessor {};rename hlt:clearcasePredecessorReal hlt:clearcasePredecessor
    check {[hlt:is_file $predecessor] && [dict get [hlt:revisionContext $predecessor] locator] eq "original.HLT"} {suffixless historical predecessor typed from bound original}
    set prev2 [array get finfo]
    set finfo(pth,2) $predecessor;set finfo(tmp,2) 1;set finfo(revision,2) $finfo(revision,1)
    dict set finfo(revision,2) locator another.hlt
    check {[catch {hlt:revisionContext $predecessor}]} {ambiguous shared physical historical provenance refused}
    array unset finfo;array set finfo $prev2
    set finfo(pth,1) $source
    check {![hlt:is_file $source] && [hlt:revisionContext $source] eq ""} {stale provenance cannot classify different file}
    unset finfo(revision,1)
    check {[hlt:historicalPathTokens [list T {N reference.txt} EN YQ== EF abc]] eq ""} {embedded-only HLT not flagged by literal source text}
    check {[hlt:historicalPathTokens [list I a M b N c F d C e V f G g EXT h]] eq {C EXT F G I M N V}} {every legacy external path kind flagged}
    check {[hlt:historicalPathTokens {T}] eq "malformed" && [catch {tmpfile 1 /illegal}]} {malformed history and unsafe temp suffix refused}
    # Actual guarded output: real child with binary stdout and diagnostics.
    set child [file join $dir local-child.tcl]
    putBytes $child [encoding convertto utf-8 {
        fconfigure stdout -translation binary -encoding binary
        fconfigure stderr -translation binary -encoding binary
        puts -nonewline stdout [binary format H* 000102ff0d0a]
        puts -nonewline stderr "diagnostic"
        exit [lindex $argv 0]
    }]
    set exe [info nameofexecutable];set temp [tmpfile 7]
    set proof [::spectral_tk_source_guard::rawSnapshot $temp 0 10000]
    set spec [dict create backend fake argv [list $exe $child 2] directory ""]
    check {[catch {hlt:writeRevisionCapture $spec $proof}] && [getBytes $temp] eq ""} {real failed child partial stdout never writes revision output}
    dict set spec argv [list $exe $child 0]
    check {[hlt:writeRevisionCapture $spec $proof] eq [file normalize $temp] && [getBytes $temp] eq [binary format H* 000102ff0d0a]} {real child success writes exact binary bytes; stderr diagnostic not merged}
    set temp2 [tmpfile 8]
    set proof2 [::spectral_tk_source_guard::rawSnapshot $temp2 0 10000]
    putBytes $temp2 {external changed}
    check {[catch {hlt:writeRevisionCapture $spec $proof2}] && [getBytes $temp2] eq "external changed"} {changed output before child refused}
    set temp3 [tmpfile 9]
    set proof3 [::spectral_tk_source_guard::rawSnapshot $temp3 0 10000]
    rename hlt:run-in-directory hlt:run-in-directoryReal
    proc hlt:run-in-directory {args} {putBytes $::temp3 {external during retrieval};return [list {some content} "" 0]}
    check {[catch {hlt:writeRevisionCapture $spec $proof3}] && [getBytes $temp3] eq "external during retrieval"} {changed output during child capture refused}
    rename hlt:run-in-directory {};rename hlt:run-in-directoryReal hlt:run-in-directory
    set notOwned [file join $dir not-owned];putBytes $notOwned ""
    check {[catch {hlt:writeRevisionCapture $spec [::spectral_tk_source_guard::rawSnapshot $notOwned 0 10000]}] && [getBytes $notOwned] eq ""} {unowned target cannot be revision capture}
    # Actual assemble-args propagates get-file-rev failure before next
    # side retrieval or setting initialized comparison state.
    rename get-file-rev get-file-revReal
    set retrieved 0
    proc get-file-rev args {incr ::retrieved;return 1}
    array unset finfo;array set finfo {f,1 fixture revs,1 BASE revs,2 HEAD}
    set g(ancfile) "";set g(conflictset) 0
    check {[assemble-args]==1 && $retrieved==1} {actual assemble-args fails immediately on bad revision}
    rename get-file-rev {};rename get-file-revReal get-file-rev
    check {![llength [glob -nocomplain -directory $dir spectral-diff-*]]} {no owned subprocess capture files leaked}
} finally {
    foreach name {VCSCFG P4CLIENT P4CONFIG ACCUREV_BIN CLEARCASE_ROOT} {
        unset -nocomplain ::env($name)
        if {[dict exists $savedEnv $name]} {set ::env($name) [dict get $savedEnv $name]}
    }
    cd $oldCwd
    file delete -force $dir
}
puts "HLT revision literal argv: $checks assertions (real local disposable Git and child, mocked legacy backend specs)."
