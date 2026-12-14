@echo off
REM Doble clic para publicar IN-PBI-Web en Firebase (reglas, Cloud Functions y la web).
REM Correr desde la carpeta del repo actualizada con GitHub Desktop (Fetch / Pull origin).
cd /d "%~dp0"
echo.
set /p VER=<web\VERSION
echo === Publicando IN-PBI-Web version %VER% ===
echo.
echo [1/5] Dependencias de las Cloud Functions
call npm --prefix functions install || goto error
echo [2/5] Dependencias de la web
call npm --prefix web install || goto error
echo [3/5] Armando la web
call npm --prefix web run build || goto error
echo [4/5] Publicando reglas, funciones y web
call firebase deploy --only firestore:rules,functions,hosting || goto error
echo [5/5] Reglas en las bases de cada cliente
if exist scripts\service-account.json (
  call npm --prefix scripts install || goto error
  node scripts\publicar-reglas.js || goto error
) else (
  echo     Omitido: falta scripts\service-account.json
)
echo.
echo Listo: version %VER% publicada en https://in-pbi-web.web.app
echo En el portal: menu del usuario ^> Actualizar version.
pause
exit /b 0
:error
echo.
echo ERROR: la publicacion se corto. Revisa el mensaje de arriba.
pause
exit /b 1
