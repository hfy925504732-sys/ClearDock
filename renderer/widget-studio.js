(() => {
  'use strict';
  const g = window.glassbar || {};
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = 'cdw.instances.v2';
  const GRID = 20;

  const ICONS = {
    clock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>',
    hardware: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/></svg>',
    music: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    folders: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    quick: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    todo: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
    note: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
    calendar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  };

  const CATALOG = {
    clock: { name: '时钟与日历', desc: '艺术字体、日期农历与壁纸渐变配色', w: 380, h: 180, defaults: { bg: 'clear', font: 'Segoe UI Light', align: 'center', colorMode: 'auto', color: '#ffffff', showSec: false, showDate: true, showLunar: true, motto: '', hour12: false } },
    calendar: { name: '日历与日程', desc: '月历视图与日程规划，点击日期记录/勾选日程，拉宽自动切换横版双栏', w: 340, h: 360, defaults: { bg: 'glass', colorMode: 'auto', color: '#ffffff', weekStart: 1, showLunar: true, events: {} } },
    hardware: { name: '硬件监控', desc: 'CPU 占用与温度、内存、GPU 占用与温度、上传下载网速', w: 360, h: 210, defaults: { bg: 'glass', colorMode: 'auto', color: '#ffffff', showCpu: true, showMem: true, showGpu: true, showNet: true, barTheme: 'multi' } },
    music: { name: '音乐胶囊', desc: '同步当前播放封面与切歌控制，拉大自动展开横/竖版完整歌词播放器与搜歌', w: 360, h: 160, defaults: { bg: 'glass', colorMode: 'auto', color: '#ffffff', showArt: true, showCtrls: true } },
    folders: { name: '文件收纳盒', desc: '清爽桌面收纳框：绑定任意文件夹路径，或直接拖入文件组成自由集合，可添加多个分栏', w: 360, h: 260, defaults: { bg: 'glass', colorMode: 'auto', color: '#ffffff', title: '', folderPath: '', dropMode: 'copy', iconSize: 'md', items: [] } },
    quick: { name: '快捷控制', desc: '自由增减 Wi-Fi、蓝牙、静音、截图、锁屏等快捷开关', w: 360, h: 180, defaults: { bg: 'glass', colorMode: 'auto', color: '#ffffff', tiles: ['wifi', 'bt', 'mic', 'mute', 'screenshot', 'lock'] } },
    todo: { name: '待办清单', desc: '独立任务列表，支持隐藏已完成项', w: 320, h: 260, defaults: { bg: 'glass', colorMode: 'auto', color: '#ffffff', title: '今日待办', hideDone: false, items: [] } },
    note: { name: '桌面便签', desc: '多色便签纸，支持多实例独立记录', w: 240, h: 220, defaults: { bg: 'note-yellow', colorMode: 'custom', color: '#1e293b', title: '随手记', fontSize: 13, text: '' } },
  };

  const PRESET_COLORS = ['#ffffff', '#0f172a', '#3b82f6', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#64748b'];
  const FONTS = [
    ["'Segoe UI Light', 'Microsoft YaHei UI', sans-serif", '极细现代'],
    ["'Bahnschrift', 'Segoe UI', 'Microsoft YaHei UI', sans-serif", '时尚工业'],
    ["'Comic Sans MS', 'YouYuan', '幼圆', cursive", '圆润幼圆'],
    ["'Gabriola', 'STXingkai', '华文行楷', cursive", '艺韵行楷'],
    ["'Ink Free', 'Segoe Script', 'KaiTi', '楷体', cursive", '灵动手写'],
    ["'Georgia', 'Palatino Linotype', 'FangSong', '仿宋', serif", '电影衬线'],
    ["'Consolas', 'Courier New', monospace", '复古等宽'],
    ["'Impact', 'SimHei', '黑体', sans-serif", '厚重海报'],
  ];
  const QUICK_TILE_OPTIONS = [
    ['wifi', 'Wi-Fi'], ['bt', '蓝牙'], ['mic', '麦克风'],
    ['mute', '系统静音'], ['dnd', '勿扰模式'], ['lock', '锁定屏幕'],
    ['screenshot', '快速截图'], ['taskmgr', '任务管理器'], ['settings', '系统设置'],
    ['downloads', '下载目录'], ['desktop', '打开桌面'], ['recycle', '回收站'],
  ];

  let activeTab = 'library';
  let selectedId = '';
  let instances = [];
  let wallpaperPalette = [[59, 130, 246], [96, 165, 250], [236, 72, 153], [16, 185, 129], [245, 158, 11]];
  let systemFonts = [];
  let curUiTheme = 'light';
  let toastTimer = null;

  function rgbToHex(rgb) {
    if (!Array.isArray(rgb) || rgb.length !== 3) return '#3b82f6';
    return '#' + rgb.map((n) => Math.max(0, Math.min(255, n | 0)).toString(16).padStart(2, '0')).join('');
  }

  function showToast(msg) {
    const el = $('toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
  }

  function loadInstances() {
    try { const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); return Array.isArray(raw) ? raw : []; } catch (_) { return []; }
  }

  function saveAndSync() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(instances)); } catch (_) {}
    g.desktopSync?.({ kind: 'instances', instances });
  }

  function updateInst(id, patch) {
    const it = instances.find((x) => x.id === id);
    if (!it) return;
    if (typeof patch.w === 'number') it.w = patch.w;
    if (typeof patch.h === 'number') it.h = patch.h;
    if (typeof patch.locked === 'boolean') it.locked = patch.locked;
    if (typeof patch.clickThrough === 'boolean') it.clickThrough = patch.clickThrough;
    if (patch.cfg) {
      it.cfg = Object.assign({}, it.cfg || {}, patch.cfg);
      if (typeof patch.cfg.locked === 'boolean') it.locked = patch.cfg.locked;
      if (typeof patch.cfg.clickThrough === 'boolean') it.clickThrough = patch.cfg.clickThrough;
    }
    saveAndSync();
  }

  function addWidget(type) {
    const meta = CATALOG[type]; if (!meta) return;
    const offset = (instances.length % 5) * 32;
    const inst = {
      id: 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
      type,
      w: meta.w,
      h: meta.h,
      x: Math.round((360 + offset) / GRID) * GRID,
      y: Math.round((100 + offset) / GRID) * GRID,
      cfg: JSON.parse(JSON.stringify(meta.defaults)),
    };
    instances.push(inst);
    selectedId = inst.id;
    activeTab = 'edit';
    saveAndSync();
    syncTabs();
    render();
    showToast('已添加「' + meta.name + '」到桌面，可直接实时调整');
  }

  function makeCard(title) {
    const s = document.createElement('section'); s.className = 'card';
    if (title) { const h = document.createElement('div'); h.className = 'card-title'; h.textContent = title; s.appendChild(h); }
    return s;
  }

  function makeRow(label, ctrl) {
    const r = document.createElement('div'); r.className = 'row';
    const l = document.createElement('span'); l.className = 'row-label'; l.textContent = label;
    const c = document.createElement('div'); c.className = 'row-ctrl';
    if (Array.isArray(ctrl)) ctrl.forEach((x) => c.appendChild(x)); else if (ctrl) c.appendChild(ctrl);
    r.append(l, c); return r;
  }

  function makeSwitch(on, fn) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'switch' + (on ? ' on' : '');
    b.onclick = () => { const n = !b.classList.contains('on'); b.classList.toggle('on', n); fn(n); };
    return b;
  }

  function makePills(options, value, fn) {
    const wrap = document.createElement('div'); wrap.className = 'ws-seg-wrap';
    options.forEach(([val, lbl, style]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ws-pill' + (val === value ? ' on' : '');
      b.textContent = lbl; if (style) b.style.cssText = style;
      b.onclick = () => { wrap.querySelectorAll('.ws-pill').forEach((x) => x.classList.remove('on')); b.classList.add('on'); fn(val); };
      wrap.appendChild(b);
    });
    return wrap;
  }

  function makeColorPicker(inst, c) {
    const wrap = document.createElement('div'); wrap.className = 'ws-swatches';
    const autoBtn = document.createElement('button'); autoBtn.type = 'button';
    autoBtn.className = 'ws-pill' + ((c.colorMode || 'auto') === 'auto' ? ' on' : '');
    autoBtn.textContent = '壁纸渐变';
    autoBtn.onclick = () => { updateInst(inst.id, { cfg: { colorMode: 'auto' } }); render(); };
    wrap.appendChild(autoBtn);
    PRESET_COLORS.forEach((hex) => {
      const d = document.createElement('button'); d.type = 'button';
      d.className = 'ws-dot' + ((c.colorMode === 'custom' && (c.color || '').toLowerCase() === hex) ? ' on' : '');
      d.style.background = hex; d.title = hex;
      d.onclick = () => { updateInst(inst.id, { cfg: { colorMode: 'custom', color: hex } }); render(); };
      wrap.appendChild(d);
    });
    const inp = document.createElement('input'); inp.className = 'ws-hex'; inp.placeholder = '#FFFFFF';
    inp.value = c.color || '#ffffff';
    inp.onchange = () => {
      const v = inp.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) { updateInst(inst.id, { cfg: { colorMode: 'custom', color: v } }); render(); }
    };
    wrap.appendChild(inp);
    return wrap;
  }

  function renderLibrary(root) {
    const grid = document.createElement('div'); grid.className = 'ws-grid';
    Object.entries(CATALOG).forEach(([type, meta]) => {
      const card = document.createElement('div'); card.className = 'ws-card';
      card.innerHTML = `<div class="ws-card-head"><span class="ws-ic">${ICONS[type]}</span><span>${meta.name}</span></div><div class="ws-desc">${meta.desc}</div>`;
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn primary';
      btn.textContent = '+ 添加到桌面';
      btn.onclick = () => addWidget(type);
      card.appendChild(btn);
      grid.appendChild(card);
    });
    root.appendChild(grid);
  }

  function renderEditor(root) {
    if (!instances.length) {
      const c = makeCard('');
      c.innerHTML = '<div style="padding:28px 10px;text-align:center;color:var(--muted);font-size:13px">桌面暂无小组件，请先切换到「添加小组件」添加。</div>';
      root.appendChild(c);
      return;
    }
    if (!instances.some((x) => x.id === selectedId)) selectedId = instances[0].id;
    const bar = document.createElement('div'); bar.className = 'ws-inst-bar';
    const folderRootOf = (cfg) => {
      if (!cfg) return '';
      if (typeof cfg.folderPath === 'string') return cfg.folderPath.trim();
      if (typeof cfg.activeDir === 'string' && cfg.activeDir.trim()) return cfg.activeDir.trim();
      if (Array.isArray(cfg.dirs) && cfg.dirs[0] && cfg.dirs[0].path) return String(cfg.dirs[0].path).trim();
      return '';
    };
    const pathTail = (p) => {
      const s = String(p || '').replace(/[\\/]+$/, '');
      const parts = s.split(/[\\/]/).filter(Boolean);
      return parts.length ? parts[parts.length - 1] : s;
    };
    instances.forEach((it, idx) => {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'ws-inst-chip' + (it.id === selectedId ? ' active' : '');
      let chipLabel = CATALOG[it.type]?.name || it.type;
      if (it.type === 'folders') {
        const customTitle = it.cfg?.title && String(it.cfg.title).trim();
        const bound = folderRootOf(it.cfg);
        if (customTitle) chipLabel = customTitle;
        else if (bound) chipLabel = '收纳盒 · ' + pathTail(bound);
      }
      b.textContent = chipLabel + (instances.filter((x) => x.type === it.type).length > 1 ? ' #' + (idx + 1) : '');
      b.onclick = () => { selectedId = it.id; render(); };
      bar.appendChild(b);
    });
    bar.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && bar.scrollWidth > bar.clientWidth) {
        e.preventDefault();
        bar.scrollLeft += e.deltaY;
      }
    }, { passive: false });
    root.appendChild(bar);

    const inst = instances.find((x) => x.id === selectedId);
    if (!inst) return;
    const meta = CATALOG[inst.type];
    const c = Object.assign({}, meta.defaults, inst.cfg || {});

    // 专属功能设置卡
    const spec = makeCard(meta.name + ' · 专属设置');
    if (inst.type === 'clock') {
      spec.appendChild(makeRow('显示秒钟', makeSwitch(!!c.showSec, (v) => updateInst(inst.id, { cfg: { showSec: v } }))));
      spec.appendChild(makeRow('显示日期', makeSwitch(c.showDate !== false, (v) => { updateInst(inst.id, { cfg: { showDate: v } }); render(); })));
      if (c.showDate !== false) {
        spec.appendChild(makeRow('日期位置', makePills([['top', '时间上方'], ['bottom', '时间下方']], c.datePos === 'top' ? 'top' : 'bottom', (v) => updateInst(inst.id, { cfg: { datePos: v } }))));
      }
      spec.appendChild(makeRow('显示农历', makeSwitch(c.showLunar !== false, (v) => updateInst(inst.id, { cfg: { showLunar: v } }))));
      spec.appendChild(makeRow('12 小时制', makeSwitch(!!c.hour12, (v) => updateInst(inst.id, { cfg: { hour12: v } }))));
      spec.appendChild(makeRow('景深效果', makeSwitch(!!c.depthEffect, (v) => { updateInst(inst.id, { cfg: { depthEffect: v } }); render(); })));
      if (c.depthEffect) {
        spec.appendChild(makeRow('景深引擎', makePills([['auto', '智能融合'], ['salient', '主体抠图'], ['depth', '风景深度']], c.depthMode || 'auto', (v) => { updateInst(inst.id, { cfg: { depthMode: v } }); render(); })));
      }
      spec.appendChild(makeRow('字体风格', makePills(FONTS.map(([v, l]) => [v, l, `font-family:${v}`]), c.font || FONTS[0][0], (v) => { updateInst(inst.id, { cfg: { font: v } }); render(); })));
      const fontSel = document.createElement('select');
      fontSel.className = 'sys-font-select';
      const ph = document.createElement('option'); ph.value = ''; ph.textContent = systemFonts.length ? `选择系统字体（共 ${systemFonts.length} 款）…` : '正在加载系统字体…';
      fontSel.appendChild(ph);
      systemFonts.forEach((fn) => {
        const opt = document.createElement('option');
        opt.value = fn; opt.textContent = fn;
        opt.style.fontFamily = `"${fn}", sans-serif`;
        if (c.font === fn) opt.selected = true;
        fontSel.appendChild(opt);
      });
      fontSel.onchange = () => {
        if (!fontSel.value) return;
        updateInst(inst.id, { cfg: { font: fontSel.value } });
        showToast('已切换系统字体：' + fontSel.value);
      };
      spec.appendChild(makeRow('导入系统字体', fontSel));
      spec.appendChild(makeRow('对齐方式', makePills([['left', '左对齐'], ['center', '居中'], ['right', '右对齐']], c.align || 'center', (v) => updateInst(inst.id, { cfg: { align: v } }))));
      const mt = document.createElement('input'); mt.className = 'input'; mt.style.minWidth = '180px'; mt.placeholder = '留空则不显示'; mt.value = c.motto || '';
      mt.oninput = () => updateInst(inst.id, { cfg: { motto: mt.value } });
      spec.appendChild(makeRow('底部标语', mt));
    } else if (inst.type === 'hardware') {
      spec.appendChild(makeRow('CPU 占用与温度', makeSwitch(c.showCpu !== false, (v) => updateInst(inst.id, { cfg: { showCpu: v } }))));
      spec.appendChild(makeRow('内存占用', makeSwitch(c.showMem !== false, (v) => updateInst(inst.id, { cfg: { showMem: v } }))));
      spec.appendChild(makeRow('GPU 占用与温度', makeSwitch(c.showGpu !== false, (v) => updateInst(inst.id, { cfg: { showGpu: v } }))));
      spec.appendChild(makeRow('上传与下载网速', makeSwitch(c.showNet !== false, (v) => updateInst(inst.id, { cfg: { showNet: v } }))));
      spec.appendChild(makeRow('进度条配色', makePills([['multi', '多彩'], ['accent', '主题色'], ['mono', '极简纯色']], c.barTheme || 'multi', (v) => updateInst(inst.id, { cfg: { barTheme: v } }))));
    } else if (inst.type === 'music') {
      spec.appendChild(makeRow('显示专辑封面', makeSwitch(c.showArt !== false, (v) => updateInst(inst.id, { cfg: { showArt: v } }))));
      spec.appendChild(makeRow('显示播放控制', makeSwitch(c.showCtrls !== false, (v) => updateInst(inst.id, { cfg: { showCtrls: v } }))));
    } else if (inst.type === 'folders') {
      const boundPath = folderRootOf(c);
      const isBound = !!boundPath;
      const boxItems = Array.isArray(c.items) ? c.items.filter((x) => x && x.path) : [];

      const titleInp = document.createElement('input');
      titleInp.className = 'input';
      titleInp.style.minWidth = '180px';
      titleInp.placeholder = isBound ? pathTail(boundPath) : '文件收纳盒';
      titleInp.value = c.title || '';
      titleInp.oninput = () => updateInst(inst.id, { cfg: { title: titleInp.value } });
      spec.appendChild(makeRow('收纳盒名称', titleInp));

      spec.appendChild(makeRow('使用方式', makePills(
        [['collection', '自由集合'], ['folder', '绑定文件夹']],
        isBound ? 'folder' : 'collection',
        async (mode) => {
          if (mode === 'collection') {
            updateInst(inst.id, { cfg: { folderPath: '', activeDir: '', dirs: [] } });
            render();
          } else {
            const p = await g.appCustomPickFolder?.();
            if (p) {
              updateInst(inst.id, { cfg: { folderPath: p, activeDir: '', dirs: [] } });
              showToast('已绑定目录：' + pathTail(p));
            }
            render();
          }
        },
      )));

      if (isBound) {
        const pathWrap = document.createElement('div');
        pathWrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;width:100%;align-items:flex-end;';
        const pathInp = document.createElement('input');
        pathInp.className = 'input';
        pathInp.style.cssText = 'width:100%;max-width:260px;font-size:11.5px;';
        pathInp.value = boundPath;
        pathInp.placeholder = '输入或选择本地文件夹路径';
        pathInp.onchange = () => {
          const v = pathInp.value.trim();
          updateInst(inst.id, { cfg: { folderPath: v, activeDir: '', dirs: [] } });
          render();
        };
        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex;gap:6px;';
        const pickBtn = document.createElement('button');
        pickBtn.type = 'button'; pickBtn.className = 'btn primary'; pickBtn.textContent = '选择目录';
        pickBtn.onclick = async () => {
          const p = await g.appCustomPickFolder?.();
          if (!p) return;
          updateInst(inst.id, { cfg: { folderPath: p, activeDir: '', dirs: [] } });
          showToast('已切换目录：' + pathTail(p));
          render();
        };
        const openBtn = document.createElement('button');
        openBtn.type = 'button'; openBtn.className = 'btn'; openBtn.textContent = '打开目录';
        openBtn.onclick = () => g.paletteOpen?.(boundPath);
        btnRow.append(pickBtn, openBtn);
        pathWrap.append(pathInp, btnRow);
        spec.appendChild(makeRow('文件夹路径', pathWrap));

        spec.appendChild(makeRow('拖入文件时', makePills(
          [['copy', '复制到目录'], ['move', '移动到目录']],
          c.dropMode === 'move' ? 'move' : 'copy',
          (v) => updateInst(inst.id, { cfg: { dropMode: v } }),
        )));
      } else {
        const colWrap = document.createElement('div');
        colWrap.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end;';
        const cnt = document.createElement('span');
        cnt.style.cssText = 'font-size:12px;color:var(--muted);margin-right:4px;';
        cnt.textContent = `已收纳 ${boxItems.length} 项`;
        const addListToBox = (picked) => {
          if (!Array.isArray(picked) || !picked.length) return;
          const seen = new Set(boxItems.map((x) => String(x.path).toLowerCase()));
          const next = [...boxItems];
          let added = 0;
          for (const f of picked) {
            const k = String(f.path || '').toLowerCase();
            if (!k || seen.has(k)) continue;
            seen.add(k);
            next.push({ name: f.name, path: f.path, isDir: !!f.isDir });
            added++;
          }
          if (added > 0) {
            updateInst(inst.id, { cfg: { items: next } });
            showToast(`已收纳 ${added} 项`);
            render();
          }
        };
        const addBtn = document.createElement('button');
        addBtn.type = 'button'; addBtn.className = 'btn primary'; addBtn.textContent = '+ 文件';
        addBtn.onclick = async () => addListToBox(await g.filePickItems?.());
        const addDirBtn = document.createElement('button');
        addDirBtn.type = 'button'; addDirBtn.className = 'btn'; addDirBtn.textContent = '+ 文件夹';
        addDirBtn.onclick = async () => addListToBox(await g.filePickFolders?.());
        colWrap.append(cnt, addBtn, addDirBtn);
        if (boxItems.length) {
          const clrBtn = document.createElement('button');
          clrBtn.type = 'button'; clrBtn.className = 'btn danger'; clrBtn.textContent = '清空';
          clrBtn.onclick = () => {
            updateInst(inst.id, { cfg: { items: [] } });
            showToast('已清空收纳盒（原文件保留）');
            render();
          };
          colWrap.appendChild(clrBtn);
        }
        spec.appendChild(makeRow('集合内容', colWrap));
      }

      spec.appendChild(makeRow('图标大小', makePills(
        [['sm', '紧凑'], ['md', '标准'], ['lg', '大图标']],
        ['sm', 'md', 'lg'].includes(c.iconSize) ? c.iconSize : 'md',
        (v) => updateInst(inst.id, { cfg: { iconSize: v } }),
      )));
    } else if (inst.type === 'quick') {
      const curTiles = Array.isArray(c.tiles) ? [...c.tiles] : ['wifi', 'bt', 'mic', 'mute', 'screenshot', 'lock'];
      const grid = document.createElement('div'); grid.className = 'ws-tiles-grid';
      QUICK_TILE_OPTIONS.forEach(([k, lbl]) => {
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'ws-tile-chk' + (curTiles.includes(k) ? ' on' : '');
        b.textContent = lbl;
        b.onclick = () => {
          const on = !b.classList.contains('on');
          b.classList.toggle('on', on);
          const next = on ? [...new Set([...(inst.cfg?.tiles || curTiles), k])] : (inst.cfg?.tiles || curTiles).filter((x) => x !== k);
          updateInst(inst.id, { cfg: { tiles: next } });
        };
        grid.appendChild(b);
      });
      const r = document.createElement('div'); r.className = 'row'; r.style.flexDirection = 'column'; r.style.alignItems = 'stretch';
      const lb = document.createElement('span'); lb.className = 'row-label'; lb.textContent = '自选快捷开关（点击增减）';
      r.append(lb, grid);
      spec.appendChild(r);
    } else if (inst.type === 'todo') {
      const ti = document.createElement('input'); ti.className = 'input'; ti.style.minWidth = '180px'; ti.value = c.title || '今日待办';
      ti.oninput = () => updateInst(inst.id, { cfg: { title: ti.value } });
      spec.appendChild(makeRow('清单标题', ti));
      spec.appendChild(makeRow('隐藏已完成项', makeSwitch(!!c.hideDone, (v) => updateInst(inst.id, { cfg: { hideDone: v } }))));
    } else if (inst.type === 'note') {
      const ti = document.createElement('input'); ti.className = 'input'; ti.style.minWidth = '180px'; ti.value = c.title || '随手记';
      ti.oninput = () => updateInst(inst.id, { cfg: { title: ti.value } });
      spec.appendChild(makeRow('便签标题', ti));
      spec.appendChild(makeRow('正文字号', makePills([[12, '小'], [13, '中'], [15, '大']], Number(c.fontSize || 13), (v) => updateInst(inst.id, { cfg: { fontSize: v } }))));
    } else if (inst.type === 'calendar') {
      spec.appendChild(makeRow('每周起始日', makePills([[1, '周一'], [0, '周日']], Number(c.weekStart) === 0 ? 0 : 1, (v) => updateInst(inst.id, { cfg: { weekStart: v } }))));
      spec.appendChild(makeRow('显示农历日期', makeSwitch(c.showLunar !== false, (v) => updateInst(inst.id, { cfg: { showLunar: v } }))));
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button'; clearBtn.className = 'btn danger'; clearBtn.textContent = '清理已完成日程';
      clearBtn.onclick = () => {
        const ev = (inst.cfg && inst.cfg.events && typeof inst.cfg.events === 'object') ? inst.cfg.events : {};
        const next = {};
        let removed = 0;
        Object.keys(ev).forEach((k) => {
          const kept = (Array.isArray(ev[k]) ? ev[k] : []).filter((x) => {
            if (x && x.done) { removed++; return false; }
            return true;
          });
          if (kept.length) next[k] = kept;
        });
        updateInst(inst.id, { cfg: { events: next } });
        showToast(removed ? `已清理 ${removed} 条已完成日程` : '暂无已完成的日程');
      };
      spec.appendChild(makeRow('日程维护', clearBtn));
    }
    root.appendChild(spec);

    // 外观与交互卡
    const styleCard = makeCard('外观材质与交互（桌面右下角可自由拉伸尺寸）');
    const bgOpts = inst.type === 'note'
      ? [['note-yellow', '暖黄'], ['note-blue', '浅蓝'], ['note-green', '浅绿'], ['note-pink', '樱粉'], ['note-white', '极简白'], ['glass', '液态玻璃']]
      : [['clear', '全透明'], ['glass', '液态玻璃'], ['frosted', '毛玻璃'], ['swatch', '提取色块']];
    const curBg = ['clear', 'glass', 'frosted', 'swatch', 'note-yellow', 'note-blue', 'note-green', 'note-pink', 'note-white'].includes(c.bg) ? c.bg : 'glass';
    styleCard.appendChild(makeRow('背景材质', makePills(bgOpts, curBg, (v) => {
      const patchCfg = { bg: v };
      if (v === 'swatch' && !c.swatchColor) {
        patchCfg.swatchColor = rgbToHex(wallpaperPalette[0]) || '#3b82f6';
      }
      updateInst(inst.id, { cfg: patchCfg });
      render();
    })));

    if (curBg === 'swatch') {
      const swWrap = document.createElement('div'); swWrap.className = 'ws-swatches';
      const wpHexes = wallpaperPalette.map(rgbToHex);
      const allHexes = [...new Set([...wpHexes, '#1e293b', '#ffffff', '#3b82f6', '#ec4899', '#10b981'])];
      const curSw = (c.swatchColor || wpHexes[0] || '#3b82f6').toLowerCase();
      allHexes.forEach((hex, i) => {
        const d = document.createElement('button'); d.type = 'button';
        d.className = 'ws-dot' + (curSw === hex.toLowerCase() ? ' on' : '');
        d.style.background = hex;
        d.title = (i < wpHexes.length ? '壁纸提取色 ' : '预设色 ') + hex;
        d.onclick = () => { updateInst(inst.id, { cfg: { swatchColor: hex } }); render(); };
        swWrap.appendChild(d);
      });
      const swInp = document.createElement('input'); swInp.className = 'ws-hex'; swInp.value = curSw; swInp.placeholder = '#3B82F6';
      swInp.onchange = () => { if (/^#[0-9a-fA-F]{6}$/.test(swInp.value.trim())) { updateInst(inst.id, { cfg: { swatchColor: swInp.value.trim() } }); render(); } };
      swWrap.appendChild(swInp);
      styleCard.appendChild(makeRow('色块颜色（前 5 个为壁纸取色）', swWrap));
    }

    if (!String(curBg).startsWith('note-')) {
      styleCard.appendChild(makeRow('文字颜色', makeColorPicker(inst, c)));
    }

    // 不透明度调节滑块（30% ~ 100%）
    const opWrap = document.createElement('div'); opWrap.className = 'range-wrap';
    const opVal = Math.max(30, Math.min(100, Number(c.opacity ?? 100)));
    const opInp = document.createElement('input'); opInp.type = 'range'; opInp.min = '30'; opInp.max = '100'; opInp.step = '1'; opInp.value = String(opVal);
    const opTxt = document.createElement('span'); opTxt.className = 'range-val'; opTxt.textContent = opVal + '%';
    opInp.oninput = () => { opTxt.textContent = opInp.value + '%'; updateInst(inst.id, { cfg: { opacity: Number(opInp.value) } }); };
    opWrap.append(opInp, opTxt);
    styleCard.appendChild(makeRow('不透明度', opWrap));

    const isLocked = !!(inst.locked || c.locked);
    const isCT = !!(inst.clickThrough || c.clickThrough);
    styleCard.appendChild(makeRow('锁定位置', makeSwitch(isLocked, (v) => updateInst(inst.id, { locked: v, cfg: { locked: v } }))));
    styleCard.appendChild(makeRow('鼠标穿透', makeSwitch(isCT, (v) => updateInst(inst.id, { clickThrough: v, cfg: { clickThrough: v } }))));
    const delBtn = document.createElement('button'); delBtn.type = 'button'; delBtn.className = 'btn danger'; delBtn.textContent = '从桌面移除此小组件';
    delBtn.onclick = () => {
      instances = instances.filter((x) => x.id !== inst.id);
      saveAndSync(); render();
      showToast('已移除');
    };
    styleCard.appendChild(makeRow('管理', delBtn));
    root.appendChild(styleCard);
  }

  function syncTabs() {
    $('tabBar').querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === activeTab));
  }

  function render() {
    const root = $('content'); if (!root) return;
    const prevTop = root.scrollTop;
    try {
      root.replaceChildren();
      if (activeTab === 'library') renderLibrary(root); else renderEditor(root);
      root.scrollTop = prevTop;
    } catch (e) { console.error('[widget-studio]', e); }
  }

  $('tabBar').addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    activeTab = b.dataset.tab; syncTabs(); render();
  });
  $('winClose').onclick = () => window.close();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });

  function applyAccent(rgb) {
    if (!Array.isArray(rgb) || rgb.length !== 3) return;
    const r = Math.min(210, Math.max(24, rgb[0] | 0)), gg = Math.min(210, Math.max(24, rgb[1] | 0)), b = Math.min(220, Math.max(24, rgb[2] | 0));
    document.documentElement.style.setProperty('--accent', `rgb(${r},${gg},${b})`);
    document.documentElement.style.setProperty('--accent-soft', `rgba(${r},${gg},${b},0.13)`);
  }

  const sysDarkMq = window.matchMedia('(prefers-color-scheme: dark)');
  function applyUiTheme(mode) {
    curUiTheme = ['light', 'dark', 'system'].includes(mode) ? mode : 'light';
    const dark = curUiTheme === 'dark' || (curUiTheme === 'system' && sysDarkMq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  sysDarkMq.addEventListener?.('change', () => applyUiTheme(curUiTheme));

  let lastSyncInstSig = '';
  let lastPaletteSig = '';
  g.onDesktopSync?.((p) => {
    if (!p) return;
    if (p.kind === 'instances' && Array.isArray(p.instances)) {
      const sig = JSON.stringify(p.instances);
      if (sig === lastSyncInstSig) return;
      lastSyncInstSig = sig;
      instances = p.instances;
      render();
    }
    else if (p.kind === 'select-widget' && p.id) { selectedId = p.id; activeTab = 'edit'; syncTabs(); render(); }
  });

  (async () => {
    instances = loadInstances();
    lastSyncInstSig = JSON.stringify(instances);
    const qid = new URLSearchParams(location.search).get('id');
    if (qid) { selectedId = qid; activeTab = 'edit'; syncTabs(); }
    render();
    try { const cfg = await g.configGet?.(); applyUiTheme(cfg?.sys?.uiTheme || 'light'); } catch (_) {}
    g.configChanged?.((next) => { if (next?.sys) applyUiTheme(next.sys.uiTheme || 'light'); });
    try { const rgb = await g.accentGet?.(); if (rgb) applyAccent(rgb); } catch (_) {}
    try {
      const pal = await g.wallpaperPaletteGet?.();
      if (Array.isArray(pal) && pal.length) {
        wallpaperPalette = pal;
        lastPaletteSig = JSON.stringify(pal);
        const cur = instances.find((x) => x.id === selectedId);
        if (activeTab === 'edit' && cur && cur.cfg?.bg === 'swatch') render();
      }
    } catch (_) {}
    try { const fl = await g.sysFonts?.(); if (Array.isArray(fl) && fl.length) { systemFonts = fl; if (activeTab === 'edit') render(); } } catch (_) {}
    g.onAccentChanged?.(applyAccent);
    g.onWallpaperPalette?.((pal) => {
      if (Array.isArray(pal) && pal.length) {
        const sig = JSON.stringify(pal);
        if (sig === lastPaletteSig) return;
        lastPaletteSig = sig;
        wallpaperPalette = pal;
        const cur = instances.find((x) => x.id === selectedId);
        if (activeTab === 'edit' && cur && cur.cfg?.bg === 'swatch') render();
      }
    });
  })();
})();
