@echo off
rem Mesa de Ayuda TIC - arranque del servidor (lo ejecuta la tarea programada al encender el equipo).
rem Si el servidor se detiene (por ejemplo, porque MySQL todavia no habia arrancado), se reinicia en 15 segundos.
cd /d "%~dp0.."
set "NODE=%~1"
if "%NODE%"=="" set "NODE=node"
if not exist logs mkdir logs
:loop
for %%F in (logs\servidor.log) do if %%~zF GTR 10485760 move /y logs\servidor.log logs\servidor-anterior.log >nul
echo [%date% %time%] Iniciando Mesa de Ayuda TIC>> logs\servidor.log
"%NODE%" server.js >> logs\servidor.log 2>&1
echo [%date% %time%] El servidor se detuvo. Se reinicia en 15 segundos.>> logs\servidor.log
ping -n 16 127.0.0.1 >nul
goto loop
