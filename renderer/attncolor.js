// 0.6.3: the notification glow takes the app's own colour — the most vivid dominant hue of its icon,
// never a muddy average. WeChat / QQ have brand overrides (their icons are mostly white/green-ish
// and the brand colour is unambiguous); every other app is derived from its icon.
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.AttnColor = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const OVERRIDE = { weixin: '#07C160', wechat: '#07C160', wechatappex: '#07C160', qq: '#12B7F5', tim: '#12B7F5' };
  const FALLBACK = '#8FB8FF';   // soft light blue for monochrome icons
  function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; }
  function hsl2hex(h, s, l) { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2; let r = 0, g = 0, b = 0; if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x]; const t = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0'); return '#' + t(r) + t(g) + t(b); }
  // data: RGBA bytes. Returns '#rrggbb' or null (icon has no real colour → caller uses FALLBACK)
  function vivid(data) {
    const BINS = 24, w = new Float64Array(BINS), sx = new Float64Array(BINS), sy = new Float64Array(BINS);
    let opaque = 0, good = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
      const a = data[i + 3]; if (a < 128) continue; opaque++;
      const [h, s, v] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
      if (s < 0.28 || v < 0.30) continue; good++;
      const wt = s * v * (a / 255), bin = Math.floor(h / (360 / BINS)) % BINS, rad = h * Math.PI / 180;
      w[bin] += wt; sx[bin] += Math.cos(rad) * wt; sy[bin] += Math.sin(rad) * wt;
    }
    if (!opaque || good / opaque < 0.03) return null;
    let best = 0; for (let b = 1; b < BINS; b++) if (w[b] > w[best]) best = b;
    let X = 0, Y = 0;
    for (const b of [best - 1, best, best + 1]) { const k = (b + BINS) % BINS; X += sx[k]; Y += sy[k]; }
    let h = Math.atan2(Y, X) * 180 / Math.PI; if (h < 0) h += 360;
    // average saturation/value of the winning hue → HSL, clamped so the glow is always bright and clean
    let ss = 0, vv = 0, n = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const [hh, s, v] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
      if (s < 0.28 || v < 0.30) continue;
      const dh = Math.min(Math.abs(hh - h), 360 - Math.abs(hh - h)); if (dh > 22) continue;
      ss += s; vv += v; n++;
    }
    const S = n ? ss / n : 0.8, V = n ? vv / n : 0.8;
    const L = V * (1 - S / 2); let Sl = (L === 0 || L === 1) ? 0 : (V - L) / Math.min(L, 1 - L);
    Sl = Math.max(0.62, Math.min(1, Sl));
    const Lc = Math.max(0.52, Math.min(0.66, L));
    return hsl2hex(h, Sl, Lc);
  }
  function forApp(proc, data) { const k = String(proc || '').toLowerCase().replace(/\.exe$/, ''); if (OVERRIDE[k]) return OVERRIDE[k]; return (data && vivid(data)) || FALLBACK; }
  return { vivid, forApp, OVERRIDE, FALLBACK };
});
