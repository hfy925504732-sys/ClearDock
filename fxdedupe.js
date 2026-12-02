'use strict';
// 0.6.2: exactly one "open" animation per launch.
// A Dock / search launch (This PC, a folder, an app) starts its ghost at the click and claims the window
// that comes up. Everything else that would also animate that same window — the folder zone's own
// "new folder window → fly out of the folder icon" transition (the second animation users saw on This PC),
// a pendingLaunch winFx, a repeated helper report — must ask here first and is dropped when claimed.
class OpenClaims {
  constructor(opts) {
    const o = opts || {};
    this.pendingMs = o.pendingMs || 6000;     // a launch waits this long for its window
    this.claimMs = o.claimMs || 15000;        // a claimed window is never animated again for this long
    this.pending = [];                        // [{ id, kind: 'folder'|'app', proc, t }]
    this.claimed = new Map();                 // h → { id, t }
    this.seq = 0;
  }
  _gc(now) {
    this.pending = this.pending.filter((p) => now - p.t < this.pendingMs);
    for (const [h, c] of this.claimed) if (now - c.t > this.claimMs) this.claimed.delete(h);
  }
  // a launch whose ghost is already flying
  launch(kind, proc, now, meta) { this._gc(now); const p = { id: ++this.seq, kind, proc: proc || '', t: now, meta: meta || null }; this.pending.push(p); return p.id; }
  // the launch's window is known: it gets that launch's single animation (returns the launch or null)
  claim(h, kind, proc, now) {
    this._gc(now);
    if (!h) return null;
    const c = this.claimed.get(h);
    if (c) return null;                                       // already has its animation
    const i = this.pending.findIndex((p) => p.kind === kind && (kind === 'folder' || !p.proc || p.proc === proc));
    if (i < 0) return null;
    const p = this.pending.splice(i, 1)[0];
    this.claimed.set(h, { id: p.id, t: now, meta: p.meta });
    return p;
  }
  // the launch meta of a window that is already claimed (or null)
  claimOf(h, now) { this._gc(now); const c = this.claimed.get(h); return c ? c : null; }
  isClaimed(h, now) { this._gc(now); return this.claimed.has(h); }
  // may an automatic (non-launch) open transition play for this window?
  mayAutoOpen(h, kind, now) {
    this._gc(now);
    if (this.claimed.has(h)) return false;
    if (this.pending.some((p) => p.kind === kind)) return false;   // a launch of that kind is still waiting for its window
    return true;
  }
}
module.exports = { OpenClaims };
