# Mesa de Ayuda TIC - instalación en el computador que hará de servidor (Windows 10/11 + XAMPP).
# Ejecutar con INSTALAR.bat (doble clic). Se puede ejecutar varias veces sin problema: actualiza lo que ya exista.
#
# Qué hace:
#   1. Revisa Node.js, el archivo .env y la conexión a MySQL.
#   2. Crea la tarea "Mesa de Ayuda TIC" que arranca el servidor al encender el equipo (sin iniciar sesión).
#   3. Abre el puerto en el Firewall de Windows para la red de la empresa.
#   4. Crea la tarea "Mesa de Ayuda TIC - Respaldo" (copia de seguridad diaria) y hace una primera copia.
#   5. Evita que el equipo se suspenda estando conectado a la corriente.
#   6. Muestra la dirección que deben abrir los usuarios y crea un acceso directo para repartir.

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$TaskName = 'Mesa de Ayuda TIC'
$BackupTaskName = 'Mesa de Ayuda TIC - Respaldo'
$FwName = 'Mesa de Ayuda TIC'

function Paso($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host "   OK   $t" -ForegroundColor Green }
function Aviso($t) { Write-Host "   OJO  $t" -ForegroundColor Yellow }
function Falla($t) {
  Write-Host ''
  Write-Host "   ERROR: $t" -ForegroundColor Red
  Write-Host '   La instalación se detuvo. Corrige lo indicado y vuelve a ejecutar INSTALAR.bat.' -ForegroundColor Red
  exit 1
}
# Ejecuta un programa externo sin que sus mensajes de error detengan el script (PowerShell 5.1); el
# resultado se revisa después con $LASTEXITCODE.
function Invoke-Native([scriptblock]$Block) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Block } finally { $ErrorActionPreference = $old }
}
function Get-EnvValue($name, $default) {
  $line = Get-Content (Join-Path $Root '.env') -Encoding UTF8 | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -First 1
  if ($line) { return ($line -split '=', 2)[1].Trim() }
  return $default
}
function Set-EnvValue($name, $value) {
  $file = Join-Path $Root '.env'
  $lines = @(Get-Content $file -Encoding UTF8)
  $found = $false
  $lines = @($lines | ForEach-Object { if ($_ -match "^\s*$name\s*=") { $found = $true; "$name=$value" } else { $_ } })
  if (-not $found) { $lines += "$name=$value" }
  # .env en UTF-8 sin BOM (dotenv no lo necesita y así no queda un carácter extra al inicio)
  [System.IO.File]::WriteAllLines($file, [string[]]$lines, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host '==================================================' -ForegroundColor Cyan
Write-Host '   Mesa de Ayuda TIC - instalación del servidor' -ForegroundColor Cyan
Write-Host '==================================================' -ForegroundColor Cyan
Write-Host "Carpeta: $Root"

# ---------------------------------------------------------------- 1. Requisitos
Paso '1. Revisando requisitos'
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) { Falla 'No se encontró Node.js. Instálalo desde https://nodejs.org (versión LTS) y vuelve a ejecutar.' }
Ok "Node.js $(Invoke-Native { node --version })"
if (-not (Test-Path (Join-Path $Root '.env'))) { Falla 'No existe el archivo .env en la carpeta del proyecto.' }
if (-not (Test-Path (Join-Path $Root 'node_modules\express'))) {
  Aviso 'Faltan las dependencias; se instalan con npm install...'
  Invoke-Native { npm install --omit=dev }
  if ($LASTEXITCODE -ne 0) { Falla 'npm install falló. Revisa la conexión a internet.' }
}
Ok 'Archivos del proyecto'

$port = [int](Get-EnvValue 'PORT' '3000')
$dbPort = [int](Get-EnvValue 'DB_PORT' '3306')

# MySQL de XAMPP como servicio de Windows (para que arranque solo al encender el equipo)
$mysqlSvc = Get-Service -Name 'mysql', 'MySQL*', 'MariaDB*' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($mysqlSvc) {
  if ($mysqlSvc.StartType -ne 'Automatic') { Set-Service -Name $mysqlSvc.Name -StartupType Automatic }
  if ($mysqlSvc.Status -ne 'Running') { Start-Service -Name $mysqlSvc.Name; Start-Sleep -Seconds 3 }
  Ok "MySQL es un servicio de Windows ($($mysqlSvc.Name)) y arranca solo"
} elseif (Test-Path 'C:\xampp\mysql\bin\mysqld.exe') {
  Aviso 'MySQL de XAMPP no está instalado como servicio: si se reinicia el equipo, no arrancaría solo.'
  $resp = Read-Host '   ¿Lo instalo como servicio ahora? Se detendrá el MySQL abierto en el panel de XAMPP (S/N)'
  if ($resp -match '^[sS]') {
    # Apaga el MySQL abierto desde el panel (de forma ordenada; si no responde, lo cierra).
    # Con 'Continue' los mensajes de error de estos programas no detienen el script (PowerShell 5.1).
    $ErrorActionPreference = 'Continue'
    & 'C:\xampp\mysql\bin\mysqladmin.exe' -u root shutdown 2>&1 | Out-Null
    for ($i = 0; $i -lt 15 -and (Get-Process mysqld -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 1 }
    Get-Process mysqld -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    # Lo mismo que hace la casilla "Svc" del panel de XAMPP.
    & 'C:\xampp\mysql\bin\mysqld.exe' --install mysql '--defaults-file=C:\xampp\mysql\bin\my.ini' 2>&1 | Out-Null
    $ErrorActionPreference = 'Stop'
    $mysqlSvc = Get-Service -Name 'mysql' -ErrorAction SilentlyContinue
    if (-not $mysqlSvc) { Falla 'No se pudo crear el servicio. Hazlo en el panel de XAMPP (abierto como administrador): marca la casilla "Svc" de MySQL.' }
    Set-Service -Name 'mysql' -StartupType Automatic
    Start-Service -Name 'mysql'
    Start-Sleep -Seconds 4
    Ok 'MySQL instalado como servicio de Windows (arranca solo)'
  } else {
    Aviso 'Recuerda abrir XAMPP y darle Start a MySQL cada vez que se reinicie el equipo.'
  }
} else {
  Aviso 'No encontré MySQL como servicio. Asegúrate de que arranque solo al encender el equipo.'
}

$tcp = New-Object Net.Sockets.TcpClient
try { $tcp.Connect('127.0.0.1', $dbPort); $tcp.Close() } catch { Falla "MySQL no responde en el puerto $dbPort. Enciéndelo (panel de XAMPP > Start en MySQL) y vuelve a ejecutar." }

Invoke-Native { node scripts\verificar.js }
if ($LASTEXITCODE -eq 1) { Falla 'Revisa el mensaje de arriba (conexión a MySQL o base de datos).' }
if ($LASTEXITCODE -eq 2) { Falla 'Crea el administrador y vuelve a ejecutar.' }

# Datos de contacto que verán los usuarios
if (-not (Get-EnvValue 'SUPPORT_PHONE' '') -and -not (Get-EnvValue 'SUPPORT_EMAIL' '')) {
  Write-Host ''
  Write-Host '   Los usuarios verán abajo: "¿Es urgente? Llama a soporte TIC: ..." (Enter para dejarlo vacío)'
  $tel = Read-Host '   Teléfono o extensión de soporte TIC'
  $mail = Read-Host '   Correo de soporte TIC'
  if ($tel) { Set-EnvValue 'SUPPORT_PHONE' $tel }
  if ($mail) { Set-EnvValue 'SUPPORT_EMAIL' $mail }
}

# ---------------------------------------------------------------- 2. Servidor automático
Paso '2. Configurando el arranque automático del servidor'
if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.js' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
}
$busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($busy) {
  Aviso "El puerto $port ya está en uso (seguramente una ventana con 'npm start')."
  Read-Host '   Ciérrala (Ctrl + C en esa ventana) y presiona Enter para continuar'
  if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    Falla "El puerto $port sigue ocupado. Cierra el programa que lo usa o cambia PORT en el .env."
  }
}
$nodeExe = $nodeCmd.Source
# Se pasa la ruta completa de node.exe: la cuenta SYSTEM no siempre tiene el mismo PATH que tu usuario.
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"`"$Root\instalacion-windows\iniciar-servidor.bat`" `"$nodeExe`"`"" -WorkingDirectory $Root
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
  -Description 'Servidor de la Mesa de Ayuda TIC. Se reinicia solo si se detiene.' -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
$up = $false
for ($i = 0; $i -lt 30 -and -not $up; $i++) {
  Start-Sleep -Seconds 1
  try { $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/health" -UseBasicParsing -TimeoutSec 2; $up = ($r.StatusCode -eq 200) } catch { }
}
if (-not $up) { Falla "El servidor no respondió. Revisa el archivo $Root\logs\servidor.log" }
Ok 'El servidor está funcionando y arrancará solo cada vez que se encienda el equipo'

# ---------------------------------------------------------------- 3. Firewall
Paso '3. Abriendo el puerto en el Firewall de Windows'
Get-NetFirewallRule -DisplayName $FwName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $FwName -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow -Profile Domain, Private `
  -Description 'Permite que los equipos de la red entren a la Mesa de Ayuda TIC.' | Out-Null
Ok "Puerto $port abierto para la red de la empresa (no para redes públicas)"
$public = Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' }
foreach ($p in $public) {
  Aviso "La red '$($p.Name)' está marcada como PÚBLICA: desde ahí los demás equipos no podrán entrar."
  $resp = Read-Host '   ¿La cambio a red Privada? (S/N)'
  if ($resp -match '^[sS]') { Set-NetConnectionProfile -InterfaceIndex $p.InterfaceIndex -NetworkCategory Private; Ok 'Red cambiada a Privada' }
}

# ---------------------------------------------------------------- 4. Respaldos
Paso '4. Programando la copia de seguridad diaria'
$hora = Read-Host '   ¿A qué hora se hace la copia diaria? (formato 24 h, Enter = 13:00)'
if ($hora -notmatch '^\d{1,2}:\d{2}$') { $hora = '13:00' }
$bAction = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"`"$Root\instalacion-windows\respaldo.bat`" `"$nodeExe`"`"" -WorkingDirectory $Root
$bTrigger = New-ScheduledTaskTrigger -Daily -At $hora
$bSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName $BackupTaskName -Action $bAction -Trigger $bTrigger -Principal $principal -Settings $bSettings `
  -Description 'Copia diaria de la base de datos y los adjuntos de la Mesa de Ayuda TIC.' -Force | Out-Null
Invoke-Native { node scripts\respaldo.js }
if ($LASTEXITCODE -ne 0) { Aviso 'La primera copia falló (mira el mensaje de arriba). La tarea queda programada igual.' }
$backupDir = Get-EnvValue 'BACKUP_DIR' 'C:\Respaldos\MesaAyudaTIC'
Ok "Copia diaria a las $hora en $backupDir (se guardan los últimos 30 días)"
Aviso 'Copia esa carpeta también a otro lugar (USB, disco de red o la nube) cada semana: si se daña este disco, se pierde todo.'

# ---------------------------------------------------------------- 5. Energía
Paso '5. Evitando que el equipo se suspenda'
Invoke-Native { powercfg /change standby-timeout-ac 0 } | Out-Null
Invoke-Native { powercfg /change hibernate-timeout-ac 0 } | Out-Null
Ok 'Con el cargador conectado, el equipo ya no se suspende (la pantalla sí puede apagarse)'

# ---------------------------------------------------------------- 6. Dirección
Paso '6. Dirección para los usuarios'
# La tarjeta de red que tiene puerta de enlace es la que usa la red de la empresa.
$cfg = Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1
$ip = $null
if ($cfg) { $ip = $cfg.IPv4Address | Select-Object -First 1 }
if (-not $ip) {
  $ip = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
}
if (-not $ip) { Falla 'No encontré la dirección IP de este equipo en la red.' }
$url = "http://$($ip.IPAddress):$port"
$shortcut = Join-Path $PSScriptRoot 'Mesa de Ayuda TIC.url'
"[InternetShortcut]`r`nURL=$url/" | Set-Content -Path $shortcut -Encoding ASCII
if ($ip.PrefixOrigin -eq 'Dhcp') {
  Aviso "La IP $($ip.IPAddress) la asigna el router (DHCP) y PUEDE CAMBIAR. Pide que la dejen fija (reserva DHCP) para este equipo."
}

Write-Host ''
Write-Host '==================================================' -ForegroundColor Green
Write-Host '   ¡Listo! La Mesa de Ayuda TIC está funcionando.' -ForegroundColor Green
Write-Host '==================================================' -ForegroundColor Green
Write-Host ''
Write-Host "   Los usuarios deben abrir:   $url" -ForegroundColor White
Write-Host ''
Write-Host "   Acceso directo para repartir: $shortcut"
Write-Host "   Registro del servidor:        $Root\logs\servidor.log"
Write-Host "   Registro de respaldos:        $Root\logs\respaldo.log"
Write-Host ''
Write-Host '   Ya no necesitas abrir "npm start": el servidor arranca solo con el equipo.'
Write-Host '   Para reiniciarlo después de actualizar archivos, vuelve a ejecutar INSTALAR.bat.'
