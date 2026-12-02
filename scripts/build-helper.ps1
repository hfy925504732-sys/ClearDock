# 澄台 ClearDock — 五合一原生辅助进程一键编译脚本（零第三方 SDK 依赖）
# 仅使用 Windows 内置 .NET Framework 4.8 csc.exe 与系统 WinMetadata
param(
    [string]$OutExe = ""
)
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$HelperDir = Join-Path $Root "native\helper"
if (-not $OutExe) {
    $OutExe = Join-Path $Root "cleardock-helper.exe"
}

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    throw "未找到 .NET Framework 4.8 编译器: $csc"
}

$winrtDll = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.WindowsRuntime.dll"
$wpfDir = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF"
$vecDll = Join-Path $Root "System.Numerics.Vectors.dll"
$manifest = Join-Path $HelperDir "app.manifest"
$appConfig = Join-Path $HelperDir "app.config"

$refs = @(
    "System.dll",
    "System.Core.dll",
    "System.Data.dll",
    "System.Drawing.dll",
    "System.Management.dll",
    "System.Numerics.dll",
    "System.Web.Extensions.dll",
    "System.Windows.Forms.dll",
    "Microsoft.CSharp.dll",
    "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.dll",
    "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.InteropServices.WindowsRuntime.dll",
    $winrtDll,
    (Join-Path $wpfDir "UIAutomationClient.dll"),
    (Join-Path $wpfDir "UIAutomationTypes.dll"),
    (Join-Path $wpfDir "WindowsBase.dll"),
    (Join-Path $wpfDir "PresentationCore.dll")
)
if (Test-Path $vecDll) { $refs += $vecDll }

$winmds = Get-ChildItem "C:\Windows\System32\WinMetadata\*.winmd" | ForEach-Object { $_.FullName }
$csFiles = Get-ChildItem $HelperDir -Filter "*.cs" | ForEach-Object { $_.FullName }

$rspPath = Join-Path $env:TEMP ("cleardock-helper-" + [Guid]::NewGuid().ToString("N") + ".rsp")
$lines = @(
    "/nologo",
    "/target:exe",
    "/platform:x64",
    "/optimize+",
    "/unsafe+",
    "/nowarn:168,219,649,169,414",
    "/out:`"$OutExe`""
)
if (Test-Path $manifest) { $lines += "/win32manifest:`"$manifest`"" }
foreach ($r in $refs) { $lines += "/r:`"$r`"" }
foreach ($w in $winmds) { $lines += "/r:`"$w`"" }
foreach ($f in $csFiles) { $lines += "`"$f`"" }

[System.IO.File]::WriteAllLines($rspPath, $lines, (New-Object System.Text.UTF8Encoding($false)))
try {
    Write-Host "[build-helper] 正在编译 $($csFiles.Count) 个 C# 源文件 -> $OutExe"
    & $csc "@$rspPath"
    if ($LASTEXITCODE -ne 0) {
        throw "csc.exe 编译失败，退出码 $LASTEXITCODE"
    }
    if (Test-Path $appConfig) {
        Copy-Item $appConfig "$OutExe.config" -Force
    }
    $fi = Get-Item $OutExe
    Write-Host "[build-helper] 编译成功: $($fi.FullName) ($([Math]::Round($fi.Length / 1KB, 1)) KB)"
} finally {
    if (Test-Path $rspPath) { Remove-Item $rspPath -Force -ErrorAction SilentlyContinue }
}
