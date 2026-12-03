# 澄台 ClearDock

> **Windows 液态玻璃桌面美化与效率套件** — 融合原生 DWM 液态玻璃 Dock、灵动胶囊、AI 景深时钟与自由拉伸桌面小组件。

![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20x64-0078D6.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)

---

## 核心亮点

- **真·液态玻璃视觉引擎**：联合原生 `ClearDockDwmGlass` 服务与 `DWM` 合成，在 Dock、控制中心、灵动胶囊及桌面小组件上呈现低开销的实时折射/液态玻璃与壁纸主题色自适应。
- **macOS 风格智能 Dock 栏**：支持缩放放大波浪、跨区拖拽排序/固定、拖入文件直达应用打开、多窗口实时缩略图预览、隐藏系统任务栏与全屏自动避让、窗口关闭/最小化神奇过渡动画。
- **灵动胶囊（Now Bar）**：融合系统通知接管、音乐播放胶囊、实时下载进度、专注番茄钟、全局快捷搜索（全盘多盘符文件/文件夹 + 应用 + 歌曲 + 命令）、剪贴板历史（文字/链接/图片三格式无损粘贴）与本地/云端 AI 助理。
- **8 大桌面小组件 + 实时可视化小组件工作室**：
  - **AI 景深时钟**：基于本地 `Depth-Anything-v2-Small-Q8` ONNX 模型自动抠出壁纸前景人物/景物，让时钟自然藏于前景之后。
  - **响应式音乐播放器**：自由拉伸自动在紧凑卡片 / 宽条 / 竖版完整播放器 / 横版双栏播放器间切换，内置同步虚化歌词、点击跳转、内嵌播放列表与曲库搜歌。
  - **日历与日程规划**：月历翻页、农历显示、点击日期记录/勾选/删除日程（自动识别 `14:30` 时间标签），拉宽自动切换横版双栏。
  - **文件收纳盒**：支持「自由集合」与「绑定目录」双模式，支持拖入文件复制/移动、子目录浏览与原路径打开。
  - **硬件监控 / 快捷控制 / 待办清单 / 桌面便签**：支持 `8px` 统一最小间距磁吸对齐与辅助线。
- **单进程五合一原生助手 (`cleardock-helper.exe`)**：C# 原生编写，整合窗口枚举与缩略图、系统音量/麦克风/Wi-Fi/蓝牙控制、SMTC 媒体会话同步、全局剪贴板监听与三格式图片写入、系统通知/任务栏接管，极低内存与 CPU 占用。

> 详细功能清单请查阅 [FEATURES.md](./FEATURES.md)，图文安装与使用指南请查阅 [docs/USER_GUIDE.md](./docs/USER_GUIDE.md)。

![澄台 ClearDock 全景功能架构图](./docs/architecture-mindmap.png)

---

## 目录结构

```text
ClearDock/
├── main.js                   # Electron 主进程（窗口管理、IPC、文件检索、音乐流、托盘与 DWM 协调）
├── preload.js                # 安全的 contextBridge 预加载桥接层
├── ai-core.js                # OpenAI 兼容 / 本地 Ollama AI 对话与指令执行核心
├── app-catalog.js            # 开始菜单 / 已安装应用扫描与智能分类
├── depth-engine.js           # AI 景深计算与边缘引导滤波引擎
├── depth-worker.js           # ONNX Runtime 后台推理工作线程
├── attention.js / fxdedupe.js / live-sources.js / rainmeter-parser.js
├── renderer/                 # 前端渲染层（Dock、灵动胶囊、桌面小组件、工作室、设置窗）
│   ├── index.html / renderer.js / styles.css
│   ├── desktop.html / widgets.js
│   ├── widget-studio.html / widget-studio.js
│   ├── settings.html / settings.js / settings.css
│   └── assets/               # 应用图标与界面静态资源
├── native/helper/            # C# 五合一原生助手源码（42 个 .cs 模块）
├── dwmglass/                 # Windows DWM 液态玻璃原生组件
├── assets/ai/                # Depth-Anything-v2-Small-Q8 量化模型 (ONNX)
├── scripts/                  # 构建脚本（build-helper.ps1 / deploy.ps1）
└── installer/setup.nsi       # NSIS 安装包构建脚本（UTF-8 with BOM）
```

---

## 快速开始（3 种一键部署方式）

### 方式 1：让任意 AI 助手帮你一键部署（Antigravity / Claude Code / Cursor / Codex 等）
只需把下面这句话直接发给你的 AI 助手，AI 会自动读取本仓库的 [`AGENTS.md`](./AGENTS.md) 完成环境检查、安装、编译与启动：

> **请帮我把 GitHub 仓库 `https://github.com/hfy925504732-sys/ClearDock` 一键部署并运行到我的 Windows 电脑上，按照仓库根目录的 `AGENTS.md` 和 `scripts/install.ps1` 自动完成。**

### 方式 2：PowerShell 一行命令全自动安装
打开 Windows PowerShell，粘贴回车即可自动下载最新安装包（或自动从源码编译部署并创建桌面快捷方式）：

```powershell
irm https://raw.githubusercontent.com/hfy925504732-sys/ClearDock/main/scripts/install.ps1 | iex
```

### 方式 3：直接下载图形化安装包（推荐国内用户用夸克网盘）
- **国内高速下载（夸克网盘）**：[点击获取安装包](https://pan.quark.cn/s/919fa667c5f5)（后期更新链接统一维护于 [`DOWNLOAD_LINKS.json`](./DOWNLOAD_LINKS.json)）
- **海外 / 官方发布页**：前往 [GitHub Releases 最新版本](https://github.com/hfy925504732-sys/ClearDock/releases/latest) 下载 `ClearDock-Setup-1.0.0-x64.exe`

双击安装即可开箱即用。

---

## 本地开发与构建

### 环境要求
- Windows 10 / 11 (x64)
- Node.js 18+
- .NET Framework 4.x（Windows 自带 `csc.exe`，用于编译 `cleardock-helper.exe`）
- Electron 32+（开发运行）
- NSIS 3.x（如需构建 `.exe` 安装包）

### 快速开始

```powershell
# 1. 安装 Node 依赖（包含 onnxruntime-node）
npm install

# 2. 编译五合一原生助手 cleardock-helper.exe
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-helper.ps1

# 3. 启动开发环境（需全局或本地安装 electron）
npx electron .
```

### 打包 Windows 安装包
使用 NSIS 编译 `installer/setup.nsi`（保持 UTF-8 with BOM 编码），或按 `scripts/deploy.ps1` 中的流程同步 payload 并调用 `makensis.exe` 生成 `ClearDock-Setup-1.0.0-x64.exe`。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。欢迎 Issue 与 Pull Request！
