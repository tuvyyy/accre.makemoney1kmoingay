$ErrorActionPreference = 'Stop'
$monitorWorkspace = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$monitorScript = Join-Path $monitorWorkspace 'scripts\chatgpt-monitor-worker.ts'
$monitorEnv = Join-Path $monitorWorkspace '.env.local'
if (!(Test-Path -LiteralPath $monitorScript) -or !(Test-Path -LiteralPath $monitorEnv)) {
  throw 'Worker or .env.local is missing.'
}
$monitorExisting = Get-CimInstance Win32_Process -Filter "name='node.exe'" | Where-Object {
  $_.CommandLine -and $_.CommandLine.Contains($monitorScript)
}
if ($monitorExisting) {
  Write-Output 'ChatGPT monitor is already running.'
  exit 0
}
$monitorLogs = Join-Path $monitorWorkspace '.secrets'
New-Item -ItemType Directory -Path $monitorLogs -Force | Out-Null
$monitorNode = (Get-Command node).Source
$monitorProcess = Start-Process -FilePath $monitorNode -ArgumentList @(
  '--conditions=react-server', '--import=tsx', ('--env-file="' + $monitorEnv + '"'), ('"' + $monitorScript + '"')
) -WorkingDirectory $monitorWorkspace -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $monitorLogs 'chatgpt-monitor.out.log') `
  -RedirectStandardError (Join-Path $monitorLogs 'chatgpt-monitor.err.log')
Write-Output ('Started ChatGPT monitor (PID ' + $monitorProcess.Id + '). Keep this computer on and connected.')
