'use strict';
/* ClaudeWriter: the 3 structured-writing versions from the Claude API in ONE request (official @anthropic-ai/sdk).
   - the key comes from secrets.json (encrypted with Windows DPAPI) through getKey(); it is never logged, synced or sent to a page
   - effort low (a short rewrite), the answer is JSON (v1..v3) through structured outputs, so nothing has to be scraped from prose
   - Opus / Sonnet: server-side fallback on a policy decline (fallbacks "default"); Haiku has none
   - throws ClaudeError {reason} with a short reason the picker can show; the dictated text never appears in a reason
   The SDK is loaded on first use only, so an app that never uses Claude never loads it. */

class ClaudeError extends Error { constructor(reason) { super(reason); this.name = 'ClaudeError'; this.reason = reason; } }

let sdk = null;
const loadSdk = () => { if (!sdk) { const m = require('@anthropic-ai/sdk'); sdk = m.default || m.Anthropic || m; } return sdk; };

function reasonOf(e, Anthropic) {
  if (e instanceof ClaudeError) return e.reason;
  if (Anthropic) {
    if (e instanceof Anthropic.APIUserAbortError) return 'cancelled';
    if (e instanceof Anthropic.AuthenticationError) return 'the API key was refused';
    if (e instanceof Anthropic.PermissionDeniedError) return 'this key has no access to that model';
    if (e instanceof Anthropic.NotFoundError) return 'model not found';
    if (e instanceof Anthropic.RateLimitError) return 'rate limited, try again in a moment';
    if (e instanceof Anthropic.APIConnectionTimeoutError) return 'Claude took too long';
    if (e instanceof Anthropic.APIConnectionError) return 'no connection to the Claude API';
    if (e instanceof Anthropic.APIError) return `Claude API error ${e.status || ''}`.trim();
  }
  return 'Claude request failed';
}

class ClaudeWriter {
  /** getKey() -> the API key or ''; makeClient(key) -> an Anthropic client (tests pass a fake) */
  constructor({ getKey, makeClient = null, timeoutMs = 60000 }) {
    this.getKey = getKey; this.timeoutMs = timeoutMs;
    this.makeClient = makeClient || ((apiKey) => { const A = loadSdk(); return new A({ apiKey, maxRetries: 1, timeout: this.timeoutMs }); });
  }

  hasKey() { try { return !!this.getKey(); } catch (_) { return false; } }

  /** req = {system, user, schema} from core/structured.claudeRequest -> [{subject, text}] x3 */
  async versions(req, { model, signal } = {}) {
    const key = this.getKey();
    if (!key) throw new ClaudeError('no API key: Settings > Structured writing');
    let Anthropic = null, client;
    try { Anthropic = loadSdk(); } catch (_) { Anthropic = null; }       // only for telling the error kinds apart
    try { client = this.makeClient(key); } catch (_) { throw new ClaudeError('the Claude SDK is missing from this install'); }
    const params = {
      model, max_tokens: 8000,
      system: req.system,
      messages: [{ role: 'user', content: req.user }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: req.schema } },
    };
    if (!/haiku/.test(model)) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
    let msg;
    try { msg = await client.beta.messages.create(params, { signal }); } catch (e) { throw new ClaudeError(reasonOf(e, Anthropic)); }
    if (msg.stop_reason === 'refusal') throw new ClaudeError('Claude declined this text');
    if (msg.stop_reason === 'max_tokens') throw new ClaudeError('the answer was cut off');
    const block = (msg.content || []).find((b) => b.type === 'text');
    let out;
    try { out = JSON.parse(block ? block.text : ''); } catch (_) { throw new ClaudeError('unreadable answer'); }
    return ['v1', 'v2', 'v3'].map((k) => ({ subject: String(out?.[k]?.subject || '').trim(), text: String(out?.[k]?.text || '').trim() }));
  }
}

module.exports = { ClaudeWriter, ClaudeError };
