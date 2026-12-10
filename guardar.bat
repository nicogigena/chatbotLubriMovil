@echo off
cd /d "%~dp0"
for /f %%b in ('git branch --show-current') do set RAMA=%%b
if not "%RAMA%"=="main" (echo Estas en %RAMA%, no en main. Cancelado. & goto fin)
git pull origin main || goto fin
set VER=
for /f "tokens=2 delims='" %%v in ('findstr /B /C:"const BOT_VERSION" C*digo.js') do set VER=%%v
echo Version a subir al editor: %VER%
echo (solo guarda el codigo, no deploya)
set /p OK=Subir? s/n: 
if /i not "%OK%"=="s" goto fin
call clasp push -f || goto fin
echo Listo: %VER% guardada en el editor de Apps Script, sin deploy.
timeout /t 5 /nobreak >nul
exit
:fin
pause
