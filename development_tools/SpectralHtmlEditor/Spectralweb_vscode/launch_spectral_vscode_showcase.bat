@echo off
setlocal EnableExtensions DisableDelayedExpansion

set "MODE="
if /I "%~1"=="diff" set "MODE=diff"
if /I "%~1"=="merge" set "MODE=merge"
if /I "%~1"=="html" set "MODE=html"
if /I "%~1"=="ai-human" set "MODE=ai-human"
if defined MODE goto mode_ok
echo Usage: %~nx0 diff ^| merge ^| html ^| ai-human
exit /b 2

:mode_ok
for %%I in ("%~dp0.") do set "EXT=%%~fI"
set "DEMO=%EXT%\spectral_diff_demo_3way"
if "%MODE%"=="ai-human" set "DEMO=%EXT%\spectral_diff_demo_ai_human"
if not exist "%EXT%\package.json" goto missing
if not exist "%DEMO%\.spectral-showcase" goto missing
if "%MODE%"=="ai-human" goto ai_human_files
if not exist "%DEMO%\base\retry.js.html" goto missing
if not exist "%DEMO%\left\retry.js.html" goto missing
if not exist "%DEMO%\right\retry.js.html" goto missing
if not exist "%DEMO%\standalone\left.html" goto missing
if not exist "%DEMO%\standalone\right.html" goto missing
goto code_lookup

:ai_human_files
if not exist "%DEMO%\base\lesson.js.html" goto missing
if not exist "%DEMO%\left\lesson.js.html" goto missing
if not exist "%DEMO%\right\lesson.js.html" goto missing

:code_lookup
set "CODE="
if defined SPECTRAL_VSCODE_PATH (
    if not exist "%SPECTRAL_VSCODE_PATH%" (
        echo SPECTRAL_VSCODE_PATH does not identify a file.
        exit /b 2
    )
    set "CODE=%SPECTRAL_VSCODE_PATH%"
)
if not defined CODE for /f "delims=" %%I in ('where code.cmd 2^>nul') do if not defined CODE set "CODE=%%I"
if not defined CODE for /f "delims=" %%I in ('where code.exe 2^>nul') do if not defined CODE set "CODE=%%I"
if not defined CODE if exist "%LOCALAPPDATA%\Programs\Microsoft VS Code\bin\code.cmd" set "CODE=%LOCALAPPDATA%\Programs\Microsoft VS Code\bin\code.cmd"
if not defined CODE if exist "%ProgramFiles%\Microsoft VS Code\bin\code.cmd" set "CODE=%ProgramFiles%\Microsoft VS Code\bin\code.cmd"
if not defined CODE (
    echo VS Code CLI was not found. Set SPECTRAL_VSCODE_PATH to code.cmd or Code.exe.
    exit /b 2
)

rem Isolated development host: no writes to your usual VS Code profile,
rem no installation/publishing and no modification of the fixture inputs.
set "PROFILE=%TEMP%\SpectralShowcase-%RANDOM%-%RANDOM%"
if exist "%PROFILE%" (
    echo Temporary showcase profile already exists. Please retry.
    exit /b 2
)
mkdir "%PROFILE%" 2>nul
if errorlevel 1 (
    echo Could not create an isolated showcase profile.
    exit /b 2
)
set "SPECTRAL_SHOWCASE_MODE=%MODE%"
echo Opening the bundled %MODE% showcase in an isolated Extension Development Host.
echo If VS Code asks about trust, inspect and trust only this disposable demo folder.
echo Fallback: Ctrl+Shift+P, Spectral Web: Open Rich Diff/Merge Showcase.
call "%CODE%" --new-window --skip-welcome --disable-updates "--user-data-dir=%PROFILE%\data" "--extensions-dir=%PROFILE%\extensions" "--extensionDevelopmentPath=%EXT%" "%DEMO%"
exit /b %errorlevel%

:missing
echo Showcase files are incomplete. Extract the complete Spectralweb_vscode folder first.
exit /b 2
