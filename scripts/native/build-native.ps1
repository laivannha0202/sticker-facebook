# Dựng messagix.dll cho meta-messenger.js với messagix MỚI (socket chính DGW, lỗi đồng bộ Lightspeed được báo lên).
# Cần: Go >= 1.26 (go.dev/dl), một trình biên dịch C cho cgo (ví dụ Zig: CC = '"C:\path\zig.exe" cc -target x86_64-windows-gnu').
# Thư mục làm việc PHẢI nằm ngoài thư mục extension (Edge sẽ quét mọi tệp, kể cả .pem trong module cache).
# Nguồn cố định:
#   mautrix/meta 98a15d2517e5f9248933e21771978eef0e5d0aa4 (đã gồm sửa ICDC #718, không cần vá thêm)
#   yumi-team/meta-messenger.js bridge-go df5ec17a7c0d68b73357b7cb1a71dfe16d8a42ad + scripts/native/wrapper-dgw.patch
param([string]$Work = "$PSScriptRoot\..\..\..\_native-build-095", [string]$CC = $env:CC)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Work | Out-Null; Set-Location $Work
$metaPin = '98a15d2517e5f9248933e21771978eef0e5d0aa4'
$wrapperPin = 'df5ec17a7c0d68b73357b7cb1a71dfe16d8a42ad'
if (-not (Test-Path meta-pin)) {
  git init -q meta-pin; git -C meta-pin remote add origin https://github.com/mautrix/meta.git
  git -C meta-pin fetch -q --depth 1 origin $metaPin; git -C meta-pin checkout -q FETCH_HEAD
  if ((git -C meta-pin rev-parse HEAD) -ne $metaPin) { throw 'meta-pin không đúng commit đã khóa' }
}
if (-not (Test-Path bridge-go)) {
  New-Item -ItemType Directory bridge-go\bridge | Out-Null
  $raw = "https://raw.githubusercontent.com/yumi-team/meta-messenger.js/$wrapperPin/bridge-go"
  foreach ($f in 'main.go') { Invoke-WebRequest "$raw/$f" -OutFile "bridge-go\$f" }
  foreach ($f in 'client.go','events.go','media.go','messages.go','store.go') { Invoke-WebRequest "$raw/bridge/$f" -OutFile "bridge-go\bridge\$f" }
  git -C bridge-go apply --ignore-space-change --ignore-whitespace "$PSScriptRoot\wrapper-dgw.patch"
  Add-Content bridge-go\bridge\store.go (Get-Content "$PSScriptRoot\store_outgoing.go.txt" -Raw)
  Copy-Item "$PSScriptRoot\go.mod.txt" bridge-go\go.mod; Copy-Item meta-pin\go.sum bridge-go\go.sum
}
Set-Location bridge-go
$env:CGO_ENABLED = '1'; $env:GOFLAGS = '-mod=mod'; $env:GOTOOLCHAIN = 'local'
go mod tidy
go build -buildmode=c-shared -ldflags="-s -w -X main.metaCommit=$metaPin -X main.wrapperRev=$($wrapperPin.Substring(0,8))+0.9.5" -o ..\out\messagix.dll .
Write-Host "Xong: $Work\out\messagix.dll. Tắt cầu nối rồi chép vào bridge\native\messagix-patched.dll, cập nhật bridge\native-lock.json (sha256) và chạy node scripts\native\ensure-native.mjs"
