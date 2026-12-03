'use strict';

// 独立短生命周期 AI 3D 景深推理子进程（仅在壁纸切换时按需拉起，空闲 8 秒自动退出，100% 归还 ~260MB ONNX 内存给 Windows）
const os = require('os');

let ort = null;
try { ort = require('onnxruntime-node'); } catch (_) { ort = null; }

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const IDLE_MS = Math.max(1500, Number(process.env.CLEARDOCK_DEPTH_IDLE_MS) || 8000);

const SALIENT_SIZE = 320;
const sessions = new Map(); // modelPath -> InferenceSession
const sessionPromises = new Map(); // modelPath -> Promise<InferenceSession | null>
let inFlight = 0;
let idleTimer = null;

function clearIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

async function shutdownNow() {
  clearIdleTimer();
  const list = Array.from(sessions.values());
  sessions.clear();
  sessionPromises.clear();
  for (const s of list) {
    if (s && typeof s.release === 'function') {
      try { await s.release(); } catch (_) {}
    }
  }
  process.exit(0);
}

function armIdleTimer() {
  clearIdleTimer();
  if (inFlight > 0) return;
  idleTimer = setTimeout(() => {
    if (inFlight === 0) shutdownNow();
  }, IDLE_MS);
}

async function ensureSession(modelPath) {
  if (!ort || !modelPath) return null;
  if (sessions.has(modelPath)) return sessions.get(modelPath);
  if (sessionPromises.has(modelPath)) return sessionPromises.get(modelPath);
  const p = (async () => {
    try {
      const threads = Math.max(2, Math.min(4, (os.cpus() && os.cpus().length) || 4));
      const s = await ort.InferenceSession.create(modelPath, {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
        intraOpNumThreads: threads,
      });
      sessions.set(modelPath, s);
      return s;
    } catch (e) {
      console.error('[depth-worker] session create failed:', modelPath, e && e.message ? e.message : e);
      return null;
    } finally {
      sessionPromises.delete(modelPath);
    }
  })();
  sessionPromises.set(modelPath, p);
  return p;
}

async function runInference(msg) {
  const t0 = Date.now();
  const sess = await ensureSession(msg.modelPath);
  if (!sess) return { id: msg.id, ok: false, err: 'session_unavailable' };
  const sw = Number(msg.w) || 448;
  const sh = Number(msg.h) || 252;
  const srcRgb = Buffer.from(String(msg.rgbB64 || ''), 'base64');
  const hw = sw * sh;
  if (srcRgb.length < hw * 3) return { id: msg.id, ok: false, err: 'bad_rgb_length' };

  const chw = new Float32Array(3 * hw);
  for (let i = 0; i < hw; i++) {
    const o = i * 3;
    chw[i] = (srcRgb[o] / 255.0 - MEAN[0]) / STD[0];
    chw[hw + i] = (srcRgb[o + 1] / 255.0 - MEAN[1]) / STD[1];
    chw[hw * 2 + i] = (srcRgb[o + 2] / 255.0 - MEAN[2]) / STD[2];
  }

  const inputName = sess.inputNames[0] || 'pixel_values';
  const outName = sess.outputNames[0] || 'predicted_depth';
  const outputs = await sess.run({ [inputName]: new ort.Tensor('float32', chw, [1, 3, sh, sw]) });
  const rawDepth = outputs[outName].data;

  // 稳健分位归一化 [p02, p98] -> [0, 1]（0=最远天空/背景，1=最近前景物体）
  const sample = [];
  for (let i = 0; i < hw; i += 4) sample.push(rawDepth[i]);
  sample.sort((a, b) => a - b);
  const p02 = sample[Math.floor(sample.length * 0.02)] || 0;
  const p98 = sample[Math.floor(sample.length * 0.98)] || 1;
  const denom = Math.max(1e-5, p98 - p02);
  const norm = new Float32Array(hw);
  for (let i = 0; i < hw; i++) {
    const v = (rawDepth[i] - p02) / denom;
    norm[i] = v < 0 ? 0 : (v > 1 ? 1 : v);
  }
  const depthB64 = Buffer.from(norm.buffer, norm.byteOffset, norm.byteLength).toString('base64');

  // 第二引擎：Silueta 显著性前景抠图（320x320 -> 双线性回采到 sw x sh，动漫人物/人像/车船等主体发丝级识别）
  let salientB64 = '';
  let salientMs = 0;
  if (msg.salientModelPath) {
    const ts0 = Date.now();
    try {
      const sSess = await ensureSession(msg.salientModelPath);
      if (sSess) {
        const S = SALIENT_SIZE;
        const sHw = S * S;
        const sChw = new Float32Array(3 * sHw);
        for (let y = 0; y < S; y++) {
          const fy = (y + 0.5) * sh / S - 0.5;
          const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
          const y1 = Math.min(sh - 1, y0 + 1);
          const wy = Math.max(0, Math.min(1, fy - y0));
          for (let x = 0; x < S; x++) {
            const fx = (x + 0.5) * sw / S - 0.5;
            const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
            const x1 = Math.min(sw - 1, x0 + 1);
            const wx = Math.max(0, Math.min(1, fx - x0));
            const i00 = (y0 * sw + x0) * 3, i10 = (y0 * sw + x1) * 3;
            const i01 = (y1 * sw + x0) * 3, i11 = (y1 * sw + x1) * 3;
            const dst = y * S + x;
            const r = ((srcRgb[i00] * (1 - wx) + srcRgb[i10] * wx) * (1 - wy) + (srcRgb[i01] * (1 - wx) + srcRgb[i11] * wx) * wy) / 255.0;
            const g = ((srcRgb[i00 + 1] * (1 - wx) + srcRgb[i10 + 1] * wx) * (1 - wy) + (srcRgb[i01 + 1] * (1 - wx) + srcRgb[i11 + 1] * wx) * wy) / 255.0;
            const b = ((srcRgb[i00 + 2] * (1 - wx) + srcRgb[i10 + 2] * wx) * (1 - wy) + (srcRgb[i01 + 2] * (1 - wx) + srcRgb[i11 + 2] * wx) * wy) / 255.0;
            sChw[dst] = (r - MEAN[0]) / STD[0];
            sChw[sHw + dst] = (g - MEAN[1]) / STD[1];
            sChw[sHw * 2 + dst] = (b - MEAN[2]) / STD[2];
          }
        }
        const sIn = sSess.inputNames[0] || 'input.1';
        const sOut = sSess.outputNames[0] || '1959';
        const sRes = await sSess.run({ [sIn]: new ort.Tensor('float32', sChw, [1, 3, S, S]) });
        const sRaw = sRes[sOut].data;
        const sNorm = new Float32Array(hw);
        for (let y = 0; y < sh; y++) {
          const fy = (y + 0.5) * S / sh - 0.5;
          const y0 = Math.max(0, Math.min(S - 1, Math.floor(fy)));
          const y1 = Math.min(S - 1, y0 + 1);
          const wy = Math.max(0, Math.min(1, fy - y0));
          for (let x = 0; x < sw; x++) {
            const fx = (x + 0.5) * S / sw - 0.5;
            const x0 = Math.max(0, Math.min(S - 1, Math.floor(fx)));
            const x1 = Math.min(S - 1, x0 + 1);
            const wx = Math.max(0, Math.min(1, fx - x0));
            const top = sRaw[y0 * S + x0] * (1 - wx) + sRaw[y0 * S + x1] * wx;
            const bot = sRaw[y1 * S + x0] * (1 - wx) + sRaw[y1 * S + x1] * wx;
            const v = top * (1 - wy) + bot * wy;
            sNorm[y * sw + x] = v < 0 ? 0 : (v > 1 ? 1 : v);
          }
        }
        salientB64 = Buffer.from(sNorm.buffer, sNorm.byteOffset, sNorm.byteLength).toString('base64');
        salientMs = Date.now() - ts0;
      }
    } catch (e) {
      console.error('[depth-worker] salient inference failed:', e && e.message ? e.message : e);
    }
  }

  return { id: msg.id, ok: true, depthB64, salientB64, w: sw, h: sh, ms: Date.now() - t0, salientMs };
}

process.on('message', async (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'shutdown') {
    shutdownNow();
    return;
  }
  clearIdleTimer();
  inFlight++;
  try {
    const res = await runInference(msg);
    if (process.connected) process.send(res);
  } catch (e) {
    if (process.connected) {
      process.send({ id: msg.id, ok: false, err: e && e.message ? e.message : String(e) });
    }
  } finally {
    inFlight = Math.max(0, inFlight - 1);
    armIdleTimer();
  }
});

process.on('disconnect', () => {
  shutdownNow();
});

armIdleTimer();
