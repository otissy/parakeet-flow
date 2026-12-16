'use strict';
/* StructuredService: makes the 3 versions of a dictation (one per style slot) and hands each one over as soon as it is ready.
     local  : the Qwen3 1.7B worker, one request per style, one after the other (the type's system prompt is shared, so it is cached)
     claude : one Claude API request that returns all 3 (src/llm/claude.js)
   generate() never throws: every version ends as {subject, text} or {error}. Aborting the signal stops the remaining work.
   Dictated text and answers only travel through memory; `last` holds counts and timings, never text. */
const S = require('../core/structured');

class StructuredService {
  /** local: {chat({messages,maxTokens,timeoutMs,signal}), ready()} ; claude: ClaudeWriter-like ; getSettings() -> the stored settings */
  constructor({ local, claude, getSettings, now = Date.now }) {
    Object.assign(this, { local, claude, getSettings, now });
    this.last = null;
  }

  /** is the chosen provider usable right now? -> {ok, reason} */
  status() {
    const cfg = this.getSettings().structured;
    if (cfg.provider === 'claude') return this.claude && this.claude.hasKey() ? { ok: true, provider: 'claude' } : { ok: false, provider: 'claude', reason: 'Add your Claude API key in Settings > Structured writing' };
    return this.local && this.local.ready() ? { ok: true, provider: 'local' } : { ok: false, provider: 'local', reason: 'Download the writing model in Settings > Structured writing' };
  }

  warm() { const cfg = this.getSettings().structured; if (cfg.provider === 'local' && this.local && this.local.ready() && this.local.warm) this.local.warm(); }

  /** onVersion(i, {subject, text} | {error}) is called once per slot (0..2). -> {ok, provider, error?} */
  async generate({ text, type, onVersion = () => {}, signal = null }) {
    const s = this.getSettings(), cfg = s.structured, styles = cfg.styles;
    const t0 = this.now();
    const st = this.status();
    if (!st.ok) { for (let i = 0; i < 3; i++) onVersion(i, { error: st.reason }); this.last = { provider: st.provider, ok: false, ms: 0 }; return { ok: false, provider: st.provider, error: st.reason }; }
    if (st.provider === 'claude') {
      try {
        const vs = await this.claude.versions(S.claudeRequest(type, styles, text, s.userName), { model: cfg.claudeModel, signal });
        vs.forEach((v, i) => onVersion(i, v.text ? v : { error: 'empty answer' }));
        this.last = { provider: 'claude', ok: true, ms: this.now() - t0 };
        return { ok: true, provider: 'claude' };
      } catch (e) {
        const reason = (e && e.reason) || 'Claude request failed';
        for (let i = 0; i < 3; i++) onVersion(i, { error: reason });
        this.last = { provider: 'claude', ok: false, ms: this.now() - t0 };
        return { ok: false, provider: 'claude', error: reason };
      }
    }
    let good = 0;
    const words = String(text).split(/\s+/).length;
    const maxTokens = type === 'chat' ? 220 : Math.min(900, 260 + 5 * words);
    for (let i = 0; i < 3; i++) {
      if (signal && signal.aborted) { onVersion(i, { error: 'cancelled' }); continue; }
      try {
        const out = await this.local.chat({ messages: S.localMessages(type, styles[i], text, s.userName), maxTokens, timeoutMs: cfg.timeoutSec * 1000, signal });
        const v = S.parseVersion(type, out, text);
        if (v.ok) { good++; onVersion(i, { subject: v.subject, text: v.text }); } else onVersion(i, { error: v.reason });
      } catch (e) {
        onVersion(i, { error: e && e.aborted ? 'cancelled' : e && e.name === 'LlmTimeout' ? 'took too long' : 'the local model failed' });
      }
    }
    this.last = { provider: 'local', ok: good > 0, versions: good, ms: this.now() - t0 };
    return good ? { ok: true, provider: 'local' } : { ok: false, provider: 'local', error: 'no version could be written' };
  }
}

module.exports = { StructuredService };
