@echo off
setlocal
set SCRIPT_DIR=%~dp0
tclsh "%SCRIPT_DIR%run_hltdiff_tests.tcl"
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (
  echo.
  echo hltdiff tests FAILED with exit code %RC%
) else (
  echo.
  echo hltdiff tests PASSED
)
exit /b %RC%
