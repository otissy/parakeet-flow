'use strict';
/* Structured writing, pure parts: spoken triggers (start / end, English / Dutch), "plain", mail apps, the decision per
   mail mode, the prompts, cleaning a model answer, and the settings normaliser. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const S = require(path.join(root, 'src/core/structured.js'));
const { normalize, DEFAULTS } = require(path.join(root, 'src/main/settings.js'));

const GMAIL = { proc: 'chrome', title: 'Inbox (3) - someone@gmail.com - Gmail' };
const OUTLOOK = { proc: 'olk', title: 'Mail - Outlook' };
const NOTEPAD = { proc: 'notepad', title: 'Untitled - Notepad' };
const cfg = (o = {}) => ({ ...S.DEFAULTS, ...o });

test('spoken trigger at the start picks the type and is removed from the text', () => {
  const cases = [
    ['Make this an email. Hi John, can we move the meeting to Friday?', 'email', 'Hi John, can we move the meeting to Friday?'],
    ['As a list: milk, eggs, bread.', 'list', 'Milk, eggs, bread.'],
    ['Turn this into a to-do list: call mom, buy milk', 'list', 'Call mom, buy milk'],
    ['Make these notes... no. Make this notes: budget is approved.', null, null],
    ['Write a social media post about our new release.', 'social', 'About our new release.'],
    ['Make it a chat message, running ten minutes late.', 'chat', 'Running ten minutes late.'],
    ['Maak hier een e-mail van. Hoi Jan, kunnen we vrijdag afspreken?', 'email', 'Hoi Jan, kunnen we vrijdag afspreken?'],
    ['Maak er een lijstje van: brood, kaas, melk.', 'list', 'Brood, kaas, melk.'],
    ['Als notities: de begroting is rond.', 'notes', 'De begroting is rond.'],
  ];
  for (const [text, type, rest] of cases) {
    const d = S.detectTrigger(text);
    if (!type) { assert.equal(d, null, text); continue; }
    assert.ok(d, text); assert.equal(d.type, type, text); assert.equal(d.text, rest, text); assert.equal(d.at, 'start');
  }
});

test('spoken trigger at the end (imperative only)', () => {
  const d = S.detectTrigger('Hi John, can we move it to Friday? Make this an email.');
  assert.deepStrictEqual([d.type, d.text, d.at], ['email', 'Hi John, can we move it to Friday?', 'end']);
  const n = S.detectTrigger('Brood, kaas en melk. Maak er een lijst van.');
  assert.deepStrictEqual([n.type, n.text], ['list', 'Brood, kaas en melk.']);
});

test('ordinary sentences are not triggers', () => {
  for (const t of ['I will send it as an email.', 'Write me a message when you get home.', 'In a post I read yesterday, he said so.',
    'Can you email me the list?', 'The post office closes at five.', 'Make sure the notes are ready.', 'Stuur me een bericht als je thuis bent.', '']) {
    assert.equal(S.detectTrigger(t), null, t);
  }
});

test('"plain" at the start: stripped, first letter capitalised; elsewhere untouched', () => {
  assert.equal(S.stripPlain('Plain, hi John.'), 'Hi John.');
  assert.equal(S.stripPlain('plain text hi John'), 'Hi John');
  assert.equal(S.stripPlain('Platte tekst: hoi Jan.'), 'Hoi Jan.');
  assert.equal(S.stripPlain('Plain'), '');
  assert.equal(S.stripPlain('Hi John, plain and simple.'), null);
  assert.equal(S.stripPlain('Plainly, no.'), null);
});

test('mail apps: Gmail and Outlook (desktop process or web title), nothing else', () => {
  assert.ok(S.isMailApp(GMAIL)); assert.ok(S.isMailApp(OUTLOOK)); assert.ok(S.isMailApp({ proc: 'OUTLOOK.EXE', title: 'Inbox' }));
  assert.ok(S.isMailApp({ proc: 'msedge', title: 'Mail - Jan - Outlook' }));
  for (const fg of [NOTEPAD, { proc: 'discord', title: 'Discord' }, { proc: 'thunderbird', title: 'Inbox' }, null]) assert.equal(S.isMailApp(fg), false);
});

test('decide: a spoken phrase works in any app; mail apps per mode; "plain" skips; off = never', () => {
  assert.deepStrictEqual(S.decide({ text: 'As a list: milk, eggs.', fg: NOTEPAD, cfg: cfg() }), { type: 'list', text: 'Milk, eggs.', why: 'said' });
  assert.deepStrictEqual(S.decide({ text: 'As a list: milk, eggs.', fg: GMAIL, cfg: cfg() }).type, 'list', 'the phrase wins over the mail app');
  assert.deepStrictEqual(S.decide({ text: 'Hi John, the report is late.', fg: GMAIL, cfg: cfg() }), { type: 'email', text: 'Hi John, the report is late.', why: 'mail app' });
  assert.equal(S.decide({ text: 'Hi John, the report is late.', fg: NOTEPAD, cfg: cfg() }), null);
  assert.equal(S.decide({ text: 'Hi John, the report is late.', fg: GMAIL, cfg: cfg({ mailMode: 'said' }) }), null);
  assert.equal(S.decide({ text: 'Hi John, the report is late.', fg: GMAIL, cfg: cfg({ mailMode: 'long' }) }), null, 'short in long mode');
  const long = Array.from({ length: 30 }, (_, i) => 'word' + i).join(' ');
  assert.equal(S.decide({ text: long, fg: OUTLOOK, cfg: cfg({ mailMode: 'long' }) }).type, 'email');
  assert.deepStrictEqual(S.decide({ text: 'Plain, hi John.', fg: GMAIL, cfg: cfg() }), { plain: true });
  assert.equal(S.decide({ text: 'Plain, hi John.', fg: NOTEPAD, cfg: cfg() }), null, '"plain" outside a mail app is just a word');
  assert.equal(S.decide({ text: 'Make this an email. Hi.', fg: NOTEPAD, cfg: cfg({ enabled: false }) }), null);
  assert.equal(S.decide({ text: 'Make this an email.', fg: NOTEPAD, cfg: cfg() }), null, 'only the phrase, nothing to write');
});

test('prompts: the local system prompt depends only on the type (3 styles share the cached prefix); style and text in the user turn', () => {
  const st = S.DEFAULT_STYLES;
  const a = S.localMessages('email', st[0], 'hi john', 'Otis'), b = S.localMessages('email', st[2], 'hi john', 'Otis');
  assert.equal(a[0].content, b[0].content);
  assert.match(a[0].content, /Subject: /); assert.match(a[0].content, /"Otis"/);
  assert.match(a[1].content, /^\/no_think\nSTYLE: Friendly: /); assert.match(b[1].content, /STYLE: Assertive: .*no room for negotiation/);
  assert.match(a[1].content, /DICTATION:\nhi john$/);
  assert.match(S.localMessages('email', st[0], 'x', '')[0].content, /without a name/);
  assert.match(S.localMessages('list', st[0], 'x', '')[0].content, /starting with "- "/);
  assert.doesNotMatch(S.localMessages('chat', st[0], 'x', '')[0].content, /Subject/);
});

test('prompts: one Claude request with a strict JSON schema for v1..v3', () => {
  const r = S.claudeRequest('email', S.DEFAULT_STYLES, 'hi john', '');
  assert.deepStrictEqual(r.schema.required, ['v1', 'v2', 'v3']); assert.equal(r.schema.additionalProperties, false);
  assert.deepStrictEqual(r.schema.properties.v2.required, ['subject', 'text']);
  assert.match(r.user, /v1: Friendly: [\s\S]*v2: Formal: [\s\S]*v3: Assertive: /); assert.match(r.user, /DICTATION:\nhi john$/);
  assert.match(r.system, /subject/); assert.match(S.claudeRequest('list', S.DEFAULT_STYLES, 'x', '').system, /Leave "subject" empty/);
});

test('parseVersion: subject split off, thinking / fences / preamble / quotes removed, bad answers rejected', () => {
  assert.deepStrictEqual(S.parseVersion('email', '<think>\n\n</think>\n\nSubject: Meeting on Friday\n\nHi John,\n\nCan we move it?\n\nBest,\nOtis', 'x'.repeat(40)),
    { ok: true, subject: 'Meeting on Friday', text: 'Hi John,\n\nCan we move it?\n\nBest,\nOtis' });
  assert.equal(S.parseVersion('email', '**Subject:** Hello\n\nHi', 'abc').subject, 'Hello');
  assert.equal(S.parseVersion('email', 'Onderwerp: Vrijdag\n\nHoi Jan', 'abc').subject, 'Vrijdag');
  assert.deepStrictEqual(S.parseVersion('list', "Here's your list:\n- milk\n- eggs", 'milk eggs'), { ok: true, subject: '', text: '- milk\n- eggs' });
  assert.equal(S.parseVersion('chat', '```\nOn my way!\n```', 'on my way').text, 'On my way!');
  assert.equal(S.parseVersion('chat', '"On my way!"', 'on my way').text, 'On my way!');
  assert.equal(S.parseVersion('notes', 'Title\n\n\n\n- a', 'a').text, 'Title\n\n- a');
  assert.equal(S.parseVersion('chat', '  ', 'x').ok, false);
  assert.equal(S.parseVersion('chat', 'y'.repeat(2000), 'short').ok, false);
});

test('settings: defaults, clamping, styles fall back slot by slot, Claude model from the list', () => {
  assert.deepStrictEqual(DEFAULTS.structured, S.DEFAULTS);
  assert.deepStrictEqual([S.DEFAULTS.enabled, S.DEFAULTS.mailMode, S.DEFAULTS.provider, S.DEFAULTS.claudeModel, S.DEFAULTS.longWords], [true, 'every', 'local', 'claude-opus-5-5', 25]);
  assert.deepStrictEqual(S.DEFAULTS.styles.map((x) => x.name), ['Friendly', 'Formal', 'Assertive']);
  const n = normalize({ structured: { enabled: false, mailMode: 'nope', longWords: 9999, provider: 'claude', claudeModel: 'gpt', threads: 0, timeoutSec: 1,
    styles: [{ name: '  Short ', prompt: 'Be brief.' }, { name: '', prompt: '' }, 'junk', { name: 'extra' }] } }).structured;
  assert.equal(n.enabled, false); assert.equal(n.mailMode, 'every'); assert.equal(n.longWords, 200); assert.equal(n.provider, 'claude');
  assert.equal(n.claudeModel, 'claude-opus-5-5'); assert.equal(n.threads, 1); assert.equal(n.timeoutSec, 20);
  assert.deepStrictEqual(n.styles, [{ name: 'Short', prompt: 'Be brief.' }, S.DEFAULT_STYLES[1], S.DEFAULT_STYLES[2]]);
  assert.equal(normalize({ structured: { claudeModel: 'claude-haiku-5-5' } }).structured.claudeModel, 'claude-haiku-5-5');
  assert.equal(normalize({}).structured.enabled, true, 'an older settings file gets the feature on');
});
