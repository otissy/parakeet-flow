'use strict';
/* Structured writing, modules: the session holds the insertion when a trigger is found (and only then), the 3-version
   generator (local, one request per style; Claude, one request), the Claude request itself (fake client), cancelling a
   local request, and the controller's picker flow with an in-memory typer: pick, plain text, Esc, window changed, new dictation. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const root = path.join(__dirname, '..', '..');
const S = require(path.join(root, 'src/core/structured.js'));
const { DictationSession } = require(path.join(root, 'src/core/session.js'));
const { StructuredService } = require(path.join(root, 'src/llm/structured.js'));
const { ClaudeWriter } = require(path.join(root, 'src/llm/claude.js'));
const { LlmWorker } = require(path.join(root, 'src/llm/llm-host.js'));
const { Controller } = require(path.join(root, 'src/main/controller.js'));
const { Store } = require(path.join(root, 'src/main/settings.js'));
const { MemoryTyper } = require(path.join(root, 'src/typer/typer.js'));
const { FakeHost } = require(path.join(root, '.tests/asr/fakes.js'));

const GMAIL = { proc: 'chrome', title: 'Inbox - Gmail' };
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/* ---------------- session ---------------- */
function say(finals, { fg = null, structured = S.DEFAULTS, deferred = true, switchTo = null } = {}) {
  const asr = new FakeHost(); const typer = new MemoryTyper({ hwnd: 5, proc: 'notepad.exe' });
  if (fg) typer.setForeground(fg);
  const sess = new DictationSession({ asr, typer, ownPid: 1, settings: { deferred, structured, commands: null } });
  let result = null; sess.on('result', (r) => { result = r; });
  sess.start();
  finals.forEach((t, i) => asr.emitEv('final', { segId: i + 1, text: t, audioSec: 1 }));
  if (switchTo) typer.setForeground(switchTo);
  sess.release(); asr.emitEv('done', {});
  return { result, typer };
}

test('session: a spoken phrase holds the text back (nothing typed) and reports what to write', () => {
  const { result, typer } = say(['Make this an email.', 'Hi John, can we move the meeting to Friday?']);
  assert.equal(typer.text, ''); assert.equal(typer.log.length, 0);
  assert.equal(result.held, true); assert.equal(result.inserted, false); assert.equal(result.unsent, undefined);
  assert.deepStrictEqual({ ...result.structured, fg: undefined }, { type: 'email', text: 'Hi John, can we move the meeting to Friday?', why: 'said', hwnd: 5, fg: undefined });
});

test('session: a mail app holds every dictation by default, per its mode otherwise', () => {
  assert.equal(say(['Hi John, the report is late.'], { fg: GMAIL }).result.structured.type, 'email');
  const said = say(['Hi John, the report is late.'], { fg: GMAIL, structured: { ...S.DEFAULTS, mailMode: 'said' } });
  assert.equal(said.result.structured, undefined); assert.equal(said.typer.text, 'Hi John, the report is late.');
  const long = say(['Hi John, the report is late.'], { fg: GMAIL, structured: { ...S.DEFAULTS, mailMode: 'long' } });
  assert.equal(long.typer.text, 'Hi John, the report is late.', 'short dictation goes in as usual in long mode');
});

test('session: "plain" first in a mail app: no picker, the text goes in without the word', () => {
  const { result, typer } = say(['Plain, hi John.', 'See you.'], { fg: GMAIL });
  assert.equal(result.structured, undefined); assert.equal(typer.text, 'Hi John. See you.');
});

test('session: no trigger, feature off, live mode, or a window change -> the old path exactly', () => {
  assert.equal(say(['Hello there.']).typer.text, 'Hello there.');
  assert.equal(say(['Make this an email. Hi John.'], { structured: { ...S.DEFAULTS, enabled: false } }).typer.text, 'Make this an email. Hi John.');
  assert.equal(say(['Make this an email. Hi John.'], { structured: null }).typer.text, 'Make this an email. Hi John.');
  const live = say(['Make this an email. Hi John.'], { deferred: false });
  assert.equal(live.result.structured, undefined, 'live mode: the words are already on screen');
  const moved = say(['Make this an email. Hi John.'], { switchTo: { hwnd: 9 } });
  assert.equal(moved.result.structured, undefined); assert.equal(moved.typer.text, '');
  assert.equal(moved.result.unsent, 'Make this an email. Hi John.', 'kept as a note by the controller, as before');
});

/* ---------------- generator ---------------- */
function settingsWith(o = {}) { return { userName: 'Otis', structured: { ...S.DEFAULTS, ...o } }; }

test('generator, local: one request per style in slot order, same system prompt, each version handed over when ready', async () => {
  const calls = [];
  const local = { ready: () => true, chat: async (o) => { calls.push(o); const style = /STYLE: (\w+)/.exec(o.messages[1].content)[1]; return `Subject: S-${style}\n\nHi John,\n\n${style} body.\n\nBest,\nOtis`; } };
  const svc = new StructuredService({ local, claude: null, getSettings: () => settingsWith() });
  const got = [];
  const r = await svc.generate({ text: 'hi john move the meeting', type: 'email', onVersion: (i, v) => got.push([i, v]) });
  assert.deepStrictEqual(r, { ok: true, provider: 'local' });
  assert.deepStrictEqual(got.map(([i, v]) => [i, v.subject]), [[0, 'S-Friendly'], [1, 'S-Formal'], [2, 'S-Assertive']]);
  assert.equal(got[1][1].text, 'Hi John,\n\nFormal body.\n\nBest,\nOtis');
  assert.equal(new Set(calls.map((c) => c.messages[0].content)).size, 1);
  assert.equal(calls[0].timeoutMs, 90000); assert.ok(calls[0].maxTokens > 200);
  assert.deepStrictEqual(svc.last.versions, 3);
});

test('generator, local: one failing version does not stop the others; abort skips the rest; no model = a clear reason', async () => {
  let n = 0;
  const local = { ready: () => true, chat: async () => { n++; if (n === 2) throw Object.assign(new Error('t'), { name: 'LlmTimeout' }); return '- a\n- b'; } };
  const svc = new StructuredService({ local, getSettings: () => settingsWith() });
  const got = [];
  await svc.generate({ text: 'a b', type: 'list', onVersion: (i, v) => { got[i] = v; } });
  assert.equal(got[0].text, '- a\n- b'); assert.equal(got[1].error, 'took too long'); assert.equal(got[2].text, '- a\n- b');
  const ac = new AbortController(); const got2 = []; n = 0;
  const local2 = { ready: () => true, chat: async () => { n++; ac.abort(); return '- x'; } };
  await new StructuredService({ local: local2, getSettings: () => settingsWith() }).generate({ text: 'x', type: 'list', signal: ac.signal, onVersion: (i, v) => { got2[i] = v; } });
  assert.equal(n, 1, 'stopped after the abort'); assert.equal(got2[1].error, 'cancelled'); assert.equal(got2[2].error, 'cancelled');
  const none = []; const r = await new StructuredService({ local: { ready: () => false }, getSettings: () => settingsWith() }).generate({ text: 'x', type: 'list', onVersion: (i, v) => { none[i] = v; } });
  assert.equal(r.ok, false); assert.match(none[0].error, /Download the writing model/);
});

test('generator, Claude: one request for all 3; errors reach every slot', async () => {
  let req = null;
  const claude = { hasKey: () => true, versions: async (q, o) => { req = { q, o }; return [{ subject: 'a', text: 'A' }, { subject: 'b', text: 'B' }, { subject: '', text: '' }]; } };
  const svc = new StructuredService({ local: null, claude, getSettings: () => settingsWith({ provider: 'claude', claudeModel: 'claude-sonnet-5-5' }) });
  const got = [];
  const r = await svc.generate({ text: 'hi', type: 'email', onVersion: (i, v) => { got[i] = v; } });
  assert.equal(r.ok, true); assert.equal(req.o.model, 'claude-sonnet-5-5'); assert.match(req.q.user, /DICTATION:\nhi$/);
  assert.deepStrictEqual(got, [{ subject: 'a', text: 'A' }, { subject: 'b', text: 'B' }, { error: 'empty answer' }]);
  const bad = { hasKey: () => true, versions: async () => { throw Object.assign(new Error('x'), { reason: 'the API key was refused' }); } };
  const g2 = []; await new StructuredService({ claude: bad, getSettings: () => settingsWith({ provider: 'claude' }) }).generate({ text: 'hi', type: 'chat', onVersion: (i, v) => { g2[i] = v; } });
  assert.deepStrictEqual(g2.map((v) => v.error), ['the API key was refused', 'the API key was refused', 'the API key was refused']);
  const nokey = new StructuredService({ claude: { hasKey: () => false }, getSettings: () => settingsWith({ provider: 'claude' }) });
  assert.match(nokey.status().reason, /Claude API key/);
});

/* ---------------- the Claude request (fake client, no network) ---------------- */
function fakeClient(reply) {
  const seen = [];
  const make = (key) => ({ key, beta: { messages: { create: async (params, opts) => { seen.push({ key, params, opts }); return typeof reply === 'function' ? reply(params) : reply; } } } });
  return { make, seen };
}
const okReply = { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ v1: { subject: 'S1', text: 'T1' }, v2: { subject: '', text: 'T2' }, v3: { subject: '', text: 'T3' } }) }] };

test('Claude request: model, effort low, JSON schema, fallback on Opus/Sonnet only, key from the secret store, signal passed', async () => {
  const f = fakeClient(okReply);
  const w = new ClaudeWriter({ getKey: () => 'sk-ant-test', makeClient: f.make });
  const req = S.claudeRequest('email', S.DEFAULT_STYLES, 'hi john', '');
  const ac = new AbortController();
  const out = await w.versions(req, { model: 'claude-opus-5-5', signal: ac.signal });
  assert.deepStrictEqual(out, [{ subject: 'S1', text: 'T1' }, { subject: '', text: 'T2' }, { subject: '', text: 'T3' }]);
  const p = f.seen[0].params;
  assert.equal(f.seen[0].key, 'sk-ant-test'); assert.equal(f.seen[0].opts.signal, ac.signal);
  assert.equal(p.model, 'claude-opus-5-5'); assert.deepStrictEqual(p.output_config, { effort: 'low', format: { type: 'json_schema', schema: req.schema } });
  assert.deepStrictEqual([p.betas, p.fallbacks], [['server-side-fallback-2026-07-01'], 'default']);
  assert.equal(p.system, req.system); assert.deepStrictEqual(p.messages, [{ role: 'user', content: req.user }]);
  assert.equal(p.thinking, undefined, 'no thinking setting: Opus 5.5 rejects disabling it');
  await w.versions(req, { model: 'claude-haiku-5-5' });
  assert.equal(f.seen[1].params.fallbacks, undefined); assert.equal(f.seen[1].params.betas, undefined);
});

test('Claude request: refusal, cut-off, unreadable JSON, missing key and client errors become short reasons', async () => {
  const req = S.claudeRequest('chat', S.DEFAULT_STYLES, 'x', '');
  const reason = async (reply, key = 'k') => { try { await new ClaudeWriter({ getKey: () => key, makeClient: fakeClient(reply).make }).versions(req, { model: 'claude-opus-5-5' }); return 'no error'; } catch (e) { return e.reason; } };
  assert.equal(await reason({ stop_reason: 'refusal', content: [] }), 'Claude declined this text');
  assert.equal(await reason({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"v1":' }] }), 'the answer was cut off');
  assert.equal(await reason({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'not json' }] }), 'unreadable answer');
  assert.match(await reason(okReply, ''), /no API key/);
  assert.equal(await reason(() => { throw new Error('socket'); }), 'Claude request failed');
  assert.equal(new ClaudeWriter({ getKey: () => '' }).hasKey(), false);
});

/* ---------------- cancelling a local request ---------------- */
test('local model: an aborted request ends at once, is not counted as a timeout, and the worker stays usable', async () => {
  const w = new LlmWorker({ entry: '{}', modelPath: 'none', workerPath: path.join(root, '.tests/cleanup/fake-worker.js'), idleMs: 0 });
  const ac = new AbortController();
  const p = w.chat({ messages: [{ role: 'system', content: 's' }, { role: 'user', content: '/no_think\nSLOW' }], timeoutMs: 10000, signal: ac.signal });
  const t0 = Date.now(); setTimeout(() => ac.abort(), 50);
  await assert.rejects(p, (e) => e.name === 'LlmTimeout' && e.aborted === true);
  assert.ok(Date.now() - t0 < 2000); assert.equal(w.stats.timeouts, 0);
  assert.equal((await w.chat({ messages: [{ role: 'system', content: 's' }, { role: 'user', content: '/no_think\nafter' }], timeoutMs: 3000 })).trim(), 'After.');
  w.stop();
});

/* ---------------- controller: the picker flow ---------------- */
class EvTyper extends MemoryTyper {
  constructor(o) { super(o); this.ee = new EventEmitter(); this.inserts = []; }
  on(...a) { return this.ee.on(...a); }
  key(down) { this.ee.emit('key', { down }); }
  esc() { this.ee.emit('esc'); }
  insert(text, opts) { this.inserts.push(opts.method); return this.type(text, opts); }
}
class FakeMic { start(cb) { this.cb = cb; } stop() {} }

function rig({ versions = null, fail = false, settings = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-struct-'));
  const store = new Store(dir); store.set({ historyEnabled: true, ...settings });
  const host = new FakeHost(); const typer = new EvTyper({ pid: 77, hwnd: 5 });
  const notes = []; const notesApi = { save: (text) => { notes.push(text); return { id: 'n' + notes.length }; } };
  const gens = [];
  const structured = { warmed: 0, warm() { this.warmed++; },
    generate: async ({ text, type, onVersion, signal }) => {
      gens.push({ text, type, signal });
      await tick(5);
      if (fail) { for (let i = 0; i < 3; i++) onVersion(i, { error: 'the local model failed' }); return { ok: false, error: 'no version could be written' }; }
      (versions || ['V1', 'V2', 'V3']).forEach((t, i) => onVersion(i, { subject: type === 'email' ? 'Subj ' + (i + 1) : '', text: t }));
      return { ok: true };
    } };
  const c = new Controller({ getAsr: () => host, typer, store, mic: new FakeMic(), ownPid: 1, doneFlashMs: 20, notes: notesApi, structured });
  c.attach();
  const pickers = []; c.on('picker', (p) => pickers.push(p));
  const pills = []; c.on('pill', (p) => pills.push(p));
  const dictate = async (finals) => {
    typer.key(true); await tick(300);
    typer.key(false);
    finals.forEach((t, i) => host.emitEv('final', { segId: i + 1, text: t, audioSec: 1 }));
    host.emitEv('done', {});
    await tick(30);
  };
  return { c, typer, store, notes, gens, pickers, pills, dictate, structured };
}

test('controller: spoken phrase -> picker with 3 versions, nothing typed; a click pastes that version into the same window', async () => {
  const { c, typer, store, gens, pickers, pills, dictate } = rig();
  await dictate(['Make this an email.', 'Hi John, can we move it?']);
  assert.equal(typer.text, '', 'nothing typed before a pick');
  assert.deepStrictEqual([gens[0].type, gens[0].text], ['email', 'Hi John, can we move it?']);
  const last = pickers.at(-1);
  assert.equal(last.open, true); assert.equal(last.done, true); assert.equal(last.label, 'Email');
  assert.deepStrictEqual(last.styles, ['Friendly', 'Formal', 'Assertive']);
  assert.deepStrictEqual(last.versions.map((v) => v.text), ['V1', 'V2', 'V3']);
  assert.ok(pills.some((p) => p.state === 'processing' && /Writing 3 versions: Email/.test(p.note)));
  assert.equal(c.subjectOf(1), 'Subj 2');
  assert.equal(c.pickVersion(1), true);
  assert.equal(typer.text, 'V2'); assert.deepStrictEqual(typer.inserts, ['paste']);
  assert.deepStrictEqual(pickers.at(-1), { open: false });
  assert.equal(store.history[0].text, 'V2', 'history holds what went in');
  assert.equal(pills.at(-1).state, 'done'); assert.equal(c.job, null);
  assert.equal(c.pickVersion(0), false, 'a closed picker inserts nothing');
});

test('controller: "Plain text" inserts the dictation without the phrase; Esc keeps it as a note and types nothing', async () => {
  let r = rig();
  await r.dictate(['As a list: milk, eggs, bread.']);
  assert.equal(r.c.pickPlain(), true); assert.equal(r.typer.text, 'Milk, eggs, bread.');
  r = rig();
  await r.dictate(['As a list: milk, eggs, bread.']);
  r.typer.esc();
  assert.equal(r.typer.text, ''); assert.deepStrictEqual(r.notes, ['Milk, eggs, bread.']);
  assert.equal(r.pickers.at(-1).open, false); assert.equal(r.gens[0].signal.aborted, true, 'the remaining work is stopped');
});

test('controller: the window changed before the pick -> nothing typed, kept as a note', async () => {
  const { c, typer, notes, pills, dictate } = rig();
  await dictate(['Make this a chat message. Running late.']);
  typer.setForeground({ hwnd: 9, proc: 'discord.exe' });
  assert.equal(c.pickVersion(0), false);
  assert.equal(typer.text, ''); assert.deepStrictEqual(notes, ['Running late.']);
  assert.match(pills.at(-1).text, /Window changed: saved as note/);
});

test('controller: a new dictation closes the open picker (its words kept as a note) and starts normally', async () => {
  const { c, typer, notes, pickers, dictate } = rig();
  await dictate(['Make this a social post. We shipped it.']);
  assert.equal(c.job.type, 'social');
  await dictate(['Hello there.']);
  assert.deepStrictEqual(notes, ['We shipped it.']); assert.equal(pickers.at(-1).open, false);
  assert.equal(typer.text, 'Hello there.');
});

test('controller: generation fails -> the picker shows the reason, plain text still works; a mail app warms the model at the start', async () => {
  const { c, typer, pickers, dictate, structured } = rig({ fail: true });
  typer.setForeground({ hwnd: 5, proc: 'olk.exe', title: 'Mail - Outlook' });
  await dictate(['Hi John, the report is late.']);
  assert.equal(structured.warmed, 1);
  const last = pickers.at(-1);
  assert.equal(last.done, true); assert.equal(last.error, 'no version could be written');
  assert.equal(last.versions[0].error, 'the local model failed');
  assert.equal(c.pickVersion(0), false);
  assert.equal(c.pickPlain(), true); assert.equal(typer.text, 'Hi John, the report is late.');
});

test('controller: structured writing switched off -> the old path, no picker', async () => {
  const { typer, pickers, dictate } = rig({ settings: { structured: { enabled: false } } });
  await dictate(['Make this an email. Hi John.']);
  assert.equal(typer.text, 'Make this an email. Hi John.'); assert.equal(pickers.length, 0);
});
