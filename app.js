/* OAT (Offline Address Tracker) - offline-first event sign-up collector */
'use strict';

/* ---------- Helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const initials = (s) => String(s || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const fmtTime = (t) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
const fmtDate = (t) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DEFAULT_ACCENT = '#5b5bf7';
const SWATCHES = ['#5b5bf7', '#0ea5e9', '#0d9488', '#10b981', '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#0f172a'];

const ICON = {
  pencil: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 21h16"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  cloudOk: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.78A6 6 0 1 0 6 17.7"/><path d="m9 15 2.5 2.5L16 13"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  briefcase: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  info: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 8h.01M12 12v5"/></svg>',
};

/* ---------- Storage (IndexedDB) ---------- */
const DB = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('gather', 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('lists', { keyPath: 'id' });
      db.createObjectStore('contacts', { keyPath: 'id' }).createIndex('listId', 'listId');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      let out;
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => res(out);
      t.onerror = t.onabort = () => rej(t.error);
    });
  };
  return {
    all: (s) => tx(s, 'readonly', (o) => o.getAll()),
    get: (s, id) => tx(s, 'readonly', (o) => o.get(id)),
    put: (s, v) => tx(s, 'readwrite', (o) => o.put(v)),
    del: (s, id) => tx(s, 'readwrite', (o) => o.delete(id)),
    putMany: (s, arr) => tx(s, 'readwrite', (o) => { arr.forEach((v) => o.put(v)); }),
    delMany: (s, ids) => tx(s, 'readwrite', (o) => { ids.forEach((id) => o.delete(id)); }),
    byList: (listId) => tx('contacts', 'readonly', (o) => o.index('listId').getAll(listId)),
  };
})();

const Settings = {
  get() { try { return JSON.parse(localStorage.getItem('gather.settings')) || {}; } catch { return {}; } },
  set(patch) { const s = { ...this.get(), ...patch }; localStorage.setItem('gather.settings', JSON.stringify(s)); return s; },
};

const liveLists = async () => (await DB.all('lists')).filter((l) => !l.deleted);

const DEFAULT_BUSINESS = "I'm interested on behalf of a business or organisation";
const businessFor = (list) => (list.businessText || '').trim() || DEFAULT_BUSINESS;
const showsBusiness = (list) => list.showBusiness !== false;

const consentFor = (list) => (list.consentText || '').trim() ||
  `Yes, I'd like ${list.name || 'you'} to email me news and offers. I can unsubscribe at any time.`;

/* ---------- UI primitives ---------- */
const view = $('#view');
function render(html) {
  view.classList.remove('enter');
  view.innerHTML = html;
  void view.offsetWidth;
  view.classList.add('enter');
  window.scrollTo(0, 0);
}

function toast(msg, type = '', ms = 2800) {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = `<span class="ti">${type === 'ok' ? ICON.check : type === 'bad' ? ICON.x : ICON.info}</span><span>${esc(msg)}</span>`;
  $('#toastRoot').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms);
}

function openModal(html, { onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => {
    if (wrap.classList.contains('closing')) return;
    wrap.classList.add('closing');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { wrap.remove(); onClose && onClose(); }, 200);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  document.addEventListener('keydown', onKey);
  $('#modalRoot').appendChild(wrap);
  wrap.close = close;
  return wrap;
}

function confirmBox(title, body, { ok = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const m = openModal(`<h2>${esc(title)}</h2><p>${body}</p>
      <div class="foot"><button class="btn ghost" data-r="0">Cancel</button>
      <button class="btn ${danger ? 'danger solid' : 'primary'}" data-r="1">${esc(ok)}</button></div>`,
    { onClose: () => resolve(result) });
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (b) { result = b.dataset.r === '1'; m.close(); }
    });
  });
}

/* ---------- Router ---------- */
const go = (path) => { location.hash = '#' + path; };
let leaveView = null;
async function route() {
  if (leaveView) { leaveView(); leaveView = null; }
  const [, name, id] = (location.hash.slice(1) || '/').split('/');
  if (name === 'capture' && id) return showCapture(id);
  if (name === 'list' && id) return showList(id);
  return showHome();
}
window.addEventListener('hashchange', route);

/* ---------- Home ---------- */
async function showHome() {
  document.body.classList.remove('kiosk');
  document.documentElement.style.setProperty('--accent', DEFAULT_ACCENT);
  const [lists, contacts] = await Promise.all([liveLists(), DB.all('contacts')]);
  lists.sort((a, b) => b.createdAt - a.createdAt);
  const counts = {};
  contacts.forEach((c) => {
    const k = counts[c.listId] || (counts[c.listId] = { total: 0, pending: 0 });
    k.total++; if (!c.synced) k.pending++;
  });

  const card = (l, i) => {
    const c = counts[l.id] || { total: 0, pending: 0 };
    return `<article class="card list-card" style="--accent:${esc(l.accent)};--i:${i}">
      <div class="card-top">
        <div class="logo-box">${l.logo ? `<img src="${l.logo}" alt="">` : esc(initials(l.name))}</div>
        <button class="icon-btn" data-act="edit-list" data-id="${l.id}" aria-label="Edit list">${ICON.pencil}</button>
      </div>
      <h3>${esc(l.name)}</h3>
      <div class="meta"><span><b>${c.total}</b> sign-up${c.total === 1 ? '' : 's'}</span>
        ${c.pending ? `<span class="badge warn">${c.pending} to sync</span>` : c.total ? `<span class="badge ok">${ICON.check} Synced</span>` : ''}</div>
      <div class="card-actions">
        <a class="btn" href="#/list/${l.id}">View</a>
        <a class="btn primary" href="#/capture/${l.id}">${ICON.play} Start collecting</a>
      </div>
    </article>`;
  };

  render(`<section class="page">
    <div class="page-head">
      <div><h1>Your lists</h1><p class="sub">Choose a list, tap Start, and hand over the device.</p></div>
      ${lists.length ? '<button class="btn primary" data-act="new-list">+ New list</button>' : ''}
    </div>
    ${lists.length ? `<div class="grid">${lists.map(card).join('')}</div>` : `
      <div class="empty">
        <svg class="art" viewBox="0 0 160 160" fill="none">
          <circle cx="80" cy="80" r="74" fill="#e8e8fe"/>
          <rect x="38" y="44" width="84" height="74" rx="14" fill="#fff" stroke="#5b5bf7" stroke-width="4"/>
          <path d="m40 52 40 30 40-30" stroke="#5b5bf7" stroke-width="4" stroke-linejoin="round"/>
          <circle cx="118" cy="114" r="20" fill="#10b981"/>
          <path d="m109 114 6 6 12-12" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <h2>Create your first list</h2>
        <p>Each list has its own name, logo and colour. Sign-ups are saved on this device and sync when you have signal.</p>
        <button class="btn primary" data-act="new-list">+ New list</button>
      </div>`}
  </section>`);
}

/* ---------- List detail ---------- */
async function showList(id) {
  document.body.classList.remove('kiosk');
  const list = await DB.get('lists', id);
  if (!list || list.deleted) return go('/');
  document.documentElement.style.setProperty('--accent', list.accent);
  const contacts = (await DB.byList(id)).sort((a, b) => b.createdAt - a.createdAt);
  const optIn = contacts.filter((c) => c.consent).length;
  const pending = contacts.filter((c) => !c.synced).length;
  const biz = contacts.filter((c) => c.business).length;

  const row = (c, i) => `<div class="row" style="--i:${i}" data-id="${c.id}" data-q="${esc((c.first + ' ' + c.last + ' ' + c.email + ' ' + (c.company || '')).toLowerCase())}">
    <div class="avatar">${esc(initials(c.first + ' ' + c.last))}</div>
    <div class="who"><b>${esc(c.first)} ${esc(c.last)}</b><span>${esc(c.email)}${c.business ? ` &middot; <span class="biz-tag">${ICON.briefcase} ${esc(c.company || 'Business')}</span>` : ''}</span></div>
    ${c.consent ? '<span class="badge ok">Opted in</span>' : '<span class="badge warn">No consent</span>'}
    <span class="when">${fmtTime(c.createdAt)}</span>
    <span class="sync-ic ${c.synced ? '' : 'pending'}" title="${c.synced ? 'Synced' : 'Waiting to sync'}${c.device ? ' · taken on ' + esc(c.device) : ''}">${c.synced ? ICON.cloudOk : ICON.clock}</span>
    <button class="icon-btn danger" data-act="del-contact" data-id="${c.id}" aria-label="Delete">${ICON.trash}</button>
  </div>`;

  render(`<section class="page" style="--accent:${esc(list.accent)}">
    <a class="back" href="#/">&larr; All lists</a>
    <div class="list-hero">
      <div class="logo-box lg">${list.logo ? `<img src="${list.logo}" alt="">` : esc(initials(list.name))}</div>
      <div class="grow"><h1>${esc(list.name)}</h1><p class="sub">Created ${fmtDate(list.createdAt)}</p></div>
      <div class="hero-actions">
        <button class="btn" data-act="edit-list" data-id="${list.id}">${ICON.pencil} Edit</button>
        <button class="btn" data-act="export" data-id="${list.id}" ${contacts.length ? '' : 'disabled'}>${ICON.download} Export CSV</button>
        <a class="btn primary" href="#/capture/${list.id}">${ICON.play} Start collecting</a>
      </div>
    </div>
    <div class="stats">
      <div class="card stat"><div class="n">${contacts.length}</div><div class="l">Sign-ups</div></div>
      <div class="card stat"><div class="n">${optIn}</div><div class="l">Agreed to mailing list</div></div>
      <div class="card stat"><div class="n">${biz}</div><div class="l">Business interest</div></div>
      <div class="card stat"><div class="n">${pending}</div><div class="l">Waiting to sync</div></div>
    </div>
    ${contacts.length ? `<div class="toolbar"><input class="search" id="search" type="search" placeholder="Search names, emails or companies"></div>` : ''}
    <div class="card rows" id="rows">${contacts.length ? contacts.map(row).join('') : '<div class="no-rows">No sign-ups yet. Tap Start collecting to begin.</div>'}</div>
  </section>`);

  const search = $('#search');
  if (search) search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    $$('#rows .row').forEach((r) => { r.hidden = q && !r.dataset.q.includes(q); });
  });
}

/* ---------- Capture (kiosk) ---------- */
const COMMON_DOMAINS = ['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.co.uk', 'outlook.com', 'live.com', 'live.co.uk',
  'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'me.com', 'aol.com', 'btinternet.com', 'sky.com', 'virginmedia.com',
  'protonmail.com', 'msn.com', 'mail.com', 'ymail.com', 'talktalk.net'];
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function suggestEmail(email) {
  const at = email.lastIndexOf('@');
  if (at < 1) return null;
  const dom = email.slice(at + 1);
  if (dom.length < 4 || COMMON_DOMAINS.includes(dom)) return null;
  let best = null, bd = 99;
  for (const d of COMMON_DOMAINS) { const k = lev(dom, d); if (k < bd) { bd = k; best = d; } }
  const limit = dom.length < 9 ? 1 : 2;
  return best && bd <= limit ? email.slice(0, at + 1) + best : null;
}

let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); } catch { /* not supported */ }
}

async function showCapture(id) {
  const list = await DB.get('lists', id);
  if (!list || list.deleted) return go('/');
  document.body.classList.add('kiosk');
  document.documentElement.style.setProperty('--accent', list.accent);
  const contacts = await DB.byList(id);
  const emails = new Set(contacts.map((c) => c.email));
  const onPulled = async () => { (await DB.byList(id)).forEach((c) => emails.add(c.email)); };
  window.addEventListener('oat:pulled', onPulled);

  render(`<section class="capture" style="--accent:${esc(list.accent)}">
    <div class="capture-bg"></div>
    <div class="capture-top">
      <button class="hold-exit" id="holdExit" type="button" aria-label="Press and hold to exit">
        <svg viewBox="0 0 28 28"><circle class="ring-bg" cx="14" cy="14" r="11" fill="none" stroke-width="3"/><circle class="ring" cx="14" cy="14" r="11" fill="none" stroke-width="3" stroke-linecap="round"/></svg>
        <span>Hold to exit</span>
      </button>
    </div>
    <form class="capture-card" id="capForm" novalidate autocomplete="off">
      <div class="capture-brand">${list.logo ? `<img src="${list.logo}" alt="${esc(list.name)}">` : `<div class="mono">${esc(initials(list.name))}</div>`}</div>
      <h1 class="headline">${esc(list.headline || 'Join our mailing list')}</h1>
      <p class="tagline">${esc(list.name)}</p>
      <div class="row2">
        <div class="field"><input id="fFirst" name="gx-first" placeholder=" " autocapitalize="words" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="next"><label for="fFirst">First name</label><span class="err"></span></div>
        <div class="field"><input id="fLast" name="gx-last" placeholder=" " autocapitalize="words" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="next"><label for="fLast">Surname</label><span class="err"></span></div>
      </div>
      <div class="field"><input id="fEmail" name="gx-email" type="email" inputmode="email" placeholder=" " autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><label for="fEmail">Email address</label><span class="valid-ic">${ICON.check}</span><span class="err"></span></div>
      <div class="suggest" id="suggest" hidden></div>
      ${showsBusiness(list) ? `<label class="consent biz"><input type="checkbox" id="fBiz"><span class="box"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="ctext">${esc(businessFor(list))}</span></label>
      <div class="reveal" id="bizReveal"><div><div class="field"><input id="fCompany" name="gx-company" placeholder=" " autocapitalize="words" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" tabindex="-1"><label for="fCompany">Company or organisation (optional)</label></div></div></div>` : ''}
      <label class="consent"><input type="checkbox" id="fConsent"><span class="box"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="ctext">${esc(consentFor(list))}</span></label>
      <p class="consent-err" id="consentErr">Please tick the box above to join the mailing list</p>
      <button class="submit locked" type="submit"><span>Sign me up</span>${ICON.arrow}</button>
      <p class="privacy-note">Your details are stored securely and only used as described above.</p>
    </form>
    <div class="success" id="success" aria-hidden="true">
      <div class="inner">
        <svg class="tick" viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7.5 7.5L38 19"/></svg>
        <h2 id="successTitle">Thank you!</h2>
        <p id="successSub">You're on the list.</p>
      </div>
    </div>
  </section>`);

  const form = $('#capForm');
  const f = { first: $('#fFirst'), last: $('#fLast'), email: $('#fEmail'), consent: $('#fConsent'), biz: $('#fBiz'), company: $('#fCompany') };
  // Sign-up needs explicit consent (GDPR): the button stays dimmed until the box is ticked
  const consentBox = f.consent.closest('.consent');
  const submitBtn = $('.submit', form);
  const syncConsent = () => {
    submitBtn.classList.toggle('locked', !f.consent.checked);
    if (f.consent.checked) consentBox.classList.remove('invalid');
  };
  f.consent.addEventListener('change', syncConsent);
  if (f.biz) f.biz.addEventListener('change', () => {
    $('#bizReveal').classList.toggle('open', f.biz.checked);
    f.company.tabIndex = f.biz.checked ? 0 : -1;
    if (f.biz.checked) setTimeout(() => f.company.focus(), 250);
  });
  const suggestEl = $('#suggest');
  const order = [f.first, f.last, f.email];

  // Move between fields with Enter / Next
  order.forEach((inp, i) => inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && i < order.length - 1) { e.preventDefault(); order[i + 1].focus(); }
  }));

  const setErr = (inp, msg) => {
    const fld = inp.closest('.field');
    fld.classList.toggle('invalid', !!msg);
    $('.err', fld).textContent = msg || '';
  };
  order.forEach((inp) => inp.addEventListener('input', () => { setErr(inp, ''); bumpIdle(); }));

  // Live email feedback
  const checkEmail = () => {
    const v = f.email.value.trim().toLowerCase();
    f.email.closest('.field').classList.toggle('valid', EMAIL_RE.test(v));
    const s = EMAIL_RE.test(v) ? suggestEmail(v) : null;
    if (s) {
      suggestEl.hidden = false;
      suggestEl.innerHTML = `Did you mean <button type="button" id="useSug">${esc(s)}</button>`;
      $('#useSug').onclick = () => { f.email.value = s; suggestEl.hidden = true; checkEmail(); f.email.focus(); };
    } else suggestEl.hidden = true;
  };
  f.email.addEventListener('input', checkEmail);

  // Clear a half-finished form after 90s of inactivity
  let idleT;
  const bumpIdle = () => {
    clearTimeout(idleT);
    idleT = setTimeout(() => { if (order.some((i) => i.value)) resetForm(false); }, 90000);
  };

  const resetForm = (focus = true) => {
    form.reset();
    order.forEach((i) => setErr(i, ''));
    f.email.closest('.field').classList.remove('valid');
    suggestEl.hidden = true;
    if (f.biz) { $('#bizReveal').classList.remove('open'); f.company.tabIndex = -1; }
    syncConsent();
    if (focus) f.first.focus();
  };

  const successEl = $('#success');
  let successT;
  const hideSuccess = () => {
    clearTimeout(successT);
    successEl.classList.remove('show');
    resetForm();
  };
  successEl.addEventListener('click', hideSuccess);

  const showSuccess = (first, already) => {
    $('#successTitle').textContent = already ? `Welcome back, ${first}!` : `Thanks, ${first}!`;
    $('#successSub').textContent = already ? "You're already on our list." : "You're on the list.";
    successEl.classList.remove('show');
    void successEl.offsetWidth;
    successEl.classList.add('show');
    confetti();
    document.activeElement && document.activeElement.blur();
    successT = setTimeout(hideSuccess, 2300);
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const first = f.first.value.trim().replace(/\s+/g, ' ');
    const last = f.last.value.trim().replace(/\s+/g, ' ');
    const email = f.email.value.trim().toLowerCase();
    let bad = null;
    if (!first) { setErr(f.first, 'Please add your first name'); bad = bad || f.first; }
    if (!last) { setErr(f.last, 'Please add your surname'); bad = bad || f.last; }
    if (!EMAIL_RE.test(email)) { setErr(f.email, email ? "That email address doesn't look right" : 'Please add your email address'); bad = bad || f.email; }
    consentBox.classList.toggle('invalid', !f.consent.checked);
    if (!f.consent.checked && !bad) bad = f.consent;
    if (bad) {
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      if (bad === f.consent) consentBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); else bad.focus();
      if (navigator.vibrate) navigator.vibrate(60);
      return;
    }
    if (emails.has(email)) { showSuccess(first, true); return; }

    const rec = {
      id: uid(), listId: id, first, last, email,
      consent: f.consent.checked, consentText: consentFor(list),
      business: !!(f.biz && f.biz.checked), company: f.biz && f.biz.checked ? f.company.value.trim().replace(/\s+/g, ' ') : '',
      device: Settings.get().device || '', createdAt: Date.now(), synced: false,
    };
    try {
      await DB.put('contacts', rec);
    } catch (err) {
      toast('Could not save. Storage may be full.', 'bad', 5000);
      return;
    }
    emails.add(email);
    showSuccess(first, false);
    refreshStatus();
    if (navigator.onLine) setTimeout(() => sync(), 2600);
  });

  // Press-and-hold to exit, so attendees cannot leave the form by accident
  const hold = $('#holdExit');
  let holdT;
  const startHold = (e) => { e.preventDefault(); hold.classList.add('holding'); holdT = setTimeout(() => go('/list/' + id), 900); };
  const endHold = () => { hold.classList.remove('holding'); clearTimeout(holdT); };
  hold.addEventListener('pointerdown', startHold);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => hold.addEventListener(ev, endHold));
  hold.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go('/list/' + id); });

  const onVis = () => { if (document.visibilityState === 'visible') keepAwake(); };
  document.addEventListener('visibilitychange', onVis);
  keepAwake();
  setTimeout(() => f.first.focus(), 450);

  leaveView = () => {
    clearTimeout(idleT); clearTimeout(successT);
    window.removeEventListener('oat:pulled', onPulled);
    document.removeEventListener('visibilitychange', onVis);
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  };
}

function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colours = ['#ffffff', '#fde68a', '#a7f3d0', '#bfdbfe', '#fbcfe8'];
  for (let i = 0; i < 34; i++) {
    const p = document.createElement('i');
    const a = Math.random() * Math.PI * 2;
    const d = 140 + Math.random() * 260;
    p.style.setProperty('--x', Math.cos(a) * d + 'px');
    p.style.setProperty('--y', Math.sin(a) * d - 60 + 'px');
    p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    p.style.background = colours[i % colours.length];
    p.style.animationDelay = (0.25 + Math.random() * 0.15) + 's';
    if (i % 3 === 0) p.style.borderRadius = '50%';
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1900);
}

/* ---------- List editor ---------- */
function readLogo(file) {
  return new Promise((resolve, reject) => {
    if (file.type === 'image/svg+xml') {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(file);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}

// Pick the most prominent saturated colour in the logo, to suggest as the list colour
function logoColour(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 40;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 40, 40);
      let data;
      try { data = ctx.getImageData(0, 0, 40, 40).data; } catch { return resolve(null); }
      const buckets = {};
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
        if (a < 200) continue;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const sat = max ? (max - min) / max : 0;
        if (sat < 0.35 || max < 50 || max > 250 && min > 200) continue;
        const key = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
        const bk = buckets[key] || (buckets[key] = { n: 0, r: 0, g: 0, b: 0 });
        bk.n++; bk.r += r; bk.g += g; bk.b += b;
      }
      const top = Object.values(buckets).sort((a, b) => b.n - a.n)[0];
      if (!top || top.n < 8) return resolve(null);
      const hex = (v) => Math.round(v / top.n).toString(16).padStart(2, '0');
      resolve('#' + hex(top.r) + hex(top.g) + hex(top.b));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function editList(id) {
  const existing = id ? await DB.get('lists', id) : null;
  const l = existing ? { ...existing } : { id: uid(), name: '', logo: null, accent: DEFAULT_ACCENT, headline: '', consentText: '', createdAt: Date.now() };

  const m = openModal(`
    <h2>${existing ? 'Edit list' : 'New list'}</h2>
    <form id="listForm" novalidate>
      <input type="file" id="logoFile" accept="image/*" hidden>
      <div class="logo-drop" id="logoDrop" tabindex="0">
        <div class="logo-box" id="logoPrev"></div>
        <div class="txt"><b id="logoTitle"></b><span>PNG, JPG or SVG. Tap to choose.</span></div>
      </div>
      <div class="field"><input id="lName" placeholder=" " value="${esc(l.name)}" autocomplete="off"><label for="lName">Company or list name</label><span class="err"></span></div>
      <div class="field"><input id="lHead" placeholder=" " value="${esc(l.headline)}" autocomplete="off"><label for="lHead">Headline (default: Join our mailing list)</label></div>
      <div class="field"><textarea id="lConsent" placeholder=" ">${esc(l.consentText)}</textarea><label for="lConsent">Mailing list tick box wording (optional)</label></div>
      <label class="consent biz"><input type="checkbox" id="lShowBiz" ${showsBusiness(l) ? 'checked' : ''}><span class="box"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="ctext">Show a business interest tick box</span></label>
      <div class="field" id="lBizWrap" ${showsBusiness(l) ? '' : 'hidden'}><input id="lBiz" placeholder=" " value="${esc(l.businessText || '')}" autocomplete="off"><label for="lBiz">Business tick box wording (default: ${esc(DEFAULT_BUSINESS)})</label></div>
      <div class="section-label">Colour</div>
      <div class="swatches" id="swatches"></div>
      <div class="foot">
        ${existing ? '<button type="button" class="btn danger" id="delList">Delete list</button><span class="spacer"></span>' : ''}
        <button type="button" class="btn ghost" id="cancel">Cancel</button>
        <button type="submit" class="btn primary">${existing ? 'Save changes' : 'Create list'}</button>
      </div>
    </form>`);

  const modal = $('.modal', m);
  let logoAccent = null;
  const paint = () => {
    modal.style.setProperty('--accent', l.accent);
    $('#logoPrev', m).innerHTML = l.logo ? `<img src="${l.logo}" alt="">` : esc(initials($('#lName', m).value || '+'));
    $('#logoTitle', m).innerHTML = l.logo ? 'Change logo &middot; <a href="#" id="rmLogo" style="color:var(--bad)">Remove</a>' : 'Add a logo';
    const rm = $('#rmLogo', m);
    if (rm) rm.onclick = (e) => { e.preventDefault(); e.stopPropagation(); l.logo = null; logoAccent = null; paint(); };
    const sw = [...new Set([...(logoAccent ? [logoAccent] : []), ...SWATCHES])];
    $('#swatches', m).innerHTML = sw.map((c) => `<button type="button" class="swatch ${c === l.accent ? 'on' : ''}" style="--c:${c}" data-c="${c}" aria-label="${c}"></button>`).join('') +
      `<label class="swatch swatch-custom ${sw.includes(l.accent) ? '' : 'on'}" style="--c:${esc(l.accent)}" title="Custom colour"><input type="color" id="customC" value="${esc(l.accent)}"></label>` +
      (logoAccent ? '<span class="swatch-tag">First colour taken from your logo</span>' : '');
    $('#customC', m).oninput = (e) => { l.accent = e.target.value; modal.style.setProperty('--accent', l.accent); };
    $('#customC', m).onchange = () => paint();
  };
  paint();

  $('#swatches', m).addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) { l.accent = b.dataset.c; paint(); } });
  $('#lName', m).addEventListener('input', () => { if (!l.logo) paint(); setErr(''); });
  const setErr = (msg) => { const fld = $('#lName', m).closest('.field'); fld.classList.toggle('invalid', !!msg); $('.err', fld).textContent = msg; };

  const fileIn = $('#logoFile', m);
  const drop = $('#logoDrop', m);
  const takeFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) return toast('Please choose an image file', 'bad');
    try {
      l.logo = await readLogo(file);
      logoAccent = await logoColour(l.logo);
      if (logoAccent) l.accent = logoAccent;
      paint();
    } catch (err) { toast(err.message, 'bad'); }
  };
  drop.addEventListener('click', () => fileIn.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter') fileIn.click(); });
  fileIn.addEventListener('change', () => takeFile(fileIn.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('drag'); takeFile(e.dataTransfer.files[0]); });

  $('#cancel', m).onclick = () => m.close();
  $('#lShowBiz', m).onchange = (e) => { $('#lBizWrap', m).hidden = !e.target.checked; };

  const del = $('#delList', m);
  if (del) del.onclick = async () => {
    const cs = await DB.byList(l.id);
    const unsynced = cs.filter((c) => !c.synced).length;
    m.close();
    const ok = await confirmBox(`Delete "${l.name}"?`,
      `This removes the list and its ${cs.length} sign-up${cs.length === 1 ? '' : 's'} from this device.` +
      (unsynced ? ` <b style="color:var(--bad)">${unsynced} have not been synced yet and will be lost.</b> Export a CSV first if you need them.` : ''),
    { ok: 'Delete list', danger: true });
    if (!ok) return;
    await DB.delMany('contacts', cs.map((c) => c.id));
    await DB.put('lists', { id: l.id, name: l.name, deleted: true, createdAt: l.createdAt, updatedAt: Date.now() });
    sync();
    toast('List deleted');
    refreshStatus();
    if (location.hash === '#/' || location.hash === '') route(); else go('/');
  };

  $('#listForm', m).addEventListener('submit', async (e) => {
    e.preventDefault();
    l.name = $('#lName', m).value.trim();
    l.headline = $('#lHead', m).value.trim();
    l.consentText = $('#lConsent', m).value.trim();
    l.showBusiness = $('#lShowBiz', m).checked;
    l.businessText = $('#lBiz', m).value.trim();
    if (!l.name) { setErr('Give the list a name'); $('#lName', m).focus(); return; }
    l.updatedAt = Date.now();
    await DB.put('lists', l);
    sync();
    m.close();
    toast(existing ? 'List updated' : 'List created', 'ok');
    route();
  });
  if (!existing) setTimeout(() => $('#lName', m).focus(), 350);
}

/* ---------- CSV export ---------- */
async function exportCsv(listId) {
  const list = await DB.get('lists', listId);
  const cs = (await DB.byList(listId)).sort((a, b) => a.createdAt - b.createdAt);
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const head = ['First name', 'Surname', 'Email', 'Agreed to mailing list', 'Business interest', 'Company', 'Consent wording', 'Captured at', 'Device', 'Synced'];
  const lines = [head, ...cs.map((c) => [c.first, c.last, c.email, c.consent ? 'Yes' : 'No', c.business ? 'Yes' : 'No', c.company, c.consentText,
    new Date(c.createdAt).toISOString(), c.device, c.synced ? 'Yes' : 'No'])].map((r) => r.map(cell).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const name = `${list.name.replace(/[^\w\- ]+/g, '').trim() || 'list'} sign-ups ${new Date().toISOString().slice(0, 10)}.csv`;
  const file = new File([blob], name, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(`Exported ${cs.length} sign-ups`, 'ok');
}

/* ---------- Sync ---------- */
let syncing = false;
let lastError = '';

async function post(url, payload) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    // text/plain keeps this a "simple" request, so Google Apps Script accepts it without a CORS preflight
    const res = await fetch(url, { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) throw new Error('Server replied ' + res.status);
    let json;
    try { json = await res.json(); } catch { throw new Error('Unexpected reply. Check the web app is deployed with access set to "Anyone".'); }
    if (!json.ok) throw new Error(json.error || 'Sync was refused');
    return json;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Timed out. Signal may be weak.');
    if (e instanceof TypeError) throw new Error('Could not reach the sync address.');
    throw e;
  } finally { clearTimeout(t); }
}

const OUTDATED = 'Your Google script is out of date. Paste in the latest version and redeploy it (see Settings).';

// Send lists changed on this device and fetch lists changed elsewhere. Newest edit wins.
async function syncLists(s) {
  const lists = await DB.all('lists');
  const started = Date.now();
  const changed = lists.filter((l) => (l.updatedAt || l.createdAt || 0) > (s.listPushAt || 0));
  let res;
  try {
    res = await post(s.syncUrl, { action: 'lists', key: s.syncKey || '', since: s.listSince || 0, lists: changed });
  } catch (e) {
    throw e.message === 'Unknown request' ? new Error(OUTDATED) : e;
  }
  const local = Object.fromEntries(lists.map((l) => [l.id, l]));
  const incoming = (res.lists || []).filter((r) => {
    const mine = local[r.id];
    return !mine || (r.updatedAt || 0) > (mine.updatedAt || mine.createdAt || 0);
  });
  if (incoming.length) await DB.putMany('lists', incoming);
  Settings.set({ listPushAt: started, listSince: res.now });
  return incoming.length;
}

// Remove synced sign-ups belonging to lists deleted on any device
async function purgeDeleted() {
  const [lists, all] = await Promise.all([DB.all('lists'), DB.all('contacts')]);
  const gone = new Set(lists.filter((l) => l.deleted).map((l) => l.id));
  const ids = all.filter((c) => c.synced && gone.has(c.listId)).map((c) => c.id);
  if (ids.length) await DB.delMany('contacts', ids);
}

// Match list names the way the script names sheet tabs (Sheets bans [ ] * ? / \ : in tab names)
const tabName = (n) => String(n || '').replace(/[\[\]*?\/\\:]/g, ' ').trim().slice(0, 90).replace(/\s+/g, ' ').toLowerCase();
const PULL_VERSION = 2; // bump to make every device re-read the whole sheet once

// Download sign-ups taken on other devices
async function pullContacts(s) {
  let res;
  const since = s.pullVersion === PULL_VERSION ? s.pullSince || 0 : 0;
  try {
    res = await post(s.syncUrl, { action: 'pull', key: s.syncKey || '', since });
  } catch (e) {
    throw e.message === 'Unknown request' ? new Error(OUTDATED) : e;
  }
  const [lists, all] = await Promise.all([liveLists(), DB.all('contacts')]);
  const have = new Set(all.map((c) => c.id));
  const ids = new Set(lists.map((l) => l.id));
  const byName = Object.fromEntries(lists.map((l) => [tabName(l.name), l.id]));
  const now = Date.now();
  const add = [];
  (res.contacts || []).forEach((r) => {
    if (!r.id || have.has(r.id)) return;
    const listId = ids.has(r.listId) ? r.listId : byName[tabName(r.list)];
    if (!listId) return;
    have.add(r.id);
    add.push({
      id: r.id, listId, first: String(r.first || ''), last: String(r.last || ''), email: String(r.email || '').toLowerCase(),
      consent: r.consent === 'Yes', business: r.business === 'Yes', company: String(r.company || ''),
      consentText: String(r.consentText || ''), device: String(r.device || ''),
      createdAt: Number(r.capturedAt) || now, synced: true, syncedAt: now, remote: true,
    });
  });
  if (add.length) await DB.putMany('contacts', add);
  Settings.set({ pullSince: res.now, pullVersion: PULL_VERSION });
  return add.length;
}

async function sync({ manual = false } = {}) {
  const s = Settings.get();
  if (!s.syncUrl) { if (manual) { toast('Add a sync address in Settings first'); openSettings(); } return; }
  if (!navigator.onLine) { if (manual) toast("You're offline. Sign-ups are safe on this device."); return; }
  if (syncing) return;
  syncing = true;
  refreshStatus();
  let sent = 0, listChanges = 0, pulled = 0;
  const say = (...a) => { if (manual || !document.body.classList.contains('kiosk')) toast(...a); };
  try {
    listChanges = await syncLists(s);
    const [all, lists] = await Promise.all([DB.all('contacts'), DB.all('lists')]);
    const names = Object.fromEntries(lists.map((l) => [l.id, l.name]));
    const pending = all.filter((c) => !c.synced).sort((a, b) => a.createdAt - b.createdAt);
    for (let i = 0; i < pending.length; i += 50) {
      const chunk = pending.slice(i, i + 50);
      await post(s.syncUrl, {
        action: 'add', key: s.syncKey || '',
        contacts: chunk.map((c) => ({
          id: c.id, listId: c.listId, list: names[c.listId] || 'Unknown list', first: c.first, last: c.last, email: c.email,
          consent: c.consent ? 'Yes' : 'No', business: c.business ? 'Yes' : 'No', company: c.company || '', consentText: c.consentText, capturedAt: new Date(c.createdAt).toISOString(), device: c.device,
        })),
      });
      const now = Date.now();
      chunk.forEach((c) => { c.synced = true; c.syncedAt = now; });
      await DB.putMany('contacts', chunk);
      sent += chunk.length;
    }
    pulled = await pullContacts(s);
    await purgeDeleted();
    lastError = '';
    Settings.set({ lastSync: Date.now() });
    if (listChanges) say(`${listChanges} list${listChanges === 1 ? '' : 's'} updated from other devices`, 'ok');
    if (sent) say(`Sent ${sent} sign-up${sent === 1 ? '' : 's'} to the sheet`, 'ok');
    if (pulled) say(`${pulled} sign-up${pulled === 1 ? '' : 's'} received from other devices`, 'ok');
    if (!sent && !pulled && !listChanges && manual) toast('Everything is up to date', 'ok');
  } catch (e) {
    lastError = e.message;
    if (sent) say(`Sent ${sent}, then stopped: ${e.message}`, 'bad', 4500);
    else if (manual) toast(e.message, 'bad', 4500);
  } finally {
    syncing = false;
    await refreshStatus();
    if (pulled) window.dispatchEvent(new Event('oat:pulled'));
    if (sent || listChanges || pulled) {
      if (/^#\/(list\/|$)|^$/.test(location.hash) && !$('.modal-wrap')) route();
    }
  }
}

async function refreshStatus() {
  const pill = $('#statusPill');
  const all = await DB.all('contacts');
  const pending = all.filter((c) => !c.synced).length;
  const hasUrl = !!Settings.get().syncUrl;
  let state, label;
  if (syncing) { state = 'syncing'; label = 'Syncing'; }
  else if (!navigator.onLine) { state = 'offline'; label = pending ? `Offline · ${pending} saved` : 'Offline'; }
  else if (pending && lastError) { state = 'error'; label = `${pending} to sync · retry`; }
  else if (pending) { state = 'pending'; label = hasUrl ? `${pending} to sync` : `${pending} on device`; }
  else { state = 'online'; label = hasUrl ? 'All synced' : 'Online'; }
  pill.dataset.state = state;
  $('.label', pill).textContent = label;
}

/* ---------- Settings ---------- */
async function openSettings() {
  const s = Settings.get();
  const all = await DB.all('contacts');
  const offlineReady = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  let persisted = false;
  try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false; } catch { /* ignore */ }

  const m = openModal(`
    <h2>Settings</h2>
    <div class="setting-group">
      <div class="field"><input id="sDevice" placeholder=" " value="${esc(s.device || '')}"><label for="sDevice">Device name (e.g. Stand iPad 1)</label></div>
      <p class="hint">Saved with each sign-up, so you can tell devices apart if several are in use.</p>
    </div>
    <div class="setting-group">
      <div class="field"><input id="sUrl" placeholder=" " value="${esc(s.syncUrl || '')}" inputmode="url" autocapitalize="off" spellcheck="false"><label for="sUrl">Sync address (Google Apps Script web app URL)</label></div>
      <div class="field"><input id="sKey" placeholder=" " value="${esc(s.syncKey || '')}" autocapitalize="off" spellcheck="false"><label for="sKey">Sync key (optional, must match the script)</label></div>
      <div class="setting-row">
        <button class="btn small" id="sTest">Test connection</button>
        <button class="btn small primary" id="sSync">Sync now</button>
      </div>
      ${lastError ? `<p class="hint" style="color:var(--bad)">Last sync error: ${esc(lastError)}</p>` : ''}
    </div>
    <details class="guide">
      <summary>How to set up Google Sheets sync</summary>
      <ol>
        <li>Create a new Google Sheet, then choose <b>Extensions &rarr; Apps Script</b>.</li>
        <li>Delete the sample code and paste in the OAT script. <button class="btn small" id="copyScript" type="button">Copy script</button></li>
        <li>Optional: set <code>SYNC_KEY</code> at the top of the script and enter the same value above.</li>
        <li>Click <b>Deploy &rarr; New deployment</b>, choose type <b>Web app</b>, set <b>Execute as: Me</b> and <b>Who has access: Anyone</b>.</li>
        <li>Authorise it, copy the web app URL (ends in <code>/exec</code>) and paste it above.</li>
        <li>Use the same address and key on every device. Lists and sign-ups then appear on all of them.</li>
      </ol>
      <p class="hint">Each list gets its own tab in the sheet. Sign-ups are never duplicated, even if a sync is retried.
      If you change the script later, use <b>Deploy &rarr; Manage deployments &rarr; Edit &rarr; Version: New version</b> so the same address keeps working.</p>
    </details>
    <div class="setting-group">
      <div class="kv"><span>Sign-ups on this device</span><b>${all.length}</b></div>
      <div class="kv"><span>Waiting to sync</span><b>${all.filter((c) => !c.synced).length}</b></div>
      <div class="kv"><span>Last synced</span><b>${s.lastSync ? fmtTime(s.lastSync) : 'Never'}</b></div>
      <div class="kv"><span>Works offline</span><b style="color:${offlineReady ? 'var(--ok)' : 'var(--warn)'}">${offlineReady ? 'Yes' : 'Reload once to finish'}</b></div>
      <div class="kv"><span>Protected storage</span><b>${persisted ? 'Yes' : 'Not granted'}</b></div>
      <p class="hint">For best results, add OAT to your home screen before the event and open it once while you have signal.</p>
    </div>
    <div class="foot"><button class="btn primary" id="sDone">Done</button></div>`);

  const save = () => {
    const url = $('#sUrl', m).value.trim();
    const reset = url !== (Settings.get().syncUrl || '') ? { listPushAt: 0, listSince: 0, pullSince: 0 } : {};
    return Settings.set({ device: $('#sDevice', m).value.trim(), syncUrl: url, syncKey: $('#sKey', m).value.trim(), ...reset });
  };
  ['sDevice', 'sUrl', 'sKey'].forEach((i) => $('#' + i, m).addEventListener('change', () => { save(); refreshStatus(); }));
  $('#sDone', m).onclick = () => { save(); refreshStatus(); m.close(); };
  $('#sSync', m).onclick = () => { save(); m.close(); sync({ manual: true }); };
  $('#sTest', m).onclick = async (e) => {
    const s2 = save();
    if (!s2.syncUrl) return toast('Paste the sync address first');
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Testing...';
    try {
      const r = await post(s2.syncUrl, { action: 'ping', key: s2.syncKey || '' });
      if (!r.version || r.version < 3) toast(OUTDATED, 'bad', 7000);
      else { toast('Connected to your sheet', 'ok'); lastError = ''; sync(); }
    }
    catch (err) { toast(err.message, 'bad', 5000); }
    finally { b.disabled = false; b.textContent = 'Test connection'; }
  };
  $('#copyScript', m).onclick = async () => {
    try {
      const code = await (await fetch('google-apps-script/Code.gs')).text();
      await navigator.clipboard.writeText(code);
      toast('Script copied', 'ok');
    } catch { toast('Could not copy. Open google-apps-script/Code.gs instead.', 'bad'); }
  };
}

/* ---------- Global actions ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  if (act === 'new-list') editList(null);
  else if (act === 'edit-list') { e.preventDefault(); editList(id); }
  else if (act === 'settings') openSettings();
  else if (act === 'export') exportCsv(id);
  else if (act === 'status') {
    if (!Settings.get().syncUrl) openSettings(); else sync({ manual: true });
  } else if (act === 'del-contact') {
    const c = await DB.get('contacts', id);
    if (!c) return;
    const ok = await confirmBox('Delete sign-up?', `Remove <b>${esc(c.first)} ${esc(c.last)}</b> (${esc(c.email)}) from this device?` +
      (c.synced ? ' It has already been synced, so also remove it from your sheet if needed.' : ''), { ok: 'Delete', danger: true });
    if (!ok) return;
    await DB.del('contacts', id);
    const row = $(`.row[data-id="${id}"]`);
    if (row) { row.classList.add('removing'); await sleep(280); }
    refreshStatus();
    route();
  }
});

/* ---------- Start-up ---------- */
window.addEventListener('online', () => { refreshStatus(); setTimeout(() => sync(), 1500); });
window.addEventListener('offline', refreshStatus);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
setInterval(() => { if (navigator.onLine) sync(); }, 30000);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const first = !navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      if (first) navigator.serviceWorker.ready.then(() => toast('Ready to work offline', 'ok'));
      reg.update().catch(() => {});
    }).catch(() => {});
  });
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

route();
refreshStatus();
setTimeout(() => sync(), 1200);
