@echo off
rem ============================================================
rem  Minimarket IO2 - inicio con doble clic
rem  1) Instala dependencias si falta node_modules
rem  2) Abre http://localhost:3000 en el navegador cuando el
rem     servidor responde
rem  3) Arranca el servidor (cerrar esta ventana lo apaga)
rem ============================================================
chcp 65001 >nul
cd /d "%~dp0"
title Minimarket IO2 - servidor

rem Modo interno: esperar al servidor y abrir el navegador
if /i "%~1"=="abrir" goto abrir

set "PUERTO=3000"
if not "%PORT%"=="" set "PUERTO=%PORT%"
set "URL=http://localhost:%PUERTO%"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [ERROR] No se encontro Node.js. Instalalo desde https://nodejs.org
  echo          ^(version 18 o superior^) y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)

rem Si el servidor ya esta corriendo, solo abrir el navegador
curl -s -o nul "%URL%" >nul 2>nul
if not errorlevel 1 (
  echo  El servidor ya esta en ejecucion. Abriendo %URL% ...
  start "" "%URL%"
  timeout /t 3 >nul
  exit /b 0
)

if not exist "node_modules\" (
  echo  Instalando dependencias ^(solo la primera vez, puede tardar unos minutos^)...
  call npm install
  if errorlevel 1 (
    echo.
    echo  [ERROR] Fallo npm install. Revisa tu conexion a internet.
    pause
    exit /b 1
  )
)

echo.
echo  ==========================================================
echo   Minimarket IO2
echo   Direccion:   %URL%
echo   Usuario:     admin
echo   Contrasena:  admin123   ^(si no la cambiaron^)
echo.
echo   NO cierres esta ventana mientras uses el sistema.
echo   Para apagar el servidor: cierra la ventana o pulsa Ctrl+C.
echo  ==========================================================
echo.

rem Abre el navegador en segundo plano cuando el servidor responda
start "" /b cmd /c ""%~f0" abrir"

call npm start
echo.
echo  El servidor se detuvo.
pause
exit /b 0

:abrir
set "PUERTO=3000"
if not "%PORT%"=="" set "PUERTO=%PORT%"
set /a intentos=0
:esperar
timeout /t 1 >nul
curl -s -o nul "http://localhost:%PUERTO%" >nul 2>nul
if not errorlevel 1 goto listo
set /a intentos+=1
if %intentos% lss 30 goto esperar
:listo
start "" "http://localhost:%PUERTO%"
exit /b 0
