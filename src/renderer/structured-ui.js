// Settings > Structured writing: when a dictation becomes an email / list / notes / chat message / social post, which model
// writes the 3 versions (the local 1.7B model or Claude), the Claude key, and the 3 styles. Uses S, save, toggle, seg (app.js)
// and badge, sel, L (settings-extra.js / lib.js). The key is sent to the main process once and never comes back to this page.
const XS = { st: null, dl: null, keyMsg: '', keyErr: false };
const MAIL_MODE_LABELS = { every: 'Every dictation', long: 'Only long dictations', said: 'Only when I say it' };
const MODEL_LABELS = { 'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5' };

async function loadStructured() { XS.st = await window.pf.invoke('structured:status').catch(() => null); }

function stylesRows(st) {
  const presets = (XS.st && XS.st.presets) || {};
  const pick = Object.fromEntries([['', 'Load a preset…'], ...Object.entries(presets).map(([k, p]) => [k, p.name])]);
  return st.styles.map((s, i) => `
    <div class="srow col"><div class="l"><b>Version ${i + 1}</b></div>
      <div class="c" style="flex-direction:column;align-items:stretch">
        <div style="display:flex;gap:8px"><input type="text" id="sw-name-${i}" value="${L.esc(s.name)}" maxlength="30" aria-label="Name of version ${i + 1}" style="flex:1">${sel('sw-preset-' + i, pick, '', `aria-label="Preset for version ${i + 1}" style="width:180px"`)}</div>
        <textarea id="sw-prompt-${i}" maxlength="400" aria-label="How version ${i + 1} is written">${L.esc(s.prompt)}</textarea>
      </div></div>`).join('');
}

function secStructured() {
  const st = S.settings.structured, x = XS.st || { runtime: false, model: 'unknown', hasKey: false, encryption: true };
  const localReady = x.runtime && x.model === 'ready';
  const gb = x.bytes ? (x.bytes / 1e9).toFixed(2) + ' GB' : '1.83 GB';
  const badges = [x.runtime ? badge('runtime installed', 'ok') : badge('runtime missing', 'bad'),
    x.model === 'ready' ? badge('model verified', 'ok') : badge(x.model === 'missing' ? 'model not downloaded' : 'model check failed', 'bad')].join(' ');
  const last = x.last ? `Last run: ${x.last.provider === 'claude' ? 'Claude' : 'local model'}, ${x.last.ok ? (x.last.versions != null ? x.last.versions + ' of 3 versions' : '3 versions') : 'failed'}, ${(x.last.ms / 1000).toFixed(1)} s.` : '';
  const local = `
    <div class="srow"><div class="l"><b>Writing model</b><div>Qwen3 1.7B (Q8_0, ${gb}) from Qwen/Qwen3-1.7B-GGUF, checked against its SHA-256, run on the CPU only inside this app. Versions appear one after the other, roughly 10 to 30 seconds each.${x.error ? '<br>' + L.esc(x.error) : ''}</div>${XS.dl ? `<div class="progress"><i style="width:${XS.dl.pct}%"></i></div>` : ''}<div style="margin-top:8px">${badges}</div></div>
      <div class="c">${x.model === 'ready' ? '' : `<button class="btn primary" id="sw-dl" ${XS.dl ? 'disabled' : ''}>${XS.dl ? XS.dl.pct + '%' : 'Download'}</button>`}</div></div>
    <div class="srow"><div class="l"><b>CPU threads</b><div>More is faster while you wait; fewer keeps games and streams smooth.</div></div><div class="c">${sel('sw-threads', { 2: '2', 4: '4', 6: '6', 8: '8' }, String(st.threads))}</div></div>
    <div class="srow"><div class="l"><b>Time limit per version</b><div>A version that takes longer is skipped; the others still come.</div></div><div class="c">${sel('sw-timeout', { 60: '1 minute', 90: '1.5 minutes', 120: '2 minutes', 180: '3 minutes' }, String(st.timeoutSec))}</div></div>`;
  const keyRow = x.hasKey
    ? `<div class="srow"><div class="l"><b>Claude API key</b><div>Saved, encrypted on this PC with Windows. It is never shown again, never synced and never logged.</div></div><div class="c">${badge('key saved', 'ok')}<button class="btn small" id="sw-key-clear">Remove</button></div></div>`
    : `<div class="srow col"><div class="l"><b>Claude API key</b><div>Create one in the Claude Console (platform.claude.com, API keys). It is stored encrypted on this PC with Windows, never synced, never shown again.${x.encryption ? '' : ' Secure storage is not available on this PC, so a key cannot be saved.'}</div></div>
        <div class="c"><input type="password" id="sw-key" placeholder="sk-ant-…" autocomplete="off" spellcheck="false" ${x.encryption ? '' : 'disabled'}><button class="btn primary" id="sw-key-save" ${x.encryption ? '' : 'disabled'}>Save</button></div>
        ${XS.keyMsg ? `<div class="symsg" style="${XS.keyErr ? 'color:var(--bad)' : ''}">${L.esc(XS.keyMsg)}</div>` : ''}</div>`;
  const claude = `${keyRow}
    <div class="srow"><div class="l"><b>Model</b><div>Your dictation is sent to the Claude API (Anthropic) each time it becomes structured. All 3 versions come from one request.</div></div><div class="c">${sel('sw-model', MODEL_LABELS, st.claudeModel)}</div></div>`;
  return `<h2 id="sec-structured">Structured writing</h2><div class="card" style="padding:4px 18px">
    <div class="srow"><div class="l"><b>Turn dictation into an email, list, notes, chat message or social post</b><div>Say “make this an email”, “as a list”, “as notes”, “as a chat message” or “as a social post” at the start or the end (Dutch works too: “maak hier een e-mail van”). You get 3 versions to click from; Plain text puts in your words as usual. Only when text goes in on release, not with Type while I speak.${last ? '<br>' + L.esc(last) : ''}</div></div><div class="c">${toggle('sw-on', st.enabled)}</div></div>
    <div class="srow"><div class="l"><b>In Gmail and Outlook</b><div>An email without saying so. Say “plain” first to skip it once.</div></div><div class="c">${sel('sw-mail', MAIL_MODE_LABELS, st.mailMode)}</div></div>
    ${st.mailMode === 'long' ? `<div class="srow"><div class="l"><b>Long means</b><div>Dictations shorter than this go in as usual.</div></div><div class="c">${sel('sw-long', { 15: '15 words or more', 25: '25 words or more', 40: '40 words or more', 60: '60 words or more' }, String(st.longWords))}</div></div>` : ''}
    <div class="srow"><div class="l"><b>Written by</b><div>${st.provider === 'claude' ? 'Claude, over the internet. Faster and better; needs your API key.' : 'The local model on this PC. Nothing leaves the computer.'}${!localReady && st.provider === 'local' ? ' Download the model below first.' : ''}</div></div><div class="c">${seg('sw-provider', [['local', 'Local model'], ['claude', 'Claude']], st.provider)}</div></div>
    ${st.provider === 'claude' ? claude : local}
    <div class="srow"><div class="l"><b>The 3 versions</b><div>Every type is written once in each of these styles. Rename them or say in your own words how each one should sound.</div></div><div class="c">${'<button class="btn small" id="sw-reset">Reset styles</button>'}</div></div>
    ${stylesRows(st)}
  </div>`;
}

function bindStructured() {
  const q = (id) => document.getElementById(id);
  const st = () => S.settings.structured;
  const put = (patch) => save({ structured: { ...st(), ...patch } });
  const on = (id, fn) => { const e = q(id); if (e) e.onclick = fn; };
  const val = (id, fn) => { const e = q(id); if (e) e.onchange = () => fn(e.value); };
  on('sw-on', () => put({ enabled: !st().enabled }));
  val('sw-mail', (v) => put({ mailMode: v }));
  val('sw-long', (v) => put({ longWords: +v }));
  const ps = q('sw-provider'); if (ps) ps.querySelectorAll('button').forEach((b) => b.onclick = () => put({ provider: b.dataset.v }));
  val('sw-threads', (v) => put({ threads: +v }));
  val('sw-timeout', (v) => put({ timeoutSec: +v }));
  val('sw-model', (v) => put({ claudeModel: v }));
  on('sw-dl', () => { XS.dl = { pct: 0 }; render(); window.pf.invoke('structured:download'); });
  on('sw-key-save', async () => {
    const e = q('sw-key'); const key = e ? e.value.trim() : '';
    if (!key) { XS.keyMsg = 'Paste the key first.'; XS.keyErr = true; render(); return; }
    const r = await window.pf.invoke('structured:set-key', key);
    if (e) e.value = '';
    XS.keyMsg = r.ok ? '' : r.error || 'The key was not saved.'; XS.keyErr = !r.ok;
    await loadStructured(); render();
  });
  on('sw-key-clear', async () => { await window.pf.invoke('structured:clear-key'); XS.keyMsg = 'Key removed.'; XS.keyErr = false; await loadStructured(); render(); });
  on('sw-reset', async () => { const d = await window.pf.invoke('settings:get', 'defaults'); put({ styles: d.structured.styles }); });
  for (let i = 0; i < 3; i++) {
    const setStyle = (patch) => put({ styles: st().styles.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
    val('sw-name-' + i, (v) => setStyle({ name: v }));
    val('sw-prompt-' + i, (v) => setStyle({ prompt: v }));
    val('sw-preset-' + i, (v) => { const p = XS.st && XS.st.presets && XS.st.presets[v]; if (p) setStyle({ name: p.name, prompt: p.prompt }); });
  }
}

window.pf.on('structured:progress', async (p) => { XS.dl = p.done ? null : { pct: Math.round(p.pct) }; if (p.done) await loadStructured(); if (S.page === 'settings') render(); });
window.pf.on('structured:state', async () => { if (S.page === 'settings' && !XS.dl) { await loadStructured(); render(); } });
