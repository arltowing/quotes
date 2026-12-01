@echo off
cd /d "%~dp0"
set /p ORIGIN=Web address of the quote app (for example https://quotes.tcstowing.co.za): 
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -NoExit -File "%~dp0Deploy_Neon_Quote_API.ps1" -AppOrigin "%ORIGIN%"
