'use strict';
// 澄台实时活动源（Phase 1/3）：
//   1) 系统通知接管 / 麦克风摄像头录屏活动 / Win11 托盘 —— 统一由五合一 cleardock-helper.exe 驱动
//   2) 下载目录进度监听 —— 通过 Restart Manager + 浏览器 History 探测应用图标、名称与总大小，
//      下载完成后保留卡片（提供「打开」与「目录」按键），不秒退。
const fs = require('fs');
const path = require('path');

const PARTIAL_RE = /\.(crdownload|part|tmp|download|!ut|!qb|td|cfg|aria2)$/i;

function createLiveSources({ send, getConfig, getApps, downloadsDir, helperCall }) {
  let notifyStatus = { ok: false, access: 'unknown' };
  let activity = { mic: [], cam: [], rec: [], micMuted: null };
  const recentToasts = new Map(); // id -> toast
  let dlWatcher = null, dlTimer = null;
  const dlTracked = new Map(); // fullPath -> { name, size, totalBytes, prevSize, prevAt, speed, done, startedAt, finishedAt, appName, icon, finalPath, probed }
  let trayCache = { at: 0, items: [] };

  function push(ch, d) { try { send(ch, d); } catch (_) {} }

  function cfg() { try { return (getConfig && getConfig()) || {}; } catch (_) { return {}; } }

  function shouldSuppressToast() {
    const sys = cfg().sys || {};
    return sys.liveNotify !== false && sys.dnd !== true && sys.presentationPrivacy !== true;
  }

  function syncToastSuppress() {
    if (!helperCall) return;
    helperCall('live.suppressToast', { on: shouldSuppressToast() }, 2000).catch(() => {});
  }

  function onEvent(ev, d) {
    if (!d) return;
    if (ev === 'live.status') {
      notifyStatus = { ok: !!d.ok, access: d.access || '', error: d.error || '' };
      push('live:status', notifyStatus);
      syncToastSuppress();
    } else if (ev === 'live.notify') {
      const sys = cfg().sys || {};
      if (sys.liveNotify === false || sys.dnd === true || sys.presentationPrivacy === true) return;
      const t = {
        id: d.id,
        time: d.time || Date.now(),
        app: String(d.app || '').trim() || '通知',
        aumid: String(d.aumid || ''),
        title: String(d.title || '').trim(),
        body: String(d.body || '').trim(),
      };
      // 不再拦截澄台自身的通知，确保用户自测通知通道正常弹出
      if (!t.title && !t.body) return;
      recentToasts.set(t.id, t);
      while (recentToasts.size > 40) recentToasts.delete(recentToasts.keys().next().value);
      push('live:notify', t);
    } else if (ev === 'live.notifyRemoved') {
      recentToasts.delete(d.id);
      push('live:notify-removed', d.id);
    } else if (ev === 'live.activity') {
      activity = {
        mic: Array.isArray(d.mic) ? d.mic : [],
        cam: Array.isArray(d.cam) ? d.cam : [],
        rec: Array.isArray(d.rec) ? d.rec : [],
        micMuted: d.micMuted,
      };
      push('live:activity', activity);
    }
  }

  function start() {
    syncToastSuppress();
  }

  function stop() {
    if (helperCall) helperCall('live.suppressToast', { on: false }, 1500).catch(() => {});
    stopDownloads();
  }

  function dismiss(id) {
    recentToasts.delete(id);
    if (!helperCall) return false;
    helperCall('live.dismiss', { nid: Number(id) || 0 }, 2000).catch(() => {});
    return true;
  }

  function mic(mode) {
    const m = mode === 'on' || mode === 'off' ? mode : 'toggle';
    if (!helperCall) return false;
    helperCall('live.mic', { op: m }, 2500).catch(() => {});
    return true;
  }

  async function trayList(force) {
    if (!force && Date.now() - trayCache.at < 2500 && trayCache.items.length) return trayCache.items;
    if (!helperCall) return [];
    const r = await helperCall('live.tray', null, 5000).catch(() => null);
    if (r && r.ok && Array.isArray(r.items)) {
      trayCache = { at: Date.now(), items: r.items };
      return r.items;
    }
    return trayCache.items || [];
  }

  async function trayInvoke(id, rightClick) {
    const items = await trayList(false);
    const it = items.find((x) => x.id === id);
    if (!it || !helperCall) return { ok: false, error: 'not-found' };
    const r = await helperCall('live.trayInvoke', { exe: it.exe || '', tip: it.tip || '', right: !!rightClick }, 5000).catch(() => null);
    return r || { ok: false };
  }

  // ---------- 下载目录进度监听（Restart Manager + 浏览器 History + 完成后保留卡片） ----------
  function cleanDlName(name) {
    return String(name || '').replace(PARTIAL_RE, '').replace(/\.crdownload$/i, '') || String(name || '');
  }

  function probeDownloadInfo(full, item) {
    if (!helperCall || !item || item.probing) return;
    item.probing = true;
    helperCall('dl.info', { path: full }, 3000).then((info) => {
      item.probing = false;
      if (!info) return;
      if (info.appName) item.appName = info.appName;
      if (info.icon) item.icon = info.icon;
      if (typeof info.totalBytes === 'number' && info.totalBytes > 0) item.totalBytes = info.totalBytes;
      if (typeof info.receivedBytes === 'number' && info.receivedBytes > item.size) item.size = info.receivedBytes;
      if (info.targetName) item.targetName = info.targetName;
      emitDownloads();
    }).catch(() => { item.probing = false; });
  }

  function emitDownloads() {
    const items = [];
    for (const [full, x] of dlTracked) {
      const total = x.totalBytes > 0 ? x.totalBytes : (x.done ? x.size : 0);
      const pct = x.done ? 100 : (total > 0 ? Math.max(1, Math.min(99, Math.round((x.size / total) * 100))) : -1);
      items.push({
        path: x.finalPath || full,
        name: x.finalPath ? path.basename(x.finalPath) : (x.targetName || cleanDlName(x.name)),
        size: x.size,
        totalBytes: total,
        pct,
        speed: x.done ? 0 : x.speed,
        done: !!x.done,
        finishedAt: x.finishedAt || 0,
        appName: x.appName || '',
        icon: x.icon || '',
      });
    }
    push('live:downloads', items);
  }

  function dismissDownload(targetPath) {
    if (!targetPath) {
      for (const [k, v] of dlTracked) if (v.done) dlTracked.delete(k);
    } else {
      for (const [k, v] of dlTracked) {
        if (k === targetPath || v.finalPath === targetPath) dlTracked.delete(k);
      }
    }
    emitDownloads();
  }

  function startDownloads() {
    const dir = downloadsDir && downloadsDir();
    if (!dir || !fs.existsSync(dir)) return;
    const scan = (hintName) => {
      const now = Date.now();
      let changed = false;
      if (hintName) {
        const full = path.join(dir, hintName);
        if (!dlTracked.has(full)) {
          try {
            const st = fs.statSync(full);
            if (st.isFile() && (PARTIAL_RE.test(hintName) || now - st.mtimeMs < 6000)) {
              // 避免把刚重命名完成的最终文件重复登记成新下载
              const matchedDone = [...dlTracked.values()].some((v) => v.finalPath && v.finalPath.toLowerCase() === full.toLowerCase());
              if (!matchedDone) {
                const entry = {
                  name: hintName, size: st.size, totalBytes: -1, prevSize: st.size, prevAt: now,
                  speed: 0, done: false, startedAt: now, finishedAt: 0, idleTicks: 0,
                  appName: '', icon: '', finalPath: '', probing: false, probeTicks: 0,
                };
                dlTracked.set(full, entry);
                probeDownloadInfo(full, entry);
                changed = true;
              }
            }
          } catch (_) {}
        }
      }
      for (const [full, x] of [...dlTracked]) {
        if (x.done) {
          // 渲染进程负责 10 秒倒计时自动退出（悬停暂停），主进程 30 秒兜底清理
          if (now - x.finishedAt > 30 * 1000) { dlTracked.delete(full); changed = true; }
          continue;
        }
        try {
          const st = fs.statSync(full);
          const dt = Math.max(0.25, (now - x.prevAt) / 1000);
          const diff = st.size - x.prevSize;
          if (diff > 0) {
            x.speed = Math.round(diff / dt);
            x.size = st.size;
            x.prevSize = st.size;
            x.prevAt = now;
            x.idleTicks = 0;
            changed = true;
          } else {
            x.idleTicks++;
            if (x.speed > 0 && x.idleTicks >= 2) { x.speed = 0; changed = true; }
            if (!PARTIAL_RE.test(x.name) && x.idleTicks >= 4 && x.size > 0) {
              x.done = true; x.speed = 0; x.finishedAt = now; x.finalPath = full; changed = true;
            }
          }
          x.probeTicks = (x.probeTicks || 0) + 1;
          if ((x.totalBytes <= 0 || !x.appName || !x.targetName)) probeDownloadInfo(full, x);
        } catch (_) {
          // 临时文件消失：检查重命名后的最终文件
          const base = cleanDlName(x.name);
          const fin = path.join(dir, base);
          let finalFound = '';
          if (base !== x.name && fs.existsSync(fin)) {
            finalFound = fin;
          } else {
            // 兼容 Chrome "未确认 xxxxx.crdownload" 重命名为真正文件名：查找目录中 4 秒内新建/更新的文件
            try {
              const ents = fs.readdirSync(dir);
              let bestPath = '', bestMtime = 0;
              for (const n of ents) {
                if (PARTIAL_RE.test(n)) continue;
                const p = path.join(dir, n);
                const st2 = fs.statSync(p);
                if (st2.isFile() && now - st2.mtimeMs < 6000 && st2.size >= Math.max(1, x.size * 0.9)) {
                  if (st2.mtimeMs > bestMtime) { bestMtime = st2.mtimeMs; bestPath = p; }
                }
              }
              if (bestPath) finalFound = bestPath;
            } catch (_) {}
          }
          if (finalFound) {
            try { x.size = fs.statSync(finalFound).size; } catch (_) {}
            x.finalPath = finalFound;
            x.name = path.basename(finalFound);
            x.done = true; x.speed = 0; x.finishedAt = now; changed = true;
          } else {
            dlTracked.delete(full); changed = true;
          }
        }
      }
      if (changed) emitDownloads();
    };
    try { dlWatcher = fs.watch(dir, { persistent: false }, (_ev, fn) => { if (fn) scan(String(fn)); }); } catch (_) {}
    dlTimer = setInterval(() => scan(), 1000);
  }

  function stopDownloads() {
    if (dlWatcher) { try { dlWatcher.close(); } catch (_) {} dlWatcher = null; }
    if (dlTimer) { clearInterval(dlTimer); dlTimer = null; }
    dlTracked.clear();
  }

  return {
    start, stop, onEvent, dismiss, mic, trayList, trayInvoke, startDownloads, stopDownloads,
    dismissDownload, syncToastSuppress,
    status: () => notifyStatus,
    activity: () => activity,
    recent: (id) => recentToasts.get(id) || null,
  };
}

module.exports = { createLiveSources };
