# Eldermere helyi indítása. Csak a saját gépről érhető el (127.0.0.1).
$ErrorActionPreference = 'Stop'
$port = 4870
Set-Location $PSScriptRoot

$foglalt = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($foglalt) {
    $folyamat = (Get-Process -Id $foglalt.OwningProcess -ErrorAction SilentlyContinue).ProcessName
    Write-Host "A $port port foglalt (ezt használja: $folyamat, PID $($foglalt.OwningProcess)). Állítsd le, aztán indítsd újra." -ForegroundColor Red
    exit 1
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host 'Hiányzik a Node.js. Telepítsd innen: https://nodejs.org (22-es vagy újabb).' -ForegroundColor Red
    exit 1
}
if (-not (Test-Path node_modules)) {
    Write-Host 'Első indítás, telepítem a függőségeket...'
    npm ci
    if ($LASTEXITCODE -ne 0) { Write-Host 'A telepítés nem sikerült.' -ForegroundColor Red; exit 1 }
}
Write-Host "Eldermere: http://127.0.0.1:$port" -ForegroundColor Cyan
npm run dev -- --open
