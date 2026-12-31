@echo off
setlocal
cd /d "%~dp0"
title Followathon

if not exist package.json (
  echo Les fichiers du projet sont introuvables.
  echo Faites un clic droit sur le ZIP, puis "Extraire tout", et relancez lancer.bat
  echo depuis le dossier extrait.
  goto echec
)

rem --- Node.js 24 ou plus ---
call :verifier_node && goto node_ok

rem Node.js peut etre installe sans que cette fenetre connaisse son dossier.
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call :verifier_node && goto node_ok

echo Node.js 24 ou plus est necessaire, mais il est absent ou trop ancien.
where winget >nul 2>nul
if errorlevel 1 goto node_manuel

echo.
echo Ce script peut installer Node.js 24, version officielle, avec winget.
echo Windows peut vous demander une autorisation.
set "REPONSE="
set /p "REPONSE=Installer Node.js 24 maintenant ? (O/N) : "
if /i not "%REPONSE%"=="O" goto node_manuel

call winget install --id OpenJS.NodeJS.24 --exact --source winget
call :verifier_node && goto node_ok
echo.
echo Node.js 24 n'est toujours pas detecte.
echo Si l'installation a reussi, redemarrez le PC, puis relancez lancer.bat.
echo Sinon, installez-le a la main.

:node_manuel
echo.
echo Installez Node.js 24 ou plus depuis https://nodejs.org
echo puis relancez lancer.bat.
goto echec

:node_ok
rem --- Dependances : npm ecrit .package-lock.json a la fin de l'installation ---
if not exist node_modules\.package-lock.json goto installer
call npm ls --depth=0 >nul 2>nul && goto dependances_ok

:installer
echo Installation des dependances. Cela peut prendre quelques minutes...
call npm ci --include=dev
if errorlevel 1 (
  echo.
  echo L'installation des dependances a echoue.
  echo Verifiez votre connexion Internet, puis relancez lancer.bat.
  goto echec
)

:dependances_ok
rem --- Configuration ---
if exist .env goto verifier_id
call npm run setup
if errorlevel 1 goto echec
echo.
echo Le fichier .env va s'ouvrir. Collez votre Client ID apres TWITCH_CLIENT_ID=
echo puis enregistrez et fermez le Bloc-notes pour continuer.
start "" /wait notepad .env

:verifier_id
findstr /r /c:"^TWITCH_CLIENT_ID *=[^0-9A-Za-z#]*[0-9A-Za-z]" .env >nul && goto construire
echo.
echo ATTENTION : TWITCH_CLIENT_ID est vide dans le fichier .env.
echo Sans Client ID, vous ne pourrez pas connecter votre chaine Twitch.
set "REPONSE="
set /p "REPONSE=Ouvrir .env pour le remplir ? (O/N) : "
if /i not "%REPONSE%"=="O" goto construire
start "" /wait notepad .env
goto verifier_id

:construire
echo.
echo Construction de l'interface...
call npm run build
if errorlevel 1 (
  echo.
  echo La construction a echoue. Supprimez le dossier node_modules,
  echo puis relancez lancer.bat.
  goto echec
)

rem Port affiche : variable PORT, sinon .env, sinon 3000.
if not defined PORT for /f "tokens=2 delims== " %%P in ('findstr /r /c:"^PORT *=" .env') do set "PORT_ENV=%%~P"
if defined PORT set "PORT_ENV=%PORT%"
if not defined PORT_ENV set "PORT_ENV=3000"

echo.
echo Ouvrez http://localhost:%PORT_ENV% dans votre navigateur.
echo La cle de premiere connexion est SETUP_KEY, dans le fichier .env.
echo Fermez cette fenetre pour arreter le serveur.
echo.
call npm start
pause
exit /b

:verifier_node
where npm >nul 2>nul || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>nul
if errorlevel 1 exit /b 1
exit /b 0

:echec
echo.
pause
exit /b 1
