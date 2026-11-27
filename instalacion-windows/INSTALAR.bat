@echo off
rem Doble clic aqui. Pide permisos de administrador y ejecuta el instalador.
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-servidor.ps1"
echo.
pause
