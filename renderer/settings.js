(() => {
  const g = window.glassbar || {};
  const $ = (id) => document.getElementById(id);
  let activeTab = 'appearance';
  let cfg = { sys: {}, ai: {}, nas: {} };
  let autoStartOn = false;
  let appVersion = '1.0.0';
  let toastTimer = null;
  let hiddenProcsList = [];
  let allAppsList = [];

  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function setSys(patch) {
    cfg.sys = Object.assign({}, cfg.sys || {}, patch);
    g.configSet?.('sys', patch);
  }

  function makeCard(title) {
    const card = document.createElement('section');
    card.className = 'card';
    if (title) {
      const h = document.createElement('div');
      h.className = 'card-title';
      h.textContent = title;
      card.appendChild(h);
    }
    return card;
  }

  function makeRow(label, ctrlEl) {
    const row = document.createElement('div');
    row.className = 'row';
    const l = document.createElement('span');
    l.className = 'row-label';
    l.textContent = label;
    const c = document.createElement('div');
    c.className = 'row-ctrl';
    if (Array.isArray(ctrlEl)) ctrlEl.forEach((x) => c.appendChild(x));
    else if (ctrlEl) c.appendChild(ctrlEl);
    row.append(l, c);
    return row;
  }

  function makeSwitch(checked, onChange) {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'switch' + (checked ? ' on' : '');
    sw.onclick = async () => {
      const next = !sw.classList.contains('on');
      const res = await onChange(next);
      if (res === false) return;
      sw.classList.toggle('on', next);
    };
    return sw;
  }

  function makeSeg(options, value, onChange) {
    const wrap = document.createElement('div');
    wrap.className = 'seg';
    options.forEach(([val, text]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (val === value) b.classList.add('active');
      b.onclick = () => {
        wrap.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        onChange(val);
      };
      wrap.appendChild(b);
    });
    return wrap;
  }

  function makeRange(min, max, step, value, unit, onChange) {
    const wrap = document.createElement('div');
    wrap.className = 'range-wrap';
    const inp = document.createElement('input');
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
    const val = document.createElement('span');
    val.className = 'range-val';
    val.textContent = value + unit;
    inp.oninput = () => { val.textContent = inp.value + unit; onChange(Number(inp.value)); };
    wrap.append(inp, val);
    return wrap;
  }

  function makeBtn(text, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (cls ? ' ' + cls : '');
    b.textContent = text;
    b.onclick = onClick;
    return b;
  }

  function renderAppearance(root) {
    const s = cfg.sys || {};
    const c1 = makeCard('Dock 外观');
    c1.appendChild(makeRow('Dock 位置', makeSeg([['bottom-center', '底部居中'], ['top-center', '顶部居中'], ['bottom-left', '底部靠左'], ['bottom-right', '底部靠右']], s.position || 'bottom-center', (v) => setSys({ position: v }))));
    c1.appendChild(makeRow('图标尺寸', makeSeg([['sm', '小'], ['md', '中'], ['lg', '大']], s.size || 'md', (v) => setSys({ size: v }))));
    c1.appendChild(makeRow('图标间距', makeRange(4, 24, 1, Number(s.dockGap ?? 12), 'px', (v) => setSys({ dockGap: v }))));
    c1.appendChild(makeRow('悬停放大', makeSwitch(s.magnify !== false, (v) => setSys({ magnify: v }))));
    c1.appendChild(makeRow('玻璃材质', makeSeg([['liquid', '液态玻璃'], ['frosted', '磨砂玻璃']], s.material === 'frosted' ? 'frosted' : 'liquid', (v) => setSys({ material: v }))));
    c1.appendChild(makeRow('音乐律动', makeSeg([['off', '关闭'], ['soft', '轻柔'], ['punchy', '灵动']], ['off', 'soft', 'punchy'].includes(s.rhythm) ? s.rhythm : 'soft', (v) => setSys({ rhythm: v }))));
    c1.appendChild(makeRow('设置界面主题', makeSeg([['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']], ['light', 'dark', 'system'].includes(s.uiTheme) ? s.uiTheme : 'light', (v) => { setSys({ uiTheme: v }); applyUiTheme(v); })));
    root.appendChild(c1);

    const c2 = makeCard('系统与行为');
    c2.appendChild(makeRow('开机自动启动', makeSwitch(!!s.autostart, async (v) => {
      setSys({ autostart: v });
      await new Promise((r) => setTimeout(r, 450));
      const latest = await g.configGet?.().catch(() => null);
      if (latest && latest.sys) {
        cfg = latest;
        const ok = !!latest.sys.autostart === v;
        showToast(ok ? (v ? '已开启开机自动启动' : '已关闭开机自动启动') : '开机自启未生效，请检查安全软件拦截');
        return ok;
      }
      return true;
    })));
    c2.appendChild(makeRow('隐藏系统任务栏', makeSwitch(!!s.taskbarHide, (v) => { setSys({ taskbarHide: v }); g.taskbarSet?.(v); })));
    c2.appendChild(makeRow('全屏或最大化时', makeSeg([['slide', '自动避让'], ['hide', '完全隐藏'], ['show', '始终显示']], s.fsDock || 'slide', (v) => setSys({ fsDock: v }))));
    c2.appendChild(makeRow('窗口过渡动画', makeSwitch(s.winAnim !== false, (v) => setSys({ winAnim: v }))));
    c2.appendChild(makeRow('动画风格', makeSeg([['genie', '神奇效果'], ['scale', '缩放'], ['fade', '淡入淡出']], s.animation || 'genie', (v) => setSys({ animation: v }))));
    c2.appendChild(makeRow('桌面小组件', makeBtn('打开小组件工作室', 'primary', () => { g.openWidgetStudio?.(''); })));
    root.appendChild(c2);
  }

  function renderApps(root) {
    const s = cfg.sys || {};
    const c1 = makeCard('灵动胶囊与通知');
    c1.appendChild(makeRow('胶囊接管系统通知', makeSwitch(s.liveNotify !== false, (v) => setSys({ liveNotify: v }))));
    c1.appendChild(makeRow('勿扰模式', makeSwitch(!!s.dnd, (v) => setSys({ dnd: v }))));
    c1.appendChild(makeRow('Windows 通知权限', makeBtn('打开系统设置', '', () => g.liveOpenSettings?.('notify'))));
    c1.appendChild(makeRow('隐藏灵动胶囊', makeSwitch(s.capsuleHidden === true, (v) => { setSys({ capsuleHidden: v }); showToast(v ? '灵动胶囊已隐藏（按快捷键仍可唤出搜索）' : '灵动胶囊已恢复显示'); })));
    if (!String(s.position || 'bottom-center').startsWith('top-')) {
      c1.appendChild(makeRow('灵动胶囊位置', makeSeg([['bottom', '屏幕下方'], ['top', '屏幕上方']], s.capsulePos === 'top' ? 'top' : 'bottom', (v) => { setSys({ capsulePos: v }); showToast(v === 'top' ? '灵动胶囊已移至屏幕上方' : '灵动胶囊已移至屏幕下方'); })));
    }
    const curHk = String(s.searchHotkey || 'alt-space');
    const isCustomHk = curHk.startsWith('custom:');
    const hkSeg = makeSeg([['alt-space', 'Alt+空格'], ['ctrl-space', 'Ctrl+空格'], ['ctrl2', '双击 Ctrl'], ['custom', '自定义']], isCustomHk ? 'custom' : curHk, (v) => {
      if (v === 'custom') { recBtn.hidden = false; recBtn.click(); }
      else { recBtn.hidden = true; setSys({ searchHotkey: v }); showToast('搜索快捷键已更新'); }
    });
    const recBtn = document.createElement('button');
    recBtn.type = 'button';
    recBtn.className = 'btn';
    recBtn.hidden = !isCustomHk;
    recBtn.textContent = isCustomHk ? curHk.slice(7).replace(/Control/g, 'Ctrl').replace(/\+/g, ' + ') : '点击录入快捷键';
    recBtn.onclick = () => {
      recBtn.textContent = '请按下组合键（Esc 取消）…';
      recBtn.classList.add('primary');
      const onKey = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') { cleanup(); recBtn.textContent = isCustomHk ? curHk.slice(7) : '点击录入快捷键'; return; }
        if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
        const mods = [];
        if (e.ctrlKey) mods.push('Control');
        if (e.altKey) mods.push('Alt');
        if (e.shiftKey) mods.push('Shift');
        if (!mods.length) { showToast('请包含 Ctrl / Alt / Shift 组合键'); return; }
        const k = e.code === 'Space' ? 'Space' : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
        const accel = [...mods, k].join('+');
        cleanup();
        setSys({ searchHotkey: 'custom:' + accel });
        recBtn.textContent = accel.replace(/Control/g, 'Ctrl').replace(/\+/g, ' + ');
        showToast('已设置搜索快捷键：' + recBtn.textContent);
      };
      const cleanup = () => { recBtn.classList.remove('primary'); window.removeEventListener('keydown', onKey, true); };
      window.addEventListener('keydown', onKey, true);
    };
    c1.appendChild(makeRow('搜索框快捷键', [hkSeg, recBtn]));
    root.appendChild(c1);

    // 已隐藏的 Dock 应用管理（包含运行栏隐藏进程 + 应用菜单隐藏项）
    const cHide = makeCard('已隐藏的 Dock 应用');
    const runHidden = [...new Set([...(Array.isArray(hiddenProcsList) ? hiddenProcsList : []), ...(Array.isArray(s.dockHide) ? s.dockHide : [])])];
    const appHiddenPaths = [...new Set([
      ...(Array.isArray(allAppsList) ? allAppsList.filter((a) => a && a.hidden).map((a) => a.path) : []),
      ...(Array.isArray(cfg.hidden) ? cfg.hidden : []),
    ].filter(Boolean))];
    const totalHidden = runHidden.length + appHiddenPaths.length;
    if (!totalHidden) {
      const tip = document.createElement('div');
      tip.style.cssText = 'font-size:12.5px;color:var(--muted);line-height:1.6;padding:4px 0;';
      tip.textContent = '当前没有隐藏的应用。在 Dock 图标右键选择「从运行栏隐藏」或「隐藏」后，会出现在这里方便随时恢复。';
      cHide.appendChild(tip);
    } else {
      const list = document.createElement('div');
      list.className = 'folder-list';
      runHidden.forEach((proc) => {
        const known = (allAppsList || []).find((a) => a && a.path && a.path.toLowerCase().endsWith('\\' + String(proc).toLowerCase() + '.exe'));
        const it = document.createElement('div');
        it.className = 'folder-item';
        const sp = document.createElement('span');
        sp.textContent = `${known ? known.name : proc}  （运行栏 · ${proc}.exe）`;
        const btn = makeBtn('恢复显示', 'primary', () => {
          g.runningShow?.(proc);
          hiddenProcsList = runHidden.filter((x) => x !== proc);
          if (cfg.sys && Array.isArray(cfg.sys.dockHide)) cfg.sys.dockHide = cfg.sys.dockHide.filter((x) => x !== proc);
          render();
          showToast(`已恢复显示 ${known ? known.name : proc}`);
        });
        it.append(sp, btn);
        list.appendChild(it);
      });
      appHiddenPaths.forEach((p) => {
        const known = (allAppsList || []).find((a) => a && a.path === p);
        const name = known ? known.name : String(p).split(/[\\/]/).pop().replace(/\.(lnk|exe)$/i, '');
        const it = document.createElement('div');
        it.className = 'folder-item';
        const sp = document.createElement('span');
        sp.textContent = `${name}  （应用菜单隐藏）`;
        const btn = makeBtn('恢复显示', 'primary', () => {
          g.appShow?.(p);
          allAppsList = (allAppsList || []).map((a) => (a && a.path === p ? Object.assign({}, a, { hidden: false }) : a));
          if (Array.isArray(cfg.hidden)) cfg.hidden = cfg.hidden.filter((x) => x !== p);
          render();
          showToast(`已恢复显示 ${name}`);
        });
        it.append(sp, btn);
        list.appendChild(it);
      });
      cHide.appendChild(list);
      if (totalHidden > 1) {
        cHide.appendChild(makeRow(`共隐藏 ${totalHidden} 个应用`, makeBtn('一键全部恢复', 'primary', () => {
          runHidden.forEach((proc) => g.runningShow?.(proc));
          appHiddenPaths.forEach((p) => g.appShow?.(p));
          hiddenProcsList = [];
          if (cfg.sys) cfg.sys.dockHide = [];
          if (Array.isArray(cfg.hidden)) cfg.hidden = [];
          allAppsList = (allAppsList || []).map((a) => (a ? Object.assign({}, a, { hidden: false }) : a));
          render();
          showToast('已恢复全部隐藏应用');
        })));
      }
    }
    root.appendChild(cHide);

    const c2 = makeCard('常用目录与剪贴板');
    c2.appendChild(makeRow('剪贴板保留条数', makeSeg([[20, '20 条'], [30, '30 条'], [50, '50 条']], [20, 30, 50].includes(Number(s.clipboardLimit)) ? Number(s.clipboardLimit) : 30, (v) => {
      setSys({ clipboardLimit: v });
      showToast('剪贴板保留上限已设为 ' + v + ' 条');
    })));
    const curClipHk = String(s.clipboardHotkey ?? 'Alt+V');
    const clipRecBtn = document.createElement('button');
    clipRecBtn.type = 'button'; clipRecBtn.className = 'btn';
    clipRecBtn.textContent = curClipHk === 'off' ? '已关闭（点击录入）' : curClipHk.replace(/Control/g, 'Ctrl').replace(/\+/g, ' + ');
    clipRecBtn.onclick = () => {
      clipRecBtn.textContent = '请按下组合键（Esc 取消）…';
      clipRecBtn.classList.add('primary');
      const onKey = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') { cleanup(); clipRecBtn.textContent = curClipHk === 'off' ? '已关闭（点击录入）' : curClipHk.replace(/Control/g, 'Ctrl').replace(/\+/g, ' + '); return; }
        if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
        const mods = [];
        if (e.ctrlKey) mods.push('Control');
        if (e.altKey) mods.push('Alt');
        if (e.shiftKey) mods.push('Shift');
        if (!mods.length) { showToast('请包含 Ctrl / Alt / Shift 组合键'); return; }
        const k = e.code === 'Space' ? 'Space' : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
        const accel = [...mods, k].join('+');
        cleanup();
        setSys({ clipboardHotkey: accel });
        clipRecBtn.textContent = accel.replace(/Control/g, 'Ctrl').replace(/\+/g, ' + ');
        showToast('已设置剪贴板快捷键：' + clipRecBtn.textContent);
      };
      const cleanup = () => { clipRecBtn.classList.remove('primary'); window.removeEventListener('keydown', onKey, true); };
      window.addEventListener('keydown', onKey, true);
    };
    const clipOffBtn = makeBtn('关闭', '', () => { setSys({ clipboardHotkey: 'off' }); clipRecBtn.textContent = '已关闭（点击录入）'; showToast('已关闭剪贴板快捷键'); });
    c2.appendChild(makeRow('呼出剪贴板快捷键', [clipRecBtn, clipOffBtn]));
    c2.appendChild(makeRow('添加常用文件夹', makeBtn('选择文件夹', 'primary', async () => {
      await g.commonFilePick?.();
      cfg = await g.configGet?.() || cfg;
      render();
      showToast('已添加常用目录');
    })));
    const folders = Array.isArray(s.commonFiles) ? s.commonFiles : [];
    if (folders.length) {
      const list = document.createElement('div');
      list.className = 'folder-list';
      folders.forEach((f) => {
        const it = document.createElement('div');
        it.className = 'folder-item';
        const sp = document.createElement('span');
        sp.textContent = `${f.name || ''}  ${f.path || ''}`;
        const del = makeBtn('移除', 'danger', () => {
          g.commonFileRemove?.(f.path);
          cfg.sys.commonFiles = folders.filter((x) => x.path !== f.path);
          render();
        });
        it.append(sp, del);
        list.appendChild(it);
      });
      c2.appendChild(list);
    }
    c2.appendChild(makeRow('清空剪贴板历史', makeBtn('立即清空', 'danger', async () => {
      await g.clipboardClear?.();
      showToast('已清空未置顶的剪贴板记录');
    })));
    root.appendChild(c2);
  }

  function renderAiNas(root) {
    const ai = cfg.ai || {};
    const c1 = makeCard('AI 助理（OpenAI 兼容接口）');
    const urlInp = document.createElement('input');
    urlInp.className = 'input'; urlInp.placeholder = 'https://api.openai.com/v1'; urlInp.value = ai.baseUrl || '';
    const keyInp = document.createElement('input');
    keyInp.className = 'input'; keyInp.type = 'password'; keyInp.placeholder = 'sk-...'; keyInp.value = ai.apiKey || '';
    const modelInp = document.createElement('input');
    modelInp.className = 'input'; modelInp.placeholder = 'gpt-4o-mini / qwen2.5'; modelInp.value = ai.model || '';
    c1.appendChild(makeRow('接口地址', urlInp));
    c1.appendChild(makeRow('API Key', keyInp));
    c1.appendChild(makeRow('模型名称', modelInp));
    c1.appendChild(makeRow('保存与检测', [
      makeBtn('检测本地 Ollama', '', async () => {
        const r = await g.aiDetectOllama?.();
        if (r && r.ok) {
          urlInp.value = r.baseUrl || 'http://127.0.0.1:11434/v1';
          if (r.models && r.models[0]) modelInp.value = r.models[0];
          showToast('已检测到本地 Ollama');
        } else showToast('未检测到本地 Ollama');
      }),
      makeBtn('保存 AI 配置', 'primary', () => {
        cfg.ai = { baseUrl: urlInp.value.trim(), apiKey: keyInp.value.trim(), model: modelInp.value.trim() };
        g.configSet?.('ai', cfg.ai);
        showToast('AI 配置已保存');
      }),
    ]));
    root.appendChild(c1);

    const s = cfg.sys || {};
    const c2 = makeCard('NAS 文件投递与音乐库');
    const nasTarget = s.dropNasTarget || '未配置';
    const targetSpan = document.createElement('span');
    targetSpan.style.cssText = 'font-size:12.5px;color:var(--muted);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    targetSpan.textContent = nasTarget;
    c2.appendChild(makeRow('NAS 投递目录', [
      targetSpan,
      makeBtn('选择目录', 'primary', async () => {
        const r = await g.dropNasTargetPick?.();
        if (r && r.ok) {
          cfg.sys.dropNasTarget = r.target;
          render();
          showToast('已更新 NAS 投递目录');
        } else if (r && r.error) showToast(r.error);
      }),
    ]));
    const nasMusicList = Array.isArray(s.nasFolders) ? s.nasFolders : [];
    const nasInp = document.createElement('input');
    nasInp.className = 'input'; nasInp.placeholder = '\\\\NAS主机名\\共享目录\\音乐';
    c2.appendChild(makeRow('添加 NAS 音乐目录', [
      nasInp,
      makeBtn('添加', '', () => {
        const v = nasInp.value.trim();
        if (!v) return;
        const next = [...new Set([...nasMusicList, v])];
        setSys({ nasFolders: next });
        render();
        showToast('已添加 NAS 音乐目录');
      }),
    ]));
    if (nasMusicList.length) {
      const fl = document.createElement('div');
      fl.className = 'folder-list';
      nasMusicList.forEach((p) => {
        const it = document.createElement('div');
        it.className = 'folder-item';
        const sp = document.createElement('span'); sp.textContent = p;
        const del = makeBtn('移除', 'danger', () => {
          setSys({ nasFolders: nasMusicList.filter((x) => x !== p) });
          render();
        });
        it.append(sp, del);
        fl.appendChild(it);
      });
      c2.appendChild(fl);
    }
    root.appendChild(c2);
  }

  function renderAbout(root) {
    const c = makeCard('');
    const hero = document.createElement('div');
    hero.className = 'about-hero';
    hero.innerHTML = `
      <img src="assets/logo.png" alt="澄台 ClearDock">
      <div class="about-name">澄台 ClearDock</div>
      <div class="about-meta">
        <span class="badge">v${appVersion}</span>
        <span class="badge ok">测试版 · 已激活</span>
        <span class="badge">开发者：Yang</span>
      </div>
    `;
    const acts = document.createElement('div');
    acts.className = 'about-actions';
    acts.append(
      makeBtn('打赏支持开发者', 'primary', () => { $('donateMask').hidden = false; }),
      makeBtn('复制诊断信息', '', async () => {
        const r = await g.diagCopy?.();
        showToast(r && r.ok ? '诊断信息已复制到剪贴板' : '复制失败');
      }),
      makeBtn('打开日志目录', '', () => g.diagOpenLogs?.())
    );
    hero.appendChild(acts);
    c.appendChild(hero);
    root.appendChild(c);
  }

  function render() {
    const root = $('content');
    root.replaceChildren();
    if (activeTab === 'appearance') renderAppearance(root);
    else if (activeTab === 'apps') renderApps(root);
    else if (activeTab === 'ainas') renderAiNas(root);
    else renderAbout(root);
  }

  $('tabBar').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    activeTab = btn.dataset.tab;
    $('tabBar').querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === btn));
    render();
  });

  $('winClose').addEventListener('click', () => window.close());
  $('donateClose').addEventListener('click', () => { $('donateMask').hidden = true; });
  $('donateMask').addEventListener('click', (e) => { if (e.target === $('donateMask')) $('donateMask').hidden = true; });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('donateMask').hidden) $('donateMask').hidden = true;
      else window.close();
    }
  });

  function applyAccent(rgb) {
    if (!Array.isArray(rgb) || rgb.length !== 3) return;
    // 确保白色背景上点缀色有足够可读对比度
    const r = Math.min(210, Math.max(24, rgb[0] | 0));
    const gg = Math.min(210, Math.max(24, rgb[1] | 0));
    const b = Math.min(220, Math.max(24, rgb[2] | 0));
    document.documentElement.style.setProperty('--accent', `rgb(${r},${gg},${b})`);
    document.documentElement.style.setProperty('--accent-soft', `rgba(${r},${gg},${b},0.13)`);
  }

  const sysDarkMq = window.matchMedia('(prefers-color-scheme: dark)');
  function applyUiTheme(mode) {
    const m = ['light', 'dark', 'system'].includes(mode) ? mode : 'light';
    const dark = m === 'dark' || (m === 'system' && sysDarkMq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  sysDarkMq.addEventListener?.('change', () => applyUiTheme(cfg.sys?.uiTheme || 'light'));

  async function init() {
    const params = new URLSearchParams(location.search);
    const tab = params.get('tab');
    if (tab && ['appearance', 'apps', 'ainas', 'about'].includes(tab)) {
      activeTab = tab;
      $('tabBar').querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === activeTab));
    }
    try { const rgb = await g.accentGet?.(); if (rgb) applyAccent(rgb); } catch (_) {}
    g.onAccentChanged?.(applyAccent);
    try { cfg = (await g.configGet?.()) || cfg; } catch (_) {}
    try { hiddenProcsList = (await g.runningHiddenList?.()) || []; } catch (_) {}
    try { allAppsList = (await g.getApps?.()) || []; } catch (_) {}
    applyUiTheme(cfg.sys?.uiTheme || 'light');
    g.configChanged?.((next) => {
      if (next && next.sys) {
        cfg = next;
        if (Array.isArray(next.sys.dockHide)) hiddenProcsList = next.sys.dockHide;
        applyUiTheme(cfg.sys.uiTheme || 'light');
        if (activeTab === 'apps') render();
      }
    });
    g.onAppsChanged?.((list) => {
      if (Array.isArray(list)) {
        allAppsList = list;
        if (activeTab === 'apps') render();
      }
    });
    try { const st = await g.autoStartGet?.(); autoStartOn = !!(st && st.enabled); } catch (_) {}
    try { const v = await g.appVersion?.(); if (v) appVersion = v; } catch (_) {}
    render();
  }

  init();
})();
