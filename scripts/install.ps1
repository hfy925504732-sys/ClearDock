<#
.SYNOPSIS
  澄台 ClearDock 一键安装与自动部署脚本 (Windows 10 / 11 x64)
.DESCRIPTION
  支持两种模式：
  1. 默认模式：优先从 GitHub Releases 下载最新安装包 ClearDock-Setup-*.exe 直接安装；
     若尚未发布 Release，自动降级为源码自动部署模式。
  2. -FromSource：强制从源码拉取、安装 Node 依赖、编译五合一原生助手、创建桌面快捷方式并启动。
.EXAMPLE
  irm https://raw.githubusercontent.com/hfy925504732-sys/ClearDock/main/scripts/install.ps1 | iex
#>
param(
  [switch]$FromSource,
  [string]$InstallDir = "$env:LOCALAPPDATA\ClearDock-App"
)

$ErrorActionPreference = 'Stop'
$RepoOwner = 'hfy925504732-sys'
$RepoName  = 'ClearDock'
$RepoUrl   = "https://github.com/$RepoOwner/$RepoName"
$ZipUrl    = "$RepoUrl/archive/refs/heads/main.zip"
$ApiRelUrl = "https://api.github.com/repos/$RepoOwner/$RepoName/releases/latest"

Write-Host ""
Write-Host "=================================================" -ForegroundColor Cyan
Write-Host "   澄台 ClearDock v1.0.0 · 自动一键部署脚本" -ForegroundColor Cyan
Write-Host "=================================================" -ForegroundColor Cyan

# 1. 优先尝试下载最新 Release 安装包（最快、零编译依赖）
if (-not $FromSource) {
  try {
    Write-Host "[1/3] 正在检查 GitHub Releases 最新安装包..." -ForegroundColor Yellow
    $headers = @{ 'User-Agent' = 'ClearDock-Installer' }
    $rel = Invoke-RestMethod -Uri $ApiRelUrl -Headers $headers -TimeoutSec 12
    $asset = $rel.assets | Where-Object { $_.name -match '^ClearDock-Setup-.*\.exe$' } | Select-Object -First 1
    if ($asset -and $asset.browser_download_url) {
      $tmpExe = Join-Path $env:TEMP $asset.name
      Write-Host "[2/3] 正在下载 $($asset.name) ($([math]::Round($asset.size / 1MB, 1)) MB)..." -ForegroundColor Yellow
      Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tmpExe -UseBasicParsing
      Write-Host "[3/3] 下载完成，正在启动安装向导..." -ForegroundColor Green
      Start-Process -FilePath $tmpExe
      Write-Host "完成！请按安装向导点击下一步即可使用澄台 ClearDock。" -ForegroundColor Green
      return
    }
  } catch {
    Write-Host "[提示] 暂未获取到 Release 安装包，将自动切换为源码一键部署模式..." -ForegroundColor DarkYellow
  }
}

# 2. 源码一键部署模式（适配无 Release 或开发者/AI 代理自动部署）
Write-Host "[1/5] 检查 Node.js 运行环境..." -ForegroundColor Yellow
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "  -> 未检测到 Node.js，正在通过 winget 自动安装 Node.js LTS..." -ForegroundColor Cyan
    winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
  }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "未检测到 Node.js，请先安装 Node.js 18+ (https://nodejs.org) 后重新运行本脚本。"
  }
}
Write-Host "  -> Node.js 版本: $(node -v)" -ForegroundColor Green

Write-Host "[2/5] 获取最新源码到 $InstallDir ..." -ForegroundColor Yellow
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
if (Get-Command git -ErrorAction SilentlyContinue) {
  if (Test-Path (Join-Path $InstallDir ".git")) {
    Push-Location $InstallDir
    git pull --ff-only
    Pop-Location
  } else {
    if ((Get-ChildItem -LiteralPath $InstallDir -Force | Measure-Object).Count -gt 0) {
      Remove-Item -LiteralPath $InstallDir -Recurse -Force
    }
    git clone --depth 1 "$RepoUrl.git" $InstallDir
  }
} else {
  $tmpZip = Join-Path $env:TEMP "ClearDock-main.zip"
  $tmpExt = Join-Path $env:TEMP "ClearDock-extract"
  Invoke-WebRequest -Uri $ZipUrl -OutFile $tmpZip -UseBasicParsing
  if (Test-Path $tmpExt) { Remove-Item -LiteralPath $tmpExt -Recurse -Force }
  Expand-Archive -Path $tmpZip -DestinationPath $tmpExt -Force
  $inner = Get-ChildItem -LiteralPath $tmpExt -Directory | Select-Object -First 1
  Copy-Item -Path (Join-Path $inner.FullName '*') -Destination $InstallDir -Recurse -Force
  Remove-Item -LiteralPath $tmpZip, $tmpExt -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "[3/5] 安装 Node 依赖与 Electron 运行时..." -ForegroundColor Yellow
Push-Location $InstallDir
npm install --no-audit --no-fund
if (-not (Test-Path (Join-Path $InstallDir "node_modules\electron"))) {
  npm install --save-dev electron --no-audit --no-fund
}

Write-Host "[4/5] 编译五合一 C# 原生助手 cleardock-helper.exe..." -ForegroundColor Yellow
powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $InstallDir "scripts\build-helper.ps1")

Write-Host "[5/5] 创建启动脚本、桌面快捷方式并以普通用户权限启动..." -ForegroundColor Yellow
$launcherVbs = Join-Path $InstallDir "Start-ClearDock.vbs"
$electronExe = Join-Path $InstallDir "node_modules\electron\dist\electron.exe"
$vbsContent = "Set WshShell = CreateObject(""WScript.Shell"")`r`nWshShell.CurrentDirectory = ""$InstallDir""`r`nWshShell.Run """"""$electronExe"""" ."", 0, False"
Set-Content -LiteralPath $launcherVbs -Value $vbsContent -Encoding ASCII

try {
  $ws = New-Object -ComObject WScript.Shell
  $lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) "澄台 ClearDock.lnk"
  $sc = $ws.CreateShortcut($lnkPath)
  $sc.TargetPath = "wscript.exe"
  $sc.Arguments = "`"$launcherVbs`""
  $sc.WorkingDirectory = $InstallDir
  $icoPath = Join-Path $InstallDir "build\icon.ico"
  if (Test-Path $icoPath) { $sc.IconLocation = $icoPath }
  $sc.Save()
} catch { }

Pop-Location

# 通过 explorer.exe 以普通权限（Medium Integrity）拉起，避免管理员权限 UIPI 拦截系统拖拽！
Start-Process -FilePath "explorer.exe" -ArgumentList "`"$launcherVbs`""
Write-Host ""
Write-Host "澄台 ClearDock 已部署并启动完成！桌面已创建快捷方式。" -ForegroundColor Green
