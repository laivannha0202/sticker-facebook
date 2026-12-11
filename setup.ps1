$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    if (Get-NetTCPConnection -LocalPort 17839 -State Listen -ErrorAction SilentlyContinue) {
        throw 'Stop the sticker bridge (Ctrl+C in its terminal) before setup; Windows locks the native DLL while it runs.'
    }
    npm.cmd ci --prefix bridge
    if ($LASTEXITCODE -ne 0) { throw 'Cannot install Node dependencies.' }

    # Cùng quy tắc với install.bat: PYTHON, rồi py -3.13/-3.12/-3.11, rồi python trên PATH; chỉ nhận 3.11-3.13.
    function Test-Python([string[]]$command) {
        $rest = @($command | Select-Object -Skip 1)
        try {
            & $command[0] @rest -c 'import sys;sys.exit(0 if sys.version_info[0]==3 and 11<=sys.version_info[1]<=13 else 1)' *> $null
            return $LASTEXITCODE -eq 0
        } catch { return $false }
    }
    $candidates = @()
    if ($env:PYTHON) { $candidates += , @($env:PYTHON) }
    foreach ($version in '3.13', '3.12', '3.11') { $candidates += , @('py', "-$version") }
    $candidates += , @('python')
    $python = $candidates | Where-Object { Test-Python $_ } | Select-Object -First 1

    $skipModel = @()
    if (-not $python) {
        Write-Warning 'Khong tim thay Python 3.11, 3.12 hoac 3.13. Bo qua tach nen AI va GrabCut. Cai Python 3.12 tu python.org hoac dat bien PYTHON roi chay lai.'
        $skipModel = @('--skip-model')
    } else {
        $pythonRest = @($python | Select-Object -Skip 1)
        $venvPython = Join-Path $PSScriptRoot 'bridge/.venv/Scripts/python.exe'
        if ((Test-Path -LiteralPath $venvPython) -and -not (Test-Python @($venvPython))) {
            Remove-Item -LiteralPath (Join-Path $PSScriptRoot 'bridge/.venv') -Recurse -Force
        }
        if (-not (Test-Path -LiteralPath $venvPython)) {
            & $python[0] @pythonRest -m venv bridge/.venv
            if ($LASTEXITCODE -ne 0) { throw 'Cannot create Python virtual environment.' }
        }
        & $venvPython -m pip install -r bridge/requirements.txt
        if ($LASTEXITCODE -ne 0) {
            Write-Warning 'Khong cai duoc goi Python. Bo qua tach nen AI va GrabCut.'
            $skipModel = @('--skip-model')
        }
    }
    node scripts/setup.mjs @skipModel
    if ($LASTEXITCODE -ne 0) { throw 'Local setup failed.' }
    Write-Output 'Setup complete. Run npm start, then load this folder in edge://extensions.'
} finally { Pop-Location }
