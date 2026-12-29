
set spectral_installdir [tk_chooseDirectory -initialdir c:/ -title "Choose Installation Folder"]
if {$spectral_installdir ==""} exit;

update;

set path [registry get {HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\Session Manager\Environment} Path];
set newpath "";
set spectral_installdir_win32 $spectral_installdir;
regsub -all {/} $spectral_installdir_win32 {\\} spectral_installdir_win32;
if {[string first $spectral_installdir_win32 $path 0] == -1} {
   append newpath $spectral_installdir_win32 ";";
   append newpath $path;
   registry set {HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\Session Manager\Environment} Path $newpath;
}
catch { 
set fullpath $spectral_installdir_win32;
append fullpath "\\spectral.exe" " " "\"%1\"";
registry set {HKEY_CLASSES_ROOT\*\shell\Open with Spectral\command} "" $fullpath;
}




