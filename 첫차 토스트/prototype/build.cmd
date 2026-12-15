@echo off
setlocal
cd /d "%~dp0"
set "OUT=%TEMP%\ToastBuild-%RANDOM%-%RANDOM%"
mkdir "%OUT%\prototype" || exit /b 1
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /out:"%OUT%\Toast.exe" Launcher.cs || exit /b 1
for %%F in (index.html *.css content-extra.json) do copy /y "%%F" "%OUT%\prototype\" >nul
for %%D in (assets src) do xcopy "%%D" "%OUT%\prototype\%%D\" /s /q /y >nul
xcopy "..\data\*.json" "%OUT%\data\" /q /y >nul
copy /y "CREDITS.md" "%OUT%\" >nul
powershell.exe -NoProfile -Command "Compress-Archive -Path (Join-Path $env:OUT '*') -DestinationPath (Join-Path $env:TEMP 'ToastMake-review.zip') -Force" || exit /b 1
echo %OUT%
echo %TEMP%\ToastMake-review.zip
