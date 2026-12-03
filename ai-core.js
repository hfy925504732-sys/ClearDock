// 0.5.7 (t542u): the AI turn loop, kept free of Electron so test/ai-loop-test.js can drive it with a
// scripted model. 0.5.6 bug (log 20:22:40–20:23:02): Gemini via the relay answered every round with
// the same launch_app{微信} call, the loop had no dedupe and ran 6 rounds, so WeChat was relaunched
// each time the user closed it and the Dock's running zone blinked; the cap then returned a canned
// "已完成上述操作。". Now:
//  • each distinct call (name + normalized args) executes at most once per turn; repeats are not run
//  • at most AI_MAX_ROUNDS model rounds; a round with only repeats ends the loop immediately
//  • the turn can be cancelled (panel closed / 新对话 / new message) — nothing runs after that
//  • tool results go back as role:"tool" with tool_call_id AND name (some OpenAI→Gemini relays need it)
//  • the final reply is always text: model text → a no-tools summary request → a local summary
//  • history never re-executes: only calls from this turn's model replies are run
'use strict';
const AI_MAX_ROUNDS = 4;

function normArgs(a) {
  const o = {};
  for (const k of Object.keys(a || {}).sort()) { let v = a[k]; if (typeof v === 'string') v = v.trim().toLowerCase(); o[k] = v; }
  return JSON.stringify(o);
}
function parseArgs(s) { if (s && typeof s === 'object') return s; try { const o = JSON.parse(s || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (_) { return {}; } }

// pull {"action": …, "args": …} out of a text reply (raw, or inside ```json fences)
function parseJsonAction(text, names) {
  const s = String(text || '');
  const i = s.indexOf('{'); if (i < 0 || !/"action"\s*:/.test(s)) return null;
  for (let j = s.lastIndexOf('}'); j > i; j = s.lastIndexOf('}', j - 1)) {
    try { const o = JSON.parse(s.slice(i, j + 1)); if (o && typeof o.action === 'string' && names.has(o.action)) return { name: o.action, args: (o.args && typeof o.args === 'object') ? o.args : {} }; } catch (_) { /* shorter */ }
  }
  return null;
}
function stripJson(text) { return String(text || '').replace(/```(?:json)?[\s\S]*?```/g, '').replace(/\{[\s\S]*"action"[\s\S]*\}/g, '').trim(); }

// 检测用户最新口令是否明显属于需要调用工具的电脑操作（覆盖全部 22 个工具），防止多轮对话后轻量模型漏调工具
const ACTION_INTENT_RE = /(播放|放一?首|放点|来一?首|听歌|点歌|搜歌|找歌|暂停|继续播|切歌|下一首|上一首|停止播|随机播|单曲循环|顺序播|音量|声音大|声音小|静音|取消静音|亮度|暗一点|亮一点|打开|启动|运行|关闭|退出|关掉|最小化|最大化|还原窗口|切到|切换到|搜索文件|找文件|查找文件|新建文件夹|创建文件夹|建个文件夹|新建笔记|写个笔记|记个笔记|回收站|清空回收站|倒计时|提醒我|分钟后|秒后|复制|剪贴板|系统设置|打开设置|澄台设置|桌面设置|天气|新闻|热搜|查一下|搜一下|百度|网页|官网|https?:\/\/|www\.)/i;
const FAKE_REPLY_RE = /(无法直接|不能直接|没办法直接|没有权限|不支持直接|无法为您(播放|打开|关闭|调节|设置|控制)|不能(帮您|为您)?(播放|打开|关闭|控制|操作)|请您?手动|已为您(开始)?播放|已开始播放|已为您打开|已为您关闭|已为您(调|设)|已将音量|已将亮度|已切到下一首|已暂停播放)/i;

function lastUserText(hist) {
  for (let i = (hist || []).length - 1; i >= 0; i--) {
    if (hist[i] && hist[i].role === 'user') return String(hist[i].content || '').trim();
  }
  return '';
}

function localSummary(actions) {
  if (!actions.length) return '';
  return actions.map((a) => a.result).filter(Boolean).join('；').slice(0, 300) + '。';
}

/**
 * opts: { post(body, signal) → parsed JSON, exec(name,args) → string|object, log(...),
 *         tools, systemPrompt(jsonMode), hist, model, jsonMode, turn:{cancelled, signal} }
 * returns { ok, text, actions, model, jsonMode, cancelled, error, confirm }
 */
async function runTurn(o) {
  const names = new Set(o.tools.map((t) => t.function.name));
  const turn = o.turn || { cancelled: false };
  const actions = [], done = new Map();   // sig → result text
  let confirm = null;
  const log = o.log || (() => {});
  const run = async (name, args) => {
    const sig = name + ' ' + normArgs(args);
    if (done.has(sig)) { log('[ai] skip duplicate', name, JSON.stringify(args).slice(0, 120)); return { txt: '（本轮已执行过，结果：' + done.get(sig) + '）不要再次调用，请直接回复用户。', dup: true }; }
    if (turn.cancelled) return { txt: '已取消', dup: true };
    if (!names.has(name)) { done.set(sig, '未知操作'); return { txt: '未知操作: ' + name, dup: false }; }
    let result;
    try { result = await o.exec(name, args || {}); } catch (e) { result = '操作失败: ' + e.message; }
    if (result && typeof result === 'object' && result.confirm) { confirm = result.confirm; result = result.text; }
    const txt = (typeof result === 'string') ? result : JSON.stringify(result);
    done.set(sig, txt.slice(0, 200));
    actions.push({ name, result: txt.slice(0, 120) });
    log('[ai] action', name, JSON.stringify(args || {}).slice(0, 120), '→', txt.slice(0, 120).replace(/\s+/g, ' '));
    return { txt: txt.slice(0, 6000), dup: false };
  };
  let toolsRejectedRef = () => false;
  const out = (text, extra) => ({ ok: true, text, actions, model: o.model, confirm, cancelled: !!turn.cancelled, toolsRejected: toolsRejectedRef(), ...(extra || {}) });
  const cancelled = () => out(localSummary(actions) || '已停止。');

  // final text without tools: fresh message list, results as plain text (robust on any relay)
  const summarize = async () => {
    if (!actions.length) return '';
    if (turn.cancelled) return localSummary(actions);
    try {
      const data = await o.post({ model: o.model, temperature: 0.3, messages: [{ role: 'system', content: o.systemPrompt(false) }, ...o.hist,
        { role: 'user', content: '[系统] 本轮已经执行完的操作：' + actions.map((a) => a.name + ' → ' + a.result).join('；') + '。不要再调用任何工具，也不要输出 JSON，直接用一两句中文告诉用户结果。' }] });
      const t = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      const s = stripJson(t);
      if (s) return s;
    } catch (_) { /* fall through */ }
    return localSummary(actions);
  };

  let jsonMode = !!o.jsonMode, toolsRejected = false;
  toolsRejectedRef = () => toolsRejected;
  if (!jsonMode) {
    const msgs = [{ role: 'system', content: o.systemPrompt(false) }, ...o.hist];
    const userMsg = lastUserText(o.hist);
    const wantsTool = ACTION_INTENT_RE.test(userMsg);
    let emptyRetry = false;
    let nudgedTool = false;
    for (let i = 0; i < AI_MAX_ROUNDS; i++) {
      if (turn.cancelled) return cancelled();
      let data;
      const reqBody = { model: o.model, messages: msgs, temperature: 0.3, tools: o.tools, tool_choice: 'auto' };
      try { data = await o.post(reqBody); }
      catch (e) { if (turn.cancelled) return cancelled(); return { ok: false, error: '请求失败: ' + e.message, actions, confirm }; }
      if (turn.cancelled) return cancelled();
      if (data.error) {
        if (i === 0) { log('[ai] tools request rejected (' + String(data.error.message || '').slice(0, 120) + ') → JSON action mode'); jsonMode = true; toolsRejected = true; break; }
        return actions.length ? out(localSummary(actions)) : { ok: false, error: data.error.message || 'AI 请求失败', actions, confirm };
      }
      const ch = data.choices && data.choices[0], msg = ch && ch.message;
      if (!msg) return actions.length ? out(await summarize()) : { ok: false, error: 'AI 没有返回内容', actions };
      const calls = (msg.tool_calls || []).filter((tc) => tc && tc.function && tc.function.name);
      if (calls.length) {
        msgs.push({ role: 'assistant', content: msg.content || '', tool_calls: msg.tool_calls });
        let fresh = 0;
        for (const tc of calls) {
          const r = await run(tc.function.name, parseArgs(tc.function.arguments));
          if (!r.dup) fresh++;
          msgs.push({ role: 'tool', tool_call_id: tc.id, name: tc.function.name, content: r.txt });
        }
        if (turn.cancelled) return cancelled();
        if (confirm) return out(await summarize());          // waiting for the user's 确认 click
        if (!fresh) { log('[ai] model repeated finished calls → stop'); return out(await summarize()); }
        continue;
      }
      const text = String(msg.content || '');
      const ja = parseJsonAction(text, names);                  // some models answer with the JSON form anyway
      if (ja) {
        const r = await run(ja.name, ja.args);
        if (confirm || r.dup) return out(await summarize());
        msgs.push({ role: 'assistant', content: text }); msgs.push({ role: 'user', content: '[操作结果] ' + ja.name + '：' + r.txt + '\n已执行，不要重复。请用中文回复用户。' });
        continue;
      }
      // 防漏调自动纠偏：长对话中若模型未调用任何工具却遇到明确操作口令或口头敷衍/拒绝幻觉，
      // 剥离多余闲聊历史并用 tool_choice:'required' 强制拉回真实工具调用（若中转站不支持 required 自动降级 auto）！
      if (!actions.length && !nudgedTool && text.trim() && (wantsTool || FAKE_REPLY_RE.test(text))) {
        nudgedTool = true;
        log('[ai] nudge missed tool call for:', userMsg.slice(0, 60));
        const freshMsgs = [
          { role: 'system', content: o.systemPrompt(false) },
          { role: 'user', content: userMsg },
          { role: 'user', content: '[系统指令] 必须通过 tool_calls 调用对应工具来真实执行上面这条指令，禁止直接回复文字或假装已完成。' },
        ];
        let retryData = null;
        try {
          retryData = await o.post({ model: o.model, messages: freshMsgs, temperature: 0.2, tools: o.tools, tool_choice: 'required' });
          if (retryData && retryData.error) {
            retryData = await o.post({ model: o.model, messages: freshMsgs, temperature: 0.2, tools: o.tools, tool_choice: 'auto' });
          }
        } catch (_) { retryData = null; }
        const rMsg = retryData && retryData.choices && retryData.choices[0] && retryData.choices[0].message;
        const rCalls = ((rMsg && rMsg.tool_calls) || []).filter((tc) => tc && tc.function && tc.function.name);
        if (rCalls.length) {
          msgs.length = 0;
          msgs.push(...freshMsgs, { role: 'assistant', content: rMsg.content || '', tool_calls: rMsg.tool_calls });
          let fresh = 0;
          for (const tc of rCalls) {
            const r = await run(tc.function.name, parseArgs(tc.function.arguments));
            if (!r.dup) fresh++;
            msgs.push({ role: 'tool', tool_call_id: tc.id, name: tc.function.name, content: r.txt });
          }
          if (turn.cancelled) return cancelled();
          if (confirm) return out(await summarize());
          if (fresh) continue;
        }
        const rJa = rMsg && parseJsonAction(String(rMsg.content || ''), names);
        if (rJa) {
          const r = await run(rJa.name, rJa.args);
          if (confirm || r.dup) return out(await summarize());
          return out(await summarize());
        }
      }
      if (text.trim()) return out(text.trim());
      log('[ai] empty reply finish=' + (ch.finish_reason || '?'));
      if (actions.length) return out(await summarize());
      if (!emptyRetry) { emptyRetry = true; jsonMode = true; break; }   // retry this turn once with the JSON protocol
    }
    if (!jsonMode) return out((await summarize()) || '我没能完成，请换个说法再试一次。');
  }
  // JSON action protocol (endpoint/model without function calling, or an empty native reply)
  const msgs = [{ role: 'system', content: o.systemPrompt(true) }, ...o.hist];
  for (let i = 0; i < AI_MAX_ROUNDS; i++) {
    if (turn.cancelled) return cancelled();
    let data;
    try { data = await o.post({ model: o.model, messages: msgs, temperature: 0.3 }); }
    catch (e) { if (turn.cancelled) return cancelled(); return actions.length ? out(localSummary(actions), { jsonMode }) : { ok: false, error: '请求失败: ' + e.message, actions }; }
    if (turn.cancelled) return cancelled();
    if (data.error) return actions.length ? out(localSummary(actions), { jsonMode }) : { ok: false, error: data.error.message || 'AI 请求失败', actions };
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    const text = String((msg && msg.content) || '');
    const ja = parseJsonAction(text, names);
    if (ja) {
      const r = await run(ja.name, ja.args);
      if (confirm || r.dup) return out(await summarize(), { jsonMode });
      msgs.push({ role: 'assistant', content: text }); msgs.push({ role: 'user', content: '[操作结果] ' + ja.name + '：' + r.txt + '\n已执行，不要重复。需要别的操作再输出下一条 JSON，否则用中文回复用户。' });
      continue;
    }
    if (text.trim()) return out(text.trim(), { jsonMode });
    return out((await summarize()) || '（模型没有返回内容，请再试一次）', { jsonMode });
  }
  return out((await summarize()) || '我没能完成，请换个说法再试一次。', { jsonMode });
}

module.exports = { runTurn, parseJsonAction, normArgs, AI_MAX_ROUNDS };
