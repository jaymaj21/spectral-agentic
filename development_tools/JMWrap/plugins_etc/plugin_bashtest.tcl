
userproc generaltest {filename {lnum ""}} {
    global curltest_runCount;
    global curltest_failCount;
    global should_abort_curl_tests;
    set default_executable "bash";
    set default_preamble "";
    set default_args {};

    set folder [regsub -all {/[^/]*$} $filename ""];
    set filebase [regsub -all {\.[^.]*$} $filename ""];
    

    set executable $default_executable;
    set execfile [find_in_folder_or_parents $folder "executable.txt"];
    if {$execfile != ""} {
        set executable [string trim [read_file_contents $execfile]];
    }
    
    set args $default_args;
    set argsfile [find_in_folder_or_parents $folder "args.txt"];
    if {$argsfile != ""} {
        set args [string trim [read_file_contents $argsfile]];
    }
    
    set preamble $default_preamble;
    set preamblefile [find_in_folder_or_parents $folder "preamble.txt"];
    if {$preamblefile != ""} {
        set preamble [string trim [read_file_contents $preamblefile]];
    }
    
    set fptmp [file tempfile tmpfilename];
    puts $fptmp $preamble;
    set testfilecontent [read_file_contents $filename];
    puts $fptmp $testfilecontent;
    close $fptmp;
    
    update;
    set tt [time {
        addToStatus "exec $executable $args $tmpfilename" ;
        catch {exec $executable {*}$args $tmpfilename >    ${filebase}.out} msg;    
    if {$msg != ""} {
        addToStatus $msg;
    }
   }];
  

   update;
   if {$lnum != "" } {
       set linestart "${lnum}.0";
       set lineend [[editor] index "${lnum}.0 lineend"];
   }

   if {![file exists "${filebase}.golden"]} {
     file copy -force "${filebase}.out" "${filebase}.golden";
     addToStatus "$filename CREATING GOLDEN OUTPUT";
     if {$lnum != ""} {
         [editor] tag remove #aafba2 $linestart $lineend;
         [editor] tag remove #fd9f9f $linestart $lineend;
         [editor] tag add #f0f583 $linestart $lineend;
     }
   } else {
    catch {exec diff "${filebase}.golden" "${filebase}.out"  > ${filebase}.diff} msg;
    if {$msg != ""} {
        addToStatus $msg;
    }
    
    set fpdiff [open "${filebase}.diff" r];
    set diffcont [string trim [read $fpdiff]];
    close $fpdiff;
    if {$diffcont != ""} {
        if {$lnum != ""} {
         [editor] tag remove #aafba2 $linestart $lineend;
         [editor] tag remove #f0f583 $linestart $lineend;
         [editor] tag add #fd9f9f $linestart $lineend;
        }
        incr curltest_failCount;
        addToStatus "$filename FAILED : $tt";
    } else {
        if {$lnum != ""} {
         [editor] tag remove #fd9f9f $linestart $lineend;
         [editor] tag remove #f0f583 $linestart $lineend;
         [editor] tag add #aafba2 $linestart $lineend;
        }
        addToStatus "$filename PASS : $tt";
    }
  }
  file delete -force $tmpfilename;
  incr curltest_runCount;
}

userproc run_test_suite {{cmd curltest}} {
    global should_abort_curl_tests;
    global curltest_runCount;
    global curltest_failCount;
    set curltest_runCount 0;
    set curltest_failCount 0;
    set fulltext [[editor] get 1.0 end];
    set lines [split $fulltext "\n"];
    set cnt 0;
    foreach line $lines {
        if {$should_abort_curl_tests} {
            set should_abort_curl_tests 0;
            break;
        }
        incr cnt;
        set line [string trim $line];
        if {$line == "" || [string range $line 0 0] == "#"} {
            continue;
        }
        set filename $line;
        set filebase [regsub -all {\.[^.]*$} $line ""];
        catch {
          $cmd $filename  $cnt
       } msg;
       addToStatus $msg;
   }
   tk_messageBox -message "Finished : Ran $curltest_runCount tests, $curltest_failCount failed";
}

