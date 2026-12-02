(function () {
  const q = document.getElementById('q');
  const list = document.getElementById('list');
  const pal = document.getElementById('pal');
  if (window.glassbar.onGlassMethod) window.glassbar.onGlassMethod((d) => { document.documentElement.dataset.glass = d && d.method === 'css' ? 'css' : d && d.method === 'comp' ? 'comp' : 'dwm'; if (d && d.material) document.documentElement.dataset.material = d.material; });

  // ---------- open/close spring (Spotlight feel) ----------
  function makeSpring(target, stiffness, damping) {
    return { v: 0, x: target, target, stiffness, damping,
      step(dt) {
        const f = -this.stiffness * (this.x - this.target) - this.damping * this.v;
        this.v += f * dt;
        this.x += this.v * dt;
        return this.x;
      },
      done() { return Math.abs(this.x - this.target) < 0.001 && Math.abs(this.v) < 0.001; }
    };
  }
  const palSpr = makeSpring(0, 200, 21);
  let closing = false;
  function openPal() {
    closing = false;
    palSpr.target = 1;
    setTimeout(() => { try { q.focus(); q.select(); } catch (_) { /* ignore */ } }, 130);
  }
  function closePal() {
    if (closing) return;
    closing = true;
    palSpr.target = 0;
    const wait = (t) => {
      if (!closing) return;
      if (palSpr.done() || t > 400) { window.glassbar.paletteHide(); return; }
      setTimeout(() => wait(t + 32), 32);
    };
    wait(0);
  }
  let palSig = '';
  function palReport() {   // 0.7.2: the palette's DWM glass follows the open/close spring every frame
    if (!window.glassbar.paletteRect) return;
    const r = pal.getBoundingClientRect();
    const op = Math.max(0, Math.min(1, Number(getComputedStyle(pal).opacity) || 0));
    const z = pal.offsetWidth ? r.width / pal.offsetWidth : 1;
    const d = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(22 * z), op: Math.round(op * 100) / 100 };
    if (d.op < 0.05 && document.documentElement.dataset.dg) delete document.documentElement.dataset.dg;   // 0.7.3: hidden → CSS back; needs a fresh confirmation
    const sig = JSON.stringify(d);
    if (sig !== palSig) { palSig = sig; window.glassbar.paletteRect(d); }
  }
  (function palFrame() {
    if (!palSpr.done()) {
      const g = palSpr.step(1 / 60);
      pal.style.opacity = Math.max(0, Math.min(1, g * 1.25));
      pal.style.transform = 'scale(' + (0.96 + 0.04 * g).toFixed(4) + ') translateY(' + (10 * (1 - g)).toFixed(2) + 'px)';
    }
    palReport();
    requestAnimationFrame(palFrame);
  })();
  if (window.glassbar.onDglassIds) window.glassbar.onDglassIds((ids) => { const on = Array.isArray(ids) && ids.includes('palette') && (Number(getComputedStyle(pal).opacity) || 0) >= 0.05; if (on) document.documentElement.dataset.dg = '1'; else delete document.documentElement.dataset.dg; });
  if (window.glassbar.onPaletteShow) window.glassbar.onPaletteShow(openPal);
  if (window.glassbar.onPaletteClose) window.glassbar.onPaletteClose(closePal);

  // ---------- accent color (same source as the dock) ----------
  function setAccentVars() {
    const r = accentCur[0] | 0, g = accentCur[1] | 0, b = accentCur[2] | 0;
    pal.style.setProperty('--accent', 'rgb(' + r + ',' + g + ',' + b + ')');
    pal.style.setProperty('--accent-soft', 'rgba(' + r + ',' + g + ',' + b + ',0.18)');
    pal.style.setProperty('--accent-glow', 'rgba(' + r + ',' + g + ',' + b + ',0.42)');
  }
  let accentCur = [91, 141, 239];
  let accentTarget = [91, 141, 239];
  setAccentVars();

  function computeColor(url, borderOnly) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = 64, h = 36;
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          let sr = 0, sg = 0, sb = 0, sw = 0;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              if (borderOnly && x > w * 0.14 && x < w * 0.86 && y > h * 0.20 && y < h * 0.80) continue;
              const i = (y * w + x) * 4;
              const r = data[i], g = data[i + 1], b = data[i + 2];
              const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max - min;
              const bright = (max + min) / 2;
              if (bright < 25) continue;
              if (bright > 235 && sat < 30) continue;
              const wgt = 1 + sat / 60;
              sr += r * wgt; sg += g * wgt; sb += b * wgt; sw += wgt;
            }
          }
          resolve(sw > 0 ? [sr / sw, sg / sw, sb / sw] : null);
        } catch (e) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  async function pollAccent() {
    try {
      const src = await window.glassbar.getAccentSource();
      if (!src || !src.image) return;
      const color = await computeColor(src.image, !!src.border);
      if (color) accentTarget = color;
    } catch (e) { /* ignore */ }
  }
  pollAccent();
  setInterval(pollAccent, 10000);
  (function frame() {
    for (let i = 0; i < 3; i++) {
      const d = accentTarget[i] - accentCur[i];
      if (Math.abs(d) > 0.5) { accentCur[i] += d * 0.08; setAccentVars(); }
    }
    requestAnimationFrame(frame);
  })();

  // ---------- data ----------
  const COMMANDS = [
    { id: 'taskmgr', label: '打开任务管理器', hint: '系统' },
    { id: 'settings', label: '打开 Windows 设置', hint: '系统' },
    { id: 'explorer', label: '打开文件资源管理器', hint: '系统' },
    { id: 'desktop', label: '显示桌面', hint: '系统' },
    { id: 'notepad', label: '打开记事本', hint: '系统' },
    { id: 'calc', label: '打开计算器', hint: '系统' },
    { id: 'lock', label: '锁定电脑', hint: '系统' },
  ];

  let apps = [];
  async function loadApps() {
    try {
      const l = await window.glassbar.paletteApps();
      if (l && l.length) apps = l;
    } catch (e) { /* ignore */ }
  }
  loadApps();
  setTimeout(loadApps, 2500);

  // ---------- fuzzy match (latin letters + CJK substrings) ----------
  function matchScore(text, needle) {
    if (!text) return 0;
    const t = String(text).toLowerCase();
    const n = String(needle).toLowerCase().trim();
    if (!n) return 10;
    const idx = t.indexOf(n);
    if (idx >= 0) return 100 - Math.min(idx, 40) - (t.length - n.length > 60 ? 20 : 0);
    const ci = n.replace(/[^cjk]/g, '').length >= 2;
    if (/[一-鿿]/.test(n) && (ci || n.length >= 2)) {
      if (t.includes(n)) return 60;
      const grams = [];
      for (let i = 0; i < n.length - 1; i++) grams.push(n.slice(i, i + 2));
      let hit = 0;
      for (const g of grams) if (t.includes(g)) hit++;
      if (hit === grams.length) return 45;
    }
    let s = 0, prev = -1, consec = 0;
    for (const ch of n) {
      if (/[一-鿿]/.test(ch)) continue;
      const p = t.indexOf(ch, prev + 1);
      if (p < 0) return 0;
      s += p === prev + 1 ? (consec += 3) : 1;
      prev = p;
    }
    return s > 3 ? s : 0;
  }

  // ---------- search ----------
  let results = [];
  let sel = 0;
  let searchSeq = 0;
  let fileCache = {}; // query -> {t, results}
  let quickCache = null;
  let debounce = null;

  function sizeLabel(n) {
    if (n == null) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(1) + ' GB';
  }

  async function loadQuick() {
    try {
      const [folders, recent] = await Promise.all([
        window.glassbar.paletteFolders(),
        window.glassbar.paletteRecent(),
      ]);
      quickCache = { folders: folders || [], recent: recent || [] };
    } catch (e) { quickCache = { folders: [], recent: [] }; }
  }
  loadQuick();
  setTimeout(loadQuick, 8000);

  function quickList() {
    if (!quickCache) return [];
    const rows = quickCache.folders.map((f) => ({
      kind: 'folder', id: f.path, name: f.name, hint: '常用文件夹', tag: '文件夹', s: 30,
    }));
    for (const r of quickCache.recent) {
      rows.push({ kind: 'file', id: r.path, name: r.name, hint: '最近使用', tag: '最近', s: 25 });
    }
    return rows.slice(0, 12);
  }

  async function runSearch() {
    const seq = ++searchSeq;
    const query = q.value.trim();

    if (!query) {
      if (!quickCache) await loadQuick();
      if (seq !== searchSeq) return;
      results = quickList();
      sel = 0;
      render();
      return;
    }

    let merged = [];
    let fileTrunc = false;
    let fileScope = '';

    const cmdHits = COMMANDS
      .map((c) => ({ c, s: matchScore(c.label, query) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => ({ kind: 'cmd', id: x.c.id, name: x.c.label, hint: x.c.hint, s: x.s }));
    merged.push(...cmdHits);

    if (apps.length) {
      const appHits = apps
        .map((a) => ({ a, s: matchScore(a.name, query) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, 12)
        .map((x) => ({ kind: 'app', id: x.a.path, name: x.a.name, iconUrl: x.a.iconUrl, hint: '应用', s: x.s }));
      merged.push(...appHits);
    }

    let files = null;
    const cached = fileCache[query];
    if (cached && Date.now() - cached.t < 120000) files = cached;
    else {
      try {
        const r = await window.glassbar.paletteFiles(query);
        fileTrunc = !!r.truncated;
        fileScope = r.scope || '';
        files = { results: r.results, scope: r.scope || '', truncated: !!r.truncated };
        fileCache = { [query]: { t: Date.now(), results: files.results, scope: files.scope, truncated: files.truncated } };
      } catch (e) { files = { results: [], scope: '', truncated: false }; }
    }
    if (seq !== searchSeq) return;
    merged.push(...(files.results || []).slice(0, 30).map((f) => ({
      kind: 'file', id: f.path, name: f.name,
      hint: pathOf(f.path) + (f.size != null ? ' · ' + sizeLabel(f.size) : ''),
      tag: fileTrunc ? '部分' : (fileScope || '文件'), s: 20,
    })));

    merged.sort((a, b) => b.s - a.s);
    results = merged.slice(0, 15);
    sel = 0;
    render();
  }

  function pathOf(p) {
    const i = p.lastIndexOf('\\');
    return i > 1 ? p.slice(0, i) : '';
  }

  function render() {
    list.innerHTML = '';
    if (!results.length) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = q.value.trim() ? '没有匹配结果' : '输入开始搜索';
      list.appendChild(e);
      return;
    }
    results.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'row' + (i === sel ? ' sel' : '');
      const ic = document.createElement('div');
      ic.className = 'ic';
      if (r.kind === 'app' && r.iconUrl) {
        const img = new Image(); img.src = r.iconUrl; img.onerror = () => { img.remove(); ic.innerHTML = '<span class="glyph">▤</span>'; };
        ic.appendChild(img);
      } else {
        const g = document.createElement('span');
        g.className = 'glyph';
        g.textContent = r.kind === 'cmd' ? '⚙' : r.kind === 'folder' ? '📁' : r.kind === 'file' ? '📄' : '▤';
        ic.appendChild(g);
      }
      const tx = document.createElement('div');
      tx.className = 'tx';
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = r.name;
      const ht = document.createElement('div'); ht.className = 'hint'; ht.textContent = r.hint || '';
      tx.appendChild(nm); tx.appendChild(ht);
      row.appendChild(ic); row.appendChild(tx);
      if (r.tag) {
        const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = r.tag;
        row.appendChild(tag);
      } else {
        const tag = document.createElement('span'); tag.className = 'tag';
        tag.textContent = r.kind === 'cmd' ? '命令' : r.kind === 'app' ? '应用' : '文件';
        row.appendChild(tag);
      }
      row.addEventListener('click', () => { sel = i; activate(r); });
      row.addEventListener('mousemove', () => { if (sel !== i) { sel = i; markSel(); } });
      row.style.animationDelay = Math.min(i * 16, 160) + 'ms';
      list.appendChild(row);
    });
  }

  function markSel() {
    const rows = list.querySelectorAll('.row');
    rows.forEach((el, i) => el.classList.toggle('sel', i === sel));
    const cur = rows[sel];
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }

  function activate(r) {
    if (!r) return;
    if (r.kind === 'cmd') window.glassbar.paletteCommand(r.id);
    else if (r.kind === 'app') { window.glassbar.launchApp(r.id); closePal(); }
    else if (r.kind === 'folder') { window.glassbar.paletteOpenFolder(r.id); closePal(); }
    else if (r.kind === 'file') { window.glassbar.paletteOpen(r.id); closePal(); }
  }

  q.addEventListener('input', () => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(runSearch, queryNeedsFiles(q.value) ? 260 : 60);
  });

  function queryNeedsFiles(v) {
    return v.trim().length >= 1 && !apps.some((a) => (a.name || '').toLowerCase().includes(v.trim().toLowerCase()));
  }

  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (results.length) { sel = (sel + 1) % results.length; markSel(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (results.length) { sel = (sel - 1 + results.length) % results.length; markSel(); } }
    else if (e.key === 'Enter') { e.preventDefault(); activate(results[sel]); }
    else if (e.key === 'Escape') { closePal(); }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePal();
  });

  render();
})();
