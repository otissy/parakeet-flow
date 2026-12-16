// Version picker (structured writing). Shows what the controller sends on 'picker:state' and reports clicks back.
// It has no focus of its own: the mail window keeps the cursor, and the chosen text is pasted there by the main process.
const panel = document.getElementById('panel');
const title = document.getElementById('title');
const statusEl = document.getElementById('status');
const list = document.getElementById('versions');
const plainBtn = document.getElementById('plain');
let shownId = 0;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function statusOf(p) {
  const ready = p.versions.filter((v) => v && v.text).length;
  if (p.done && !ready) return { text: p.error || 'No version could be written. Plain text still works.', bad: true };
  if (p.done) return { text: 'Click the one to use. Esc or Cancel keeps your words as a note.', bad: false };
  const writing = p.provider === 'claude' ? 'Writing 3 versions with Claude' : `Writing version ${Math.min(3, p.versions.filter(Boolean).length + 1)} of 3`;
  return { text: writing + (ready ? `. ${ready} ready to use.` : '…'), bad: false };
}

function card(p, v, i) {
  const name = esc(p.styles[i] || 'Version ' + (i + 1));
  if (!v) {
    const queued = p.provider !== 'claude' && p.versions.slice(0, i).some((x) => !x);
    return `<article class="ver"><h2>${name}</h2><div class="body wait">${queued ? 'Waiting' : 'Writing…'}</div><button class="use" type="button" disabled>Use this</button></article>`;
  }
  if (v.error) return `<article class="ver"><h2>${name}</h2><div class="body err">${esc(v.error)}</div><button class="use" type="button" disabled>Use this</button></article>`;
  const subject = v.subject ? `<div class="subject"><span title="${esc(v.subject)}">Subject: ${esc(v.subject)}</span><button type="button" data-copy="${i}">Copy</button></div>` : '';
  return `<article class="ver ready"><h2>${name}</h2>${subject}<div class="body" data-pick="${i}">${esc(v.text)}</div><button class="use" type="button" data-pick="${i}">Use this</button></article>`;
}

function render(p) {
  if (!p || !p.open) { panel.classList.remove('show'); panel.hidden = true; shownId = 0; return; }
  title.textContent = p.label;
  const st = statusOf(p);
  statusEl.textContent = st.text; statusEl.classList.toggle('bad', st.bad);
  const scroll = [...list.querySelectorAll('.body')].map((b) => b.scrollTop);
  list.innerHTML = p.versions.map((v, i) => card(p, v, i)).join('');
  if (shownId === p.id) list.querySelectorAll('.body').forEach((b, i) => { b.scrollTop = scroll[i] || 0; });
  plainBtn.disabled = false;
  if (panel.hidden) { panel.hidden = false; requestAnimationFrame(() => panel.classList.add('show')); }
  shownId = p.id;
}

list.addEventListener('click', (e) => {
  const copy = e.target.closest('[data-copy]');
  if (copy) { window.pf.send('picker:copy-subject', Number(copy.dataset.copy)); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1200); return; }
  const pick = e.target.closest('[data-pick]');
  if (pick) window.pf.send('picker:pick', Number(pick.dataset.pick));
});
plainBtn.addEventListener('click', () => window.pf.send('picker:plain'));
document.getElementById('cancel').addEventListener('click', () => window.pf.send('picker:cancel'));
window.pf.on('picker:state', render);
window.pf.send('picker:ready');
