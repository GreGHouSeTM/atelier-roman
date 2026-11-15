@echo off
setlocal
cd /d "%~dp0"
title Atelier Roman

echo ========================================
echo           ATELIER ROMAN
echo ========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js est introuvable.
  echo Installe Node.js 22 LTS depuis https://nodejs.org/ puis relance ce fichier.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -p "process.versions.node.split('.')[0]"') do set NODE_MAJOR=%%v
for /f "delims=" %%v in ('node -v') do set NODE_VERSION=%%v
echo Node.js detecte : %NODE_VERSION%
if %NODE_MAJOR% LSS 22 (
  echo Atelier Roman necessite Node.js 22 ou plus recent.
  echo Mets Node.js a jour depuis https://nodejs.org/ puis relance ce fichier.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm est introuvable. Reinstalle Node.js 22 LTS depuis https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\\next\\package.json" (
  echo.
  echo Dependances absentes ou incompletes. Reparation avec npm...
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo ECHEC DE npm install. Le detail est affiche ci-dessus.
    echo Verifie ta connexion Internet puis relance START-WINDOWS.bat.
    pause
    exit /b 1
  )
)

if not exist "node_modules\\next\\package.json" (
  echo.
  echo ERREUR : Next.js est toujours absent de node_modules\\next.
  echo L'installation des dependances n'a pas produit un dossier Next.js valide.
  echo Ne supprime pas le dossier du projet ni tes donnees.
  pause
  exit /b 1
)

if not exist "node_modules\\react\\package.json" (
  echo.
  echo Dependances React incompletes. Nouvelle tentative d'installation...
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 (
    echo Echec de la reparation des dependances React.
    pause
    exit /b 1
  )
)

if not exist .env.local (
  copy .env.example .env.local >nul
  echo.
  echo Fichier .env.local cree depuis .env.example.
  echo Ajoute GEMINI_API_KEY et/ou GROQ_API_KEY dans ce fichier pour activer l'IA.
)

echo.
echo Lancement d'Atelier Roman...
echo Laisse cette fenetre ouverte pendant l'utilisation.
echo Adresse : http://127.0.0.1:3000
start "" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 5; Start-Process 'http://127.0.0.1:3000'"
call npm run dev -- --hostname 127.0.0.1
pause
