# AGENTS.md — AI 编程助手自动部署与开发指南

本文件专为 **Antigravity / Claude Code / Cursor / Codex / Windsurf / Cline** 等 AI 代理编写。当用户要求你将本仓库一键部署到其 Windows 电脑上时，请严格按以下最优路径执行。

## 一、一键部署流程（优先顺序）

### 路径 1：直接运行官方一键部署脚本（推荐，零人工干预）
在 Windows PowerShell 中执行：
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/hfy925504732-sys/ClearDock/main/scripts/install.ps1 | iex"
```
- 脚本会自动检测最新 GitHub Release 安装包（`ClearDock-Setup-*.exe`）；若存在则直接下载并启动安装向导。
- 若尚未发布 Release 或用户明确要求从源码部署，传入 `-FromSource` 或直接执行路径 2。

### 路径 2：从源码本地完整部署与运行
当用户要求从源码克隆并运行（或二次开发）时，依次执行：
```powershell
# 1. 克隆仓库（如尚未克隆）
git clone https://github.com/hfy925504732-sys/ClearDock.git
cd ClearDock

# 2. 检查 Node.js（需要 18+；若未安装，可用 winget install --id OpenJS.NodeJS.LTS -e --silent 安装）
node -v

# 3. 安装运行依赖（含 onnxruntime-node）与 Electron
npm install
npm install --save-dev electron

# 4. 编译 C# 五合一原生助手 cleardock-helper.exe（调用系统自带 .NET 4.x csc.exe，无需 Visual Studio）
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-helper.ps1

# 5. 以普通用户权限启动（切勿以管理员权限直接拉起 Electron，否则 Windows UIPI 会拦截桌面文件拖拽！）
Start-Process -FilePath ".\node_modules\electron\dist\electron.exe" -ArgumentList "." -WorkingDirectory (Get-Location)
```

## 二、关键约束与避坑须知（AI 代理必读）

1. **权限约束（UIPI 拖拽保护）**：
   - 主程序必须运行在 **Medium Integrity（普通用户权限）** 下，才能接收来自 Windows 资源管理器和桌面的外部文件拖拽。切勿用 `RunAs` 提权运行 `electron.exe` 或 `ClearDock.exe`。
2. **原生助手语法约束**：
   - `native/helper/*.cs` 由 Windows 自带 .NET Framework 4.x `csc.exe` 编译，仅支持 **C# 5 语法**（不可使用 `?.`、`$""` 字符串插值、`switch` 表达式等 C# 6+ 语法）。
3. **不可修改的二进制与编码**：
   - 请勿改动 `dwmglass/ClearDockDwmGlass.exe` 与 `dwmglass/cddwmglass.dll`。
   - `installer/setup.nsi` 必须保持 **UTF-8 with BOM** 编码，否则 NSIS 中文界面会乱码。
4. **验证命令**：
   - JS 语法检查：`node --check main.js && node --check preload.js && node --check renderer/renderer.js && node --check renderer/widgets.js`
   - 助手编译验证：`powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-helper.ps1`
