@echo off
rem Mesa de Ayuda TIC - copia de seguridad diaria (la ejecuta la tarea programada).
cd /d "%~dp0.."
set "NODE=%~1"
if "%NODE%"=="" set "NODE=node"
if not exist logs mkdir logs
"%NODE%" scripts\respaldo.js >> logs\respaldo.log 2>&1
