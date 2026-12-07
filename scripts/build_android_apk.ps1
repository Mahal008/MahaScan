# Mahal Scan — Windows Web Build + Android APK Builder
$ErrorActionPreference = "Stop"

Write-Host "1. Building Mahal Scan production web bundle (dist/)..." -ForegroundColor Cyan
npm run build

Write-Host "2. Copying dist/ assets into android/app/src/main/assets/public..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "android\app\src\main\assets\public" | Out-Null
Copy-Item "dist\*" "android\app\src\main\assets\public\" -Recurse -Force

Write-Host "3. Building Android Debug APK..." -ForegroundColor Cyan
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Push-Location android
.\gradlew.bat assembleDebug --no-daemon
Pop-Location

Copy-Item "android\app\build\outputs\apk\debug\app-debug.apk" "Mahal-Scan-debug.apk" -Force
Write-Host "SUCCESS! Debug APK ready at:" -ForegroundColor Green
Write-Host "  - android\app\build\outputs\apk\debug\app-debug.apk"
Write-Host "  - Mahal-Scan-debug.apk"
