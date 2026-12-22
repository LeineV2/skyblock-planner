# Installs one build, serves a newer one locally, and checks that closing the app updates it.
# Only for CI: it installs the app for the current user.
param([Parameter(Mandatory)][string]$OldInstaller, [Parameter(Mandatory)][string]$NewDist, [Parameter(Mandatory)][string]$NewVersion)
$ErrorActionPreference = 'Stop'

function Wait-Until([string]$What, [int]$Seconds, [scriptblock]$Check) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while (-not (& $Check)) {
    if ((Get-Date) -gt $deadline) { throw "Timed out waiting for: $What" }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "OK: $What"
}

Start-Process $OldInstaller -ArgumentList '/S' -Wait
$dir = "$env:LOCALAPPDATA\Programs\skyblock-planner"
$exe = "$dir\SkyBlock Planner.exe"
Wait-Until 'old version installed' 60 { Test-Path $exe }
Write-Host "Installed $((Get-Item $exe).VersionInfo.ProductVersion)"

# Point the updater at the local server before the first start. Otherwise the app installs the
# published release when a test closes it, and the remaining tests check that release instead.
$config = "$dir\resources\app-update.yml"
$cacheName = (Select-String -Path $config -Pattern '^updaterCacheDirName: (.+)$').Matches[0].Groups[1].Value
Set-Content $config "provider: generic`nurl: http://127.0.0.1:8123`nupdaterCacheDirName: $cacheName"

$env:PLANNER_EXE = $exe
npx playwright test --trace off
if ($LASTEXITCODE) { throw 'Tests failed against the installed app' }

$server = Start-Process python -ArgumentList '-m', 'http.server', '8123', '--bind', '127.0.0.1', '--directory', $NewDist -PassThru -RedirectStandardError server.log
try {
  Wait-Until 'update server running' 60 { Test-Connection 127.0.0.1 -TcpPort 8123 -Quiet }
  Start-Process $exe -RedirectStandardOutput app.log -RedirectStandardError app-errors.log
  $pending = "$env:LOCALAPPDATA\$cacheName\pending"
  Wait-Until 'update downloaded' 180 { Test-Path "$pending\update-info.json" }
  Start-Sleep -Seconds 3
  # Close the window the way a user does, so the update installs on quit.
  Get-Process 'SkyBlock Planner' | Where-Object MainWindowHandle -ne 0 | ForEach-Object { [void]$_.CloseMainWindow() }
  Wait-Until "updated to $NewVersion" 180 {
    (Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -like "$NewVersion*"
  }
} catch {
  Get-ChildItem $NewDist, "$env:LOCALAPPDATA\$cacheName" -Recurse -Depth 1 | Select-Object FullName, Length | Format-Table -AutoSize | Out-String -Width 200 | Write-Host
  Get-Process 'SkyBlock Planner' -ErrorAction SilentlyContinue | Format-Table Id, MainWindowTitle | Out-String | Write-Host
  foreach ($log in 'server.log', 'app.log', 'app-errors.log') { Write-Host "--- $log"; Get-Content $log | Write-Host }
  throw
} finally {
  Stop-Process $server
}
