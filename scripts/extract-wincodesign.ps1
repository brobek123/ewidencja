$ErrorActionPreference = 'Stop'
$url = 'https://github.com/electron-userland/electron-builder-binaries/releases/download/winCodeSign-2.6.0/winCodeSign-2.6.0.7z'
$tmp = Join-Path $env:TEMP 'winCodeSign-2.6.0.7z'
Write-Host "Pobieranie winCodeSign..."
Invoke-WebRequest -Uri $url -OutFile $tmp
$dest = Join-Path $env:LOCALAPPDATA 'electron-builder\Cache\winCodeSign\winCodeSign-2.6.0'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$sevenZip = Join-Path $PSScriptRoot '..\node_modules\7zip-bin\win\x64\7za.exe'
Write-Host "Rozpakowywanie do $dest"
& $sevenZip x $tmp ("-o" + $dest) -y
Write-Host ("7za exit: " + $LASTEXITCODE)
Get-ChildItem $dest | Select-Object Name
