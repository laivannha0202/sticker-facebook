$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    if (Get-NetTCPConnection -LocalPort 17839 -State Listen -ErrorAction SilentlyContinue) {
        throw 'Stop the sticker bridge (Ctrl+C in its terminal) before setup; Windows locks the native DLL while it runs.'
    }
    npm.cmd ci --prefix bridge
    if ($LASTEXITCODE -ne 0) { throw 'Cannot install Node dependencies.' }
    py -3.11 -m venv bridge/.venv
    if ($LASTEXITCODE -ne 0) { throw 'Install Python 3.11 with the Windows Python launcher, then retry.' }
    & "$PSScriptRoot/bridge/.venv/Scripts/python.exe" -m pip install -r bridge/requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Cannot install Python dependencies.' }
    node scripts/setup.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Local setup failed.' }
    Write-Output 'Setup complete. Run npm start, then load this folder in edge://extensions.'
} finally { Pop-Location }
