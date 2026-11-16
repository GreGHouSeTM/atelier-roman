@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
title Atelier Roman

rem ==========================================================================
rem  Atelier Roman - demarrage sous Windows (double-clic).
rem  1. verifie Node.js 22+ et les dependances (npm install si besoin)
rem  2. prepare la version de production (next build) si elle manque ou si
rem     l'application a change (repere : .next\atelier-build.txt)
rem  3. lance le serveur local sur http://127.0.0.1:3000 et ouvre le navigateur
rem  En cas d'echec de la preparation, demarre en mode developpement.
rem  ATELIER_UNATTENDED=1 (utilise par la mise a jour automatique) :
rem  ni pause, ni ouverture du navigateur.
rem ==========================================================================

set "APP_PORT=3000"
set "APP_URL=http://127.0.0.1:3000"
set "NEXT_BIN=node_modules\next\dist\bin\next"
set "NEXT_TELEMETRY_DISABLED=1"

echo ========================================
echo           ATELIER ROMAN
echo ========================================
echo.

rem ---------- Node.js ----------
where node >nul 2>nul
if errorlevel 1 goto :no_node
set "NODE_MAJOR=0"
for /f "usebackq delims=" %%v in (`node -p "parseInt(process.versions.node, 10)"`) do set "NODE_MAJOR=%%v"
for /f "usebackq delims=" %%v in (`node -v`) do set "NODE_VERSION=%%v"
echo Node.js detecte : %NODE_VERSION%
if %NODE_MAJOR% LSS 22 goto :old_node

rem ---------- Deja ouvert ? ----------
node -e "require('http').get('http://127.0.0.1:3000/', function (r) { r.resume(); process.exit(0); }).on('error', function () { process.exit(1); })"
if not errorlevel 1 goto :already_running

rem ---------- Dependances ----------
where npm >nul 2>nul
if errorlevel 1 goto :no_npm
set "DEPS_STAMP="
for /f "usebackq delims=" %%h in (`node -p "var p = require('./package.json'); require('crypto').createHash('sha1').update(JSON.stringify([p.dependencies, p.devDependencies])).digest('hex')"`) do set "DEPS_STAMP=%%h"
set "DEPS_INSTALLED="
if exist "node_modules\.atelier-deps.txt" set /p DEPS_INSTALLED=<"node_modules\.atelier-deps.txt"
if not exist "node_modules\next\package.json" goto :install_deps
if not exist "node_modules\react\package.json" goto :install_deps
if not "%DEPS_INSTALLED%"=="%DEPS_STAMP%" goto :install_deps
goto :deps_ready

:install_deps
echo.
echo Installation des composants necessaires (npm install)...
echo Cela peut prendre quelques minutes la premiere fois.
call npm.cmd install --no-audit --no-fund
if errorlevel 1 goto :npm_failed
if not exist "node_modules\next\package.json" goto :npm_failed
if not exist "node_modules\react\package.json" goto :npm_failed
>"node_modules\.atelier-deps.txt" echo %DEPS_STAMP%

:deps_ready

rem ---------- Configuration locale ----------
if exist ".env.local" goto :env_ready
if exist ".env.example" copy ".env.example" ".env.local" >nul
echo.
echo Fichier de configuration cree.
echo Ajoutez vos cles d'IA dans Atelier Roman : Reglages, Intelligence artificielle.
:env_ready

rem ---------- Version de production ----------
set "APP_VERSION=0"
for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do set "APP_VERSION=%%v"
set "APP_COMMIT=sans-git"
if not exist ".git" goto :stamp_ready
where git >nul 2>nul
if errorlevel 1 goto :stamp_ready
for /f "usebackq delims=" %%c in (`git rev-parse --short HEAD 2^>nul`) do set "APP_COMMIT=%%c"
:stamp_ready
set "BUILD_STAMP=%APP_VERSION%-%APP_COMMIT%"
set "BUILT_STAMP="
if exist ".next\BUILD_ID" if exist ".next\atelier-build.txt" set /p BUILT_STAMP=<".next\atelier-build.txt"
if "%BUILT_STAMP%"=="%BUILD_STAMP%" goto :start_production

echo.
echo Preparation de la version %APP_VERSION% d'Atelier Roman...
echo (premiere ouverture ou nouvelle version : une a trois minutes)
if exist ".next" rmdir /s /q ".next" 2>nul
node "%NEXT_BIN%" build
if errorlevel 1 goto :build_failed
>".next\atelier-build.txt" echo %BUILD_STAMP%

:start_production
echo.
echo Atelier Roman demarre : %APP_URL%
echo Laissez cette fenetre ouverte pendant que vous ecrivez.
echo Pour quitter : fermez cette fenetre, ou lancez STOP-ATELIER.vbs.
call :open_browser_when_ready
node "%NEXT_BIN%" start --hostname 127.0.0.1 --port %APP_PORT%
echo.
echo Atelier Roman s'est arrete.
call :maybe_pause
exit /b 0

:build_failed
echo.
echo La preparation de la version de production a echoue (detail ci-dessus).
echo Demarrage en mode developpement : plus lent, mais vos romans sont accessibles.
if exist ".next" rmdir /s /q ".next" 2>nul
call :open_browser_when_ready
node "%NEXT_BIN%" dev --hostname 127.0.0.1 --port %APP_PORT%
echo.
echo Atelier Roman s'est arrete.
call :maybe_pause
exit /b 1

:already_running
echo Atelier Roman est deja ouvert : %APP_URL%
if not defined ATELIER_UNATTENDED start "" "%APP_URL%"
exit /b 0

:no_node
echo Node.js est introuvable.
echo Installez Node.js 22 LTS depuis https://nodejs.org/ puis relancez ce fichier.
call :maybe_pause
exit /b 1

:old_node
echo Atelier Roman a besoin de Node.js 22 ou plus recent.
echo Mettez Node.js a jour depuis https://nodejs.org/ puis relancez ce fichier.
call :maybe_pause
exit /b 1

:no_npm
echo npm est introuvable. Reinstallez Node.js 22 LTS depuis https://nodejs.org/
call :maybe_pause
exit /b 1

:npm_failed
echo.
echo L'installation des composants a echoue (detail ci-dessus).
echo Verifiez votre connexion Internet puis relancez START-WINDOWS.bat.
echo Vos romans ne sont pas touches.
call :maybe_pause
exit /b 1

rem ---------- Sous-programmes ----------

:open_browser_when_ready
rem Ouvre le navigateur des que le serveur repond (attente maximale : 15 minutes).
if defined ATELIER_UNATTENDED goto :eof
start "" /b node -e "var h = require('http'), u = 'http://127.0.0.1:3000/', n = 0; function t() { h.get(u, function (r) { r.resume(); require('child_process').spawn('explorer.exe', [u], { detached: true, stdio: 'ignore' }).unref(); }).on('error', function () { n += 1; if (n < 900) setTimeout(t, 1000); }); } setTimeout(t, 1500);"
goto :eof

:maybe_pause
if defined ATELIER_UNATTENDED goto :eof
pause
goto :eof
