'use strict';
// 0.6.3: app notifications on the Dock (the Windows taskbar is hidden).
// Pure decision logic, unit-tested in test/attention-test.js. main.js feeds it helper events
// ({kind:'flash'|'active'|'toast'}) and pushes `view()` to the Dock.
//   glow    — the app's light spot under its icon, brighter than the running dot, in the app's colour,
//             slowly breathing until the user activates that app (then it fades out)
//   bounce  — ONE spring bounce when a notification first arrives; flashes repeating within
//             BOUNCE_QUIET_MS (10 s, measured from the previous flash) never bounce again
//   peek    — the Dock slides out ~2 s when it is hidden (only when not in 勿扰)
//   勿扰    — manual toggle OR a fullscreen app/game: no bounce, no slide-out, the glow is static and dimmer
//   per app — sys.notifyApps[proc] === false silences one app completely
const BOUNCE_QUIET_MS = 10000;
const OVERRIDE = { weixin: '#07C160', wechat: '#07C160', wechatappex: '#07C160', qq: '#12B7F5', tim: '#12B7F5' };
// same aliases as the Dock (renderer PROC_ALIAS): helper processes light up their app's icon
const ALIAS = { qqsclauncher: 'qq', qqnt: 'qq', qqprotect: 'qq', weixin: 'wechat', wechatappex: 'wechat', wegamelauncher: 'wegame', tgp_daemon: 'wegame', steamwebhelper: 'steam', cloudmusic_launcher: 'cloudmusic', 'ollama app': 'ollama' };
function norm(s) { s = String(s || '').toLowerCase().replace(/\.exe$/, ''); return ALIAS[s] || s; }
class Attention {
  constructor() { this.items = new Map(); this.lastFlash = new Map(); this.seq = 0; }
  // ctx: { enabled, dnd, fs, perApp:{proc:false}, dockHidden, fgProc }
  static dndOn(ctx) { return !!(ctx && (ctx.dnd || ctx.fs)); }
  flash(ev, now, ctx) {
    const proc = norm(ev.proc);
    const out = { proc, glow: false, bounce: false, peek: false, why: '' };
    if (!proc) { out.why = 'no app'; return out; }
    if (!ctx || ctx.enabled === false) { out.why = '消息提示 off'; return out; }
    if (ctx.perApp && ctx.perApp[proc] === false) { out.why = 'muted for this app'; return out; }
    if (ev.fg) { out.why = 'already in front'; return out; }
    const prev = this.lastFlash.get(proc);
    this.lastFlash.set(proc, now);
    const quiet = prev == null || now - prev > BOUNCE_QUIET_MS;
    let it = this.items.get(proc);
    const fresh = !it;
    if (!it) { it = { proc, since: now, src: ev.kind || 'flash', name: ev.name || '', h: ev.h || 0, extra: !!ev.extra, id: ++this.seq }; this.items.set(proc, it); }
    if (ev.h) it.h = ev.h;
    it.last = now; it.count = (it.count || 0) + 1;
    out.glow = true; out.fresh = fresh;
    const dnd = Attention.dndOn(ctx);
    out.bounce = quiet && !dnd;
    out.peek = out.bounce && !!ctx.dockHidden;
    out.why = dnd ? '勿扰' + (ctx.fs ? '(全屏)' : '') + ': glow only' : (quiet ? 'new' : 'repeat <10s: no bounce');
    return out;
  }
  // the user switched to a window of that app → its glow fades out; the next message bounces again
  activate(proc) {
    proc = norm(proc);
    const had = this.items.delete(proc);
    this.lastFlash.delete(proc);
    return had;
  }
  clearExtra(id) { for (const [k, v] of this.items) if (v.id === id) { this.items.delete(k); this.lastFlash.delete(k); return true; } return false; }
  gone(liveProcs) { let ch = false; for (const k of [...this.items.keys()]) if (!liveProcs.has(k) && !this.items.get(k).extra) { this.items.delete(k); ch = true; } return ch; }
  // a per-app switch turned off → drop its glow right away
  prune(ctx) { let ch = false; for (const k of [...this.items.keys()]) if (ctx.enabled === false || (ctx.perApp && ctx.perApp[k] === false)) { this.items.delete(k); ch = true; } return ch; }
  view(ctx) {
    const mode = Attention.dndOn(ctx) ? 'calm' : 'breathe';
    return [...this.items.values()].map((it) => ({ proc: it.proc, id: it.id, mode, color: OVERRIDE[it.proc] || null, src: it.src, name: it.name, extra: it.extra, h: it.h }));
  }
}
// toast source (AUMID / display name) → Dock app proc
function matchToast(t, apps) {
  const aumid = String(t.aumid || '').toLowerCase(), name = String(t.name || '').trim().toLowerCase();
  for (const a of apps) {
    const raw = String(a.proc || '').toLowerCase().replace(/\.exe$/, ''), proc = norm(raw), exe = String(a.exe || '').toLowerCase();
    if (!proc) continue;
    if (exe && aumid && (aumid === exe || aumid.endsWith('\\' + raw + '.exe'))) return proc;
    if (name && String(a.name || '').trim().toLowerCase() === name) return proc;
    if (aumid && new RegExp('(^|[.!_\\\\])' + raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[.!_])').test(aumid)) return proc;
  }
  return '';
}
module.exports = { Attention, matchToast, OVERRIDE, BOUNCE_QUIET_MS, norm, ALIAS };
