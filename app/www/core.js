/* Nook core: helpers, icons, state, sign-in and realtime. Plain JS + Supabase. */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const CFG = window.NOOK;
const sb = supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true } });
const touch = matchMedia('(pointer:coarse)').matches;
const S = {
  me: null, chats: [], peer: null, msgs: [], byId: new Map(), reacts: new Map(), stars: new Set(), games: new Map(),
  online: new Set(), profiles: {}, ttl: 0, replyTo: null, editing: null, lastDay: '', more: false, typingAt: 0, stories: [],
};

/* ---------- tiny DOM builder (text is always inserted as text, never as HTML) ---------- */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v; // only used with the static icon markup below
    else if (k.startsWith('on')) e[k] = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}

/* ---------- icons ---------- */
const P = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  hang: '<g transform="rotate(135 12 12)"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></g>',
  video: '<path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  videoOff: '<path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.7 0H14a2 2 0 0 1 2 2v3.3l1 1L23 7v10"/><path d="M1 1l22 22"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10a7 7 0 0 1-14 0M12 17v5"/>',
  micOff: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10a7 7 0 0 1-14 0M12 17v5M2 2l20 20"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  flip: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  dots: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
  reply: '<path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  game: '<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/>',
  pen: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18z"/><path d="M2 2l7.6 7.6"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
};
const ic = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
const icon = (n) => h('span', { class: 'i', html: ic(n) });
const setIcon = (sel, n) => ($(sel).innerHTML = ic(n));

/* ---------- helpers ---------- */
const COLORS = ['#F2D9A0', '#9FD8CB', '#F4A99B', '#B5C7F2', '#D9B8F0', '#C9E49A'];
const colorOf = (id) => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const safeUrl = (u) => (u && String(u).startsWith(CFG.url + '/storage/') ? u : null); // only load files from your own Supabase storage
const safeAvatar = (u) => (u ? safeUrl(u.avatar) : null);
function avatar(u, px) {
  const d = h('div', { class: 'av' + (S.online.has(u.id) ? ' on' : '') });
  if (px) d.style.cssText = `width:${px}px;height:${px}px;font-size:${Math.round(px * 0.4)}px`;
  const src = safeAvatar(u);
  if (src) { const i = new Image(); i.src = src; i.alt = ''; i.referrerPolicy = 'no-referrer'; d.append(i); }
  else { d.style.background = colorOf(u.id); d.textContent = (u.display || u.username || '?').trim().slice(0, 1).toUpperCase(); }
  return d;
}
let toastT;
function toast(t, kind) {
  const e = $('#toast'); e.textContent = t; e.className = 'show ' + (kind || '');
  clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), kind ? 3500 : 2800);
}
const fail = (e) => toast(e && e.message ? e.message : 'Something went wrong', 'err');
const hm = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dayLabel = (t) => {
  const d = new Date(t), n = new Date(), k = (x) => x.toDateString();
  if (k(d) === k(n)) return 'Today'; if (k(d) === k(new Date(n - 864e5))) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' });
};
const ago = (t) => { const m = Math.floor((Date.now() - new Date(t)) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ago'; };
const size = (b) => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
const alive = (m) => !m.expires_at || new Date(m.expires_at) > new Date();
const PREV = { image: 'Photo', video: 'Video', audio: 'Voice message', snap: 'Snap', game: 'Game' };
const preview = (m) => (m.deleted_at || m.deleted ? 'This message was deleted' : m.type === 'text' ? m.body : m.type === 'file' ? m.name || 'File' : PREV[m.type] || '');
async function profileOf(id) {
  if (!S.profiles[id]) {
    const { data } = await sb.from('profiles').select('id,username,display,about,avatar').eq('id', id).maybeSingle();
    S.profiles[id] = data || { id, display: 'Unknown', username: '' };
  }
  return S.profiles[id];
}
const pairOf = (a, b) => (a < b ? [a, b] : [b, a]); // matches Postgres uuid order

/* ---------- sheets and modals ---------- */
function openSheet(build) {
  const wrap = h('div', { class: 'sheet-wrap' }), card = h('div', { class: 'sheet' });
  const close = () => { wrap.classList.remove('in'); setTimeout(() => wrap.remove(), 180); };
  wrap.append(h('div', { class: 'backdrop', onclick: close }), card);
  build(card, close); document.body.append(wrap); requestAnimationFrame(() => wrap.classList.add('in'));
  return close;
}
function optionsSheet(title, items) {
  return openSheet((card, close) => {
    if (title) card.append(h('h3', {}, title));
    items.filter(Boolean).forEach((it) => card.append(h('button', { class: 'opt' + (it.danger ? ' danger' : ''), onclick: () => { close(); it.fn && setTimeout(it.fn, 60); } },
      it.icon ? icon(it.icon) : null, h('span', {}, it.label, it.sub ? h('small', {}, it.sub) : null), it.check ? h('span', { class: 'ck', html: ic('check') }) : null)));
  });
}
function openModal(title, opts = {}) {
  const body = h('div', { class: 'body' });
  const root = h('div', { class: 'modal' });
  const close = () => { root.remove(); opts.onClose && opts.onClose(); };
  const x = h('button', { class: 'icon', 'aria-label': 'Close', onclick: close, html: ic('back') });
  root.append(h('header', { class: 'bar' }, x, h('h2', {}, title), opts.action || null), body);
  document.body.append(root);
  return { root, body, close };
}
function lightbox(el) {
  const l = $('#lightbox'); l.textContent = ''; l.append(el); l.classList.remove('hidden');
  l.onclick = (e) => { if (e.target.tagName !== 'VIDEO') { l.classList.add('hidden'); l.textContent = ''; } };
}
const busy = (btn, on, label) => { btn.disabled = on; btn.innerHTML = ''; if (on) btn.append(h('span', { class: 'spin' }), ' ' + label); else btn.textContent = label; };

/* ---------- uploads (Supabase storage, files go in your own folder) ---------- */
const MAX_MB = 50;
const kindOf = (mime) => (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file');
async function upload(file, onp, prefix = '') {
  const { data: { session } } = await sb.auth.getSession();
  const ext = ((file.name || '').match(/\.([a-z0-9]{1,8})$/i) || [, (file.type.split('/')[1] || 'bin').split(';')[0]])[1].toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const path = `${S.me.id}/${prefix}${crypto.randomUUID()}.${ext}`;
  const url = await new Promise((res, rej) => {
    const x = new XMLHttpRequest(); x.open('POST', `${CFG.url}/storage/v1/object/chat-files/${path}`);
    x.setRequestHeader('Authorization', 'Bearer ' + session.access_token); x.setRequestHeader('apikey', CFG.key);
    x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => e.lengthComputable && onp && onp(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? res(`${CFG.url}/storage/v1/object/public/chat-files/${path}`) : rej(new Error(x.status === 413 ? `File is over ${MAX_MB} MB` : 'Upload failed')));
    x.onerror = () => rej(new Error('Network error while uploading'));
    x.send(file);
  });
  return { url, path };
}

/* ---------- sign in / create account ---------- */
const emailOf = (u) => `${u.trim().toLowerCase()}@nook-users.app`;
let registering = false;
const authEl = $('#auth');
$('#authSwap').onclick = () => {
  registering = !registering;
  authEl.classList.toggle('registering', registering);
  $('#authBtn').textContent = registering ? 'Create account' : 'Sign in';
  $('#authSwap').textContent = registering ? 'Have an account? Sign in' : 'New here? Create an account';
};
$('#authForm').onsubmit = async (e) => {
  e.preventDefault(); $('#authErr').textContent = '';
  const btn = $('#authBtn'), label = registering ? 'Create account' : 'Sign in';
  busy(btn, true, registering ? 'Creating account…' : 'Signing in…');
  try {
    const username = $('#user').value, password = $('#pass').value;
    if (registering) {
      const r = await fetch(CFG.url + '/functions/v1/register', { method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: 'Bearer ' + CFG.key },
        body: JSON.stringify({ username, password, display: $('#disp').value, invite: $('#inv').value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not create the account');
    }
    const { error } = await sb.auth.signInWithPassword({ email: emailOf(username), password });
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Wrong username or password' : error.message);
    const ok = await boot();
    if (!ok) throw new Error('Your profile could not be loaded. Try again.');
    toast(registering ? 'Account created. Welcome!' : 'Signed in', 'ok');
  } catch (err) {
    const msg = err.message === 'Failed to fetch' ? 'No internet connection' : err.message;
    $('#authErr').textContent = msg; toast(msg, 'err');
  }
  busy(btn, false, label);
};
async function logout() {
  if (!S.me) return;
  S.me = null; S.peer = null; S.chats = []; S.msgs = [];
  await sb.removeAllChannels(); await sb.auth.signOut();
  $('#main').classList.add('hidden'); $('#main').classList.remove('chat'); $('#thread').classList.add('empty'); authEl.classList.remove('hidden');
}

/* ---------- start + realtime ---------- */
let booting = false;
async function boot() {
  if (booting) return false; booting = true;
  try {
    const { data: { session } } = await sb.auth.getSession(); if (!session) return false;
    const { data: me } = await sb.from('profiles').select('id,username,display,about,avatar').eq('id', session.user.id).maybeSingle();
    if (!me) { await sb.auth.signOut(); return false; }
    S.me = me; S.profiles[me.id] = me;
    authEl.classList.add('hidden'); $('#main').classList.remove('hidden');
    renderMeButton(); connect(); loadChats(); loadStories(); loadStars(); getIce();
    return true;
  } finally { booting = false; }
}
function renderMeButton() { const b = $('#btnMe'); b.textContent = ''; b.append(avatar(S.me, 38)); }
function connect() {
  sb.removeAllChannels();
  const pres = sb.channel('online', { config: { presence: { key: S.me.id } } });
  pres.on('presence', { event: 'sync' }, () => { S.online = new Set(Object.keys(pres.presenceState())); renderList(); if (S.peer) setStatus(); })
    .subscribe((st) => { if (st === 'SUBSCRIBED') pres.track({ at: Date.now() }); });
  const on = (ev, table, fn) => ({ ev, table, fn });
  const hooks = [
    on('INSERT', 'messages', (p) => onMsg(p.new)), on('UPDATE', 'messages', (p) => onMsgUpdate(p.new)),
    on('INSERT', 'signals', (p) => onSignal(p.new)),
    on('INSERT', 'reactions', (p) => onReact(p.new)), on('UPDATE', 'reactions', (p) => onReact(p.new)), on('DELETE', 'reactions', (p) => onReact(p.old, true)),
    on('UPDATE', 'games', (p) => onGame(p.new)),
    on('*', 'tasks', () => onTasksChanged()), on('*', 'chat_settings', (p) => onSettings(p.new)),
  ];
  let ch = sb.channel('db');
  hooks.forEach((x) => (ch = ch.on('postgres_changes', { event: x.ev, schema: 'public', table: x.table }, x.fn)));
  ch.subscribe((st) => { if (st === 'SUBSCRIBED') { loadChats(); if (S.peer) openThread(S.peer, true); } });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) { loadChats(); loadStories(); if (S.peer) openThread(S.peer, true); } });
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.me) logout(); });
