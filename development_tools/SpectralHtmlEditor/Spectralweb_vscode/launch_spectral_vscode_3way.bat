@echo off
setlocal
call "%~dp0launch_spectral_vscode_showcase.bat" merge
exit /b %errorlevel%
