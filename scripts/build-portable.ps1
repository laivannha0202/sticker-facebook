$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
    if (Test-Path -LiteralPath (Join-Path $root 'dist/StickerNhaLam/bridge/private')) { throw 'Build output has runtime data. Preserve it and use a new build directory before rebuilding.' }
    $python = Join-Path $root 'bridge/.venv/Scripts/python.exe'
    & $python -c "import PyInstaller" 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'PyInstaller is missing from bridge/.venv. Run: bridge\.venv\Scripts\python.exe -m pip install pyinstaller' }
    $worker = Join-Path $root 'bridge/u2net-worker.py'
    & $python -m PyInstaller --noconfirm --onedir --name StickerNhaLam --distpath dist --workpath build/portable --specpath build --add-data "$worker;." --collect-all onnxruntime --collect-all cv2 --hidden-import numpy --hidden-import PIL.Image --hidden-import PIL.ImageOps scripts/portable-launcher.py
    if ($LASTEXITCODE -ne 0) { throw 'PyInstaller failed.' }
    $target = Join-Path $root 'dist/StickerNhaLam'
    foreach ($folder in @('extension','bridge','runtime','bridge/models','source')) { New-Item -ItemType Directory -Force -Path (Join-Path $target $folder) | Out-Null }
    # Danh sách tệp extension lấy từ manifest + các trang HTML để không bỏ sót tệp mới (Studio, picker...).
    node scripts/build-extension.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Cannot assemble extension files.' }
    Copy-Item -Path (Join-Path $root 'dist/extension/*') -Destination (Join-Path $target 'extension') -Recurse -Force
    # Deliberately no bridge-config.js or private/ data: generated on first run.
    # Mọi module .mjs của cầu nối (trừ test/check) để không sót tệp mới như diagnostics.mjs, native-send.mjs.
    node scripts/native/ensure-native.mjs
    if ($LASTEXITCODE -ne 0) { throw 'messagix.dll khong phai ban da va; khong dong goi Portable voi DLL sai.' }
    $bridgeFiles = @(Get-ChildItem -LiteralPath (Join-Path $root 'bridge') -Filter '*.mjs' | Where-Object { $_.Name -notmatch '\.test\.mjs$|^check-' } | ForEach-Object Name) + @('native-lock.json','package.json','package-lock.json')
    foreach ($name in $bridgeFiles) { Copy-Item -LiteralPath (Join-Path $root "bridge/$name") -Destination (Join-Path $target 'bridge') }
    Copy-Item -LiteralPath (Join-Path $root 'bridge/node_modules') -Destination (Join-Path $target 'bridge') -Recurse -Force
    Copy-Item -LiteralPath (Join-Path $root 'bridge/models/u2netp.onnx') -Destination (Join-Path $target 'bridge/models')
    Copy-Item -LiteralPath (Get-Command node.exe).Source -Destination (Join-Path $target 'runtime/node.exe')
    foreach ($name in @('LICENSE','THIRD_PARTY_NOTICES.md')) { Copy-Item -LiteralPath (Join-Path $root $name) -Destination $target }
    Copy-Item -LiteralPath (Join-Path $root 'scripts/PORTABLE-README.txt') -Destination (Join-Path $target 'HUONG-DAN.txt')
    foreach ($name in @('Start-Background.vbs','Enable-Autostart.vbs','Disable-Autostart.vbs')) { Copy-Item -LiteralPath (Join-Path $root "scripts/$name") -Destination $target }
    # Include source without personal runtime files, including current uncommitted edits.
    $sourceFiles = git ls-files --cached --others --exclude-standard
    if ($LASTEXITCODE -ne 0) { throw 'git ls-files failed; the source snapshot needs a git checkout.' }
    foreach ($name in $sourceFiles) {
        $destination = Join-Path (Join-Path $target 'source') $name
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination) | Out-Null
        Copy-Item -LiteralPath (Join-Path $root $name) -Destination $destination
    }
    $nodeLicense = Join-Path (Split-Path -Parent (Get-Command node.exe).Source) 'LICENSE'
    if (Test-Path -LiteralPath $nodeLicense) { Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $target 'runtime/LICENSE-node.txt') }
    else { $nodeVersion = node --version; Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/nodejs/node/$nodeVersion/LICENSE" -OutFile (Join-Path $target 'runtime/LICENSE-node.txt') }
    $pythonRoot = & $python -c 'import sys; print(sys.base_prefix)'
    Copy-Item -LiteralPath (Join-Path $pythonRoot 'LICENSE.txt') -Destination (Join-Path $target 'runtime/LICENSE-python.txt')
    $licenses = Join-Path $target 'runtime/python-licenses'
    New-Item -ItemType Directory -Force -Path $licenses | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $root 'bridge/.venv/Lib/site-packages') -Directory -Filter '*.dist-info' | ForEach-Object {
        $licenseTarget = Join-Path $licenses $_.Name
        foreach ($item in (Get-ChildItem -LiteralPath $_.FullName | Where-Object { $_.Name -match '^(LICENSE|COPYING|NOTICE|licenses|METADATA)' })) {
            New-Item -ItemType Directory -Force -Path $licenseTarget | Out-Null
            Copy-Item -LiteralPath $item.FullName -Destination $licenseTarget -Recurse -Force
        }
    }
    Write-Output "Portable directory: $target"
    Write-Output 'Run portable smoke checks before producing a clean ZIP; never package a used private/ directory.'
} finally { Pop-Location }
