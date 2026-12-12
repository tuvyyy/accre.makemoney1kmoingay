# Registers a per-user Windows task that keeps the ChatGPT Plus monitor running:
# at logon and every 15 minutes. start-chatgpt-monitor.ps1 exits if it is already
# running, so repeats are harmless. Remove with:
#   Unregister-ScheduledTask -TaskName 'AccRe ChatGPT Monitor' -Confirm:$false
$ErrorActionPreference = 'Stop'
$starter = Join-Path $PSScriptRoot 'start-chatgpt-monitor.ps1'
if (!(Test-Path -LiteralPath $starter)) { throw 'start-chatgpt-monitor.ps1 is missing.' }
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $starter + '"') `
  -WorkingDirectory ([System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')))
$atLogon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 15)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName 'AccRe ChatGPT Monitor' -Action $action -Trigger @($atLogon, $repeat) `
  -Settings $settings -Description 'Keeps the acc re ChatGPT Plus monitor worker running.' -Force | Out-Null
Write-Output 'Registered task "AccRe ChatGPT Monitor" (logon + every 15 minutes).'
