# Dựng lại messagix.dll đã vá (bỏ fb_icdc_fetch, mautrix/meta#718) cho meta-messenger.js 1.1.3.
# Cần: Go >= 1.26 (go.dev/dl), một trình biên dịch C cho cgo (ví dụ Zig: CC = "zig cc -target x86_64-windows-gnu").
# Thư mục làm việc PHẢI nằm ngoài thư mục extension (Edge sẽ quét mọi tệp, kể cả .pem trong module cache).
param([string]$Work = "$PSScriptRoot\..\..\..\_native-build", [string]$CC = $env:CC)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Work | Out-Null; Set-Location $Work
$pin = 'c3dd3dd48290eb102b626d9823ae296f1b50c0c3'   # mautrix/meta khi yumi-team/meta-messenger.js main được cập nhật lần cuối
if (-not (Test-Path meta-pin)) {
  git init -q meta-pin; git -C meta-pin remote add origin https://github.com/mautrix/meta.git
  git -C meta-pin fetch -q --depth 1 origin $pin; git -C meta-pin checkout -q FETCH_HEAD
  git -C meta-pin apply --ignore-space-change --ignore-whitespace "$PSScriptRoot\meta-icdc-backport.patch"
}
if (-not (Test-Path bridge-go)) {
  New-Item -ItemType Directory bridge-go\bridge | Out-Null
  $raw = 'https://raw.githubusercontent.com/yumi-team/meta-messenger.js/main/bridge-go'
  foreach ($f in 'main.go') { Invoke-WebRequest "$raw/$f" -OutFile "bridge-go\$f" }
  foreach ($f in 'client.go','events.go','media.go','messages.go','store.go') { Invoke-WebRequest "$raw/bridge/$f" -OutFile "bridge-go\bridge\$f" }
  Add-Content bridge-go\bridge\store.go (Get-Content "$PSScriptRoot\store_outgoing.go.txt" -Raw)
  Copy-Item "$PSScriptRoot\go.mod.txt" bridge-go\go.mod; Copy-Item meta-pin\go.sum bridge-go\go.sum
}
Set-Location bridge-go
$env:CGO_ENABLED = '1'; $env:GOFLAGS = '-mod=mod'; $env:GOTOOLCHAIN = 'local'
go mod tidy
go build -buildmode=c-shared -ldflags='-s -w' -o ..\out\messagix.dll .
Write-Host "Xong: $Work\out\messagix.dll. Tắt cầu nối rồi chép đè bridge\node_modules\meta-messenger.js\build\messagix.dll"
