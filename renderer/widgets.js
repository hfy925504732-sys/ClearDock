(() => {
  'use strict';
  const g = window.glassbar || {};
  const isDesktop = document.body.dataset.mode === 'desktop';
  const STORE_KEY = 'cdw.instances.v2';
  const EDGE_GAP = 8;
  const SNAP_GAP = EDGE_GAP;

  const SVG = {
    wifi: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/></svg>',
    bt: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5"/></svg>',
    mic: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>',
    micOff: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M19 10a7 7 0 0 1-11.9 4.95"/></svg>',
    mute: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    dnd: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    screenshot: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    taskmgr: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    settings: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    downloads: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    desktop: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    recycle: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
    folder: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    winFolder: '<svg class="cdw-winfolder-svg" viewBox="0 0 48 48" fill="none"><path d="M5 13a4.5 4.5 0 0 1 4.5-4.5h9.1a4 4 0 0 1 2.85 1.2l2.45 2.55h14.6A4.5 4.5 0 0 1 43 16.75V20H5v-7Z" fill="#E3A516"/><rect x="4" y="15.5" width="40" height="24.5" rx="4.5" fill="#F9C942"/><rect x="4" y="15.5" width="40" height="10" rx="4.5" fill="#FFDE7A" fill-opacity="0.65"/><path d="M8.5 16.2h31" stroke="#FFF8DC" stroke-opacity="0.7" stroke-width="1.2" stroke-linecap="round"/></svg>',
    folderPlus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>',
    file: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>',
    back: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>',
    plus: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
    ext: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    close: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    box: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
    prev: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="19 20 9 12 19 4 19 20"/><rect x="5" y="4" width="2" height="16"/></svg>',
    next: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 4 15 12 5 20 5 4"/><rect x="17" y="4" width="2" height="16"/></svg>',
    play: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    pause: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
    search: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>',
    list: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>',
  };

  const BASE_DIM = {
    clock: { w: 380, h: 180 }, hardware: { w: 360, h: 210 }, music: { w: 360, h: 160 },
    calendar: { w: 340, h: 360 },
    folders: { w: 360, h: 260 }, quick: { w: 360, h: 180 }, todo: { w: 320, h: 260 }, note: { w: 240, h: 220 },
  };
  const LUNAR_DAYS = ['', '初一','初二','初三','初四','初五','初六','初七','初八','初九','初十','十一','十二','十三','十四','十五','十六','十七','十八','十九','二十','廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十'];

  function getLunarText(date) {
    try {
      const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' }).formatToParts(date);
      const m = (parts.find((p) => p.type === 'month') || {}).value || '';
      const d = parseInt((parts.find((p) => p.type === 'day') || {}).value || '0', 10);
      return m + (LUNAR_DAYS[d] || '');
    } catch (_) { return ''; }
  }

  function escHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function fmtNet(n) {
    n = Math.max(0, Number(n) || 0);
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB/s' : n >= 1024 ? (n / 1024).toFixed(0) + ' KB/s' : Math.round(n) + ' B/s';
  }

  function dimOf(inst) {
    const fb = BASE_DIM[inst.type] || { w: 360, h: 180 };
    return { w: Math.max(160, Math.round(Number(inst.w) || fb.w)), h: Math.max(140, Math.round(Number(inst.h) || fb.h)) };
  }

  function scaleOf(inst, dim) {
    const fb = BASE_DIM[inst.type] || { w: 360, h: 180 };
    const s = Math.min(dim.w / fb.w, dim.h / fb.h);
    return Math.max(0.75, Math.min(6.0, s));
  }

  function isLocked(inst) { return !!(inst && (inst.locked || inst.cfg?.locked)); }
  function isClickThrough(inst) { return !!(inst && (inst.clickThrough || inst.cfg?.clickThrough)); }

  function loadInstances() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (Array.isArray(raw)) return raw;
    } catch (_) {}
    const sw = window.innerWidth || 1920;
    const init = [{
      id: 'w_' + Date.now().toString(36),
      type: 'clock', w: 380, h: 180,
      x: Math.round((sw - 380) / 2), y: 80,
      cfg: { bg: 'clear', font: 'Segoe UI Light', align: 'center', colorMode: 'auto', color: '#ffffff', showSec: false, showDate: true, showLunar: true, motto: '', hour12: false },
    }];
    localStorage.setItem(STORE_KEY, JSON.stringify(init));
    return init;
  }

  let instances = loadInstances();
  let latestStats = { cpu: 0, cpuTemp: -1, mem: 0, gpu: -1, gpuTemp: -1, netDown: 0, netUp: 0 };
  let latestMedia = { title: '未在播放', sub: '', art: '', playing: false, pos: 0, dur: 0, mode: 'seq', lyricIdx: -1, lyricsKey: '', playingIndex: -1 };
  let latestMediaLyrics = { key: '', lines: [] };
  let latestMediaQueue = [];
  const musicSearchState = new Map(); // inst.id -> { panel: 'lyrics'|'search'|'queue', q, songs, loading }
  const calendarViewState = new Map(); // inst.id -> { year, month, selected }
  let musicSeekingCard = null;
  let latestHw = { wifi: null, bt: null, micMuted: null };
  let latestAudioMuted = false;
  let latestDnd = false;
  let wallpaperAccent = [96, 165, 250];
  let wallpaperPalette = [[96, 165, 250], [236, 72, 153]];
  let wallpaperIsLight = true;
  const folderFilesCache = new Map();
  const folderNavMap = new Map(); // inst.id -> 当前浏览子目录
  const folderListSigMap = new Map(); // dirPath -> 条目签名，避免无变化时重绘
  const FILE_ICON_CACHE = new Map(); // lowerPath -> dataUrl（上限 120 条）
  let dragState = null;
  let activeWidgetPress = null;

  function desktopToast(msg) {
    if (msg) g.desktopAction?.({ type: 'toast', msg: String(msg) });
  }

  // 透明无焦点置底桌面窗高可靠点击绑定：pointerdown 立即锁定不沉底 + 捕获指针，pointerup 即时触发，click 兜底防重
  function bindWidgetClick(el, fn) {
    let startX = 0, startY = 0, activePid = null, lastFired = 0;
    const release = () => {
      if (activePid === null) return;
      try { el.releasePointerCapture(activePid); } catch (_) {}
      activePid = null;
      el.classList.remove('pressed');
      if (activeWidgetPress === release) activeWidgetPress = null;
      if (isDesktop) g.desktopSetMouse?.(true);
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      startX = e.clientX;
      startY = e.clientY;
      activePid = e.pointerId;
      el.classList.add('pressed');
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      if (activeWidgetPress && activeWidgetPress !== release) { try { activeWidgetPress(); } catch (_) {} }
      activeWidgetPress = release;
      if (isDesktop) g.desktopSetMouse?.(false);
    });
    el.addEventListener('pointerup', (e) => {
      if (activePid === null || e.pointerId !== activePid) return;
      e.stopPropagation();
      const moved = Math.hypot(e.clientX - startX, e.clientY - startY);
      release();
      if (moved <= 16) {
        lastFired = Date.now();
        Promise.resolve().then(() => fn(e));
      }
    });
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (Date.now() - lastFired < 380) return;
      lastFired = Date.now();
      fn(e);
    });
  }

  function normWinPath(p) {
    return String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  }
  function pathBaseName(p) {
    const s = String(p || '').replace(/[\\/]+$/, '');
    if (!s) return String(p || '');
    const parts = s.split(/[\\/]/).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : s;
  }
  function isSubPathOf(cur, root) {
    const nc = normWinPath(cur), nr = normWinPath(root);
    return !!(nc && nr && nc !== nr && nc.startsWith(nr + '\\'));
  }
  function parentDirOf(cur, root) {
    const clean = String(cur || '').replace(/[\\/]+$/, '');
    const idx = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'));
    if (idx <= 0) return root;
    let parent = clean.slice(0, idx);
    if (/^[A-Za-z]:$/.test(parent)) parent += '\\';
    return (normWinPath(parent) === normWinPath(root) || isSubPathOf(parent, root)) ? parent : root;
  }
  function getFolderBoxRoot(cfg) {
    if (!cfg) return '';
    if (typeof cfg.folderPath === 'string') return cfg.folderPath.trim();
    if (typeof cfg.activeDir === 'string' && cfg.activeDir.trim()) return cfg.activeDir.trim();
    if (Array.isArray(cfg.dirs) && cfg.dirs[0] && cfg.dirs[0].path) return String(cfg.dirs[0].path).trim();
    return '';
  }
  function displayFileName(name, isDir) {
    const s = String(name || '');
    return isDir ? s : s.replace(/\.(lnk|url)$/i, '');
  }
  async function fetchFileIcon(filePath) {
    const p = String(filePath || '').trim();
    if (!p || !g.fileIcon) return '';
    const key = p.toLowerCase();
    if (FILE_ICON_CACHE.has(key)) {
      const hit = FILE_ICON_CACHE.get(key);
      FILE_ICON_CACHE.delete(key);
      FILE_ICON_CACHE.set(key, hit);
      return hit;
    }
    try {
      const url = await g.fileIcon(p);
      if (url) {
        FILE_ICON_CACHE.set(key, url);
        while (FILE_ICON_CACHE.size > 120) FILE_ICON_CACHE.delete(FILE_ICON_CACHE.keys().next().value);
      }
      return url || '';
    } catch (_) {
      return '';
    }
  }

  const DEPTH_CACHE = new Map(); // id -> { sig, png }
  let capturingDepth = false;

  function boostSat(rgb, satMul, lumaShift) {
    const [r, g, b] = rgb;
    const avg = (r + g + b) / 3;
    return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(avg + (v - avg) * satMul + lumaShift))));
  }

  function getWallpaperGradientStops(lightBg) {
    const p1 = wallpaperPalette[0] || wallpaperAccent;
    let p2 = wallpaperPalette[1] || [236, 72, 153];
    const d = Math.abs(p1[0] - p2[0]) + Math.abs(p1[1] - p2[1]) + Math.abs(p1[2] - p2[2]);
    if (d < 85) p2 = [Math.min(255, p1[2] + 45), Math.max(20, p1[0] - 25), Math.min(255, p1[1] + 55)];
    if (lightBg) {
      const c1 = boostSat(p1, 1.45, -55);
      const c2 = boostSat(p2, 1.55, -20);
      return [[0, `rgb(${c1.join(',')})`], [1, `rgb(${c2.join(',')})`]];
    }
    const c1 = boostSat(p1, 1.35, 85);
    const c2 = boostSat(p2, 1.45, 75);
    return [[0, '#ffffff'], [0.45, `rgb(${c1.join(',')})`], [1, `rgb(${c2.join(',')})`]];
  }

  function buildWallpaperGradient(lightBg) {
    const stops = getWallpaperGradientStops(lightBg);
    return `linear-gradient(125deg, ${stops.map(([p, col]) => `${col} ${Math.round(p * 100)}%`).join(', ')})`;
  }

  function applyWallpaperVars() {
    const [r, gg, b] = wallpaperAccent;
    document.documentElement.style.setProperty('--accent', `rgb(${r},${gg},${b})`);
    document.documentElement.style.setProperty('--wp-grad-dark', buildWallpaperGradient(false));
    document.documentElement.style.setProperty('--wp-grad-light', buildWallpaperGradient(true));
  }

  function saveInstances() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(instances)); } catch (_) {}
    g.desktopSync?.({ kind: 'instances', instances });
  }

  function updateInstance(id, patch) {
    const it = instances.find((x) => x.id === id); if (!it) return;
    if (typeof patch.x === 'number') it.x = Math.round(patch.x);
    if (typeof patch.y === 'number') it.y = Math.round(patch.y);
    if (typeof patch.w === 'number') it.w = Math.round(patch.w);
    if (typeof patch.h === 'number') it.h = Math.round(patch.h);
    if (typeof patch.locked === 'boolean') it.locked = patch.locked;
    if (typeof patch.clickThrough === 'boolean') it.clickThrough = patch.clickThrough;
    if (patch.cfg) {
      it.cfg = Object.assign({}, it.cfg || {}, patch.cfg);
      if (typeof patch.cfg.locked === 'boolean') it.locked = patch.cfg.locked;
      if (typeof patch.cfg.clickThrough === 'boolean') it.clickThrough = patch.cfg.clickThrough;
    }
    saveInstances();
    if (isDesktop && !dragState) renderDesktop();
  }

  async function loadFolderEntries(dirPath, force = false) {
    if (!dirPath) return [];
    if (!force && folderFilesCache.has(dirPath)) return folderFilesCache.get(dirPath);
    try {
      const res = await g.folderList?.(dirPath);
      const list = (Array.isArray(res) ? res
        : (res && Array.isArray(res.entries) ? res.entries
          : (res && Array.isArray(res.items) ? res.items : []))).slice(0, 80);
      folderFilesCache.set(dirPath, list);
      folderListSigMap.set(dirPath, list.map((x) => `${x.name}:${x.isDir ? 1 : 0}`).join('|'));
      return list;
    } catch (_) { return []; }
  }

  // 原生 GPU CSS mask-image 渲染景深：直接作用于真实 HTML 文字容器，0px 错位、字体字距阴影 100% 保持且绝不会因隐藏 DOM 导致时间消失！
  function applyClockDepthMask(wrapEl, maskUri) {
    if (!wrapEl) return;
    if (maskUri) {
      const urlVal = `url("${maskUri}")`;
      wrapEl.style.webkitMaskImage = urlVal;
      wrapEl.style.webkitMaskSize = '100% 100%';
      wrapEl.style.webkitMaskRepeat = 'no-repeat';
      wrapEl.style.maskImage = urlVal;
      wrapEl.style.maskSize = '100% 100%';
      wrapEl.style.maskRepeat = 'no-repeat';
    } else {
      wrapEl.style.webkitMaskImage = '';
      wrapEl.style.webkitMaskSize = '';
      wrapEl.style.webkitMaskRepeat = '';
      wrapEl.style.maskImage = '';
      wrapEl.style.maskSize = '';
      wrapEl.style.maskRepeat = '';
    }
  }

  function renderClockBody(body, inst, dim, forceRedraw = false) {
    const c = inst.cfg || {};
    const now = new Date();
    let hh = now.getHours();
    const ampm = hh >= 12 ? 'PM' : 'AM';
    if (c.hour12) hh = hh % 12 || 12;
    const hm = String(hh).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') + (c.showSec ? ':' + String(now.getSeconds()).padStart(2, '0') : '');
    const wk = ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][now.getDay()];
    const subs = [];
    if (c.showDate !== false) subs.push(`${now.getMonth() + 1}月${now.getDate()}日 ${wk}`);
    if (c.showLunar !== false) { const ln = getLunarText(now); if (ln) subs.push('农历' + ln); }
    const maxByW = Math.floor((dim.w - 28) / (c.showSec ? 4.9 : 3.25));
    const maxByH = Math.floor((dim.h - (subs.length ? Math.round(dim.h * 0.24) : 20)) * 0.84);
    const fs = Math.max(24, Math.min(maxByW, maxByH, 520));
    const gradCls = (c.colorMode || 'auto') === 'auto' ? ' cdw-grad-text' : '';
    const cachedMask = (c.depthEffect && (c.bg || 'clear') === 'clear') ? DEPTH_CACHE.get(inst.id) : null;
    const hasDepth = !!(cachedMask && cachedMask.png);

    // 关键防闪烁优化：文本/字号/配色/遮罩没变化时绝不销毁重写 DOM！
    const clockKey = [
      hm, subs.join('|'), fs, c.align || 'center', c.datePos || 'bottom', c.font || '',
      c.colorMode || 'auto', c.color || '', c.motto || '', c.hour12 ? ampm : '',
      wallpaperIsLight ? 1 : 0, wallpaperAccent.join(','), hasDepth ? cachedMask.png.length + ':' + cachedMask.sig : '0'
    ].join('§');
    const existingWrap = body.querySelector('.cdw-clock-time-wrap');
    if (!forceRedraw && body.dataset.clockKey === clockKey && existingWrap) return;
    body.dataset.clockKey = clockKey;

    const dateHtml = subs.length
      ? `<div class="cdw-clock-date" style="font-size:${Math.max(12, Math.round(fs * 0.21))}px;${c.datePos === 'top' ? 'margin-top:0;margin-bottom:.26em;' : ''}">${subs.join(' · ')}</div>`
      : '';
    body.innerHTML = `
      <div class="cdw-clock" style="text-align:${c.align || 'center'}">
        ${c.datePos === 'top' ? dateHtml : ''}
        <div class="cdw-clock-time-wrap" style="position:relative;display:inline-block;">
          <div class="cdw-clock-time${gradCls}" style="font-size:${fs}px;white-space:nowrap;">${hm}${c.hour12 ? `<small>${ampm}</small>` : ''}</div>
        </div>
        ${c.datePos === 'top' ? '' : dateHtml}
        ${c.motto ? `<div class="cdw-clock-motto" style="font-size:${Math.max(11, Math.round(fs * 0.17))}px">${escHtml(c.motto)}</div>` : ''}
      </div>
    `;
    const wrapEl = body.querySelector('.cdw-clock-time-wrap');
    applyClockDepthMask(wrapEl, hasDepth ? cachedMask.png : '');
  }

  const MUSIC_MODE_LABEL = { seq: '顺序播放', shuffle: '随机播放', one: '单曲循环' };
  function fmtSec(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function musicLayoutOf(dim) {
    const w = dim.w, h = dim.h;
    if (w >= 500 && h >= 275 && h <= w * 0.92) return 'landscape';
    if (h >= 245 && (w < 500 || h > w * 0.92)) return 'portrait';
    if (w >= 440) return 'wide';
    return 'compact';
  }
  function updateMusicLive(body, layout) {
    const dur = Math.max(0, Number(latestMedia.dur) || 0);
    const pos = Math.max(0, Math.min(dur || 99999, Number(latestMedia.pos) || 0));
    const pct = dur > 0 ? Math.max(0, Math.min(100, (pos / dur) * 100)) : 0;
    const playBtn = body.querySelector('[data-mc="toggle"]');
    if (playBtn) playBtn.innerHTML = latestMedia.playing ? SVG.pause : SVG.play;
    const modeBtn = body.querySelector('.cdw-mp-mode');
    if (modeBtn) modeBtn.textContent = MUSIC_MODE_LABEL[latestMedia.mode] || '顺序播放';
    if (musicSeekingCard !== body) {
      const fill = body.querySelector('.cdw-mp-fill');
      const thumb = body.querySelector('.cdw-mp-thumb');
      if (fill) fill.style.width = pct.toFixed(2) + '%';
      if (thumb) thumb.style.left = pct.toFixed(2) + '%';
      const curEl = body.querySelector('.cdw-mp-cur');
      const durEl = body.querySelector('.cdw-mp-dur');
      if (curEl) curEl.textContent = fmtSec(pos);
      if (durEl) durEl.textContent = dur > 0 ? fmtSec(dur) : '--:--';
    }
    const lines = latestMediaLyrics.lines || [];
    const idx = (typeof latestMedia.lyricIdx === 'number' && latestMedia.lyricIdx >= 0) ? latestMedia.lyricIdx : -1;
    const oneLine = body.querySelector('.cdw-mp-curlyric');
    if (oneLine) {
      oneLine.textContent = (idx >= 0 && lines[idx]) ? lines[idx].text : (lines.length ? lines[0].text : '暂无歌词');
    }
    const lyrBox = body.querySelector('.cdw-mp-lyrics');
    if (lyrBox) {
      const rows = lyrBox.querySelectorAll('.cdw-mp-lline');
      if (rows.length) {
        const activeIdx = idx >= 0 ? Math.min(idx, rows.length - 1) : 0;
        const prevIdx = lyrBox.dataset.activeIdx;
        rows.forEach((row, i) => {
          const dist = Math.abs(i - activeIdx);
          row.classList.toggle('now', i === activeIdx);
          row.classList.toggle('near', dist === 1);
          row.classList.toggle('far', dist >= 2);
        });
        // 仅在歌词行真正切换（或首次渲染）时居中滚动，暂停或未切句时绝不重复滚动
        if (prevIdx !== String(activeIdx)) {
          lyrBox.dataset.activeIdx = String(activeIdx);
          const activeEl = rows[activeIdx];
          if (activeEl) {
            const targetTop = Math.max(0, activeEl.offsetTop - (lyrBox.clientHeight - activeEl.offsetHeight) / 2);
            lyrBox.scrollTo({ top: targetTop, behavior: prevIdx == null ? 'auto' : (layout === 'landscape' || layout === 'portrait' ? 'smooth' : 'auto') });
          }
        }
      }
    }
  }
  function renderMusicWidget(card, body, inst, dim) {
    const c = inst.cfg || {};
    const layout = musicLayoutOf(dim);
    const st = musicSearchState.get(inst.id) || { panel: 'lyrics', q: '', songs: [], loading: false };
    if (!st.panel) st.panel = 'lyrics';
    musicSearchState.set(inst.id, st);
    const isFull = layout === 'landscape' || layout === 'portrait';
    if (!isFull && st.panel !== 'lyrics') st.panel = 'lyrics';

    const lines = latestMediaLyrics.lines || [];
    const qLen = latestMediaQueue.length;
    const pIdx = typeof latestMedia.playingIndex === 'number' ? latestMedia.playingIndex : -1;
    const structKey = [
      layout, latestMedia.title || '', latestMedia.sub || '', latestMedia.art || '',
      latestMedia.lyricsKey || '', lines.length, c.showArt !== false ? 1 : 0, c.showCtrls !== false ? 1 : 0,
      st.panel, st.panel === 'queue' ? `${qLen}:${pIdx}` : '',
    ].join('§');

    if (body.dataset.musicKey === structKey && body.querySelector('.cdw-mp-root')) {
      updateMusicLive(body, layout);
      return;
    }
    body.dataset.musicKey = structKey;

    const artHtml = c.showArt !== false
      ? `<div class="cdw-mp-art">${latestMedia.art ? `<img src="${latestMedia.art}" alt="">` : SVG.play}</div>`
      : '';
    const ctrlsHtml = c.showCtrls !== false
      ? `<div class="cdw-mp-ctrls">
           <button data-mc="prev" type="button" aria-label="上一首">${SVG.prev}</button>
           <button data-mc="toggle" type="button" class="play" aria-label="播放暂停">${latestMedia.playing ? SVG.pause : SVG.play}</button>
           <button data-mc="next" type="button" aria-label="下一首">${SVG.next}</button>
         </div>`
      : '';
    const progressHtml = `
      <div class="cdw-mp-prog-wrap">
        <div class="cdw-mp-track" role="slider" aria-label="播放进度">
          <div class="cdw-mp-fill"></div>
          <div class="cdw-mp-thumb"></div>
        </div>
        <div class="cdw-mp-times"><span class="cdw-mp-cur">0:00</span><span class="cdw-mp-dur">--:--</span></div>
      </div>`;

    if (layout === 'compact') {
      body.innerHTML = `
        <div class="cdw-mp-root cdw-mp-compact">
          <div class="cdw-mp-row">
            ${artHtml}
            <div class="cdw-mp-meta">
              <div class="cdw-mp-title">${escHtml(latestMedia.title || '未在播放')}</div>
              <div class="cdw-mp-sub">${escHtml(latestMedia.sub || '放大卡片可展开完整播放器与歌词')}</div>
              ${ctrlsHtml}
            </div>
          </div>
          <div class="cdw-mp-mini-bar"><div class="cdw-mp-fill"></div></div>
        </div>`;
    } else if (layout === 'wide') {
      body.innerHTML = `
        <div class="cdw-mp-root cdw-mp-wide">
          <div class="cdw-mp-row">
            ${artHtml}
            <div class="cdw-mp-meta">
              <div class="cdw-mp-head-inline">
                <div class="cdw-mp-title">${escHtml(latestMedia.title || '未在播放')}</div>
                <button type="button" class="cdw-mp-pill cdw-mp-mode" title="切换播放模式">${MUSIC_MODE_LABEL[latestMedia.mode] || '顺序播放'}</button>
              </div>
              <div class="cdw-mp-sub">${escHtml(latestMedia.sub || '打开播放器开始听歌')}</div>
              <div class="cdw-mp-curlyric"></div>
            </div>
            ${ctrlsHtml}
          </div>
          ${progressHtml}
        </div>`;
    } else {
      let rightPanelHtml = '';
      if (st.panel === 'search') {
        rightPanelHtml = `<div class="cdw-mp-search-pane">
             <div class="cdw-mp-sbar">
               <input class="cdw-mp-sinp" type="text" placeholder="搜索本机 / NAS 歌曲、歌手…" value="${escHtml(st.q || '')}">
               <button type="button" class="cdw-mp-sclose" aria-label="返回歌词">${SVG.close}</button>
             </div>
             <div class="cdw-mp-slist"></div>
           </div>`;
      } else if (st.panel === 'queue') {
        rightPanelHtml = `<div class="cdw-mp-queue-pane">
             <div class="cdw-mp-qhead">
               <span>播放列表${qLen ? ' · ' + qLen + ' 首' : ''}</span>
               <button type="button" class="cdw-mp-sclose" aria-label="返回歌词">${SVG.close}</button>
             </div>
             <div class="cdw-mp-slist cdw-mp-qlist"></div>
           </div>`;
      } else {
        rightPanelHtml = `<div class="cdw-mp-lyrics${lines.length ? ' has-lines' : ''}">${lines.length
            ? lines.map((l, i) => `<div class="cdw-mp-lline" data-lt="${l.t}" data-li="${i}">${escHtml(l.text || ' ')}${l.tr ? `<small class="cdw-mp-ltr">${escHtml(l.tr)}</small>` : ''}</div>`).join('')
            : '<div class="cdw-mp-lempty">暂无同步歌词 · 点右上角搜索或播放列表切歌</div>'
          }</div>`;
      }

      body.innerHTML = `
        <div class="cdw-mp-root cdw-mp-${layout}">
          <div class="cdw-mp-top">
            <span class="cdw-mp-badge">正在播放</span>
            <div class="cdw-mp-top-acts">
              <button type="button" class="cdw-mp-icon-btn cdw-mp-sbtn${st.panel === 'search' ? ' on' : ''}" title="搜索歌曲">${SVG.search}</button>
              <button type="button" class="cdw-mp-pill cdw-mp-mode" title="切换播放模式">${MUSIC_MODE_LABEL[latestMedia.mode] || '顺序播放'}</button>
              <button type="button" class="cdw-mp-icon-btn cdw-mp-plbtn${st.panel === 'queue' ? ' on' : ''}" title="播放列表">${SVG.list}</button>
            </div>
          </div>
          <div class="cdw-mp-main">
            <div class="cdw-mp-left">
              ${artHtml}
              <div class="cdw-mp-title">${escHtml(latestMedia.title || '未在播放')}</div>
              <div class="cdw-mp-sub">${escHtml(latestMedia.sub || '点右上角搜索歌曲开始播放')}</div>
            </div>
            <div class="cdw-mp-right">${rightPanelHtml}</div>
          </div>
          <div class="cdw-mp-foot">
            ${progressHtml}
            ${ctrlsHtml}
          </div>
        </div>`;
    }

    body.querySelectorAll('[data-mc]').forEach((b) => {
      bindWidgetClick(b, () => {
        const cmd = b.dataset.mc;
        const mapAct = { prev: 'media-prev', toggle: 'media-play', next: 'media-next' };
        if (mapAct[cmd]) g.desktopAction?.({ type: mapAct[cmd] });
      });
    });
    const modeBtn = body.querySelector('.cdw-mp-mode');
    if (modeBtn) bindWidgetClick(modeBtn, () => g.desktopAction?.({ type: 'media-mode' }));
    const plBtn = body.querySelector('.cdw-mp-plbtn');
    if (plBtn) {
      bindWidgetClick(plBtn, () => {
        st.panel = st.panel === 'queue' ? 'lyrics' : 'queue';
        body.dataset.musicKey = '';
        renderMusicWidget(card, body, inst, dim);
      });
    }
    const sBtn = body.querySelector('.cdw-mp-sbtn');
    if (sBtn) {
      bindWidgetClick(sBtn, () => {
        st.panel = st.panel === 'search' ? 'lyrics' : 'search';
        body.dataset.musicKey = '';
        renderMusicWidget(card, body, inst, dim);
        if (st.panel === 'search') setTimeout(() => body.querySelector('.cdw-mp-sinp')?.focus(), 20);
      });
    }
    const sClose = body.querySelector('.cdw-mp-sclose');
    if (sClose) {
      bindWidgetClick(sClose, () => {
        st.panel = 'lyrics';
        body.dataset.musicKey = '';
        renderMusicWidget(card, body, inst, dim);
      });
    }

    body.querySelectorAll('.cdw-mp-lline').forEach((row) => {
      bindWidgetClick(row, () => {
        const t = Number(row.dataset.lt);
        if (Number.isFinite(t) && t >= 0) g.desktopAction?.({ type: 'media-seek', sec: t });
      });
    });

    const track = body.querySelector('.cdw-mp-track');
    if (track) {
      let seekPid = null;
      const calcRatio = (clientX) => {
        const r = track.getBoundingClientRect();
        return Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
      };
      const applyPreview = (ratio) => {
        const dur = Math.max(0, Number(latestMedia.dur) || 0);
        const fill = body.querySelector('.cdw-mp-fill');
        const thumb = body.querySelector('.cdw-mp-thumb');
        const curEl = body.querySelector('.cdw-mp-cur');
        if (fill) fill.style.width = (ratio * 100).toFixed(2) + '%';
        if (thumb) thumb.style.left = (ratio * 100).toFixed(2) + '%';
        if (curEl && dur > 0) curEl.textContent = fmtSec(ratio * dur);
      };
      track.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        seekPid = e.pointerId;
        musicSeekingCard = body;
        try { track.setPointerCapture(e.pointerId); } catch (_) {}
        if (isDesktop) g.desktopSetMouse?.(false);
        applyPreview(calcRatio(e.clientX));
      });
      track.addEventListener('pointermove', (e) => {
        if (seekPid === null || e.pointerId !== seekPid) return;
        e.stopPropagation();
        applyPreview(calcRatio(e.clientX));
      });
      const finishSeek = (e, commit) => {
        if (seekPid === null) return;
        try { track.releasePointerCapture(seekPid); } catch (_) {}
        seekPid = null;
        if (musicSeekingCard === body) musicSeekingCard = null;
        if (isDesktop) g.desktopSetMouse?.(true);
        if (commit && e) {
          const dur = Math.max(0, Number(latestMedia.dur) || 0);
          if (dur > 0) g.desktopAction?.({ type: 'media-seek', sec: calcRatio(e.clientX) * dur });
        }
      };
      track.addEventListener('pointerup', (e) => finishSeek(e, true));
      track.addEventListener('pointercancel', (e) => finishSeek(e, false));
    }

    if (st.panel === 'search') {
      const inp = body.querySelector('.cdw-mp-sinp');
      const slist = body.querySelector('.cdw-mp-slist');
      let sTimer = 0;
      const renderSongs = () => {
        if (!slist || !slist.isConnected) return;
        slist.replaceChildren();
        if (st.loading) { slist.innerHTML = '<div class="cdw-mp-sempty">正在搜索曲库…</div>'; return; }
        if (!st.q.trim()) { slist.innerHTML = '<div class="cdw-mp-sempty">输入歌名、歌手或专辑名搜索本机 / NAS 曲库</div>'; return; }
        if (!st.songs.length) { slist.innerHTML = '<div class="cdw-mp-sempty">未找到匹配歌曲</div>'; return; }
        st.songs.slice(0, 24).forEach((s) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'cdw-mp-sitem';
          const title = s.title || s.name || '未知歌曲';
          const sub = [s.artist, s.album].filter(Boolean).join(' · ') || '本机 / NAS 音乐';
          item.innerHTML = `<strong>${escHtml(title)}</strong><small>${escHtml(sub)}</small>`;
          item.addEventListener('mousedown', (e) => e.preventDefault());
          bindWidgetClick(item, () => {
            g.desktopAction?.({ type: 'media-play-song', song: s, queue: st.songs.slice(0, 50) });
            st.panel = 'lyrics';
            body.dataset.musicKey = '';
            renderMusicWidget(card, body, inst, dim);
            desktopToast('正在播放：' + title);
          });
          slist.appendChild(item);
        });
      };
      const doQuery = async (q) => {
        st.q = q;
        const trimmed = q.trim();
        if (!trimmed) { st.songs = []; st.loading = false; renderSongs(); return; }
        const ql = trimmed.toLowerCase();
        // 先即时匹配当前曲库，再合并全盘/NAS 搜索结果
        const localHits = latestMediaQueue
          .map((s, idx) => Object.assign({}, s, { _qIdx: typeof s.idx === 'number' ? s.idx : idx }))
          .filter((s) => `${s.title || ''} ${s.artist || ''} ${s.album || ''}`.toLowerCase().includes(ql))
          .slice(0, 20);
        st.songs = localHits;
        st.loading = !localHits.length;
        renderSongs();
        try {
          const r = await g.searchAll?.(trimmed);
          if (st.q.trim() !== trimmed) return;
          const remote = Array.isArray(r?.songs) ? r.songs : [];
          const seen = new Set(localHits.map((x) => `${(x.title || '').toLowerCase()}|${(x.artist || '').toLowerCase()}`));
          const merged = [...localHits];
          for (const rs of remote) {
            const k = `${(rs.title || rs.name || '').toLowerCase()}|${(rs.artist || '').toLowerCase()}`;
            if (!seen.has(k)) { seen.add(k); merged.push(rs); }
          }
          st.songs = merged.slice(0, 24);
        } catch (_) {}
        st.loading = false;
        renderSongs();
      };
      if (inp) {
        inp.addEventListener('pointerdown', (e) => e.stopPropagation());
        inp.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Escape') { st.panel = 'lyrics'; body.dataset.musicKey = ''; renderMusicWidget(card, body, inst, dim); }
          else if (e.key === 'Enter' && st.songs.length) {
            const first = st.songs[0];
            g.desktopAction?.({ type: 'media-play-song', song: first, queue: st.songs.slice(0, 50) });
            st.panel = 'lyrics'; body.dataset.musicKey = ''; renderMusicWidget(card, body, inst, dim);
          }
        });
        inp.addEventListener('input', () => {
          clearTimeout(sTimer);
          sTimer = setTimeout(() => doQuery(inp.value), 180);
        });
      }
      renderSongs();
    } else if (st.panel === 'queue') {
      const qlist = body.querySelector('.cdw-mp-qlist');
      if (qlist) {
        qlist.replaceChildren();
        if (!latestMediaQueue.length) {
          qlist.innerHTML = '<div class="cdw-mp-sempty">当前播放列表为空 · 点右上角搜索即可点播曲库</div>';
        } else {
          let activeBtn = null;
          latestMediaQueue.forEach((s, i) => {
            const isNow = i === pIdx;
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'cdw-mp-sitem cdw-mp-qitem' + (isNow ? ' now' : '');
            const sub = [s.artist, s.album].filter(Boolean).join(' · ') || '本机 / NAS 音乐';
            item.innerHTML = `<strong>${isNow ? '▶ ' : ''}${escHtml(s.title)}</strong><small>${escHtml(sub)}</small>`;
            bindWidgetClick(item, () => {
              g.desktopAction?.({ type: 'media-play-index', index: typeof s.idx === 'number' ? s.idx : i });
              desktopToast('正在播放：' + s.title);
            });
            qlist.appendChild(item);
            if (isNow) activeBtn = item;
          });
          if (activeBtn) {
            requestAnimationFrame(() => {
              try { activeBtn.scrollIntoView({ block: 'center' }); } catch (_) {}
            });
          }
        }
      }
    }

    updateMusicLive(body, layout);
  }

  function renderWidgetContent(card, inst) {
    const c = inst.cfg || {};
    const dim = dimOf(inst);
    const sc = scaleOf(inst, dim);
    const isNote = String(c.bg || '').startsWith('note-');
    // 统一跟随整张壁纸的整体明暗取样，挪动小组件位置绝不会变色
    const isAutoLight = (c.colorMode || 'auto') === 'auto' && !isNote && wallpaperIsLight;
    const fRaw = String(c.font || 'Microsoft YaHei UI');
    card.style.fontFamily = fRaw.includes(',') ? fRaw : `"${fRaw}", "Microsoft YaHei UI", sans-serif`;
    card.style.opacity = String(Math.max(0.3, Math.min(1, Number(c.opacity ?? 100) / 100)));
    const curBg = ['clear', 'glass', 'frosted', 'swatch', 'note-yellow', 'note-blue', 'note-green', 'note-pink', 'note-white'].includes(c.bg) ? c.bg : 'glass';
    card.dataset.bg = curBg;
    if (curBg === 'swatch') {
      const hex = c.swatchColor || '#3b82f6';
      card.style.setProperty('--swatch-bg', hex);
    } else {
      card.style.removeProperty('--swatch-bg');
    }
    card.style.color = isNote ? (c.bg === 'note-white' ? '#0f172a' : (c.color || '#1e293b')) : ((c.colorMode || 'auto') === 'auto' ? (isAutoLight ? '#0f172a' : '#ffffff') : (c.color || '#ffffff'));
    card.style.setProperty('--w-scale', sc.toFixed(3));
    card.style.fontSize = Math.round(13 * sc) + 'px';
    card.dataset.lightBg = isAutoLight ? '1' : '0';

    let body = card.querySelector('.cdw-body');
    if (!body) { body = document.createElement('div'); body.className = 'cdw-body'; card.prepend(body); }

    if (inst.type === 'clock') {
      renderClockBody(body, inst, dim);
    } else if (inst.type === 'hardware') {
      const cpu = Math.round(latestStats.cpu || 0);
      const cpuT = latestStats.cpuTemp > 0 ? `${latestStats.cpuTemp}°C` : '';
      const mem = Math.round(latestStats.mem || 0);
      const hasGpu = latestStats.gpu >= 0;
      const gpu = hasGpu ? Math.round(latestStats.gpu) : 0;
      const gpuT = latestStats.gpuTemp > 0 ? `${latestStats.gpuTemp}°C` : '';
      const theme = c.barTheme || 'multi';
      const cCpu = theme === 'mono' ? 'currentColor' : theme === 'accent' ? 'var(--accent,#3b82f6)' : '#60a5fa';
      const cMem = theme === 'mono' ? 'currentColor' : theme === 'accent' ? 'var(--accent,#3b82f6)' : '#34d399';
      const cGpu = theme === 'mono' ? 'currentColor' : theme === 'accent' ? 'var(--accent,#3b82f6)' : '#a78bfa';
      const netDown = fmtNet(latestStats.netDown ?? latestStats.net ?? 0);
      const netUp = fmtNet(latestStats.netUp ?? 0);
      body.innerHTML = `
        <div class="cdw-head"><span>硬件监控</span></div>
        <div class="cdw-bars">
          ${c.showCpu !== false ? `<div class="cdw-bar-row"><span>CPU</span><div class="cdw-bar"><i style="width:${cpu}%;background:${cCpu}"></i></div><b>${cpu}%${cpuT ? ' · ' + cpuT : ''}</b></div>` : ''}
          ${c.showMem !== false ? `<div class="cdw-bar-row"><span>内存</span><div class="cdw-bar"><i style="width:${mem}%;background:${cMem}"></i></div><b>${mem}%</b></div>` : ''}
          ${c.showGpu !== false ? `<div class="cdw-bar-row"><span>GPU</span><div class="cdw-bar"><i style="width:${gpu}%;background:${cGpu}"></i></div><b>${hasGpu ? (gpu + '%' + (gpuT ? ' · ' + gpuT : '')) : '未检测'}</b></div>` : ''}
        </div>
        ${c.showNet !== false ? `<div class="cdw-net-row"><span>↓ ${netDown}</span><span>↑ ${netUp}</span></div>` : ''}
      `;
    } else if (inst.type === 'music') {
      renderMusicWidget(card, body, inst, dim);
    } else if (inst.type === 'folders') {
      const rootDir = getFolderBoxRoot(c);
      const isBound = !!rootDir;
      let curDir = rootDir;
      if (isBound) {
        const nav = folderNavMap.get(inst.id);
        if (nav && (normWinPath(nav) === normWinPath(rootDir) || isSubPathOf(nav, rootDir))) curDir = nav;
        else folderNavMap.delete(inst.id);
      } else {
        folderNavMap.delete(inst.id);
      }
      const inSubDir = isBound && isSubPathOf(curDir, rootDir);
      const baseTitle = (c.title && String(c.title).trim()) || (isBound ? pathBaseName(rootDir) : '文件收纳盒');
      const headerTitle = inSubDir ? pathBaseName(curDir) : baseTitle;
      const iconSz = ['sm', 'md', 'lg'].includes(c.iconSize) ? c.iconSize : 'md';
      const dropMode = c.dropMode === 'move' ? 'move' : 'copy';
      const collectionItems = Array.isArray(c.items) ? c.items.filter((x) => x && x.path) : [];

      body.innerHTML = `
        <div class="cdw-box-head">
          <div class="cdw-box-left">
            <span class="cdw-box-title" title="${escHtml(isBound ? curDir : baseTitle)}">${escHtml(headerTitle)}</span>
            <span class="cdw-box-count"></span>
          </div>
          <div class="cdw-box-acts"></div>
        </div>
        <div class="cdw-file-grid sz-${iconSz}"></div>
      `;

      const leftEl = body.querySelector('.cdw-box-left');
      const titleEl = body.querySelector('.cdw-box-title');
      const countEl = body.querySelector('.cdw-box-count');
      const actsEl = body.querySelector('.cdw-box-acts');
      const listEl = body.querySelector('.cdw-file-grid');

      const rerenderThisCard = () => {
        const liveInst = instances.find((x) => x.id === inst.id) || inst;
        renderWidgetContent(card, liveInst);
      };

      const pickAndBindFolder = async () => {
        const p = await g.appCustomPickFolder?.();
        if (!p) return;
        folderNavMap.delete(inst.id);
        updateInstance(inst.id, { cfg: { folderPath: p, activeDir: '', dirs: [] } });
        desktopToast('已绑定文件夹：' + pathBaseName(p));
      };

      const addPathsToCollection = async (rawPaths) => {
        const paths = Array.isArray(rawPaths) ? rawPaths.filter(Boolean) : [];
        if (!paths.length) return;
        const stated = await g.fileStatList?.(paths).catch(() => []) || [];
        const addList = stated.length ? stated : paths.map((p) => ({ name: pathBaseName(p), path: p, isDir: false }));
        const liveInst = instances.find((x) => x.id === inst.id);
        const curItems = Array.isArray(liveInst?.cfg?.items) ? liveInst.cfg.items.filter((x) => x && x.path) : [];
        const seen = new Set(curItems.map((x) => normWinPath(x.path)));
        let added = 0;
        const next = [...curItems];
        for (const it of addList) {
          const k = normWinPath(it.path);
          if (!k || seen.has(k)) continue;
          seen.add(k);
          next.push({ name: it.name || pathBaseName(it.path), path: it.path, isDir: !!it.isDir });
          added++;
        }
        if (added > 0) {
          updateInstance(inst.id, { cfg: { items: next } });
          desktopToast(`已收纳 ${added} 项到「${baseTitle}」`);
        } else {
          desktopToast('所选项目已在收纳盒中');
        }
      };

      const pickFilesForCollection = async () => {
        const picked = await g.filePickItems?.();
        if (!Array.isArray(picked) || !picked.length) return;
        await addPathsToCollection(picked.map((x) => x.path));
      };

      const pickFoldersForCollection = async () => {
        const picked = await g.filePickFolders?.();
        if (!Array.isArray(picked) || !picked.length) return;
        await addPathsToCollection(picked.map((x) => x.path));
      };

      const makeActBtn = (svgHtml, tip, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cdw-box-act';
        b.title = tip;
        b.setAttribute('aria-label', tip);
        b.innerHTML = svgHtml;
        bindWidgetClick(b, fn);
        return b;
      };

      if (inSubDir) {
        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'cdw-box-back';
        backBtn.title = '返回上一级目录';
        backBtn.setAttribute('aria-label', '返回上一级目录');
        backBtn.innerHTML = SVG.back;
        bindWidgetClick(backBtn, () => {
          const up = parentDirOf(curDir, rootDir);
          if (normWinPath(up) === normWinPath(rootDir)) folderNavMap.delete(inst.id);
          else folderNavMap.set(inst.id, up);
          rerenderThisCard();
        });
        leftEl.prepend(backBtn);
      }

      if (isBound) {
        titleEl.ondblclick = (e) => { e.stopPropagation(); g.paletteOpen?.(curDir); };
        actsEl.appendChild(makeActBtn(SVG.refresh, '刷新目录内容', async () => {
          await loadFolderEntries(curDir, true);
          rerenderThisCard();
          desktopToast('已刷新目录');
        }));
        actsEl.appendChild(makeActBtn(SVG.ext, '在资源管理器中打开', () => { g.paletteOpen?.(curDir); }));
        actsEl.appendChild(makeActBtn(SVG.folder, '更换绑定文件夹', pickAndBindFolder));
      } else {
        actsEl.appendChild(makeActBtn(SVG.plus, '添加文件到集合', pickFilesForCollection));
        actsEl.appendChild(makeActBtn(SVG.folderPlus, '添加文件夹到集合', pickFoldersForCollection));
        actsEl.appendChild(makeActBtn(SVG.folder, '切换为绑定单个目录', pickAndBindFolder));
      }

      const IMG_EXT = /\.(png|jpe?g|webp|gif|bmp|ico)$/i;
      const extBadge = (name) => {
        const m = String(name || '').match(/\.([a-z0-9]{1,5})$/i);
        return m ? m[1].toUpperCase() : 'FILE';
      };
      const extColor = (ext) => {
        if (/^(PDF)$/.test(ext)) return '#ef4444';
        if (/^(DOC|DOCX|WPS|RTF)$/.test(ext)) return '#2563eb';
        if (/^(XLS|XLSX|CSV)$/.test(ext)) return '#16a34a';
        if (/^(PPT|PPTX)$/.test(ext)) return '#ea580c';
        if (/^(ZIP|RAR|7Z|TAR|GZ)$/.test(ext)) return '#d97706';
        if (/^(MP4|MKV|MOV|AVI|WMV)$/.test(ext)) return '#7c3aed';
        if (/^(MP3|FLAC|WAV|AAC|OGG)$/.test(ext)) return '#ec4899';
        if (/^(EXE|MSI|LNK)$/.test(ext)) return '#0284c7';
        return '#64748b';
      };

      const renderFileTiles = (entries) => {
        listEl.replaceChildren();
        const items = Array.isArray(entries) ? entries : [];
        countEl.textContent = items.length ? String(items.length) : '';
        if (!items.length) {
          const empty = document.createElement('div');
          empty.className = 'cdw-fempty-box';
          if (isBound) {
            empty.innerHTML = `<div class="cdw-fempty-ic">${SVG.folder}</div><div class="cdw-fempty-title">此文件夹暂无内容</div><div class="cdw-fempty-sub">可直接把文件拖入此处（${dropMode === 'move' ? '移动' : '复制'}到目录）</div>`;
          } else {
            empty.innerHTML = `<div class="cdw-fempty-ic">${SVG.box}</div><div class="cdw-fempty-title">拖入任意文件、快捷方式或文件夹</div><div class="cdw-fempty-sub">支持同时收纳文件与文件夹，不移动原路径</div><div class="cdw-fempty-btns"></div>`;
            const btns = empty.querySelector('.cdw-fempty-btns');
            const bPick = document.createElement('button');
            bPick.type = 'button'; bPick.className = 'cdw-fempty-btn primary';
            bPick.textContent = '+ 添加文件';
            bindWidgetClick(bPick, pickFilesForCollection);
            const bPickDir = document.createElement('button');
            bPickDir.type = 'button'; bPickDir.className = 'cdw-fempty-btn';
            bPickDir.textContent = '+ 添加文件夹';
            bindWidgetClick(bPickDir, pickFoldersForCollection);
            const bBind = document.createElement('button');
            bBind.type = 'button'; bBind.className = 'cdw-fempty-btn';
            bBind.textContent = '绑定目录';
            bindWidgetClick(bBind, pickAndBindFolder);
            btns.append(bPick, bPickDir, bBind);
          }
          listEl.appendChild(empty);
          return;
        }
        items.slice(0, 80).forEach((f) => {
          const tile = document.createElement('div');
          tile.className = 'cdw-ftile';
          tile.setAttribute('role', 'button');
          tile.tabIndex = 0;
          const label = displayFileName(f.name, !!f.isDir);
          tile.title = f.name + (f.isDir ? (isBound ? '\n点击进入子文件夹' : '\n点击打开文件夹') : '\n点击打开');

          const thumb = document.createElement('div');
          const isImg = !f.isDir && IMG_EXT.test(f.name || '');
          if (f.isDir) {
            // 文件夹直接使用高清 Win11 风格文件夹矢量图标，规避 Electron Windows app.getFileIcon 对目录误返硬盘图标的问题
            thumb.className = 'cdw-fthumb dir';
            thumb.innerHTML = SVG.winFolder;
          } else if (isImg) {
            thumb.className = 'cdw-fthumb img';
            const u = 'file:///' + String(f.path).replace(/\\/g, '/').replace(/#/g, '%23').replace(/\?/g, '%3F');
            thumb.innerHTML = `<img src="${u}" alt="" loading="lazy">`;
          } else {
            const cachedIcon = FILE_ICON_CACHE.get(String(f.path || '').toLowerCase());
            if (cachedIcon) {
              thumb.className = 'cdw-fthumb native';
              thumb.innerHTML = `<img class="cdw-ficon-img" src="${cachedIcon}" alt="">`;
            } else {
              const ext = extBadge(f.name);
              thumb.className = 'cdw-fthumb doc';
              thumb.innerHTML = `<span class="cdw-fbadge" style="background:${extColor(ext)}">${escHtml(ext)}</span>`;
            }
            if (!cachedIcon && f.path) {
              fetchFileIcon(f.path).then((iconUrl) => {
                if (!iconUrl || !thumb.isConnected) return;
                thumb.className = 'cdw-fthumb native';
                thumb.innerHTML = `<img class="cdw-ficon-img" src="${iconUrl}" alt="">`;
              });
            }
          }

          const nameEl = document.createElement('span');
          nameEl.className = 'cdw-fname';
          nameEl.textContent = label;
          tile.append(thumb, nameEl);

          if (!isBound) {
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'cdw-fdel';
            del.title = '从收纳盒移除（不删除原文件）';
            del.setAttribute('aria-label', '从收纳盒移除');
            del.innerHTML = SVG.close;
            bindWidgetClick(del, () => {
              const liveInst = instances.find((x) => x.id === inst.id);
              const cur = Array.isArray(liveInst?.cfg?.items) ? liveInst.cfg.items : [];
              const next = cur.filter((x) => normWinPath(x.path) !== normWinPath(f.path));
              updateInstance(inst.id, { cfg: { items: next } });
              desktopToast('已移出收纳盒（原文件保留）');
            });
            tile.appendChild(del);
          }

          bindWidgetClick(tile, (e) => {
            if (e && e.target && e.target.closest && e.target.closest('.cdw-fdel')) return;
            if (isBound && f.isDir) {
              folderNavMap.set(inst.id, f.path);
              rerenderThisCard();
            } else {
              g.paletteOpen?.(f.path);
            }
          });
          tile.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault(); e.stopPropagation();
              if (isBound && f.isDir) { folderNavMap.set(inst.id, f.path); rerenderThisCard(); }
              else g.paletteOpen?.(f.path);
            }
          });
          listEl.appendChild(tile);
        });
      };

      if (isBound) {
        if (folderFilesCache.has(curDir)) renderFileTiles(folderFilesCache.get(curDir));
        else {
          listEl.innerHTML = '<div class="cdw-fempty">正在读取目录…</div>';
          loadFolderEntries(curDir).then((entries) => { if (listEl.isConnected) renderFileTiles(entries); });
        }
      } else {
        renderFileTiles(collectionItems);
      }

      // 拖放提示遮罩层（空盒/非空盒、集合/绑定双模式全量支持）
      let dropOverlay = card.querySelector('.cdw-drop-overlay');
      if (!dropOverlay) {
        dropOverlay = document.createElement('div');
        dropOverlay.className = 'cdw-drop-overlay';
        card.appendChild(dropOverlay);
      }
      dropOverlay.textContent = isBound
        ? `松开以${dropMode === 'move' ? '移动' : '复制'}到「${pathBaseName(curDir)}」`
        : `松开以加入「${baseTitle}」`;

      let dragDepth = 0;
      card.ondragenter = (e) => {
        e.preventDefault(); e.stopPropagation();
        dragDepth++;
        card.classList.add('cdw-drop-over');
      };
      card.ondragover = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = (isBound && dropMode === 'move') ? 'move' : 'copy';
        card.classList.add('cdw-drop-over');
      };
      card.ondragleave = (e) => {
        e.stopPropagation();
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0 || !card.contains(e.relatedTarget)) {
          dragDepth = 0;
          card.classList.remove('cdw-drop-over');
        }
      };
      card.ondrop = async (e) => {
        e.preventDefault(); e.stopPropagation();
        dragDepth = 0;
        card.classList.remove('cdw-drop-over');
        const paths = Array.from(e.dataTransfer?.files || []).map((f) => g.filePath?.(f) || f.path).filter(Boolean);
        if (!paths.length) return;
        if (isBound) {
          const r = await g.fileCopyToDir?.(paths, curDir, dropMode);
          if (r && r.ok) {
            const fresh = await loadFolderEntries(curDir, true);
            if (listEl.isConnected) renderFileTiles(fresh);
            desktopToast(`已${dropMode === 'move' ? '移动' : '复制'} ${r.count || paths.length} 项到「${pathBaseName(curDir)}」`);
          } else {
            desktopToast((r && r.error) || '文件放入失败');
          }
        } else {
          await addPathsToCollection(paths);
        }
      };
    } else if (inst.type === 'quick') {
      const enabled = Array.isArray(c.tiles) ? c.tiles : ['wifi', 'bt', 'mic', 'mute', 'screenshot', 'lock'];
      const refreshQuickCards = () => {
        if (!isDesktop || dragState) return;
        document.querySelectorAll('.cdw-card[data-type="quick"]').forEach((qc) => {
          const qi = instances.find((x) => x.id === qc.dataset.id);
          if (qi) renderWidgetContent(qc, qi);
        });
      };
      const map = {
        wifi: {
          label: latestHw.wifi === null ? '网络' : (latestHw.wifi ? 'Wi-Fi 开' : 'Wi-Fi'),
          icon: SVG.wifi, on: latestHw.wifi === true,
          run: async () => {
            const r = await g.hwWifi?.();
            if (!r || !r.ok) {
              g.power?.('net');
              desktopToast('当前无无线网卡，已打开网络设置');
            } else {
              latestHw.wifi = !!r.on;
              refreshQuickCards();
              desktopToast(latestHw.wifi ? 'Wi-Fi 已开启' : 'Wi-Fi 已关闭');
              setTimeout(refreshHw, 300);
            }
          },
        },
        bt: {
          label: latestHw.bt === true ? '蓝牙 开' : '蓝牙',
          icon: SVG.bt, on: latestHw.bt === true,
          run: async () => {
            const r = await g.hwBt?.();
            if (!r || !r.ok) {
              g.openExternal?.('ms-settings:bluetooth');
              desktopToast('已打开蓝牙设置');
            } else {
              latestHw.bt = !!r.on;
              refreshQuickCards();
              desktopToast(latestHw.bt ? '蓝牙已开启' : '蓝牙已关闭');
              setTimeout(refreshHw, 300);
            }
          },
        },
        mic: {
          label: latestHw.micMuted === true ? '麦已静音' : '麦克风',
          icon: latestHw.micMuted === true ? SVG.micOff : SVG.mic,
          on: latestHw.micMuted === false,
          run: async () => {
            const r = await g.hwMic?.('toggle');
            if (r && typeof r.micMuted === 'boolean') {
              latestHw.micMuted = r.micMuted;
              refreshQuickCards();
              desktopToast(r.micMuted ? '麦克风已静音' : '麦克风已开启');
              setTimeout(refreshHw, 300);
            } else {
              g.openExternal?.('ms-settings:sound');
              desktopToast('未检测到可用麦克风，已打开声音设置');
            }
          },
        },
        mute: {
          label: latestAudioMuted ? '已静音' : '静音', icon: SVG.mute, on: latestAudioMuted,
          run: async () => {
            const r = await g.audioMute?.();
            if (r && r.ok) {
              latestAudioMuted = !!r.muted;
              refreshQuickCards();
              desktopToast(latestAudioMuted ? '系统已静音' : '已取消静音');
            } else {
              g.openExternal?.('ms-settings:sound');
              desktopToast('音频设备暂不可用，已打开声音设置');
            }
          },
        },
        dnd: {
          label: latestDnd ? '勿扰 开' : '勿扰', icon: SVG.dnd, on: latestDnd,
          run: async () => {
            const r = await g.dndToggle?.();
            if (r && r.ok) {
              latestDnd = !!r.on;
              refreshQuickCards();
              desktopToast(latestDnd ? '已开启勿扰模式' : '已关闭勿扰模式');
            }
          },
        },
        lock: { label: '锁屏', icon: SVG.lock, on: false, run: () => g.power?.('lock') },
        screenshot: { label: '截图', icon: SVG.screenshot, on: false, run: () => g.power?.('screenshot') },
        taskmgr: { label: '任务管理', icon: SVG.taskmgr, on: false, run: () => g.power?.('taskmgr') },
        settings: { label: '系统设置', icon: SVG.settings, on: false, run: () => g.power?.('settings') },
        downloads: { label: '下载', icon: SVG.downloads, on: false, run: () => g.openDownloads?.() },
        desktop: { label: '桌面', icon: SVG.desktop, on: false, run: () => g.power?.('desktop') },
        recycle: { label: '回收站', icon: SVG.recycle, on: false, run: () => g.power?.('recycle') },
      };
      body.innerHTML = `<div class="cdw-head"><span>快捷控制</span></div><div class="cdw-quick-grid"></div>`;
      const grid = body.querySelector('.cdw-quick-grid');
      enabled.forEach((k) => {
        const b = map[k]; if (!b) return;
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'cdw-qbtn' + (b.on ? ' on' : '');
        btn.dataset.qkey = k;
        btn.innerHTML = `<i>${b.icon}</i><span>${b.label}</span>`;
        bindWidgetClick(btn, () => b.run());
        grid.appendChild(btn);
      });
    } else if (inst.type === 'todo') {
      const items = Array.isArray(c.items) ? c.items : [];
      const shown = c.hideDone ? items.filter((x) => !x.done) : items;
      body.innerHTML = `
        <div class="cdw-head"><span>${escHtml(c.title || '今日待办')}</span><small>${items.filter((x) => !x.done).length} 项</small></div>
        <ul class="cdw-todo-list"></ul>
        <input class="cdw-todo-inp" type="text" placeholder="+ 添加待办，回车确认">
      `;
      const ul = body.querySelector('.cdw-todo-list');
      shown.forEach((t) => {
        const idx = items.indexOf(t);
        const li = document.createElement('li'); li.className = t.done ? 'done' : '';
        li.innerHTML = `<i></i><span>${escHtml(t.text)}</span><button type="button">×</button>`;
        const delBtn = li.querySelector('button');
        bindWidgetClick(delBtn, () => {
          items.splice(idx, 1);
          updateInstance(inst.id, { cfg: { items } });
        });
        bindWidgetClick(li, (e) => {
          if (e && e.target && e.target.closest && e.target.closest('button')) return;
          items[idx].done = !items[idx].done;
          updateInstance(inst.id, { cfg: { items } });
        });
        ul.appendChild(li);
      });
      const inp = body.querySelector('.cdw-todo-inp');
      inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && inp.value.trim()) { items.push({ text: inp.value.trim(), done: false }); updateInstance(inst.id, { cfg: { items } }); }
      };
    } else if (inst.type === 'note') {
      body.innerHTML = `<div class="cdw-head"><span>${escHtml(c.title || '随手记')}</span></div><textarea class="cdw-note-area" style="font-size:${Math.round((c.fontSize || 13) * sc)}px" placeholder="写点什么…"></textarea>`;
      const ta = body.querySelector('.cdw-note-area'); ta.value = c.text || '';
      let tmr = 0;
      ta.oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => updateInstance(inst.id, { cfg: { text: ta.value } }), 350); };
      ta.onkeydown = (e) => e.stopPropagation();
    } else if (inst.type === 'calendar') {
      const now = new Date();
      const pad2 = (n) => String(n).padStart(2, '0');
      const toKey = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
      const todayKey = toKey(now.getFullYear(), now.getMonth(), now.getDate());
      let vst = calendarViewState.get(inst.id);
      if (!vst) {
        vst = { year: now.getFullYear(), month: now.getMonth(), selected: todayKey };
        calendarViewState.set(inst.id, vst);
      }
      const weekStart = Number(c.weekStart) === 0 ? 0 : 1;
      const showLunar = c.showLunar !== false;
      const eventsMap = (c.events && typeof c.events === 'object') ? c.events : {};
      const isWide = dim.w >= 460 && dim.h >= 240;
      const isCompact = !isWide && dim.h < 275;
      const modeCls = isWide ? 'cal-wide' : (isCompact ? 'cal-compact' : 'cal-tall');

      const weekLabels = weekStart === 0 ? ['日', '一', '二', '三', '四', '五', '六'] : ['一', '二', '三', '四', '五', '六', '日'];
      const firstDay = new Date(vst.year, vst.month, 1);
      const daysInMonth = new Date(vst.year, vst.month + 1, 0).getDate();
      const prevDays = new Date(vst.year, vst.month, 0).getDate();
      const lead = (firstDay.getDay() - weekStart + 7) % 7;
      const totalCells = lead + daysInMonth > 35 ? 42 : 35;

      const selParts = vst.selected.split('-').map((x) => parseInt(x, 10));
      const selDateObj = new Date(selParts[0] || now.getFullYear(), (selParts[1] || (now.getMonth() + 1)) - 1, selParts[2] || now.getDate());
      const selTitle = vst.selected === todayKey
        ? `今天 · ${selDateObj.getMonth() + 1}月${selDateObj.getDate()}日`
        : `${selDateObj.getMonth() + 1}月${selDateObj.getDate()}日 周${'日一二三四五六'[selDateObj.getDay()]}`;
      const selLunar = showLunar ? getLunarText(selDateObj) : '';
      const dayEvents = Array.isArray(eventsMap[vst.selected]) ? eventsMap[vst.selected] : [];

      const cellsHtml = [];
      for (let i = 0; i < totalCells; i++) {
        let cy = vst.year, cm = vst.month, cd = 0, outside = false;
        if (i < lead) {
          outside = true;
          cd = prevDays - lead + 1 + i;
          cm = vst.month - 1;
          if (cm < 0) { cm = 11; cy -= 1; }
        } else if (i >= lead + daysInMonth) {
          outside = true;
          cd = i - (lead + daysInMonth) + 1;
          cm = vst.month + 1;
          if (cm > 11) { cm = 0; cy += 1; }
        } else {
          cd = i - lead + 1;
        }
        const key = toKey(cy, cm, cd);
        const list = Array.isArray(eventsMap[key]) ? eventsMap[key] : [];
        const hasPending = list.some((e) => !e.done);
        const hasAny = list.length > 0;
        const dow = new Date(cy, cm, cd).getDay();
        const cls = [
          'cdw-cal-day',
          outside ? 'out' : '',
          key === todayKey ? 'today' : '',
          key === vst.selected ? 'sel' : '',
          (dow === 0 || dow === 6) ? 'wknd' : '',
          hasPending ? 'has-ev' : (hasAny ? 'has-done' : ''),
        ].filter(Boolean).join(' ');
        cellsHtml.push(`<button type="button" class="${cls}" data-date="${key}"><span>${cd}</span><i></i></button>`);
      }

      body.innerHTML = `
        <div class="cdw-cal ${modeCls}">
          <div class="cdw-cal-pane">
            <div class="cdw-cal-head">
              <div class="cdw-cal-ym"><strong>${vst.year}年${vst.month + 1}月</strong>${selLunar ? `<small>${escHtml(selLunar)}</small>` : ''}</div>
              <div class="cdw-cal-nav">
                <button type="button" class="cdw-cal-btn" data-cal="prev" title="上个月">${SVG.back}</button>
                <button type="button" class="cdw-cal-today" data-cal="today" title="回到今天">今</button>
                <button type="button" class="cdw-cal-btn" data-cal="next" title="下个月"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></button>
              </div>
            </div>
            <div class="cdw-cal-wk">${weekLabels.map((w) => `<span>${w}</span>`).join('')}</div>
            <div class="cdw-cal-grid">${cellsHtml.join('')}</div>
          </div>
          <div class="cdw-cal-agenda">
            <div class="cdw-cal-ahead">
              <span class="cdw-cal-atitle">${escHtml(selTitle)}</span>
              <small>${dayEvents.filter((x) => !x.done).length ? dayEvents.filter((x) => !x.done).length + ' 项待办' : (dayEvents.length ? '全部完成' : '暂无日程')}</small>
            </div>
            <ul class="cdw-cal-elist"></ul>
            <input class="cdw-cal-inp" type="text" placeholder="+ 日程（如 14:30 开会），回车添加">
          </div>
        </div>
      `;

      const commitEvents = (nextDayList) => {
        const nextMap = Object.assign({}, eventsMap);
        if (nextDayList.length) nextMap[vst.selected] = nextDayList;
        else delete nextMap[vst.selected];
        updateInstance(inst.id, { cfg: { events: nextMap } });
      };

      const prevBtn = body.querySelector('[data-cal="prev"]');
      const nextBtn = body.querySelector('[data-cal="next"]');
      const todayBtn = body.querySelector('[data-cal="today"]');
      bindWidgetClick(prevBtn, () => {
        if (vst.month === 0) { vst.year -= 1; vst.month = 11; } else vst.month -= 1;
        renderWidgetContent(card, inst);
      });
      bindWidgetClick(nextBtn, () => {
        if (vst.month === 11) { vst.year += 1; vst.month = 0; } else vst.month += 1;
        renderWidgetContent(card, inst);
      });
      bindWidgetClick(todayBtn, () => {
        vst.year = now.getFullYear(); vst.month = now.getMonth(); vst.selected = todayKey;
        renderWidgetContent(card, inst);
      });

      body.querySelectorAll('.cdw-cal-day').forEach((btn) => {
        bindWidgetClick(btn, () => {
          const dk = btn.dataset.date;
          if (!dk) return;
          const ps = dk.split('-').map((x) => parseInt(x, 10));
          vst.selected = dk;
          if (ps.length === 3) { vst.year = ps[0]; vst.month = ps[1] - 1; }
          renderWidgetContent(card, inst);
        });
      });

      const ul = body.querySelector('.cdw-cal-elist');
      const sortedEvents = [...dayEvents].sort((a, b) => {
        if (!!a.done !== !!b.done) return a.done ? 1 : -1;
        return String(a.time || '99:99').localeCompare(String(b.time || '99:99'));
      });
      if (!sortedEvents.length) {
        const emp = document.createElement('li');
        emp.className = 'cdw-cal-empty';
        emp.textContent = isCompact ? '今日无日程，拉大卡片可规划' : '点击下方输入框添加日程安排';
        ul.appendChild(emp);
      } else {
        sortedEvents.forEach((ev) => {
          const li = document.createElement('li');
          li.className = 'cdw-cal-ev' + (ev.done ? ' done' : '');
          li.innerHTML = `<i class="cdw-cal-chk"></i>${ev.time ? `<em class="cdw-cal-tm">${escHtml(ev.time)}</em>` : ''}<span class="cdw-cal-tx">${escHtml(ev.title)}</span><button type="button" class="cdw-cal-del" title="删除">×</button>`;
          const del = li.querySelector('.cdw-cal-del');
          bindWidgetClick(del, () => {
            commitEvents(dayEvents.filter((x) => x.id !== ev.id));
          });
          bindWidgetClick(li, (e) => {
            if (e && e.target && e.target.closest && e.target.closest('button')) return;
            commitEvents(dayEvents.map((x) => (x.id === ev.id ? Object.assign({}, x, { done: !x.done }) : x)));
          });
          ul.appendChild(li);
        });
      }

      const inp = body.querySelector('.cdw-cal-inp');
      if (inp) {
        inp.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && inp.value.trim()) {
            const raw = inp.value.trim();
            let time = '', title = raw;
            const m = raw.match(/^([01]?\d|2[0-3])[:：]([0-5]\d)\s*(.+)$/);
            if (m) {
              time = m[1].padStart(2, '0') + ':' + m[2];
              title = m[3].trim();
            }
            const next = [...dayEvents, { id: 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), time, title, done: false }];
            commitEvents(next);
          }
        };
      }
    }
  }

  function snapWithSiblings(inst, nx, ny, w, h) {
    const lines = [];
    const tol = 10;
    const sw = window.innerWidth || 1920, sh = window.innerHeight || 1080;
    const minX = EDGE_GAP, maxX = Math.max(EDGE_GAP, sw - w - EDGE_GAP);
    const minY = EDGE_GAP, maxY = Math.max(EDGE_GAP, sh - h - EDGE_GAP);
    nx = Math.max(minX, Math.min(maxX, Math.round(nx)));
    ny = Math.max(minY, Math.min(maxY, Math.round(ny)));

    // 单轴择优磁吸：每轴只吸附到距离最近的 1 个候选点，绝不互相覆盖或卡住无法下拖
    let bestDx = tol + 1, snapX = nx, vLine = null;
    let bestDy = tol + 1, snapY = ny, hLine = null;
    const tryX = (candX, guideX) => {
      if (candX < minX || candX > maxX) return;
      const d = Math.abs(candX - nx);
      if (d < bestDx) { bestDx = d; snapX = candX; vLine = guideX; }
    };
    const tryY = (candY, guideY) => {
      if (candY < minY || candY > maxY) return;
      const d = Math.abs(candY - ny);
      if (d < bestDy) { bestDy = d; snapY = candY; hLine = guideY; }
    };

    // 屏幕四边（8px 边距）与水平居中磁吸
    tryX(minX, minX);
    tryX(maxX, sw - EDGE_GAP);
    tryX(Math.round((sw - w) / 2), Math.round(sw / 2));
    tryY(minY, minY);
    tryY(maxY, sh - EDGE_GAP);

    for (const o of instances) {
      if (o.id === inst.id) continue;
      const ox = Math.round(o.x || 0), oy = Math.round(o.y || 0);
      const od = dimOf(o);
      // 水平对齐与 8px 等距磁吸
      tryX(ox, ox);
      tryX(ox + od.w - w, ox + od.w);
      tryX(ox + od.w + SNAP_GAP, ox + od.w + SNAP_GAP);
      tryX(ox - w - SNAP_GAP, ox - SNAP_GAP);

      // 垂直对齐与 8px 等距磁吸
      tryY(oy, oy);
      tryY(oy + od.h - h, oy + od.h);
      tryY(oy + od.h + SNAP_GAP, oy + od.h + SNAP_GAP);
      tryY(oy - h - SNAP_GAP, oy - SNAP_GAP);
    }

    if (vLine != null) lines.push({ v: vLine });
    if (hLine != null) lines.push({ h: hLine });
    return { x: snapX, y: snapY, lines };
  }

  function snapResizeWithSiblings(inst, nw, nh) {
    const lines = [];
    const tol = 12;
    const sw = window.innerWidth || 1920, sh = window.innerHeight || 1080;
    const ix = Math.round(inst.x || 0), iy = Math.round(inst.y || 0);
    const maxW = Math.max(160, sw - ix - EDGE_GAP);
    const maxH = Math.max(140, sh - iy - EDGE_GAP);
    nw = Math.max(160, Math.min(maxW, Math.round(nw)));
    nh = Math.max(140, Math.min(maxH, Math.round(nh)));

    let bestDx = tol + 1, snapW = nw, vLine = null;
    let bestDy = tol + 1, snapH = nh, hLine = null;
    const tryW = (candW, guideX) => {
      if (candW < 160 || candW > maxW) return;
      const d = Math.abs(candW - nw);
      if (d < bestDx) { bestDx = d; snapW = candW; vLine = guideX; }
    };
    const tryH = (candH, guideY) => {
      if (candH < 140 || candH > maxH) return;
      const d = Math.abs(candH - nh);
      if (d < bestDy) { bestDy = d; snapH = candH; hLine = guideY; }
    };

    // 屏幕右/底边 EDGE_GAP 对齐
    tryW(sw - EDGE_GAP - ix, sw - EDGE_GAP);
    tryH(sh - EDGE_GAP - iy, sh - EDGE_GAP);

    for (const o of instances) {
      if (o.id === inst.id) continue;
      const ox = Math.round(o.x || 0), oy = Math.round(o.y || 0);
      const od = dimOf(o);
      // 1. 右边缘对齐其他小组件右边缘
      tryW(ox + od.w - ix, ox + od.w);
      // 2. 右边缘与右侧小组件保持统一最小间距 SNAP_GAP（= EDGE_GAP）
      tryW(ox - SNAP_GAP - ix, ox - SNAP_GAP);
      // 3. 等宽吸附
      tryW(od.w, ix + od.w);

      // 4. 底边缘对齐其他小组件底边缘
      tryH(oy + od.h - iy, oy + od.h);
      // 5. 底边缘与下方小组件保持统一最小间距 SNAP_GAP（= EDGE_GAP）
      tryH(oy - SNAP_GAP - iy, oy - SNAP_GAP);
      // 6. 等高吸附
      tryH(od.h, iy + od.h);
    }

    if (vLine != null) lines.push({ v: vLine });
    if (hLine != null) lines.push({ h: hLine });
    return { w: snapW, h: snapH, lines };
  }

  function renderDesktop() {
    if (dragState) return;
    const layer = document.getElementById('cdwLayer'); if (!layer) return;
    layer.replaceChildren();
    instances.forEach((inst) => {
      const dim = dimOf(inst);
      const locked = isLocked(inst);
      const ct = isClickThrough(inst);
      const card = document.createElement('div');
      card.className = 'cdw-card' + (locked ? ' locked' : '') + (ct ? ' click-through' : '');
      card.dataset.id = inst.id;
      card.dataset.type = inst.type;
      card.style.left = Math.round(inst.x) + 'px';
      card.style.top = Math.round(inst.y) + 'px';
      card.style.width = dim.w + 'px';
      card.style.height = dim.h + 'px';
      // 先挂载到 DOM 再渲染内容，确保布局/样式计算立即可用
      layer.appendChild(card);
      renderWidgetContent(card, inst);

      if (!locked && !ct) {
        const resizer = document.createElement('div');
        resizer.className = 'cdw-resize';
        resizer.title = '拖动右下角自由缩放大小';
        resizer.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation(); e.preventDefault();
          try { resizer.setPointerCapture(e.pointerId); } catch (_) {}
          g.desktopSetMouse?.(false);
          dragState = { mode: 'resize', id: inst.id, el: card, capEl: resizer, pid: e.pointerId, inst, sx: e.clientX, sy: e.clientY, ow: dim.w, oh: dim.h, nw: dim.w, nh: dim.h };
        });
        card.appendChild(resizer);
      }

      card.addEventListener('pointerdown', (e) => {
        if (locked || ct) return;
        if (e.button !== 0 || e.target.closest('button, [role="button"], input, textarea, .cdw-resize')) return;
        e.preventDefault();
        try { card.setPointerCapture(e.pointerId); } catch (_) {}
        g.desktopSetMouse?.(false);
        dragState = { mode: 'move', id: inst.id, el: card, capEl: card, pid: e.pointerId, inst, sx: e.clientX, sy: e.clientY, ox: inst.x, oy: inst.y, w: dim.w, h: dim.h, moved: false };
      });

      card.addEventListener('contextmenu', (e) => {
        if (ct) return;
        e.preventDefault(); e.stopPropagation();
        g.desktopSync?.({ kind: 'edit-widget', id: inst.id });
      });
    });
    syncHitAndGlass();
    scheduleDepthMasks();
  }

  let depthTimer = 0;
  let pendingDepthRetry = 0;
  let lastDepthSource = '';
  let depthPendingRun = null;
  async function runDepthMasks(force = false, forceRefreshWall = false) {
    if (!isDesktop || dragState || !g.sysDepthMask) return;
    if (capturingDepth) {
      depthPendingRun = {
        force: !!(force || depthPendingRun?.force),
        forceRefreshWall: !!(forceRefreshWall || depthPendingRun?.forceRefreshWall),
      };
      return;
    }
    capturingDepth = true;
    try {
      for (const inst of instances) {
        if (inst.type !== 'clock' || !inst.cfg?.depthEffect || (inst.cfg?.bg || 'clear') !== 'clear') continue;
        const card = document.querySelector(`.cdw-card[data-id="${inst.id}"]`);
        const wrapEl = card && card.querySelector('.cdw-clock-time-wrap');
        const body = card && card.querySelector('.cdw-body');
        if (!card || !wrapEl || !body) continue;
        const r = wrapEl.getBoundingClientRect();
        if (r.width < 30 || r.height < 20) continue;
        const depthMode = inst.cfg?.depthMode || 'auto';
        const sig = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)},${depthMode}`;
        const prev = DEPTH_CACHE.get(inst.id);
        // 同一位置已计算过（无论是前景遮挡还是纯天空无遮挡）不再重复闪烁重算
        if (!force && prev && prev.sig === sig) continue;
        // 仅在退回 screen 截屏模式时临时隐藏时钟；static 原图 / workerw 底层直抓完全不需要隐藏闪烁！
        const hideForSnap = lastDepthSource === 'screen' && (forceRefreshWall || !prev);
        if (hideForSnap) {
          card.style.visibility = 'hidden';
          await new Promise((res) => setTimeout(res, 95));
        }
        let res = null;
        try { res = await g.sysDepthMask({ x: r.left, y: r.top, w: r.width, h: r.height, forceRefresh: !!forceRefreshWall, mode: depthMode }); } catch (_) {}
        if (hideForSnap) card.style.visibility = '';
        if (dragState) return;
        if (res && res.ok) {
          if (res.source) lastDepthSource = res.source;
          DEPTH_CACHE.set(inst.id, { sig, png: res.png || '' });
          // 异步 IPC 返回后重新查询当前存活 DOM 节点，彻底杜绝期间 renderDesktop 重建导致遮罩写入已销毁节点！
          const liveCard = document.querySelector(`.cdw-card[data-id="${inst.id}"]`);
          const liveWrap = liveCard && liveCard.querySelector('.cdw-clock-time-wrap');
          const liveInst = instances.find((x) => x.id === inst.id);
          if (liveWrap && liveInst && liveInst.cfg?.depthEffect && (liveInst.cfg?.bg || 'clear') === 'clear') {
            applyClockDepthMask(liveWrap, res.png || '');
          }
        } else if (res && res.covered) {
          clearTimeout(pendingDepthRetry);
          pendingDepthRetry = setTimeout(() => { if (!dragState) scheduleDepthMasks(true, true); }, 2500);
        }
      }
    } finally {
      capturingDepth = false;
      if (depthPendingRun && !dragState) {
        const next = depthPendingRun;
        depthPendingRun = null;
        Promise.resolve().then(() => runDepthMasks(next.force, next.forceRefreshWall));
      }
    }
  }
  function scheduleDepthMasks(force = false, forceRefreshWall = false) {
    if (!isDesktop || dragState || !g.sysDepthMask) return;
    clearTimeout(depthTimer);
    if (force) {
      // 拖动松手 / 缩放完成 / 换壁纸就绪：走微任务 0ms 立即切片渲染，彻底摆脱任何后台定时器节流！
      Promise.resolve().then(() => runDepthMasks(true, forceRefreshWall));
      return;
    }
    depthTimer = setTimeout(() => { runDepthMasks(false, forceRefreshWall); }, 32);
  }

  function syncHitAndGlass() {
    if (!isDesktop) return;
    const rects = [];
    const dropRects = [];
    const glass = [];
    document.querySelectorAll('.cdw-card').forEach((card) => {
      const id = card.dataset.id;
      const inst = instances.find((x) => x.id === id);
      const r = card.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) return;
      const box = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      if (!card.classList.contains('click-through')) {
        rects.push(box);
        if (card.dataset.type === 'folders') dropRects.push(box);
      }
      const bg = inst?.cfg?.bg || 'glass';
      if (bg === 'glass' || bg === 'frosted') glass.push({ id, bg, r: 22, ...box });
    });
    g.desktopSync?.({ kind: 'hit-rects', rects, dropRects, glass });
  }

  async function refreshHw() {
    if (!instances.some((x) => x.type === 'quick')) return;
    try {
      const [r, vol, dndRes] = await Promise.all([
        g.hwStatus?.().catch(() => null),
        g.audioGet?.().catch(() => null),
        g.dndGet?.().catch(() => null),
      ]);
      let changed = false;
      if (r && r.ok) {
        const prevSig = JSON.stringify(latestHw);
        latestHw = r;
        if (JSON.stringify(latestHw) !== prevSig) changed = true;
      }
      if (vol && vol.ok && Boolean(vol.muted) !== latestAudioMuted) {
        latestAudioMuted = !!vol.muted;
        changed = true;
      }
      if (dndRes && dndRes.ok && Boolean(dndRes.on) !== latestDnd) {
        latestDnd = !!dndRes.on;
        changed = true;
      }
      if (changed && isDesktop && !dragState && !activeWidgetPress) {
        // 仅局部刷新快捷开关卡片，避免每 15 秒销毁重建时钟与整屏 DOM / GPU 遮罩纹理
        document.querySelectorAll('.cdw-card[data-type="quick"]').forEach((card) => {
          const inst = instances.find((x) => x.id === card.dataset.id);
          if (inst) renderWidgetContent(card, inst);
        });
      }
    } catch (_) {}
  }

  async function refreshAux() {
    if (dragState || activeWidgetPress) return;
    if (isDesktop) {
      const folderCards = document.querySelectorAll('.cdw-card[data-type="folders"]');
      for (const card of folderCards) {
        const inst = instances.find((x) => x.id === card.dataset.id);
        if (!inst) continue;
        const rootDir = getFolderBoxRoot(inst.cfg);
        if (!rootDir) continue;
        const nav = folderNavMap.get(inst.id);
        const curDir = (nav && (normWinPath(nav) === normWinPath(rootDir) || isSubPathOf(nav, rootDir))) ? nav : rootDir;
        const prevSig = folderListSigMap.get(curDir) || '';
        await loadFolderEntries(curDir, true);
        const nextSig = folderListSigMap.get(curDir) || '';
        if (nextSig !== prevSig && !dragState && !activeWidgetPress && card.isConnected) {
          renderWidgetContent(card, inst);
        }
      }
    }
    await refreshHw();
  }

  if (isDesktop) {
    let lastAccentSig = '';
    let lastPaletteSig = '';
    const applyPalettePayload = (pal) => {
      const arr = Array.isArray(pal) ? pal : (pal && Array.isArray(pal.palette) ? pal.palette : null);
      if (!arr || !arr.length) return;
      const nextLight = (pal && typeof pal.light === 'boolean') ? pal.light : wallpaperIsLight;
      const sig = JSON.stringify(arr) + '|' + (nextLight ? 1 : 0);
      if (sig === lastPaletteSig) return;
      lastPaletteSig = sig;
      const lightChanged = nextLight !== wallpaperIsLight;
      wallpaperPalette = arr;
      wallpaperIsLight = nextLight;
      applyWallpaperVars();
      // 严禁因主题色/调色板推送清空重建整屏 DOM（否则会打断小组件按钮点击）；仅在壁纸明暗翻转时原地更新卡片明暗属性与时钟文字
      if (lightChanged && !dragState && !activeWidgetPress) {
        document.querySelectorAll('.cdw-card').forEach((card) => {
          const inst = instances.find((x) => x.id === card.dataset.id);
          if (!inst) return;
          const c = inst.cfg || {};
          const isNote = String(c.bg || '').startsWith('note-');
          const isAutoLight = (c.colorMode || 'auto') === 'auto' && !isNote && wallpaperIsLight;
          card.dataset.lightBg = isAutoLight ? '1' : '0';
          if (!isNote && (c.colorMode || 'auto') === 'auto') {
            card.style.color = isAutoLight ? '#0f172a' : '#ffffff';
          }
          if (inst.type === 'clock') {
            const body = card.querySelector('.cdw-body');
            if (body) renderClockBody(body, inst, dimOf(inst));
          }
        });
      }
    };
    const applyAccentPayload = (rgb) => {
      if (!Array.isArray(rgb) || rgb.length !== 3) return;
      const sig = rgb.join(',');
      if (sig === lastAccentSig) return;
      lastAccentSig = sig;
      wallpaperAccent = rgb;
      // CSS 变量实时生效，无需销毁重建桌面 DOM 节点！
      applyWallpaperVars();
    };

    applyWallpaperVars();
    g.accentGet?.().then(applyAccentPayload).catch(() => {});
    g.wallpaperPaletteGet?.().then(applyPalettePayload).catch(() => {});
    g.onAccentChanged?.(applyAccentPayload);
    g.onWallpaperPalette?.(applyPalettePayload);
    g.onDepthReady?.(() => {
      DEPTH_CACHE.clear();
      if (!dragState) scheduleDepthMasks(true, false);
    });

    // 防止文件拖到收纳盒圆角边缘时触发桌面窗口默认打开跳转
    document.addEventListener('dragover', (e) => {
      if (!e.defaultPrevented && [...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files')) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
      }
    });
    document.addEventListener('drop', (e) => { if (!e.defaultPrevented) e.preventDefault(); });

    renderDesktop();
    refreshAux();

    // 全局窗口级 pointermove / pointerup：拖动和缩放立即彻底清除旧景深遮罩，松手后 0ms 微任务实时贴合新位置！
    window.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      if ((e.buttons & 1) === 0) { finishDrag(); return; }
      const clearDepthMask = () => {
        if (DEPTH_CACHE.has(dragState.id)) DEPTH_CACHE.delete(dragState.id);
        const wEl = dragState.el.querySelector('.cdw-clock-time-wrap');
        if (wEl) applyClockDepthMask(wEl, '');
      };
      if (dragState.mode === 'resize') {
        clearDepthMask();
        const rawW = Math.round(dragState.ow + (e.clientX - dragState.sx));
        const rawH = Math.round(dragState.oh + (e.clientY - dragState.sy));
        const snapped = snapResizeWithSiblings(dragState.inst, rawW, rawH);
        const guides = document.getElementById('cdwGuides');
        if (guides) guides.innerHTML = snapped.lines.map((l) => l.v != null ? `<div class="cdw-guide-v" style="left:${l.v}px"></div>` : `<div class="cdw-guide-h" style="top:${l.h}px"></div>`).join('');
        dragState.nw = snapped.w; dragState.nh = snapped.h;
        dragState.el.style.width = snapped.w + 'px';
        dragState.el.style.height = snapped.h + 'px';
        const tmpInst = Object.assign({}, dragState.inst, { w: snapped.w, h: snapped.h });
        renderWidgetContent(dragState.el, tmpInst);
        syncHitAndGlass();
      } else if (dragState.mode === 'move') {
        const dx = e.clientX - dragState.sx, dy = e.clientY - dragState.sy;
        if (!dragState.moved && Math.hypot(dx, dy) < 4) return;
        dragState.moved = true;
        clearDepthMask();
        const snapped = snapWithSiblings(dragState.inst, dragState.ox + dx, dragState.oy + dy, dragState.w, dragState.h);
        const guides = document.getElementById('cdwGuides');
        if (guides) guides.innerHTML = snapped.lines.map((l) => l.v != null ? `<div class="cdw-guide-v" style="left:${l.v}px"></div>` : `<div class="cdw-guide-h" style="top:${l.h}px"></div>`).join('');
        dragState.el.style.left = snapped.x + 'px';
        dragState.el.style.top = snapped.y + 'px';
        dragState.nx = snapped.x; dragState.ny = snapped.y;
        syncHitAndGlass();
      }
    });

    const finishDrag = () => {
      if (!dragState) return;
      const st = dragState; dragState = null;
      try { if (st.capEl && typeof st.pid === 'number') st.capEl.releasePointerCapture(st.pid); } catch (_) {}
      g.desktopSetMouse?.(true);
      const guides = document.getElementById('cdwGuides'); if (guides) guides.innerHTML = '';
      if (st.mode === 'resize' && (st.nw !== st.ow || st.nh !== st.oh)) {
        if (st.inst?.type === 'clock') DEPTH_CACHE.delete(st.id);
        updateInstance(st.id, { w: st.nw, h: st.nh });
        if (st.inst?.type === 'clock') scheduleDepthMasks(true, false);
      } else if (st.mode === 'move' && st.moved && typeof st.nx === 'number') {
        if (st.inst?.type === 'clock') DEPTH_CACHE.delete(st.id);
        updateInstance(st.id, { x: st.nx, y: st.ny });
        if (st.inst?.type === 'clock') scheduleDepthMasks(true, false);
      } else {
        syncHitAndGlass();
        if (st.inst?.type === 'clock' && !DEPTH_CACHE.has(st.id)) scheduleDepthMasks(true, false);
      }
    };
    const releaseAllInteraction = () => {
      if (activeWidgetPress) { try { activeWidgetPress(); } catch (_) {} }
      finishDrag();
    };
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('mouseup', finishDrag);
    window.addEventListener('pointercancel', releaseAllInteraction);
    window.addEventListener('lostpointercapture', finishDrag);
    window.addEventListener('blur', releaseAllInteraction);
    g.onDesktopDragEnd?.(releaseAllInteraction);

    // 时钟每秒仅检查分钟/秒数是否变更，未变时绝不重建 DOM
    setInterval(() => {
      if (dragState || capturingDepth) return;
      document.querySelectorAll('.cdw-card[data-type="clock"]').forEach((card) => {
        const inst = instances.find((x) => x.id === card.dataset.id);
        const body = card.querySelector('.cdw-body');
        if (inst && body) renderClockBody(body, inst, dimOf(inst));
      });
    }, 1000);
    setInterval(refreshAux, 15000);

    g.onDndChanged?.((on) => {
      if (dragState) return;
      const next = !!on;
      if (next !== latestDnd) {
        latestDnd = next;
        document.querySelectorAll('.cdw-card[data-type="quick"]').forEach((card) => {
          const inst = instances.find((x) => x.id === card.dataset.id);
          if (inst) renderWidgetContent(card, inst);
        });
      }
    });

    g.onAudioChanged?.((s) => {
      if (!s || dragState) return;
      const next = !!s.muted;
      if (next !== latestAudioMuted) {
        latestAudioMuted = next;
        document.querySelectorAll('.cdw-card[data-type="quick"]').forEach((card) => {
          const inst = instances.find((x) => x.id === card.dataset.id);
          if (inst) renderWidgetContent(card, inst);
        });
      }
    });

    g.onDesktopStats?.((s) => {
      if (!s || dragState) return;
      latestStats = Object.assign({}, latestStats, s);
      document.querySelectorAll('.cdw-card[data-type="hardware"]').forEach((card) => {
        const inst = instances.find((x) => x.id === card.dataset.id);
        if (inst) renderWidgetContent(card, inst);
      });
    });
    g.onDesktopMedia?.((m) => {
      if (!m || dragState) return;
      latestMedia = Object.assign({}, latestMedia, m);
      if (Array.isArray(m.lyrics)) {
        latestMediaLyrics = { key: String(m.lyricsKey || ''), lines: m.lyrics };
      } else if (m.lyricsKey !== latestMediaLyrics.key && !m.lyricsKey) {
        latestMediaLyrics = { key: '', lines: [] };
      }
      if (Array.isArray(m.queue)) {
        latestMediaQueue = m.queue;
      }
      document.querySelectorAll('.cdw-card[data-type="music"]').forEach((card) => {
        const inst = instances.find((x) => x.id === card.dataset.id);
        if (inst) renderWidgetContent(card, inst);
      });
    });
    g.onDesktopSync?.((p) => {
      if (!p) return;
      if (p.kind === 'instances' && Array.isArray(p.instances)) {
        instances = p.instances;
        try { localStorage.setItem(STORE_KEY, JSON.stringify(instances)); } catch (_) {}
        if (!dragState) {
          renderDesktop();
          refreshAux();
          scheduleDepthMasks(false, false);
        }
      }
    });
    if (instances.some((x) => x.type === 'music')) {
      setTimeout(() => g.desktopAction?.({ type: 'media-sync' }), 200);
    }
  }
})();
