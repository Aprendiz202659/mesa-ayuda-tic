# Mesa de Ayuda TIC - quita el arranque automático, el respaldo programado y la regla del firewall.
# NO borra la base de datos, los adjuntos ni las copias de seguridad.
$ErrorActionPreference = 'Continue'
foreach ($t in 'Mesa de Ayuda TIC', 'Mesa de Ayuda TIC - Respaldo') {
  if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $t -Confirm:$false
    Write-Host "Tarea quitada: $t" -ForegroundColor Green
  }
}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.js' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-NetFirewallRule -DisplayName 'Mesa de Ayuda TIC' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host 'Servidor detenido y regla del firewall quitada.' -ForegroundColor Green
Write-Host 'La base de datos, los adjuntos y las copias de seguridad NO se tocaron.'
