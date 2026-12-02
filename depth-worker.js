'use strict';

// 独立短生命周期 AI 3D 景深推理子进程（仅在壁纸切换时按需拉起，空闲 8 秒自动退出，100% 归还 ~260MB ONNX 内存给 Windows）
const os = require('os');

let ort = null;
try { ort = require('onnxruntime-node'); } catch (_) { ort = null; }

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const IDLE_MS = Math.max(1500, Number(process.env.CLEARDOCK_DEPTH_IDLE_MS) || 8000);

let session = null;
let sessionPath = '';
let sessionPromise = null;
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
  const s = session;
  session = null;
  sessionPath = '';
  if (s && typeof s.release === 'function') {
    try { await s.release(); } catch (_) {}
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
  if (session && sessionPath === modelPath) return session;
  if (sessionPromise) return sessionPromise;
  sessionPromise = (async () => {
    try {
      if (session && typeof session.release === 'function') {
        try { await session.release(); } catch (_) {}
      }
      session = null;
      const threads = Math.max(2, Math.min(4, (os.cpus() && os.cpus().length) || 4));
      const s = await ort.InferenceSession.create(modelPath, {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
        intraOpNumThreads: threads,
      });
      session = s;
      sessionPath = modelPath;
      return s;
    } catch (e) {
      console.error('[depth-worker] session create failed:', e && e.message ? e.message : e);
      return null;
    } finally {
      sessionPromise = null;
    }
  })();
  return sessionPromise;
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
  return { id: msg.id, ok: true, depthB64, w: sw, h: sh, ms: Date.now() - t0 };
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
