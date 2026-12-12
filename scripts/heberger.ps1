# Met VetPulse en ligne depuis ce PC : application + serveur a la meme adresse https.
#   powershell -ExecutionPolicy Bypass -File scripts\heberger.ps1            (ajouter -SansBuild pour aller plus vite)
# Le PC doit rester allume. Ctrl+C coupe l'acces. L'adresse change a chaque lancement.
param([switch]$SansBuild)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $root 'backend\.env'

if (-not (Test-Path $envFile)) { New-Item -ItemType File $envFile | Out-Null }
if (-not (Select-String -Path $envFile -Pattern '^VP_JWT_SECRET=.{32,}' -Quiet)) {
  $b = New-Object byte[] 48
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($b)
  Add-Content -Path $envFile -Encoding ASCII -Value ("`r`nVP_JWT_SECRET=" + [Convert]::ToBase64String($b).Replace('+', '-').Replace('/', '_'))
}

Push-Location $root
try {
  if (-not $SansBuild -or -not (Test-Path 'backend\web\index.html')) {
    Write-Host 'Preparation de l''application web (1 a 3 minutes)...'
    & cmd /c "npx expo export -p web --output-dir backend\web"
    if ($LASTEXITCODE -ne 0) { throw 'La preparation de l''application a echoue.' }
  }
  Write-Host 'Demarrage du serveur...'
  Push-Location backend
  & cmd /c "docker compose up -d --build 2>&1"
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) { throw 'Docker ne repond pas : ouvrez Docker Desktop puis recommencez.' }
  $cf = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
  if (-not $cf) { throw 'cloudflared est introuvable : installez-le depuis le site de Cloudflare.' }
  Write-Host ''
  Write-Host 'Votre adresse est celle qui finit par .trycloudflare.com ci-dessous.' -ForegroundColor Green
  Write-Host 'Attendez 30 secondes avant de l''ouvrir, sinon la box peut la croire inconnue pendant un moment.' -ForegroundColor Yellow
  Write-Host '  1. Ouvrez-la sur le telephone : c''est l''application.'
  Write-Host '  2. Mettez la meme adresse dans la station : http://<ip de la station>/config'
  Write-Host ''
  & $cf tunnel --no-autoupdate --url http://127.0.0.1:8010
} finally { Pop-Location }
