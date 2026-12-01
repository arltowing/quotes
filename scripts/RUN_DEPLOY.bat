@echo off
cd /d "%~dp0"
echo ================================================================
echo  TCS Quote - deploy the API
echo ================================================================
echo.
set /p ORIGIN=Web address of the quote app [press Enter for https://quotes.tcstowing.co.za]: 
if "%ORIGIN%"=="" set ORIGIN=https://quotes.tcstowing.co.za
echo.
echo Google Client ID [press Enter to use 198199325577-hfl1sqsphebqtakesm40b7a82i0sv32t.apps.googleusercontent.com]
set /p CID=Google Client ID: 
if "%CID%"=="" set CID=198199325577-hfl1sqsphebqtakesm40b7a82i0sv32t.apps.googleusercontent.com
echo.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -NoExit -File "%~dp0Deploy_Neon_Quote_API.ps1" -AppOrigin "%ORIGIN%" -GoogleClientId "%CID%"
