'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { fork } = require('child_process');

// 严格 16:9 黄金比例且宽/高均为 14 的整数倍（Depth-Anything-V2 ViT-Small patch=14，0% 纵横比畸变）
const MODEL_W = 448; // 14 * 32
const MODEL_H = 252; // 14 * 18

let modelPathResolved = '';
let salientPathResolved = '';

// 整屏双引擎 AI 缓存（Depth-Anything-V2 相对深度 + Silueta 显著性前景抠图，换壁纸只推理 1 次，之后任意移动/缩放时钟 <15ms 实时切片！）
// 主进程仅保留约 1.2MB 轻量缓存，不直接加载 onnxruntime-node，避免 C++ 堆常驻。
let cachedFrame = null; // { sig, w, h, rgb: Uint8Array, depth: Float32Array, salient: Float32Array|null, ts }
let inferLock = null;

// 按需拉起的推理子进程：空闲 8 秒自动退出，100% 归还 ONNX 内存给系统
let worker = null;
let workerSeq = 0;
const workerPending = new Map(); // id -> { resolve, reject, timer }

function findModelPath() {
  if (modelPathResolved && fs.existsSync(modelPathResolved)) return modelPathResolved;
  const candidates = [
    path.join(__dirname, 'assets', 'ai', 'depth-anything-v2-small-q8.onnx'),
    path.join(process.resourcesPath || __dirname, 'app', 'assets', 'ai', 'depth-anything-v2-small-q8.onnx'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) { modelPathResolved = p; return p; }
  }
  return '';
}

function findSalientModelPath() {
  if (salientPathResolved && fs.existsSync(salientPathResolved)) return salientPathResolved;
  const candidates = [
    path.join(__dirname, 'assets', 'ai', 'silueta.onnx'),
    path.join(process.resourcesPath || __dirname, 'app', 'assets', 'ai', 'silueta.onnx'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) { salientPathResolved = p; return p; }
  }
  return '';
}

function rejectAllPending(reason) {
  for (const [id, item] of workerPending.entries()) {
    clearTimeout(item.timer);
    workerPending.delete(id);
    try { item.reject(new Error(reason)); } catch (_) {}
  }
}

function ensureWorker() {
  if (worker && worker.connected && !worker.killed) return worker;
  const workerScript = path.join(__dirname, 'depth-worker.js');
  if (!fs.existsSync(workerScript)) return null;
  const env = Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' });
  const child = fork(workerScript, [], {
    env,
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    windowsHide: true,
  });
  worker = child;
  if (child.stderr) {
    child.stderr.on('data', (chunk) => {
      const s = String(chunk || '').trim();
      if (s) console.error('[depth-worker]', s);
    });
  }
  child.on('message', (msg) => {
    if (!msg || typeof msg !== 'object') return;
    const item = workerPending.get(msg.id);
    if (!item) return;
    clearTimeout(item.timer);
    workerPending.delete(msg.id);
    item.resolve(msg);
  });
  child.on('error', (err) => {
    console.error('[depth-ai] worker error:', err && err.message ? err.message : err);
    if (worker === child) worker = null;
    rejectAllPending('worker_error');
  });
  child.on('exit', (code) => {
    if (worker === child) worker = null;
    rejectAllPending('worker_exited');
    console.log(`[depth-ai] worker exited (code=${code}, memory freed)`);
  });
  return child;
}

function disposeWorker() {
  const child = worker;
  worker = null;
  rejectAllPending('worker_disposed');
  if (!child) return;
  try {
    if (child.connected) child.send({ type: 'shutdown' }, () => {});
  } catch (_) {}
  try { child.kill(); } catch (_) {}
}

async function runWorkerInference(srcRgb, sw, sh, modelPath, salientModelPath = '') {
  const child = ensureWorker();
  if (!child) return null;
  const id = ++workerSeq;
  const rgbB64 = Buffer.from(srcRgb.buffer, srcRgb.byteOffset, srcRgb.byteLength).toString('base64');
  const msg = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      workerPending.delete(id);
      // 一旦超时立刻强杀僵死子进程，确保后续重试必然拉起全新健康 worker，绝不无限超时
      disposeWorker();
      reject(new Error('worker_timeout'));
    }, 20000);
    workerPending.set(id, { resolve, reject, timer });
    try {
      child.send({ id, rgbB64, w: sw, h: sh, modelPath, salientModelPath });
    } catch (e) {
      clearTimeout(timer);
      workerPending.delete(id);
      reject(e);
    }
  });
  if (!msg || !msg.ok || !msg.depthB64) return null;
  const buf = Buffer.from(msg.depthB64, 'base64');
  const hw = sw * sh;
  if (buf.byteLength < hw * 4) return null;
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + hw * 4);
  let salient = null;
  if (msg.salientB64) {
    const sBuf = Buffer.from(msg.salientB64, 'base64');
    if (sBuf.byteLength >= hw * 4) {
      const sAb = sBuf.buffer.slice(sBuf.byteOffset, sBuf.byteOffset + hw * 4);
      salient = new Float32Array(sAb);
    }
  }
  return { norm: new Float32Array(ab), salient, ms: msg.ms || 0, salientMs: msg.salientMs || 0 };
}

async function ensureSession() {
  return Boolean(findModelPath());
}

// 轻量原生 PNG 编码器（RGBA Uint8Array -> PNG Buffer，零第三方依赖，耗时 ~2ms）
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tBuf, data])), 0);
  return Buffer.concat([len, tBuf, data, crcBuf]);
}

function encodeRgbaPng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const rowOff = y * (w * 4 + 1);
    raw[rowOff] = 0; // Filter type 0 (None)
    const srcOff = y * w * 4;
    for (let i = 0; i < w * 4; i++) raw[rowOff + 1 + i] = rgba[srcOff + i];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 3 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// 用整屏 RGB24 (MODEL_W x MODEL_H) 跑一次 AI 3D 相对深度估计，并缓存结果（可选落盘对比诊断图）
async function updateWallpaperDepth(rgbBuf, w, h, sig, debugPath = '', source = '') {
  if (!rgbBuf || rgbBuf.length < w * h * 3) return null;
  if (cachedFrame && sig && cachedFrame.sig === sig && cachedFrame.w === w && cachedFrame.h === h && cachedFrame.source === source) {
    return cachedFrame;
  }
  if (inferLock) {
    try { await inferLock; } catch (_) {}
    if (cachedFrame && sig && cachedFrame.sig === sig && cachedFrame.source === source) return cachedFrame;
  }
  inferLock = (async () => {
    const mp = findModelPath();
    if (!mp) return null;
    const t0 = Date.now();
    // 若传入尺寸与模型尺寸一致直接使用，否则双线性缩放到 MODEL_W x MODEL_H
    let srcRgb = rgbBuf;
    let sw = w, sh = h;
    if (sw !== MODEL_W || sh !== MODEL_H) {
      const resized = new Uint8Array(MODEL_W * MODEL_H * 3);
      for (let y = 0; y < MODEL_H; y++) {
        const fy = (y + 0.5) * sh / MODEL_H - 0.5;
        const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
        const y1 = Math.min(sh - 1, y0 + 1);
        const wy = Math.max(0, Math.min(1, fy - y0));
        for (let x = 0; x < MODEL_W; x++) {
          const fx = (x + 0.5) * sw / MODEL_W - 0.5;
          const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
          const x1 = Math.min(sw - 1, x0 + 1);
          const wx = Math.max(0, Math.min(1, fx - x0));
          const i00 = (y0 * sw + x0) * 3, i10 = (y0 * sw + x1) * 3;
          const i01 = (y1 * sw + x0) * 3, i11 = (y1 * sw + x1) * 3;
          const dst = (y * MODEL_W + x) * 3;
          for (let c = 0; c < 3; c++) {
            const top = srcRgb[i00 + c] * (1 - wx) + srcRgb[i10 + c] * wx;
            const bot = srcRgb[i01 + c] * (1 - wx) + srcRgb[i11 + c] * wx;
            resized[dst + c] = Math.round(top * (1 - wy) + bot * wy);
          }
        }
      }
      srcRgb = resized;
      sw = MODEL_W; sh = MODEL_H;
    }

    const smp = findSalientModelPath();
    let out = null;
    try {
      out = await runWorkerInference(srcRgb, sw, sh, mp, smp);
    } catch (e) {
      // 子进程若在请求间隙刚自动退出，自动拉起一次重试确保 100% 稳定
      console.warn('[depth-ai] worker retry:', e && e.message ? e.message : e);
      try { out = await runWorkerInference(srcRgb, sw, sh, mp, smp); } catch (e2) {
        console.error('[depth-ai] worker failed:', e2 && e2.message ? e2.message : e2);
        return null;
      }
    }
    if (!out || !out.norm) return null;
    const norm = out.norm;
    const salient = out.salient || null;

    cachedFrame = { sig: sig || String(Date.now()), source: source || '', w: sw, h: sh, rgb: new Uint8Array(srcRgb), depth: norm, salient, ts: Date.now() };
    console.log(`[depth-ai] inferred ${sw}x${sh} in ${Date.now() - t0}ms (worker=${out.ms}ms salient=${out.salientMs || 0}ms) src=${cachedFrame.source} sig=${cachedFrame.sig.slice(0, 48)}`);
    if (debugPath) {
      try {
        const cols = salient ? 3 : 2;
        const dw = sw * cols, dh = sh;
        const dbg = new Uint8Array(dw * dh * 4);
        for (let y = 0; y < sh; y++) {
          for (let x = 0; x < sw; x++) {
            const si = y * sw + x;
            const lo = (y * dw + x) * 4;
            dbg[lo] = srcRgb[si * 3]; dbg[lo + 1] = srcRgb[si * 3 + 1]; dbg[lo + 2] = srcRgb[si * 3 + 2]; dbg[lo + 3] = 255;
            const ro = (y * dw + sw + x) * 4;
            const g = Math.round(norm[si] * 255);
            dbg[ro] = g; dbg[ro + 1] = g; dbg[ro + 2] = g; dbg[ro + 3] = 255;
            if (salient) {
              const so = (y * dw + sw * 2 + x) * 4;
              const sg = Math.round(salient[si] * 255);
              dbg[so] = sg; dbg[so + 1] = sg; dbg[so + 2] = sg; dbg[so + 3] = 255;
            }
          }
        }
        fs.writeFileSync(debugPath, encodeRgbaPng(dw, dh, dbg));
      } catch (_) {}
    }
    return cachedFrame;
  })();
  try { return await inferLock; } finally { inferLock = null; }
}

function computeSliceSize(rw, rh) {
  const crw = Math.max(0.01, Math.min(1, Number(rw) || 0.2));
  const crh = Math.max(0.01, Math.min(1, Number(rh) || 0.15));
  return {
    outW: Math.max(96, Math.min(440, Math.round(crw * 1100))),
    outH: Math.max(54, Math.min(260, Math.round(crh * 620))),
  };
}

// Fast O(N) 均值盒滤波（与半径无关的常数复杂度）
function boxFilter(src, w, h, r) {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    const xEndInit = Math.min(w - 1, r);
    for (let x = 0; x <= xEndInit; x++) sum += src[row + x];
    for (let x = 0; x < w; x++) {
      const l = x > r ? x - r : 0;
      const ri = x + r < w ? x + r : w - 1;
      tmp[row + x] = sum / (ri - l + 1);
      if (x >= r) sum -= src[row + x - r];
      if (x + r + 1 < w) sum += src[row + x + r + 1];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    const yEndInit = Math.min(h - 1, r);
    for (let y = 0; y <= yEndInit; y++) sum += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      const t = y > r ? y - r : 0;
      const b = y + r < h ? y + r : h - 1;
      dst[y * w + x] = sum / (b - t + 1);
      if (y >= r) sum -= tmp[(y - r) * w + x];
      if (y + r + 1 < h) sum += tmp[(y + r + 1) * w + x];
    }
  }
  return dst;
}

// 全彩 3 通道引导滤波（He et al. Color Guided Filter）：
// 以高清原图 RGB 轮廓为引导，将 AI 低分辨率深度概率图精准吸附到人物发丝、草坡、山脊、风衣的 1px 真实边界上！
function guidedFilterColor(localR, localG, localB, p, w, h, r, eps) {
  const n = w * h;
  const Ir = new Float32Array(n), Ig = new Float32Array(n), Ib = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    Ir[i] = localR[i] / 255;
    Ig[i] = localG[i] / 255;
    Ib[i] = localB[i] / 255;
  }
  const mR = boxFilter(Ir, w, h, r), mG = boxFilter(Ig, w, h, r), mB = boxFilter(Ib, w, h, r);
  const mP = boxFilter(p, w, h, r);
  const prod = (a, b) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return o; };
  const covRP = boxFilter(prod(Ir, p), w, h, r);
  const covGP = boxFilter(prod(Ig, p), w, h, r);
  const covBP = boxFilter(prod(Ib, p), w, h, r);
  const vRR = boxFilter(prod(Ir, Ir), w, h, r);
  const vRG = boxFilter(prod(Ir, Ig), w, h, r);
  const vRB = boxFilter(prod(Ir, Ib), w, h, r);
  const vGG = boxFilter(prod(Ig, Ig), w, h, r);
  const vGB = boxFilter(prod(Ig, Ib), w, h, r);
  const vBB = boxFilter(prod(Ib, Ib), w, h, r);

  const aR = new Float32Array(n), aG = new Float32Array(n), aB = new Float32Array(n), bArr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r00 = vRR[i] - mR[i] * mR[i] + eps;
    const r01 = vRG[i] - mR[i] * mG[i];
    const r02 = vRB[i] - mR[i] * mB[i];
    const r11 = vGG[i] - mG[i] * mG[i] + eps;
    const r12 = vGB[i] - mG[i] * mB[i];
    const r22 = vBB[i] - mB[i] * mB[i] + eps;
    const cR = covRP[i] - mR[i] * mP[i];
    const cG = covGP[i] - mG[i] * mP[i];
    const cB = covBP[i] - mB[i] * mP[i];
    const i00 = r11 * r22 - r12 * r12;
    const i01 = r02 * r12 - r01 * r22;
    const i02 = r01 * r12 - r02 * r11;
    const i11 = r00 * r22 - r02 * r02;
    const i12 = r02 * r01 - r00 * r12;
    const i22 = r00 * r11 - r01 * r01;
    const det = r00 * i00 + r01 * i01 + r02 * i02;
    const invDet = det > 1e-10 ? 1 / det : 0;
    const ar = (i00 * cR + i01 * cG + i02 * cB) * invDet;
    const ag = (i01 * cR + i11 * cG + i12 * cB) * invDet;
    const ab = (i02 * cR + i12 * cG + i22 * cB) * invDet;
    aR[i] = ar; aG[i] = ag; aB[i] = ab;
    bArr[i] = mP[i] - ar * mR[i] - ag * mG[i] - ab * mB[i];
  }
  const maR = boxFilter(aR, w, h, r), maG = boxFilter(aG, w, h, r), maB = boxFilter(aB, w, h, r), mb = boxFilter(bArr, w, h, r);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = maR[i] * Ir[i] + maG[i] * Ig[i] + maB[i] * Ib[i] + mb[i];
    q[i] = v < 0 ? 0 : (v > 1 ? 1 : v);
  }
  return q;
}

// 通用任意位置前景遮罩切片：给定文字在屏幕上的归一化矩形 (rx, ry, rw, rh)，
// 返回直接供 CSS mask-image / -webkit-mask-image 使用的保底可视遮罩 PNG：
//   Alpha=255 代表远景背景区域（完整显示时钟文字）
//   Alpha=0   代表近景前景物体（时钟文字被前景物体自然遮挡）
// 渲染端直接对原 HTML 文字容器套用 GPU mask-image，0 像素偏移、字体/字距/阴影 100% 保持原样且永不消失！
function sliceForegroundMask(rx, ry, rw, rh, frame = cachedFrame, hiResCrop = null, mode = 'auto') {
  if (!frame || !frame.depth || rw <= 0.01 || rh <= 0.01) {
    return { ok: false, reason: 'no-depth-cache' };
  }
  const crx = Math.max(0, Math.min(0.98, rx));
  const cry = Math.max(0, Math.min(0.98, ry));
  const crw = Math.max(0.01, Math.min(rw, 1 - crx));
  const crh = Math.max(0.01, Math.min(rh, 1 - cry));

  const { outW, outH } = computeSliceSize(crw, crh);
  const fw = frame.w, fh = frame.h;
  const fDepth = frame.depth, fRgb = frame.rgb, fSalient = frame.salient || null;
  const useHiRes = !!(hiResCrop && hiResCrop.rgb && hiResCrop.w === outW && hiResCrop.h === outH && hiResCrop.rgb.length >= outW * outH * 3);

  const localD = new Float32Array(outW * outH);
  const localS = fSalient ? new Float32Array(outW * outH) : null;
  const localR = new Uint8Array(outW * outH);
  const localG = new Uint8Array(outW * outH);
  const localB = new Uint8Array(outW * outH);

  // 1. 像素中心严格对齐双线性采样局部深度图 & 显著性主体图；色彩优先直接采用原生高清裁剪原图（消除低分错位）
  for (let y = 0; y < outH; y++) {
    const gy = (cry + (y + 0.5) / outH * crh) * fh - 0.5;
    const y0 = Math.max(0, Math.min(fh - 1, Math.floor(gy)));
    const y1 = Math.min(fh - 1, y0 + 1);
    const wy = Math.max(0, Math.min(1, gy - y0));
    for (let x = 0; x < outW; x++) {
      const gx = (crx + (x + 0.5) / outW * crw) * fw - 0.5;
      const x0 = Math.max(0, Math.min(fw - 1, Math.floor(gx)));
      const x1 = Math.min(fw - 1, x0 + 1);
      const wx = Math.max(0, Math.min(1, gx - x0));

      const i00 = y0 * fw + x0, i10 = y0 * fw + x1, i01 = y1 * fw + x0, i11 = y1 * fw + x1;
      const idx = y * outW + x;
      const dt = fDepth[i00] * (1 - wx) + fDepth[i10] * wx;
      const db = fDepth[i01] * (1 - wx) + fDepth[i11] * wx;
      localD[idx] = dt * (1 - wy) + db * wy;

      if (localS) {
        const st = fSalient[i00] * (1 - wx) + fSalient[i10] * wx;
        const sb = fSalient[i01] * (1 - wx) + fSalient[i11] * wx;
        localS[idx] = st * (1 - wy) + sb * wy;
      }

      if (useHiRes) {
        const ho = idx * 3;
        localR[idx] = hiResCrop.rgb[ho];
        localG[idx] = hiResCrop.rgb[ho + 1];
        localB[idx] = hiResCrop.rgb[ho + 2];
      } else {
        const r00 = i00 * 3, r10 = i10 * 3, r01 = i01 * 3, r11 = i11 * 3;
        localR[idx] = Math.round((fRgb[r00] * (1 - wx) + fRgb[r10] * wx) * (1 - wy) + (fRgb[r01] * (1 - wx) + fRgb[r11] * wx) * wy);
        localG[idx] = Math.round((fRgb[r00 + 1] * (1 - wx) + fRgb[r10 + 1] * wx) * (1 - wy) + (fRgb[r01 + 1] * (1 - wx) + fRgb[r11 + 1] * wx) * wy);
        localB[idx] = Math.round((fRgb[r00 + 2] * (1 - wx) + fRgb[r10 + 2] * wx) * (1 - wy) + (fRgb[r01 + 2] * (1 - wx) + fRgb[r11 + 2] * wx) * wy);
      }
    }
  }

  const n = outW * outH;
  const effMode = (mode === 'salient' || mode === 'depth') ? mode : 'auto';

  // 1.5 双引擎智能融合：Silueta 显著性前景抠图分支（动漫人物、人像、车船、独立剪影等发丝级精准贴合）
  function trySalientMask(strict) {
    if (!localS) return null;
    let maxS = 0, minS = 1, fgStrong = 0, clearCnt = 0;
    for (let i = 0; i < n; i++) {
      const s = localS[i];
      if (s > maxS) maxS = s;
      if (s < minS) minS = s;
      if (s >= 0.55) fgStrong++;
      if (s >= 0.65 || s <= 0.25) clearCnt++;
    }
    const fgStrongRatio = fgStrong / n;
    const clearRatio = clearCnt / n;
    if (strict) {
      // 智能模式严格判定：必须有明确高置信主体且边界清晰，纯风景/雾气/云海自动交还给 3D 深度引擎
      if (maxS < 0.72 || minS > 0.25 || fgStrongRatio < 0.015 || fgStrongRatio > 0.68 || clearRatio < 0.72) {
        return null;
      }
      // 双引擎物理交叉校验：显著主体的 3D 相对深度不能明显远于背景（防止天空中的太阳/月亮/云朵误遮挡时钟）
      let dFg = 0, cFg = 0, dBg = 0, cBg = 0;
      for (let i = 0; i < n; i++) {
        if (localS[i] >= 0.55) { dFg += localD[i]; cFg++; }
        else if (localS[i] <= 0.25) { dBg += localD[i]; cBg++; }
      }
      if (cFg > 0 && cBg > 0 && (dFg / cFg) < (dBg / cBg) - 0.02) {
        return null;
      }
    } else {
      if (maxS < 0.42 || minS > 0.45 || (maxS - minS) < 0.22) {
        return null;
      }
    }

    // 双轮高清全彩引导滤波：把 320x320 主体预测边缘精准锁死到高清原图发丝与物体轮廓
    const r1 = useHiRes ? 8 : 5;
    const r2 = useHiRes ? 3 : 2;
    const q1 = guidedFilterColor(localR, localG, localB, localS, outW, outH, r1, 0.0008);
    const q2 = guidedFilterColor(localR, localG, localB, q1, outW, outH, r2, 0.00018);

    const rgba = new Uint8Array(n * 4);
    let fgPixels = 0;
    for (let i = 0; i < n; i++) {
      let a = q2[i];
      a = a < 0.38 ? 0 : (a > 0.62 ? 1 : (a - 0.38) / 0.24);
      const byteA = Math.round(a * 255);
      const o = i * 4;
      rgba[o] = 255; rgba[o + 1] = 255; rgba[o + 2] = 255; rgba[o + 3] = 255 - byteA;
      if (byteA > 128) fgPixels++;
    }
    const fgPct = fgPixels / n;
    if (fgPct < 0.008 || fgPct > 0.72) return null;
    const pngBuf = encodeRgbaPng(outW, outH, rgba);
    return {
      ok: true,
      w: outW,
      h: outH,
      hiRes: useHiRes,
      fgPct: Number((fgPct * 100).toFixed(1)),
      gap: Number((maxS - minS).toFixed(3)),
      reason: strict ? 'salient-auto' : 'salient-forced',
      png: 'data:image/png;base64,' + pngBuf.toString('base64'),
    };
  }

  if (effMode === 'salient') {
    const sm = trySalientMask(false);
    if (sm) return sm;
    return { ok: true, png: '', fgPct: 0, reason: 'salient-empty' };
  }
  if (effMode === 'auto' && localS) {
    const sm = trySalientMask(true);
    if (sm) return sm;
  }

  // 2. 分析局部深度分布：用 Otsu 最大类间方差法自适应找到“远景背景”与“近景物体”的自然断层
  const sorted = Float32Array.from(localD).sort();
  const d02 = sorted[Math.floor(n * 0.02)];
  const d98 = sorted[Math.floor(n * 0.98)];
  const span = d98 - d02;

  // 辅助检测：海平面 / 地平线 / 极简水平分界线追踪（解决远景海平面深度平滑渐变、Otsu 切不到水天线的问题）
  function tryHorizonLineMask() {
    if (outH < 24 || outW < 40) return null;
    // 有高清原图时用 2px 精密跨步，低分退回时按采样密度自适应跨步
    const step = useHiRes ? 2 : Math.max(2, Math.min(6, Math.round((outH / Math.max(10, crh * fh)) * 1.15)));
    const rowEdge = new Float32Array(outH);
    const edgeSamples = [];
    for (let y = step; y < outH - step; y++) {
      let s = 0;
      const rUp = (y - step) * outW, rDn = (y + step) * outW;
      const rUp1 = (y - 1) * outW, rDn1 = (y + 1) * outW;
      for (let x = 2; x < outW - 2; x++) {
        const d1 = Math.abs(localR[rDn1 + x] - localR[rUp1 + x]) + Math.abs(localG[rDn1 + x] - localG[rUp1 + x]) + Math.abs(localB[rDn1 + x] - localB[rUp1 + x]);
        const dS = Math.abs(localR[rDn + x] - localR[rUp + x]) + Math.abs(localG[rDn + x] - localG[rUp + x]) + Math.abs(localB[rDn + x] - localB[rUp + x]);
        s += Math.max(d1, dS);
      }
      const avg = s / Math.max(1, outW - 4);
      rowEdge[y] = avg;
      edgeSamples.push(avg);
    }
    edgeSamples.sort((a, b) => a - b);
    const medEdge = edgeSamples[Math.floor(edgeSamples.length * 0.5)] || 1;
    // 在文字区域 15% ~ 92% 高度范围内寻找最尖锐的连续水平分界线（如海平面水天线/草原地平线/霞光海岸）
    let bestY = -1, bestVal = 0;
    const yMin = Math.max(step + 1, Math.floor(outH * 0.15));
    const yMax = Math.min(outH - step - 1, Math.floor(outH * 0.92));
    for (let y = yMin; y <= yMax; y++) {
      if (rowEdge[y] > bestVal) { bestVal = rowEdge[y]; bestY = y; }
    }
    // 必须是一条显著清晰的贯通横线（超过绝对阈值且显著高于其余行中位数，排除纯天空缓慢渐变）
    if (bestY < 0 || bestVal < 11 || bestVal < medEdge * 2.15) return null;

    // 确认横线贯通度：真正的海平面/笔直地平线必须横贯整框（>=86% 的列命中，且不存在连续 >12% 宽度的脱落段，
    // 防止“右侧平缓、左侧下滑”的起伏山脊被误当成笔直海平面，导致下滑一侧数字在半空中被水平切掉！）
    let colHits = 0;
    let maxMissRun = 0, curMissRun = 0;
    const colY = new Float32Array(outW);
    const colStrong = new Uint8Array(outW);
    for (let x = 0; x < outW; x++) {
      let cy = bestY, cMax = -1;
      for (let dy = -3; dy <= 3; dy++) {
        const yy = bestY + dy;
        if (yy < step || yy >= outH - step) continue;
        const rU = (yy - step) * outW + x, rD = (yy + step) * outW + x;
        const e = Math.abs(localR[rD] - localR[rU]) + Math.abs(localG[rD] - localG[rU]) + Math.abs(localB[rD] - localB[rU]);
        if (e > cMax) { cMax = e; cy = yy; }
      }
      colY[x] = cy;
      if (cMax >= Math.max(9.5, medEdge * 1.75)) {
        colHits++;
        colStrong[x] = 1;
        curMissRun = 0;
      } else {
        curMissRun++;
        if (curMissRun > maxMissRun) maxMissRun = curMissRun;
      }
    }
    if (colHits < outW * 0.86 || maxMissRun > Math.max(10, outW * 0.12)) return null;
    // 弱特征列用中位行高回填，并校验强特征列的平直度（排除起伏山脊/三角形山峰被误当成笔直海平面）
    let sumStrongY = 0, cntStrongY = 0;
    for (let x = 0; x < outW; x++) {
      if (colStrong[x]) { sumStrongY += colY[x]; cntStrongY++; }
      else colY[x] = bestY;
    }
    const meanStrongY = cntStrongY > 0 ? sumStrongY / cntStrongY : bestY;
    let varY = 0;
    for (let x = 0; x < outW; x++) {
      if (colStrong[x]) { const dy = colY[x] - meanStrongY; varY += dy * dy; }
    }
    const stdY = Math.sqrt(varY / Math.max(1, cntStrongY));
    if (stdY > Math.max(2.0, outH * 0.032)) return null;

    // 物理深度方向校验：横线下方必须属于前景（海面/地面），上方属于远景（天空）
    // 注意：海平线处天空与远海都在光学无穷远，小框内局部深度差可能仅 ~0.001，因此结合整屏上下深度梯度共同判定！
    let dAbove = 0, cAbove = 0, dBelow = 0, cBelow = 0;
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const d = localD[y * outW + x];
        if (y < bestY - 1) { dAbove += d; cAbove++; }
        else if (y > bestY + 1) { dBelow += d; cBelow++; }
      }
    }
    const mAbove = cAbove > 0 ? dAbove / cAbove : 0;
    const mBelow = cBelow > 0 ? dBelow / cBelow : 0;
    const hyFull = Math.max(2, Math.min(fh - 3, Math.round((cry + (bestY / outH) * crh) * fh)));
    let gAbove = 0, gcAbove = 0, gBelow = 0, gcBelow = 0;
    for (let y = 0; y < fh; y += 2) {
      for (let x = 0; x < fw; x += 4) {
        const d = fDepth[y * fw + x];
        if (y < hyFull) { gAbove += d; gcAbove++; }
        else if (y > hyFull) { gBelow += d; gcBelow++; }
      }
    }
    const gmAbove = gcAbove > 0 ? gAbove / gcAbove : 0;
    const gmBelow = gcBelow > 0 ? gBelow / gcBelow : 0;
    const localOk = mBelow >= mAbove + 0.004;
    const globalOk = (gmBelow >= gmAbove + 0.05) && (mBelow >= mAbove - 0.005);
    if (!localOk && !globalOk) return null;

    // 对逐列追踪的边界做 9px 滑动均值平滑，既跟紧轻微倾斜的海岸线又保持笔直利落
    const smoothY = new Float32Array(outW);
    for (let x = 0; x < outW; x++) {
      let sum = 0, cnt = 0;
      for (let dx = -4; dx <= 4; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < outW) { sum += colY[nx]; cnt++; }
      }
      smoothY[x] = sum / cnt;
    }

    const rgba = new Uint8Array(n * 4);
    let fgPixels = 0;
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const diffY = y - smoothY[x];
        // 1px 抗锯齿硬朗水天线切分：直接输出 CSS mask-image 反相 Alpha（上方天空=255露出文字，下方海面=0遮挡文字）
        let fgA = diffY <= -0.6 ? 0 : (diffY >= 0.6 ? 255 : Math.round(((diffY + 0.6) / 1.2) * 255));
        const o = (y * outW + x) * 4;
        rgba[o] = 255; rgba[o + 1] = 255; rgba[o + 2] = 255; rgba[o + 3] = 255 - fgA;
        if (fgA > 128) fgPixels++;
      }
    }
    const fgPct = fgPixels / n;
    if (fgPct < 0.03 || fgPct > 0.72) return null;
    const pngBuf = encodeRgbaPng(outW, outH, rgba);
    return {
      ok: true,
      w: outW,
      h: outH,
      fgPct: Number((fgPct * 100).toFixed(1)),
      gap: Number((mBelow - mAbove).toFixed(3)),
      reason: 'horizon-line',
      png: 'data:image/png;base64,' + pngBuf.toString('base64'),
    };
  }

  // 若局部立体深度跨度偏小（如平滑渐变的海平面/地平线），优先尝试精准水平分界线追踪
  if (span < 0.055) {
    const hm = tryHorizonLineMask();
    if (hm) return hm;
    return { ok: true, png: '', fgPct: 0, span: Number(span.toFixed(3)), reason: 'flat-depth' };
  }

  const BINS = 128;
  const hist = new Uint32Array(BINS);
  for (let i = 0; i < n; i++) {
    const b = Math.max(0, Math.min(BINS - 1, Math.floor(((localD[i] - d02) / Math.max(1e-5, span)) * (BINS - 1))));
    hist[b]++;
  }
  let sumAll = 0;
  for (let i = 0; i < BINS; i++) sumAll += i * hist[i];
  let sumB = 0, wB = 0, maxVar = -1, bestBin = 64;
  for (let i = 0; i < BINS - 1; i++) {
    wB += hist[i];
    if (wB === 0) continue;
    const wF = n - wB;
    if (wF === 0) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) { maxVar = between; bestBin = i; }
  }

  let threshold = d02 + (bestBin / (BINS - 1)) * span;
  // 计算前后景两层真实深度差，确保存在明显立体层次
  let bgSum = 0, bgCnt = 0, fgSum = 0, fgCnt = 0;
  for (let i = 0; i < n; i++) {
    if (localD[i] >= threshold) { fgSum += localD[i]; fgCnt++; }
    else { bgSum += localD[i]; bgCnt++; }
  }
  const meanBg = bgCnt > 0 ? bgSum / bgCnt : d02;
  const meanFg = fgCnt > 0 ? fgSum / fgCnt : d98;
  const gap = meanFg - meanBg;
  // 仅当 AI 深度断层过弱（< 0.055，无法靠深度本身切分，典型如远景平直海平面）时才退回水平水天线兜底；
  // 只要 AI 深度图本身具备清晰立体断层（>= 0.055），永远交由 AI 深度图 + 双轮全彩引导滤波精准贴合任意起伏轮廓！
  if (gap < 0.055) {
    const hm = tryHorizonLineMask();
    if (hm) return hm;
    return { ok: true, png: '', fgPct: 0, gap: Number(gap.toFixed(3)), reason: 'low-gap' };
  }
  // 防纯渐变天空误切：当深度断层偏弱（0.055 ~ 0.095）时，校验 Otsu 交界线上是否存在真实色彩/明暗边界
  if (gap < 0.095) {
    let bEdgeSum = 0, bEdgeCnt = 0;
    const eStep = Math.max(2, Math.min(4, Math.round(outH / Math.max(10, crh * fh))));
    for (let y = eStep; y < outH - eStep; y += 2) {
      for (let x = eStep; x < outW - eStep; x += 2) {
        const idx = y * outW + x;
        const f0 = localD[idx] >= threshold;
        const f1 = localD[idx + 1] >= threshold;
        const f2 = localD[idx + outW] >= threshold;
        if (f0 !== f1 || f0 !== f2) {
          const iU = (y - eStep) * outW + x, iD = (y + eStep) * outW + x;
          const iL = y * outW + (x - eStep), iR = y * outW + (x + eStep);
          const dv = Math.abs(localR[iD] - localR[iU]) + Math.abs(localG[iD] - localG[iU]) + Math.abs(localB[iD] - localB[iU]);
          const dh = Math.abs(localR[iR] - localR[iL]) + Math.abs(localG[iR] - localG[iL]) + Math.abs(localB[iR] - localB[iL]);
          bEdgeSum += Math.max(dv, dh);
          bEdgeCnt++;
        }
      }
    }
    if (bEdgeCnt > 0 && (bEdgeSum / bEdgeCnt) < 10) {
      return { ok: true, png: '', fgPct: 0, gap: Number(gap.toFixed(3)), reason: 'smooth-gradient' };
    }
  }

  // 安全可读性保护：若前景占比超过 62%，顺势上移阈值只保留最前沿 35% 遮挡，保证大特写/高占比构图下数字依然清晰可读
  if (fgCnt > n * 0.62) {
    threshold = sorted[Math.floor(n * 0.65)];
  }

  // 3. 生成初始柔和前景概率图 fg0 (0..1)
  // 当背景含多层远山薄雾时，适当微抬前景门槛避免浅色远山雾带误判为前景，让边缘更紧贴深色近景山脊
  const band = Math.max(0.014, span * 0.04);
  const fg0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = (localD[i] - (threshold - band)) / (2 * band);
    fg0[i] = v <= 0 ? 0 : (v >= 1 ? 1 : v);
  }

  // 4. 双轮高清全彩引导滤波（Color Guided Filter）：
  // 第一轮大半径（r=10）将 AI 深度图可能偏移的轮廓整体拉回高清原图物体边缘；
  // 第二轮小半径（r=3）锁死 1px 级发丝/风衣/草坡/起伏山脊锐利轮廓
  const r1 = useHiRes ? 10 : 6;
  const r2 = useHiRes ? 3 : 2;
  const q1 = guidedFilterColor(localR, localG, localB, fg0, outW, outH, r1, 0.0010);
  const q2 = guidedFilterColor(localR, localG, localB, q1, outW, outH, r2, 0.00022);

  const fgRefined = new Uint8Array(n);
  let fgPixels = 0;
  for (let i = 0; i < n; i++) {
    let a = q2[i];
    // 收紧过渡带 [0.40, 0.60] -> [0, 1]，彻底抑制草坡/亮边 1~2px 半透明渗色，保留 1px 抗锯齿
    a = a < 0.40 ? 0 : (a > 0.60 ? 1 : (a - 0.40) / 0.20);
    const byteA = Math.round(a * 255);
    fgRefined[i] = byteA;
    if (byteA > 128) fgPixels++;
  }

  const fgPct = fgPixels / n;
  // 严格可读性护栏：确保至少保留 >=28% 可见文字，绝不可能让时钟文字整块消失！
  if (fgPct < 0.008 || fgPct > 0.72) {
    return { ok: true, png: '', fgPct: Number((fgPct * 100).toFixed(1)), reason: 'out-of-range' };
  }

  // 5. 编码为 CSS mask-image 专用反相 Alpha PNG（Alpha=255 露出背景文字；Alpha=0 前景物体遮挡文字）
  const rgba = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    rgba[o] = 255;
    rgba[o + 1] = 255;
    rgba[o + 2] = 255;
    rgba[o + 3] = 255 - fgRefined[i];
  }
  const pngBuf = encodeRgbaPng(outW, outH, rgba);
  return {
    ok: true,
    w: outW,
    h: outH,
    hiRes: useHiRes,
    fgPct: Number((fgPct * 100).toFixed(1)),
    gap: Number(gap.toFixed(3)),
    png: 'data:image/png;base64,' + pngBuf.toString('base64'),
  };
}

function getCachedFrame() { return cachedFrame; }
function clearCache() { cachedFrame = null; }

module.exports = {
  MODEL_W,
  MODEL_H,
  computeSliceSize,
  ensureSession,
  updateWallpaperDepth,
  sliceForegroundMask,
  getCachedFrame,
  clearCache,
  disposeWorker,
};
