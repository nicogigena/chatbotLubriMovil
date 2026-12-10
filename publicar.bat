@echo off
cd /d "%~dp0"
rem clasp tiene varias cuentas: este bot es de lubrimovilbahia@gmail.com (clasp login --user lubri). Sin --user usaria la cuenta por defecto (la de AdriAngel)
set CU=lubri
rem Los IDs de las implementaciones van en ids.bat (no se sube al repo: con el ID del webhook cualquiera le puede mandar mensajes falsos al bot)
if not exist ids.bat (echo Falta ids.bat con set WH=... y set APP=... al lado de este archivo. & goto fin)
call ids.bat
if "%WH%"=="" (echo ids.bat no tiene WH. & goto fin)
if "%APP%"=="" set APP=%WH%
for /f %%b in ('git branch --show-current') do set RAMA=%%b
if not "%RAMA%"=="main" (echo Estas en %RAMA%, no en main. Cancelado. & goto fin)
git pull origin main || goto fin
set VER=
for /f "tokens=2 delims='" %%v in ('type C*digo.js 2^>nul ^| findstr /B /C:"const BOT_VERSION"') do set VER=%%v
if "%VER%"=="" (echo No encontre BOT_VERSION en Codigo.js. & goto fin)
echo Version a publicar: %VER%
if "%WH%"=="%APP%" (echo Webhook y hub son la misma implementacion: se publica una sola.) else (echo Webhook y hub son implementaciones distintas: se publican las dos.)
set /p OK=Publicar %VER%? (s/n): 
if /i not "%OK%"=="s" goto fin

rem 1) Webhook: el manifiesto del repo (ejecuta como yo, cualquiera anonimo)
call clasp push -f --user %CU% || goto fin
set NV=
for /f "tokens=3" %%n in ('clasp version "WH %VER%" --user %CU%') do set NV=%%n
set NV=%NV:.=%
if "%NV%"=="" (echo No se pudo crear la version del webhook. & goto fin)
call clasp deploy -i %WH% -V %NV% -d "WH %VER%" --user %CU% || goto fin
if "%WH%"=="%APP%" goto listo

rem 2) Hub aparte: el mismo codigo con el manifiesto "Solo yo" (ejecuta como yo, acceso solo yo).
rem    No usar USER_ACCESSING: isOwner_ compara usuario activo con efectivo y ahi son siempre el mismo, entraria cualquiera.
powershell -NoProfile -Command "(Get-Content appsscript.json -Raw).Replace('ANYONE_ANONYMOUS','MYSELF') | Set-Content appsscript.json -Encoding ascii -NoNewline" || goto restaurar
findstr /C:"MYSELF" appsscript.json >nul || (echo No se pudo armar el manifiesto del hub. & goto restaurar)
call clasp push -f --user %CU% || goto restaurar
set NV=
for /f "tokens=3" %%n in ('clasp version "App %VER%" --user %CU%') do set NV=%%n
set NV=%NV:.=%
if "%NV%"=="" (echo No se pudo crear la version del hub. & goto restaurar)
call clasp deploy -i %APP% -V %NV% -d "App %VER%" --user %CU% || goto restaurar

rem 3) Vuelve el manifiesto del repo, tambien en el editor
git checkout -- appsscript.json
call clasp push -f --user %CU% || goto fin
echo Listo: %VER% publicada (webhook y hub).
timeout /t 5 /nobreak >nul
exit

:listo
echo Listo: %VER% publicada.
timeout /t 5 /nobreak >nul
exit

:restaurar
echo Algo fallo: vuelvo appsscript.json a como esta en el repo.
git checkout -- appsscript.json
call clasp push -f --user %CU%
:fin
pause
