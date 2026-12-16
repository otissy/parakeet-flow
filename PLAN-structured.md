# Structured writing (branch `structured`, from 0.2.66)

After you speak, Parakeet Flow can turn the dictation into an email, list, notes, chat message or social post,
and shows 3 versions to pick from. Nothing is released before you have tried a test build.

## What you decided
- Trigger: a spoken phrase, or the app. Gmail and Outlook become an email.
- Mail apps setting, 3 modes: every dictation (default), only long dictations, only when I say it.
  Saying "plain" first skips it there.
- Types: email (subject, greeting, body, sign-off), list / to-do, notes, chat message, social media post.
- Every type shows 3 versions in 3 styles. Defaults: friendly, formal, assertive (no room for negotiation).
  The styles can be renamed and rewritten in Settings. "Social" is also a style preset any slot can use.
- Model: local Qwen3 1.7B on the CPU by default; Claude API when switched on in Settings with an API key.

## How it works
1. Default mode (nothing typed while the key is held): on release, before the text goes in, the app checks
   for a trigger. No trigger = the text goes in exactly as today.
2. Trigger found: the text is held back, the bar says "Writing 3 versions", and a picker opens above the bar.
   Versions appear as they finish (local: one after the other; Claude: all 3 from one request).
3. Click a version: it is pasted into the window you dictated into. Pasting, because the text has line
   breaks and Enter would send a chat message.
4. "Plain text" puts in the normal dictation. Esc or Cancel closes the picker and keeps the words as a note,
   so nothing is lost. If you switched windows meanwhile, the pick is kept as a note too.
5. "Type while I speak" (live mode) is not touched: its text is already on screen.

Spoken triggers (start or end of the dictation), English and Dutch, e.g. "make this an email", "as a list",
"to-do list", "as notes", "as a chat message", "as a social post"; "maak hier een e-mail van", "als lijst".

## My choices (say if you want them different)
- Email subject: Gmail and Outlook have a separate subject field, so the subject is not pasted into the body.
  The card shows it with a "Copy subject" button.
- Keys 1/2/3 to pick are not in this build: the picker never takes focus (focus has to stay in your mail
  window), so it only gets clicks and Esc. Number keys need a change in the key helper: a later step.
- Local model file: the official `Qwen/Qwen3-1.7B-GGUF`, Q8_0, 1.83 GB, hash-pinned like the 0.6B.
  (Earlier I said about 1.1 GB: Qwen's own repo only has Q8_0.) It runs in its own worker next to the 0.6B
  clean-up model and frees memory after 5 idle minutes.
- Claude: model `claude-opus-5-5` by default (Sonnet 5.5 and Haiku 5.5 in a dropdown), effort low, one request
  returning the 3 versions as JSON. The key is stored encrypted (Windows DPAPI) in secrets.json, never synced,
  never shown again, never logged.
- "Long" = 25 words or more (adjustable).
- Your name for the email sign-off comes from the existing name setting.

## Files
- `src/core/structured.js` (new): triggers, "plain", mail apps, the decision, prompts, output clean-up.
- `src/llm/structured.js` (new): the 3-version generator, local and Claude.
- `src/llm/claude.js` (new): the Claude API call (official `@anthropic-ai/sdk` 1.14.0, Apache-2.0, published
  2026-11-24; its lock entries were resolved with `--before=2026-11-25`, 0 advisories).
- `src/llm/llm-store.js`: the 1.7B model entry.
- `src/core/live-typer.js`, `src/core/session.js`: hold the insertion when a trigger is found.
- `src/main/controller.js`: picker flow, pick / plain / cancel, history.
- `src/main/settings.js`: `structured` settings.
- `src/main/main.js`, `preload.js`: picker window, model download, key, IPC.
- `src/renderer/picker.*` (new); Settings section in `src/renderer/structured-ui.js` (new), hooked in through
  `settings-extra.js` and `app.html`.
- `package.json` / `package-lock.json` (the SDK), `NOTICE` and `README.md` (SDK and 1.7B model rows).
- Tests: `.tests/structured/`.

## Test build
Built off this PC (CI or rae-build). You try it before any release.
