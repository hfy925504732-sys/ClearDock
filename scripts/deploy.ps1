param(
    [string]$Version = "1.0.0"
)
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$BuildDir = Join-Path (Split-Path -Parent $Root) "build-0.7.8"
$PayloadApp = Join-Path $BuildDir "payload\resources\app"
$Makensis = "C:\Program Files (x86)\NSIS\makensis.exe"

Write-Host "[deploy] 1/4 Building 5-in-1 cleardock-helper.exe..."
& (Join-Path $PSScriptRoot "build-helper.ps1")

Write-Host "[deploy] 2/4 Checking JS syntax..."
foreach ($f in @("main.js","preload.js","ai-core.js","depth-engine.js","depth-worker.js","live-sources.js","app-catalog.js","renderer\renderer.js","renderer\settings.js","renderer\widgets.js","renderer\widget-studio.js")) {
    node --check (Join-Path $Root $f)
    if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $f" }
}

if (Test-Path $PayloadApp) {
    Write-Host "[deploy] 3/4 Syncing payload to $PayloadApp..."
    foreach ($f in @("main.js","preload.js","ai-core.js","depth-engine.js","depth-worker.js","live-sources.js","app-catalog.js","package.json","cleardock-helper.exe","cleardock-helper.exe.config")) {
        $src = Join-Path $Root $f
        if (Test-Path $src) { Copy-Item $src (Join-Path $PayloadApp $f) -Force }
    }
    Copy-Item (Join-Path $Root "renderer\*") (Join-Path $PayloadApp "renderer") -Recurse -Force
    # 同步离线 AI 3D 景深模型 (Depth-Anything-V2-Small q8)
    $aiSrc = Join-Path $Root "assets\ai"
    if (Test-Path $aiSrc) {
        $aiDst = Join-Path $PayloadApp "assets\ai"
        New-Item -ItemType Directory -Force -Path $aiDst | Out-Null
        Copy-Item (Join-Path $aiSrc "*.onnx") $aiDst -Force
    }
    # 同步精简版 node_modules (含 onnxruntime-node 全部 JS 依赖，仅保留 win32\x64 运行库节省 80MB+ 安装包体积)
    $nmSrc = Join-Path $Root "node_modules"
    if (Test-Path (Join-Path $nmSrc "onnxruntime-node")) {
        $nmDst = Join-Path $PayloadApp "node_modules"
        if (Test-Path $nmDst) { Remove-Item $nmDst -Recurse -Force }
        Copy-Item $nmSrc $nmDst -Recurse -Force
        $binDir = Join-Path $nmDst "onnxruntime-node\bin\napi-v6"
        if (Test-Path $binDir) {
            foreach ($drop in @("darwin","linux","win32\arm64")) {
                $dp = Join-Path $binDir $drop
                if (Test-Path $dp) { Remove-Item $dp -Recurse -Force -ErrorAction SilentlyContinue }
            }
        }
    }
    foreach ($old in @("gbhelper.exe","cdx-native.exe","cdx-live.exe","cdx-clipboard.exe","smtc-helper.exe","rainmeter-parser.js")) {
        $p = Join-Path $PayloadApp $old
        if (Test-Path $p) { Remove-Item $p -Force -ErrorAction SilentlyContinue }
    }
}

if (Test-Path $Makensis) {
    Write-Host "[deploy] 4/4 Building NSIS installer..."
    Push-Location $BuildDir
    try {
        & $Makensis /V2 "setup.nsi"
        if ($LASTEXITCODE -ne 0) { throw "makensis failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
} else {
    Write-Warning "NSIS not found at $Makensis, skipped installer build."
}
Write-Host "[deploy] Done!"
