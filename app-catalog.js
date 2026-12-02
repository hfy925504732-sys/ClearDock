'use strict';

const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');

const execFileAsync = promisify(execFile);

const CATEGORY_RULES = [
  ['AI 助理', /chatgpt|openai|copilot|豆包|gemini|grok|claude|deepseek|kimi|通义|千问|文心|智谱|元宝|讯飞星火|kilo/i],
  ['办公', /office|word|excel|powerpoint|outlook|wps|钉钉|飞书|腾讯会议|企业微信|notion|obsidian|onenote|acrobat|pdf|福昕|foxit|印象笔记|作家助手/i],
  ['开发', /visual studio|vs[\s.-]?code|cursor|antigravity|android studio|idea|pycharm|webstorm|git|terminal|powershell|docker|postman|fiddler|wireshark|node|python|编程|开发/i],
  ['设计', /photoshop|illustrator|figma|sketch|blender|剪映|premiere|after effects|davinci|bandiview|绘图|画图|设计|cad/i],
  ['影音', /spotify|音乐|music|网易云|qq音乐|酷狗|foobar|vlc|mpv|potplayer|照片|photos|电影|视频|camera/i],
  ['游戏', /steam|epic games|xbox|游戏|game|battle\.net|wegame|riot|ea app|ubisoft|unity web player/i],
  ['网络', /chrome|edge|firefox|浏览器|browser|微信|wechat|\bqq\b|telegram|discord|slack|teams|远程|remote|vpn|flclash|迅雷|夸克网盘|onedrive/i],
  ['系统工具', /settings|设置|控制面板|defender|security|安全|nvidia|armoury|rog live|startallback|everything|hard disk sentinel|驱动|driver|cleaner|backup|备份|压缩|7-zip|winrar/i],
];

function categoryFor(app) {
  const text = [app.name, app.publisher, app.target, app.aumid].filter(Boolean).join(' ');
  for (const [category, pattern] of CATEGORY_RULES) if (pattern.test(text)) return category;
  return '其他';
}

function norm(value) {
  return String(value || '').trim().replace(/^"|"$/g, '').replace(/\//g, '\\').toLowerCase();
}

function splitWindowsArgs(input) {
  const text = String(input || ''), args = [];
  let i = 0;
  while (i < text.length) {
    while (i < text.length && /[\t ]/.test(text[i])) i++;
    if (i >= text.length) break;
    let value = '', quoted = false;
    while (i < text.length) {
      if (!quoted && /[\t ]/.test(text[i])) break;
      let slashes = 0;
      while (text[i] === '\\') { slashes++; i++; }
      if (text[i] === '"') {
        value += '\\'.repeat(Math.floor(slashes / 2));
        if (slashes % 2) value += '"';
        else if (quoted && text[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
        i++;
      } else {
        value += '\\'.repeat(slashes);
        if (i < text.length && (quoted || !/[\t ]/.test(text[i]))) value += text[i++];
      }
    }
    args.push(value);
    while (i < text.length && /[\t ]/.test(text[i])) i++;
  }
  return args;
}

function identity(app) {
  if (app.source === 'custom' && app.id) return String(app.id);
  if (app.aumid) return 'aumid:' + String(app.aumid).toLowerCase();
  if (app.target && path.isAbsolute(app.target)) return 'exe:' + norm(app.target);
  if (app.path && path.isAbsolute(app.path)) return 'path:' + norm(app.path);
  return String(app.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// 过滤无用快捷方式、系统运行库、卸载残留、文件夹链接与命令行工具（永不过滤用户手动添加的 custom 应用）
const REGISTRY_NOISE = /(redistributable|runtime|\bsdk\b|driver|音频驱动|显卡驱动|系统软件|physx|frameview|openal|msxml|xna framework|slimdx|visual c\+\+|visual j#|visual basic 6|aura lighting|framework service|winfsp|applocale|vulkan|directx|dotnet|\.net\s+(desktop|runtime|sdk)|microsoft windows desktop|update for|hotfix|security update|language pack|语言包|installer|uninstaller|卸载|helper|daemon|updater|crash handler|bonjour|apple software update|web deploy|iis\b|sql server.*native|odbc|ole db|click-to-run|vcredist|webview2|microsoft edge webview|windows app runtime|xaml|ui\.xaml|vclibs|heif|hevc|vp9|av1|raw image|web media|mpeg-2)/i;
const SHORTCUT_NOISE = /(卸载|uninstall|uninst\b|移除|remove\b|修复|repair\b|中文手册|手册|中文帮助|帮助文档|\bhelp\b|readme|自述|manual|documentation|\bwebsite\b|官网|主页|官方网站|support center|最新版本里有哪些|release notes|what'?s new|license|许可协议|install additional|start service|stop service|restart service|user guide|speaker layout|rapture3d|office\s*语言首选项|语言首选项|language preferences|计算机管理|computer management|windows\s*工具|windows\s*tools|^运行$|^run$|^explorer$|文件资源管理器|单击以执行|click to do|快速助手|quick assist|applocale|games for windows|hard disk sentinel|wallpaper engine:|澄台\s*cleardock|^cleardock$|microsoft\s*资讯|获取帮助|反馈中心|入门|armoury crate service|anticheatexpert|command prompt|事件查看器|本地安全策略|字符映射表|磁盘清理|命令提示符|组件服务|碎片整理|iscsi\s*发起程序|实时字幕|放大镜|内存诊断|系统配置|系统信息|讲述人|odbc\s*数据源|屏幕键盘|打印管理|步骤记录器|恢复驱动器|^服务$|语音访问|高级安全\s*windows|windows\s*powershell|powershell\s*ise|silverlight|^node\.js$|性能监视器|资源监视器|任务计划程序|注册表编辑器|远程桌面连接|传真和扫描|写字板|步骤记录|管理工具|windows\s*媒体播放器旧版|developer command|developer powershell|x64 native|x86 native|cross tools|check for updates|检查更新|升级向导|错误报告|crash report|feedback|诊断工具|diagnostics|打开.*文件夹|打开.*目录|安装目录|数据目录|日志目录|配置目录|混合现实|mixed reality|人脉|windows\s*备份|家庭安全|tips|^提示$|获取入门|get started|cortana)/i;
const NOISE_TARGET_EXE = /(uninst|unins\d*|uninstall|setup|msiexec|regsvr32|rundll32|install|updater|update|crashpad|crashreport|cmd|powershell|pwsh|wscript|cscript|hh|control|mmc|explorer)\.exe$/i;

function normAppName(name) {
  return String(name || '')
    .replace(/\s*-\s*快捷方式$/i, '')
    .replace(/\s*\((64-bit|32-bit|x64|x86|user|system)\)\s*$/i, '')
    .replace(/\s+v?\d+(?:\.\d+){1,3}$/i, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isRealFile(p) {
  if (!p || !path.isAbsolute(p)) return false;
  try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch (_) { return false; }
}

function isDirPath(p) {
  if (!p || !path.isAbsolute(p)) return false;
  try { return fs.existsSync(p) && fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

function isNoiseApp(raw) {
  if (!raw || raw.source === 'custom') return false;
  if (raw.canLaunch === false) return true;
  const name = String(raw.name || '').trim();
  if (!name) return true;
  const target = String(raw.target || '').trim();
  const p = String(raw.path || '').trim();
  if (SHORTCUT_NOISE.test(name)) return true;
  if (REGISTRY_NOISE.test(name)) return true;
  // 去掉任何指向文件夹的快捷方式或目录项
  if (isDirPath(target) || isDirPath(p)) return true;
  // 去掉网页链接、文档、帮助文件、卸载器与系统命令行工具
  if (/\.(url|chm|txt|html|htm|pdf|doc|docx|rtf|log|ini|msc|bat|cmd|vbs|ps1)$/i.test(target)) return true;
  if (NOISE_TARGET_EXE.test(target)) return true;

  if (raw.source === 'startMenu') {
    // 开始菜单快捷方式必须指向真实存在的 .exe 文件，避免残留死图标和文件夹快捷方式
    if (target) {
      if (!/\.exe$/i.test(target)) return true;
      if (!isRealFile(target)) return true;
    } else if (!raw.aumid && !raw.appsFolderId) {
      return true;
    }
  }
  if (raw.source === 'registry') {
    if (!target || !/\.exe$/i.test(target) || !isRealFile(target)) return true;
  }
  if (raw.source === 'appsFolder') {
    const id = String(raw.appsFolderId || raw.aumid || '');
    // 只保留真正的 UWP 应用（含 !）或指向真实存在 .exe 文件的项，排除已卸载/残缺 GUID
    if (!id.includes('!')) {
      if (!target || !/\.exe$/i.test(target) || !isRealFile(target)) return true;
    }
  }
  return false;
}

function mergeCatalog(sources) {
  const out = new Map();
  const names = new Map();
  // 先记录注册表里的卸载命令，供开始菜单快捷方式右键“卸载此应用”使用
  const uninstallByName = new Map();
  for (const r of (sources.registry || [])) {
    if (r && r.name && r.uninstall) uninstallByName.set(normAppName(r.name), String(r.uninstall));
  }
  const items = [...(sources.startMenu || []), ...(sources.registry || []), ...(sources.appsFolder || []), ...(sources.custom || [])];
  for (const raw of items) {
    if (!raw || !raw.name) continue;
    if (isNoiseApp(raw)) continue;
    const app = Object.assign({}, raw);
    app.name = String(app.name).replace(/\s*-\s*快捷方式$/i, '').trim();
    const nk = normAppName(app.name);
    if (!app.uninstall && uninstallByName.has(nk)) app.uninstall = uninstallByName.get(nk);
    app.id = app.id || identity(app);
    app.category = app.category || categoryFor(app);
    const key = identity(app);
    let oldKey = out.has(key) ? key : '';
    if (!oldKey && nk && names.has(nk)) {
      const k2 = names.get(nk);
      if (out.has(k2)) oldKey = k2;
    }
    const old = oldKey ? out.get(oldKey) : null;
    if (!old) { out.set(key, app); if (nk) names.set(nk, key); continue; }
    old.sources = [...new Set([...(old.sources || [old.source]).filter(Boolean), app.source].filter(Boolean))];
    if (!old.iconUrl && app.iconUrl) old.iconUrl = app.iconUrl;
    if (!old.target && app.target && isRealFile(app.target)) old.target = app.target;
    if (!old.aumid && app.aumid) old.aumid = app.aumid;
    if (!old.appsFolderId && app.appsFolderId) old.appsFolderId = app.appsFolderId;
    if (!old.launch && app.launch) old.launch = app.launch;
    if (!old.kind && app.kind) old.kind = app.kind;
    if (app.canLaunch === true) old.canLaunch = true;
    if (!old.uninstall && app.uninstall) old.uninstall = app.uninstall;
    if (!old.publisher && app.publisher) old.publisher = app.publisher;
    if (old.category === '其他' && app.category !== '其他') old.category = app.category;
    if (app.source === 'custom') Object.assign(old, app);
    if (nk) names.set(nk, oldKey);
  }
  return [...out.values()];
}

function extractExeFromDisplayIcon(raw) {
  const icon = String(raw || '').trim();
  if (!icon) return '';
  let target = '';
  const m1 = icon.match(/^\s*"([^"]+\.exe)"/i);
  const m2 = icon.match(/^\s*(.+?\.exe)(?:\s*,\s*-?\d+)?\s*$/i);
  if (m1) target = m1[1];
  else if (m2) target = m2[1].replace(/^[\s"]+|[\s"]+$/g, '');
  if (!target) return '';
  try { if (fs.existsSync(target) && fs.statSync(target).isFile()) return target; } catch (_) {}
  return '';
}

async function scanWindowsRegistriesAndAppsFolder(helperCall) {
  if (process.platform !== 'win32') return { registry: [], appsFolder: [] };
  // 优先走五合一 cleardock-helper.exe 原生扫描（零 PowerShell 启动，毫秒级完成）
  if (typeof helperCall === 'function') {
    try {
      const res = await helperCall('catalog.scan', null, 15000);
      if (res && res.ok) {
        const registry = (Array.isArray(res.uninstall) ? res.uninstall : []).map((it) => {
          const target = extractExeFromDisplayIcon(it.DisplayIcon);
          return {
            source: 'registry',
            name: String(it.DisplayName || '').trim(),
            target,
            iconPath: target,
            installLocation: String(it.InstallLocation || ''),
            publisher: '',
            uninstall: String(it.UninstallString || ''),
          };
        }).filter((x) => x.name && x.target);
        const appsFolder = (Array.isArray(res.store) ? res.store : []).map((it) => {
          const id = String(it.AppID || '').trim();
          const name = String(it.Name || '').trim();
          const isAumid = id.includes('!');
          const isFile = !isAumid && /\.exe$/i.test(id) && isRealFile(id);
          return {
            source: 'appsFolder',
            name,
            aumid: isAumid ? id : '',
            target: isFile ? id : '',
            appsFolderId: id,
            launch: 'shell:AppsFolder\\' + id,
            iconPath: isFile ? id : '',
          };
        }).filter((x) => x.name && (x.aumid || x.target));
        return { registry, appsFolder };
      }
    } catch (_) { /* fall through */ }
  }
  return { registry: [], appsFolder: [] };
}

module.exports = { CATEGORY_RULES, categoryFor, identity, mergeCatalog, scanWindowsRegistriesAndAppsFolder, splitWindowsArgs };
