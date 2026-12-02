'use strict';
// 澄台 0.9.2 —— Rainmeter 4.5 级内置解析与回写引擎
// 完整支持：.rmskin/.zip 解压、包专属 TTF/OTF/WOFF 字体识别、@Include 变量溯源与回写、
// MeterStyle 继承、r/R 相对排版、9 宫格对齐、InlineSetting/StringEffect、Roundline、Shape、ImageTint、包围盒归一化。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

function detectEncodingAndRead(fp) {
  const buf = fs.readFileSync(fp);
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) {
    return { enc: 'utf16le', bom: true, text: buf.slice(2).toString('utf16le') };
  }
  if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) {
    const sw = Buffer.from(buf.slice(2));
    if (sw.length % 2 === 0) sw.swap16();
    return { enc: 'utf16le', bom: true, text: sw.toString('utf16le') };
  }
  if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
    return { enc: 'utf8', bom: true, text: buf.slice(3).toString('utf8') };
  }
  return { enc: 'utf8', bom: false, text: buf.toString('utf8') };
}

function writeTextPreservingEncoding(fp, text, info) {
  if (info && info.enc === 'utf16le') {
    const body = Buffer.from(text, 'utf16le');
    const out = info.bom ? Buffer.concat([Buffer.from([0xFF, 0xFE]), body]) : body;
    fs.writeFileSync(fp, out);
    return;
  }
  const body = Buffer.from(text, 'utf8');
  const out = info && info.bom ? Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), body]) : body;
  fs.writeFileSync(fp, out);
}

function readIniRaw(fp) {
  return detectEncodingAndRead(fp).text;
}

// 剥离 INI 值最外层成对双引号（兼容多层包裹，解决 ""18:19"" 与 "%1" 残留引号）
function stripIniQuotes(val) {
  let s = String(val == null ? '' : val).trim();
  while (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    s = s.slice(1, -1);
  }
  return s;
}

// 识别内部正则 / 多语言映射 / 爬虫抓取等非用户参数，供管理面板默认折叠
function isInternalNoiseVar(key, rawVal, expandedVal) {
  const k = String(key || '').trim();
  const v = String(expandedVal || rawVal || '').trim();
  if (v.length > 120) return true;
  if (/\(\?[a-z]*\)|\\d\{|\.\*<|\[[^\]]{3,}\]\+/.test(v)) return true;
  if (/^((day\d|current|today|tomorrow).*(general|wind|icon|temp|high|low|desc|precip|humid|uv|press)|regexp|url|finishaction|update|skinwidth|skinheight)$/i.test(k)) return true;
  if (/^(date|conditions)$/i.test(k) && v.includes('":"')) return true;
  if (/^https?:\/\//i.test(v)) return true;
  return false;
}

function writeIniRaw(fp, content) {
  const info = fs.existsSync(fp) ? detectEncodingAndRead(fp) : { enc: 'utf8', bom: true };
  writeTextPreservingEncoding(fp, String(content == null ? '' : content), info);
  return true;
}

// 保留原文件编码与所有注释、排版，精准回写 [Variables] 内的单个键值
function updateIniVariable(fp, key, newValue) {
  const info = detectEncodingAndRead(fp);
  const eol = info.text.includes('\r\n') ? '\r\n' : '\n';
  const lines = info.text.split(/\r?\n/);
  const keyLow = String(key || '').trim().toLowerCase();
  let inVars = false;
  let varsStart = -1;
  let varsEnd = lines.length;
  let replaced = false;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const secM = /^\[([^\]]+)\]$/.exec(t);
    if (secM) {
      if (inVars) { varsEnd = i; break; }
      if (secM[1].trim().toLowerCase() === 'variables') { inVars = true; varsStart = i; }
      continue;
    }
    if (!inVars || !t || t.startsWith(';') || t.startsWith('#')) continue;
    const eq = lines[i].indexOf('=');
    if (eq > 0 && lines[i].slice(0, eq).trim().toLowerCase() === keyLow) {
      const prefix = lines[i].slice(0, eq + 1);
      const afterEq = lines[i].slice(eq + 1);
      const spM = /^(\s*)/.exec(afterEq);
      lines[i] = prefix + (spM ? spM[1] : '') + String(newValue);
      replaced = true;
      break;
    }
  }
  if (!replaced) {
    if (varsStart >= 0) {
      let ins = varsStart + 1;
      for (let j = varsStart + 1; j < varsEnd; j++) if (lines[j].trim()) ins = j + 1;
      lines.splice(ins, 0, `${key}=${newValue}`);
    } else {
      lines.unshift('[Variables]', `${key}=${newValue}`, '');
    }
  }
  writeTextPreservingEncoding(fp, lines.join(eol), info);
  return true;
}

// 从 TTF / OTF 二进制 name 表解析字体真实 Font Family 名称（NameID 16 > NameID 1）
function readFontFamilyFromBuffer(buf) {
  try {
    if (!buf || buf.length < 12) return '';
    const tag = buf.toString('ascii', 0, 4);
    const numTables = buf.readUInt16BE(4);
    if (numTables > 128 || tag === 'wOFF' || tag === 'wOF2') return '';
    let nameOff = 0, nameLen = 0;
    for (let i = 0; i < numTables; i++) {
      const off = 12 + i * 16;
      if (off + 16 > buf.length) break;
      if (buf.toString('ascii', off, off + 4) === 'name') {
        nameOff = buf.readUInt32BE(off + 8);
        nameLen = buf.readUInt32BE(off + 12);
        break;
      }
    }
    if (!nameOff || nameOff + 6 > buf.length) return '';
    const count = buf.readUInt16BE(nameOff + 2);
    const strBase = nameOff + buf.readUInt16BE(nameOff + 4);
    let best16 = '', best1 = '';
    for (let i = 0; i < count; i++) {
      const rec = nameOff + 6 + i * 12;
      if (rec + 12 > nameOff + nameLen || rec + 12 > buf.length) break;
      const plat = buf.readUInt16BE(rec);
      const nameId = buf.readUInt16BE(rec + 6);
      if (nameId !== 1 && nameId !== 16) continue;
      const len = buf.readUInt16BE(rec + 8);
      const off = strBase + buf.readUInt16BE(rec + 10);
      if (len <= 0 || off + len > buf.length) continue;
      let val = '';
      if (plat === 3 || plat === 0) {
        const sw = Buffer.from(buf.subarray(off, off + len));
        if (sw.length % 2 === 0) { sw.swap16(); val = sw.toString('utf16le'); }
      } else {
        val = buf.subarray(off, off + len).toString('latin1');
      }
      val = val.replace(/\u0000/g, '').trim();
      if (!val) continue;
      if (nameId === 16 && (!best16 || plat === 3)) best16 = val;
      if (nameId === 1 && (!best1 || plat === 3)) best1 = val;
    }
    return best16 || best1 || '';
  } catch (_) {
    return '';
  }
}

function discoverFonts(resDir) {
  const fonts = [];
  const seen = new Set();
  if (!resDir) return fonts;
  const rootDir = resDir.replace(/[\\/]+$/, '');
  if (!fs.existsSync(rootDir)) return fonts;
  function walk(cur, depth) {
    if (depth > 3 || fonts.length >= 24) return;
    let ents = [];
    try { ents = fs.readdirSync(cur, { withFileTypes: true }); } catch (_) { return; }
    for (const e of ents) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (/\.(ttf|otf|woff2?)$/i.test(e.name)) {
        const abs = path.resolve(full);
        const key = abs.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const alias = path.basename(e.name, path.extname(e.name));
        let family = alias;
        if (/\.(ttf|otf)$/i.test(e.name)) {
          try {
            const parsed = readFontFamilyFromBuffer(fs.readFileSync(abs));
            if (parsed) family = parsed;
          } catch (_) {}
        }
        fonts.push({ family, alias, file: e.name, url: 'gbfile://' + encodeURIComponent(abs) });
      }
    }
  }
  walk(rootDir, 0);
  return fonts;
}

function parseIniRaw(text) {
  const sections = {};
  let cur = '';
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const sec = /^\[([^\]]+)\]$/.exec(line);
    if (sec) { cur = sec[1].trim(); if (!sections[cur]) sections[cur] = {}; continue; }
    const eq = line.indexOf('=');
    if (eq > 0 && cur) {
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      sections[cur][k] = v;
    }
  }
  return sections;
}

function findSectionCI(sections, name) {
  const low = String(name || '').toLowerCase();
  for (const k of Object.keys(sections)) if (k.toLowerCase() === low) return sections[k];
  return null;
}

function mergeSectionVars(sections, vars, varMeta, filePath) {
  const vSec = findSectionCI(sections, 'Variables');
  if (vSec) {
    for (const [k, v] of Object.entries(vSec)) {
      vars[k] = v;
      varMeta[k.toLowerCase()] = { key: k, rawValue: v, filePath };
    }
  }
}

function findResourcesDir(startDir) {
  let cur = path.resolve(startDir);
  for (let i = 0; i < 6; i++) {
    const cand = path.join(cur, '@Resources');
    try { if (fs.existsSync(cand) && fs.statSync(cand).isDirectory()) return cand + path.sep; } catch (_) {}
    const parent = path.dirname(cur);
    if (!parent || parent === cur) break;
    cur = parent;
  }
  return path.join(startDir, '@Resources') + path.sep;
}

function expandVars(val, vars) {
  let out = String(val == null ? '' : val);
  for (let pass = 0; pass < 6; pass++) {
    const next = out.replace(/#([^#\r\n]+)#/g, (m, k) => {
      const low = k.toLowerCase();
      if (low === 'crlf') return '\n';
      const hit = Object.keys(vars).find((x) => x.toLowerCase() === low);
      return hit != null ? vars[hit] : m;
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

function loadWithIncludes(iniPath, vars, varMeta, visited = new Set()) {
  const normPath = path.resolve(iniPath).toLowerCase();
  if (visited.has(normPath) || visited.size > 24) return {};
  visited.add(normPath);

  let raw = '';
  try { raw = readIniRaw(iniPath); } catch (_) { return {}; }
  const own = parseIniRaw(raw);
  mergeSectionVars(own, vars, varMeta, iniPath);

  const merged = {};
  const dir = path.dirname(iniPath);
  const incEntries = [];
  for (const sec of Object.values(own)) {
    for (const [k, v] of Object.entries(sec)) {
      if (/^@include\d*$/i.test(k)) incEntries.push(v);
    }
  }
  for (const rawInc of incEntries) {
    const incRel = expandVars(rawInc, vars).replace(/[/\\]+/g, path.sep);
    if (!incRel) continue;
    const incPath = path.isAbsolute(incRel) ? incRel : path.resolve(dir, incRel);
    if (fs.existsSync(incPath)) {
      const sub = loadWithIncludes(incPath, vars, varMeta, visited);
      for (const [sName, sObj] of Object.entries(sub)) {
        merged[sName] = Object.assign({}, merged[sName] || {}, sObj);
      }
    }
  }
  for (const [sName, sObj] of Object.entries(own)) {
    merged[sName] = Object.assign({}, merged[sName] || {}, sObj);
  }
  mergeSectionVars(own, vars, varMeta, iniPath);
  return merged;
}

function parseColor(raw, fallback = 'rgba(255,255,255,0.92)') {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  const rgba = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(\d{1,3}))?$/.exec(s);
  if (rgba) {
    const a = rgba[4] != null ? Math.max(0, Math.min(255, Number(rgba[4]))) / 255 : 1;
    return `rgba(${rgba[1]},${rgba[2]},${rgba[3]},${a.toFixed(2)})`;
  }
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(s)) {
    const r = parseInt(s.slice(0, 2), 16), g = parseInt(s.slice(2, 4), 16), b = parseInt(s.slice(4, 6), 16);
    const a = s.length === 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1;
    return `rgba(${r},${g},${b},${a.toFixed(2)})`;
  }
  return fallback;
}

function evalSimpleExpr(s) {
  let expr = String(s || '').trim().replace(/^\((.*)\)$/, '$1').trim();
  if (!expr) return NaN;
  const clean = expr.replace(/[rRi]$/i, '').trim();
  if (/^[+-]?\d+(?:\.\d+)?$/.test(clean)) return Number(clean);
  if (/^[0-9+\-*/().\s]+$/.test(clean)) {
    try {
      const val = Function('"use strict"; return (' + clean + ');')();
      if (typeof val === 'number' && Number.isFinite(val)) return val;
    } catch (_) {}
  }
  return NaN;
}

function parseNum(v, def = 0) {
  const s = String(v || '').trim();
  if (!s) return def;
  const n = evalSimpleExpr(s);
  if (!Number.isNaN(n)) return n;
  const m = /^-?\d+(?:\.\d+)?/.exec(s);
  return m ? Number(m[0]) : def;
}

function getCI(obj, key, def = '') {
  if (!obj) return def;
  if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
  const low = key.toLowerCase();
  for (const k of Object.keys(obj)) if (k.toLowerCase() === low) return obj[k];
  return def;
}

function resolveMeterProps(sec, sections, vars) {
  const styleStr = expandVars(getCI(sec, 'MeterStyle', ''), vars);
  if (!styleStr) return sec;
  const out = {};
  for (const stName of styleStr.split('|').map((x) => x.trim()).filter(Boolean)) {
    const stSec = findSectionCI(sections, stName);
    if (stSec) Object.assign(out, stSec);
  }
  return Object.assign(out, sec);
}

function parseInlineSettings(sec, vars) {
  const eff = { letterSpacing: '', weight: 0, size: 0, color: '', face: '', italic: false, stringCase: '', shadow: '' };
  for (let i = 0; i <= 8; i++) {
    const raw = expandVars(getCI(sec, i === 0 ? 'InlineSetting' : `InlineSetting${i}`, ''), vars);
    if (!raw) continue;
    const parts = raw.split('|').map((x) => x.trim());
    const cmd = (parts[0] || '').toLowerCase();
    if (cmd === 'characterspacing' && parts[1] != null) {
      const px = parseNum(parts[1], 0);
      if (px) eff.letterSpacing = (px * 0.65).toFixed(1) + 'px';
    } else if (cmd === 'weight' && parts[1] != null) eff.weight = parseNum(parts[1], 0);
    else if (cmd === 'size' && parts[1] != null) eff.size = parseNum(parts[1], 0);
    else if (cmd === 'color' && parts[1] != null) eff.color = parseColor(parts[1], '');
    else if (cmd === 'face' && parts[1]) eff.face = parts[1];
    else if (cmd === 'italic') eff.italic = true;
    else if (cmd === 'case' && parts[1]) eff.stringCase = parts[1].toLowerCase();
    else if (cmd === 'shadow') eff.shadow = '0 2px 6px rgba(0,0,0,0.48)';
  }
  return eff;
}

function parseShapes(sec, vars, w, h) {
  const shapes = [];
  for (let i = 0; i <= 8; i++) {
    const raw = expandVars(getCI(sec, i === 0 ? 'Shape' : `Shape${i}`, ''), vars);
    if (!raw) continue;
    const fillM = /Fill\s+Color\s+([0-9,\s]+|[0-9a-f]{6,8})/i.exec(raw);
    const strokeM = /Stroke\s+Color\s+([0-9,\s]+|[0-9a-f]{6,8})/i.exec(raw);
    const swM = /StrokeWidth\s+(\d+(?:\.\d+)?)/i.exec(raw);
    const fill = fillM ? parseColor(fillM[1], 'none') : 'rgba(255,255,255,0.14)';
    const stroke = strokeM ? parseColor(strokeM[1], 'none') : 'none';
    const sw = swM ? Number(swM[1]) : 0;

    const rectM = /Rectangle\s+([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)(?:\s*,\s*([-\d.]+))?/i.exec(raw);
    const ellM = /Ellipse\s+([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)(?:\s*,\s*([-\d.]+))?/i.exec(raw);
    const lineM = /Line\s+([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)/i.exec(raw);
    if (rectM) {
      shapes.push({ kind: 'rect', x: Number(rectM[1]), y: Number(rectM[2]), w: Number(rectM[3]), h: Number(rectM[4]), r: Number(rectM[5] || 0), fill, stroke, sw });
    } else if (ellM) {
      shapes.push({ kind: 'ellipse', cx: Number(ellM[1]), cy: Number(ellM[2]), rx: Number(ellM[3]), ry: Number(ellM[4] || ellM[3]), fill, stroke, sw });
    } else if (lineM) {
      shapes.push({ kind: 'line', x1: Number(lineM[1]), y1: Number(lineM[2]), x2: Number(lineM[3]), y2: Number(lineM[4]), stroke: stroke !== 'none' ? stroke : fill, sw: sw || 2 });
    } else {
      shapes.push({ kind: 'rect', x: 0, y: 0, w: w || 160, h: h || 40, r: 8, fill, stroke, sw });
    }
  }
  return shapes;
}

function classifyVarType(key, val) {
  const v = stripIniQuotes(val);
  if (/^(\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*\d{1,3})?|[0-9a-f]{6}([0-9a-f]{2})?)$/i.test(v)) return 'color';
  if (/^(0|1|true|false)$/i.test(v) && /(show|hide|hidden|disable|enable|use|12h|24h|sec|date|dark|light|ampm)/i.test(key)) return 'boolean';
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return 'number';
  return 'text';
}

function guessFriendlyPack(iniPath, packInfo) {
  if (packInfo && packInfo.packName) return packInfo.packName;
  const dir = path.dirname(iniPath);
  const parts = dir.split(/[\\/]/).filter(Boolean);
  const si = parts.findIndex((p) => p.toLowerCase() === 'skins');
  if (si >= 0 && parts[si + 1]) return parts[si + 1];
  const cand = parts[parts.length - 2] || parts[parts.length - 1] || 'Rainmeter';
  return cand.replace(/_\d{10,}$/, '');
}

function parseRainmeterSkin(iniPath, packInfo) {
  const baseFile = path.basename(iniPath);
  if (/^(rainmeter|rmskin)\.ini$/i.test(baseFile)) return null;

  const dir = path.dirname(iniPath);
  const resDir = findResourcesDir(dir);
  const BUILTIN_KEYS = new Set(['@', 'currentpath', 'rootconfigpath', 'skinspath', 'crlf']);
  const vars = {
    '@': resDir,
    'CURRENTPATH': dir + path.sep,
    'ROOTCONFIGPATH': path.dirname(resDir.replace(/[\\/]+$/, '')) + path.sep,
    'SKINSPATH': path.dirname(path.dirname(resDir.replace(/[\\/]+$/, ''))) + path.sep,
  };
  const varMeta = {};
  const sections = loadWithIncludes(iniPath, vars, varMeta);
  if (!Object.keys(sections).length) return null;

  const fonts = discoverFonts(resDir);
  const meta = findSectionCI(sections, 'Metadata') || {};
  const rm = findSectionCI(sections, 'Rainmeter') || {};
  const baseName = path.basename(iniPath, '.ini');
  const folderName = path.basename(dir);
  const rawName = stripIniQuotes(expandVars(getCI(meta, 'Name', ''), vars));
  let title = rawName || baseName;
  if (folderName && !title.toLowerCase().includes(folderName.toLowerCase()) && folderName.toLowerCase() !== baseName.toLowerCase()) {
    title = `${folderName} · ${title}`;
  }

  // 解析所有 Measure（数据源）
  const measures = {};
  for (const [secName, sec] of Object.entries(sections)) {
    const mType = expandVars(getCI(sec, 'Measure', ''), vars).toLowerCase();
    if (!mType) continue;
    let kind = 'static';
    if (mType === 'time') kind = 'time';
    else if (mType === 'cpu') kind = 'cpu';
    else if (mType === 'physicalmemory' || mType === 'memory' || mType === 'swapmemory') kind = 'mem';
    else if (mType === 'netin' || mType === 'netout' || mType === 'nettotal') kind = 'net';
    else if (mType === 'freediskspace') kind = 'disk';
    else if (mType.includes('nowplaying') || mType.includes('webnowplaying')) kind = 'media';
    else if (mType === 'uptime') kind = 'uptime';
    else if (mType === 'calc' || mType === 'string') kind = 'static';
    measures[secName.toLowerCase()] = {
      name: secName,
      kind,
      format: stripIniQuotes(expandVars(getCI(sec, 'Format', ''), vars)),
      drive: stripIniQuotes(expandVars(getCI(sec, 'Drive', 'C:'), vars)),
      playerType: stripIniQuotes(expandVars(getCI(sec, 'PlayerType', 'Title'), vars)).toLowerCase(),
      percent: String(getCI(sec, 'Percentual', '0')) === '1',
      formula: expandVars(getCI(sec, 'Formula', ''), vars),
      staticStr: stripIniQuotes(expandVars(getCI(sec, 'String', ''), vars)),
    };
  }

  // 解析所有 Meter（可视元素）
  const meters = [];
  let lastX = 0, lastY = 0, lastR = 120, lastB = 24;
  for (const [secName, rawSec] of Object.entries(sections)) {
    const sec = resolveMeterProps(rawSec, sections, vars);
    const mType = expandVars(getCI(sec, 'Meter', ''), vars).toLowerCase();
    if (!mType) continue;
    if (expandVars(getCI(sec, 'Hidden', '0'), vars) === '1') continue;

    const rawX = expandVars(getCI(sec, 'X', '0'), vars);
    const rawY = expandVars(getCI(sec, 'Y', '0'), vars);
    let x = parseNum(rawX, 0), y = parseNum(rawY, 0);
    if (/R$/.test(rawX)) x = lastR + parseNum(rawX, 0);
    else if (/r$/.test(rawX)) x = lastX + parseNum(rawX, 0);
    if (/R$/.test(rawY)) y = lastB + parseNum(rawY, 0);
    else if (/r$/.test(rawY)) y = lastY + parseNum(rawY, 0);

    const inline = parseInlineSettings(sec, vars);
    const w = parseNum(expandVars(getCI(sec, 'W', ''), vars), 0);
    const h = parseNum(expandVars(getCI(sec, 'H', ''), vars), 0);
    const fontSize = Math.max(9, Math.min(120, inline.size || parseNum(expandVars(getCI(sec, 'FontSize', '14'), vars), 14)));
    const fontWeight = inline.weight || parseNum(expandVars(getCI(sec, 'FontWeight', '0'), vars), 0);
    const fontStyle = expandVars(getCI(sec, 'FontStyle', ''), vars).toLowerCase();
    const fontColor = inline.color || parseColor(expandVars(getCI(sec, 'FontColor', ''), vars));
    const rawSolid = expandVars(getCI(sec, 'SolidColor', ''), vars);
    const solidColor = rawSolid ? parseColor(rawSolid, 'transparent') : '';
    const fontFace = stripIniQuotes(inline.face || expandVars(getCI(sec, 'FontFace', ''), vars));
    const align = expandVars(getCI(sec, 'StringAlign', 'Left'), vars).toLowerCase();
    const stringCase = inline.stringCase || expandVars(getCI(sec, 'StringCase', ''), vars).toLowerCase();
    const strEff = expandVars(getCI(sec, 'StringEffect', ''), vars).toLowerCase();
    const effColor = parseColor(expandVars(getCI(sec, 'FontEffectColor', ''), vars), 'rgba(0,0,0,0.45)');
    const textShadow = inline.shadow || (strEff === 'shadow' ? `0 2px 6px ${effColor}` : strEff === 'border' ? `0 0 2px ${effColor}, 0 0 2px ${effColor}` : '');
    const angle = parseNum(expandVars(getCI(sec, 'Angle', '0'), vars), 0);
    const padRaw = expandVars(getCI(sec, 'Padding', ''), vars);
    const bind = expandVars(getCI(sec, 'MeasureName', ''), vars).toLowerCase();
    const bind2 = expandVars(getCI(sec, 'MeasureName2', ''), vars).toLowerCase();
    const bind3 = expandVars(getCI(sec, 'MeasureName3', ''), vars).toLowerCase();
    const bind4 = expandVars(getCI(sec, 'MeasureName4', ''), vars).toLowerCase();
    let text = stripIniQuotes(expandVars(getCI(sec, 'Text', ''), vars));
    // 某些皮肤作者会把普通句子包在 #...# 中等待 Language.inc 翻译，若未命中则剥去外层 # 避免显示怪异
    if (text.length > 2 && text.startsWith('#') && text.endsWith('#') && /[\s.]/.test(text.slice(1, -1))) {
      text = stripIniQuotes(text.slice(1, -1));
    }
    const barColor = parseColor(expandVars(getCI(sec, 'BarColor', '') || getCI(sec, 'LineColor', ''), vars), 'rgba(91,141,239,0.88)');
    const lmu = expandVars(getCI(sec, 'LeftMouseUpAction', ''), vars);
    let urlAction = '';
    const urlM = /(https?:\/\/[^\s\]"']+)/i.exec(lmu);
    if (urlM) urlAction = urlM[1];

    const estW = w || Math.max(80, Math.round(fontSize * 7));
    const estH = h || Math.round(fontSize * 1.35);
    lastX = x; lastY = y; lastR = x + estW; lastB = y + estH;

    if (mType === 'string' || mType === 'bar') {
      meters.push({
        id: secName,
        type: mType,
        x: Math.round(x),
        y: Math.round(y),
        w: Math.round(w),
        h: Math.round(h),
        estW,
        estH,
        fontSize: Math.round(fontSize),
        fontWeight: Math.round(fontWeight),
        italic: inline.italic || fontStyle.includes('italic'),
        fontColor,
        solidColor,
        fontFace,
        align,
        stringCase,
        letterSpacing: inline.letterSpacing,
        textShadow,
        angle,
        padding: padRaw,
        text,
        bind: bind && measures[bind] ? measures[bind] : null,
        bind2: bind2 && measures[bind2] ? measures[bind2] : null,
        bind3: bind3 && measures[bind3] ? measures[bind3] : null,
        bind4: bind4 && measures[bind4] ? measures[bind4] : null,
        barColor,
        urlAction,
      });
    } else if (mType === 'roundline') {
      const rw = Math.max(36, Math.round(w || 110));
      const rh = Math.max(36, Math.round(h || rw));
      const ls = Math.round(parseNum(expandVars(getCI(sec, 'LineStart', '24'), vars), 24));
      const ll = Math.round(parseNum(expandVars(getCI(sec, 'LineLength', String(Math.floor(rw / 2 - 4))), vars), Math.floor(rw / 2 - 4)));
      const lw = Math.max(2, Math.round(parseNum(expandVars(getCI(sec, 'LineWidth', '4'), vars), 4)));
      const solid = expandVars(getCI(sec, 'Solid', '0'), vars) === '1';
      meters.push({
        id: secName,
        type: 'roundline',
        x: Math.round(x),
        y: Math.round(y),
        w: rw,
        h: rh,
        estW: rw,
        estH: rh,
        lineStart: ls,
        lineLength: ll,
        lineWidth: solid ? Math.max(4, ll - ls) : lw,
        solid,
        startAngle: parseNum(expandVars(getCI(sec, 'StartAngle', '0'), vars), 0),
        rotAngle: parseNum(expandVars(getCI(sec, 'RotationAngle', '6.283185'), vars), Math.PI * 2),
        lineColor: barColor,
        bind: bind && measures[bind] ? measures[bind] : null,
      });
      lastR = x + rw; lastB = y + rh;
    } else if (mType === 'image') {
      let imgRaw = expandVars(getCI(sec, 'ImageName', ''), vars).replace(/[/\\]+/g, path.sep).trim();
      if (imgRaw) {
        const imgAbs = path.isAbsolute(imgRaw) ? imgRaw : path.resolve(dir, imgRaw);
        if (fs.existsSync(imgAbs)) {
          const iw = Math.round(w || 48), ih = Math.round(h || 48);
          const tintRaw = expandVars(getCI(sec, 'ImageTint', ''), vars);
          const alphaRaw = parseNum(expandVars(getCI(sec, 'ImageAlpha', '255'), vars), 255);
          meters.push({
            id: secName,
            type: 'image',
            x: Math.round(x),
            y: Math.round(y),
            w: iw,
            h: ih,
            estW: iw,
            estH: ih,
            src: 'gbfile://' + encodeURIComponent(imgAbs),
            tint: tintRaw ? parseColor(tintRaw, '') : '',
            alpha: Math.max(0.05, Math.min(1, alphaRaw / 255)),
            urlAction,
          });
          lastR = x + iw; lastB = y + ih;
        }
      }
    } else if (mType === 'shape') {
      const shapes = parseShapes(sec, vars, w, h);
      const sw = Math.max(16, Math.round(w || shapes[0]?.w || 180));
      const sh = Math.max(8, Math.round(h || shapes[0]?.h || 60));
      meters.push({
        id: secName,
        type: 'shape',
        x: Math.round(x),
        y: Math.round(y),
        w: sw,
        h: sh,
        estW: sw,
        estH: sh,
        shapes,
        urlAction,
      });
      lastR = x + sw; lastB = y + sh;
    }
  }

  if (!meters.length) return null;

  // 包围盒归一化：计算所有元素（含 Center / Right 对齐延展与负数偏移）后的净矩形，避免文字被边缘裁剪
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const m of meters) {
    let lx = m.x, rx = m.x + m.estW;
    if (m.type === 'string') {
      if (m.align.includes('right') && !m.w) { lx = m.x - m.estW; rx = m.x; }
      else if (m.align.includes('center') && !m.w) { lx = m.x - Math.round(m.estW / 2); rx = m.x + Math.round(m.estW / 2); }
    }
    let ty = m.y, by = m.y + m.estH;
    if (m.type === 'string' && !m.h) {
      if (m.align.endsWith('bottom')) { ty = m.y - m.estH; by = m.y; }
      else if (m.align === 'centercenter' || m.align === 'leftcenter' || m.align === 'rightcenter') { ty = m.y - Math.round(m.estH / 2); by = m.y + Math.round(m.estH / 2); }
    }
    if (lx < minX) minX = lx;
    if (ty < minY) minY = ty;
    if (rx > maxX) maxX = rx;
    if (by > maxY) maxY = by;
  }
  const padL = 14, padT = 12;
  const offX = minX < 0 ? (-minX + padL) : (minX > 40 ? padL - Math.min(minX - padL, 28) : padL);
  const offY = minY < 0 ? (-minY + padT) : (minY > 40 ? padT - Math.min(minY - padT, 24) : padT);
  for (const m of meters) { m.x = Math.round(m.x + offX); m.y = Math.round(m.y + offY); }
  const width = Math.max(180, Math.min(720, Math.round((maxX - minX) + padL * 2)));
  const height = Math.max(72, Math.min(580, Math.round((maxY - minY) + padT * 2)));

  // 生成可编辑变量列表（过滤内建路径变量，识别并分级高级/内部技术变量）
  const editableVars = [];
  for (const metaVar of Object.values(varMeta)) {
    const low = metaVar.key.toLowerCase();
    if (BUILTIN_KEYS.has(low)) continue;
    const expanded = expandVars(metaVar.rawValue, vars);
    const adv = isInternalNoiseVar(metaVar.key, metaVar.rawValue, expanded);
    editableVars.push({
      key: metaVar.key,
      rawValue: metaVar.rawValue,
      value: expanded,
      filePath: metaVar.filePath,
      fileName: path.basename(metaVar.filePath),
      type: classifyVarType(metaVar.key, expanded),
      advanced: adv,
    });
  }
  const typeWeight = { color: 0, number: 1, boolean: 2, text: 3 };
  editableVars.sort((a, b) => (Number(a.advanced) - Number(b.advanced)) || ((typeWeight[a.type] ?? 9) - (typeWeight[b.type] ?? 9)));

  const bg = getCI(rm, 'BackgroundMode', '') === '2' && getCI(rm, 'SolidColor', '')
    ? parseColor(expandVars(getCI(rm, 'SolidColor', ''), vars), 'transparent') : 'transparent';
  const hash = crypto.createHash('sha1').update(path.resolve(iniPath).toLowerCase()).digest('hex').slice(0, 14);
  const pack = guessFriendlyPack(iniPath, packInfo);
  const packRoot = (packInfo && packInfo.packRoot) || path.dirname(resDir.replace(/[\\/]+$/, '')) || dir;
  const subPath = path.relative(packRoot, iniPath).replace(/\\/g, '/');

  return {
    id: 'rm_' + hash,
    name: title,
    fileName: baseFile,
    pack,
    packRoot,
    subPath: subPath && !subPath.startsWith('..') ? subPath : baseFile,
    path: iniPath,
    author: stripIniQuotes(expandVars(getCI(meta, 'Author', ''), vars)),
    width,
    height,
    bg,
    fonts,
    editableVars,
    measures,
    meters,
  };
}

function readRmskinPackName(dir) {
  const f = path.join(dir, 'RMSKIN.ini');
  if (!fs.existsSync(f)) return '';
  try {
    const secs = parseIniRaw(readIniRaw(f));
    const rm = findSectionCI(secs, 'rmskin');
    return (rm && getCI(rm, 'Name', '').trim()) || '';
  } catch (_) { return ''; }
}

function scanSkinsDir(dir, max = 120) {
  const out = [];
  if (!dir || !fs.existsSync(dir)) return out;
  function walk(cur, depth, packInfo) {
    if (depth > 8 || out.length >= max) return;
    let ents = [];
    try { ents = fs.readdirSync(cur, { withFileTypes: true }); } catch (_) { return; }
    for (const e of ents) {
      if (out.length >= max) break;
      const full = path.join(cur, e.name);
      if (e.isDirectory()) {
        if (e.name.startsWith('@') || e.name.startsWith('.')) continue;
        let nextInfo = packInfo;
        if (!nextInfo) {
          const rmsName = readRmskinPackName(full);
          nextInfo = {
            packRoot: full,
            packName: rmsName || e.name.replace(/_\d{10,}$/, ''),
          };
        }
        walk(full, depth + 1, nextInfo);
      } else if (/\.ini$/i.test(e.name) && !/^(rainmeter|rmskin)\.ini$/i.test(e.name)) {
        const parsed = parseRainmeterSkin(full, packInfo || { packRoot: dir, packName: path.basename(dir) });
        if (parsed) out.push(parsed);
      }
    }
  }
  walk(dir, 0, null);
  return out;
}

function extractRmskin(rmskinPath, destDir) {
  return new Promise((resolve) => {
    try { fs.mkdirSync(destDir, { recursive: true }); } catch (_) {}
    const safeSrc = rmskinPath.replace(/'/g, "''");
    const safeDst = path.resolve(destDir).replace(/'/g, "''");
    const ps = [
      'Add-Type -AssemblyName System.IO.Compression.FileSystem;',
      `$dstRoot = '${safeDst}';`,
      `$zip = [System.IO.Compression.ZipFile]::OpenRead('${safeSrc}');`,
      '$count = 0;',
      'try {',
      '  foreach ($e in $zip.Entries) {',
      '    if (-not $e.FullName -or $e.FullName.EndsWith("/") -or $e.FullName.EndsWith("\\")) { continue }',
      '    $rel = ($e.FullName -replace "/", "\\").TrimStart("\\");',
      '    if ($rel -match "(^|\\\\)\\.\\.(?=\\\\|$)") { continue }',
      '    $outPath = Join-Path $dstRoot $rel;',
      '    $outDir = Split-Path -Parent $outPath;',
      '    if ($outDir -and -not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }',
      '    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $outPath, $true);',
      '    $count++;',
      '  }',
      '} finally { $zip.Dispose() }',
      'Write-Output ("EXTRACTED=" + $count);',
    ].join(' ');
    execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 35000, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, error: (stderr || err.message || '解压失败').trim(), files: 0 });
      const m = /EXTRACTED=(\d+)/.exec(String(stdout || ''));
      const files = m ? Number(m[1]) : 0;
      resolve({ ok: files > 0, error: files > 0 ? '' : '压缩包内未找到文件', files });
    });
  });
}

module.exports = { parseRainmeterSkin, scanSkinsDir, extractRmskin, updateIniVariable, readIniRaw, writeIniRaw };
