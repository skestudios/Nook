/* Nook chat: list, thread, messages, composer */
'use strict';
setIcon('#back', 'back'); setIcon('#callA', 'phone'); setIcon('#callV', 'video'); setIcon('#tMore', 'dots');
setIcon('#attach', 'plus'); setIcon('#replyX', 'close');
setIcon('#bEnd', 'hang'); setIcon('#iNo', 'hang'); setIcon('#iYes', 'phone'); setIcon('#bFlip', 'flip');
$('#btnMe').onclick = () => openProfile(S.me);

/* ---------- chat list ---------- */
async function loadChats() { const { data } = await sb.rpc('chat_list'); if (data) { S.chats = data; renderList(); } }
let searchT;
$('#q').oninput = () => { clearTimeout(searchT); searchT = setTimeout(renderList, 220); };
async function renderList() {
  if (!S.me) return;
  const box = $('#list'), q = $('#q').value.trim().replace(/[,()%*\\]/g, '');
  let people = [];
  if (q) { const { data } = await sb.from('profiles').select('id,username,display,avatar,about').neq('id', S.me.id).or(`username.ilike.%${q}%,display.ilike.%${q}%`).limit(30); people = data || []; }
  box.textContent = '';
  const item = (u, sub, meta) => {
    const b = h('button', { class: 'row-item' + (S.peer && S.peer.id === u.id ? ' on' : ''), onclick: () => { $('#q').value = ''; S.profiles[u.id] = Object.assign(S.profiles[u.id] || {}, u); openThread(u); } },
      avatar(u), h('div', { class: 'mid' }, h('b', {}, u.display), h('small', {}, sub)), meta || null);
    return b;
  };
  if (q) {
    if (people.length) box.append(h('div', { class: 'sec' }, 'People'));
    people.forEach((u) => box.append(item(u, '@' + u.username)));
    if (!people.length) box.append(h('div', { class: 'nothing' }, 'No one matches that. Ask them to create an account in Nook.'));
    return;
  }
  if (!S.chats.length) { box.append(h('div', { class: 'nothing' }, 'No conversations yet.', h('br'), 'Search for a username above to start one.')); return; }
  S.chats.forEach((c) => {
    const meta = h('div', { class: 'meta' }, h('span', {}, dayLabel(c.last_at) === 'Today' ? hm(c.last_at) : dayLabel(c.last_at)));
    if (c.unread > 0) meta.append(h('span', { class: 'badge' }, c.unread));
    const u = { id: c.peer, display: c.display, username: c.username, avatar: c.avatar };
    S.profiles[c.peer] = Object.assign(S.profiles[c.peer] || {}, u);
    box.append(item(u, (c.last_sender === S.me.id ? 'You: ' : '') + preview({ type: c.last_type, body: c.last_body, name: c.last_name, deleted: c.last_deleted }), meta));
  });
}

/* ---------- thread ---------- */
function setStatus(typing) {
  const s = $('#tStat'); if (!S.peer) return;
  s.className = typing || S.online.has(S.peer.id) ? 'live' : '';
  s.textContent = typing ? 'typing…' : S.online.has(S.peer.id) ? 'online' : 'offline';
}
let typeCh;
function pairChannel(peerId) {
  if (typeCh) sb.removeChannel(typeCh);
  typeCh = sb.channel('chat:' + [S.me.id, peerId].sort().join(':'), { config: { private: true } })
    .on('broadcast', { event: 'typing' }, (p) => { if (p.payload.from === peerId) { setStatus(true); clearTimeout(S.tt); S.tt = setTimeout(setStatus, 2500); } })
    .subscribe();
}
const MSG_SQL = (a, b) => `and(sender.eq.${a},recipient.eq.${b}),and(sender.eq.${b},recipient.eq.${a})`;
async function openThread(u, silent) {
  const same = S.peer && S.peer.id === u.id;
  S.peer = u; $('#thread').classList.remove('empty');
  if (!silent) { $('#main').classList.add('chat'); history.pushState({ chat: 1 }, ''); cancelReply(); cancelEdit(); }
  $('#tName').textContent = u.display; $('#tAvBox').replaceChildren(avatar(u, 40));
  setStatus(); if (!same || !silent) pairChannel(u.id);
  loadTtl();
  const { data, error } = await sb.from('messages').select('*').or(MSG_SQL(S.me.id, u.id)).order('id', { ascending: false }).limit(40);
  if (error) return fail(error);
  if (!S.peer || S.peer.id !== u.id) return;
  const rows = data.reverse(), shown = rows.filter(alive);
  rows.forEach((m) => S.byId.set(m.id, m));
  S.msgs = shown; S.more = rows.length === 40; S.lastDay = '';
  const box = $('#msgs'); box.textContent = '';
  if (!shown.length) box.append(h('div', { class: 'tip' }, 'Say hi 👋', h('br'), 'Tip: press and hold a message to react, reply, star or edit it.'));
  shown.forEach((m) => addMsg(m, false)); renderSeen(); box.scrollTop = box.scrollHeight;
  loadReactions(shown.map((m) => m.id));
  sb.rpc('mark_read', { peer: u.id }).then(loadChats);
}
function closeThread() {
  $('#main').classList.remove('chat'); S.peer = null;
  if (typeCh) { sb.removeChannel(typeCh); typeCh = null; }
  $('#thread').classList.add('empty'); renderList();
}
$('#back').onclick = () => (history.state && history.state.chat ? history.back() : closeThread());
addEventListener('popstate', () => { if ($('#main').classList.contains('chat')) closeThread(); });
$('#tWho').onclick = () => S.peer && openProfile(S.peer);

/* ---------- messages ---------- */
function linkify(text) {
  const out = []; let last = 0;
  text.replace(/https?:\/\/[^\s<]+/gi, (u, i) => {
    out.push(text.slice(last, i)); out.push(h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', style: { color: 'inherit', textDecoration: 'underline' } }, u)); last = i + u.length; return u;
  });
  out.push(text.slice(last)); return out;
}
async function fetchMsg(id) {
  const { data } = await sb.from('messages').select('id,sender,recipient,type,body,name,deleted_at,created_at').eq('id', id).maybeSingle();
  if (data && !S.byId.has(id)) S.byId.set(id, data); return data;
}
function quoteEl(id) {
  const q = h('button', { class: 'quote', onclick: (e) => { e.stopPropagation(); jumpTo(id); } });
  const fill = (x) => { q.textContent = ''; q.append(h('b', {}, x.sender === S.me.id ? 'You' : (S.profiles[x.sender] && S.profiles[x.sender].display) || (S.peer && S.peer.display) || ''), preview(x)); };
  const t = S.byId.get(id); if (t) fill(t); else { q.textContent = 'Original message'; fetchMsg(id).then((x) => x && fill(x)); }
  return q;
}
function jumpTo(id) {
  const n = $(`.m[data-id="${id}"]`); if (!n) return toast('That message is further up');
  n.scrollIntoView({ block: 'center', behavior: 'smooth' }); n.classList.remove('hit'); void n.offsetWidth; n.classList.add('hit');
}
function reactsEl(m) {
  const list = S.reacts.get(m.id) || []; if (!list.length) return null;
  const by = {}; list.forEach((r) => ((by[r.emoji] = by[r.emoji] || []).push(r.user_id)));
  return h('div', { class: 'reacts' }, Object.entries(by).map(([e, ids]) =>
    h('button', { class: ids.includes(S.me.id) ? 'mine' : '', onclick: (ev) => { ev.stopPropagation(); react(m, e); } }, e + (ids.length > 1 ? ' ' + ids.length : ''))));
}
function snapEl(m) {
  const me = m.sender === S.me.id, opened = !!m.viewed_at;
  const label = me ? (opened ? 'Opened' : 'Delivered') : opened ? 'Opened' : 'Tap to view';
  const b = h('button', { class: 'snap' + (opened ? ' done' : ''), disabled: me || opened || !m.url, onclick: () => openSnap(m) },
    icon('eye'), h('span', {}, h('b', {}, 'Snap'), h('small', {}, label)));
  return b;
}
function bubble(m) {
  const me = m.sender === S.me.id, del = !!m.deleted_at;
  const media = !del && (m.type === 'image' || m.type === 'video');
  const reacts = reactsEl(m);
  const d = h('div', { class: 'm' + (me ? ' me' : '') + (media ? ' media' : '') + (del ? ' deleted' : '') + (reacts ? ' has-react' : ''), 'data-id': m.id });
  if (del) d.append('This message was deleted');
  else {
    if (m.reply_to) d.append(quoteEl(m.reply_to));
    if (m.type === 'text') d.append(...linkify(m.body));
    else if (['image', 'video', 'audio', 'file'].includes(m.type) && !safeUrl(m.url)) d.append('Attachment unavailable');
    else if (m.type === 'image') { const i = h('img', { class: 'pic', src: m.url, loading: 'lazy', alt: 'Photo' }); i.onclick = () => lightbox(h('img', { src: m.url })); d.append(i); }
    else if (m.type === 'video') d.append(h('video', { src: m.url, controls: true, preload: 'metadata', playsinline: true }));
    else if (m.type === 'audio') d.append(h('audio', { src: m.url, controls: true, preload: 'metadata' }));
    else if (m.type === 'snap') d.append(snapEl(m));
    else if (m.type === 'game') { const g = h('div', { class: 'game', 'data-game': m.game_id }); d.append(g); renderGameBox(g); }
    else d.append(h('a', { class: 'file', href: m.url, target: '_blank', rel: 'noopener' }, icon('file'), h('span', {}, h('b', {}, m.name || 'File'), h('small', {}, m.size ? size(m.size) : ''))));
  }
  const t = h('div', { class: 't' }, m.expires_at ? h('span', { html: ic('timer'), style: { display: 'inline-flex', transform: 'scale(.7)' } }) : null, m.edited_at && !del ? h('span', {}, 'edited') : null, h('span', {}, hm(m.created_at)));
  d.append(t);
  if (reacts) d.append(reacts);
  if (!del && ['text', 'image', 'video', 'audio', 'file'].includes(m.type)) {
    d.oncontextmenu = (e) => { if (e.target.tagName === 'A') return; e.preventDefault(); msgMenu(m); };
    d.ondblclick = () => react(m, '❤️');
    let tt; d.ontouchstart = () => { tt = setTimeout(() => msgMenu(m), 450); };
    d.ontouchend = d.ontouchmove = d.ontouchcancel = () => clearTimeout(tt);
  }
  return d;
}
function refreshBubble(id) {
  const n = $(`.m[data-id="${id}"]`), m = S.byId.get(id); if (n && m) n.replaceWith(bubble(m));
}
function addMsg(m, scroll) {
  const box = $('#msgs'), near = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  const tip = $('.tip', box); if (tip) tip.remove();
  const dl = dayLabel(m.created_at);
  if (dl !== S.lastDay) { S.lastDay = dl; box.append(h('div', { class: 'day' }, dl)); }
  box.append(bubble(m));
  renderSeen();
  if (scroll && (near || m.sender === S.me.id)) box.scrollTop = box.scrollHeight;
}
$('#msgs').onscroll = async (e) => {
  const box = e.target; if (box.scrollTop > 40 || !S.more || S.loading || !S.msgs.length || !S.peer) return;
  S.loading = true;
  try {
    const { data } = await sb.from('messages').select('*').or(MSG_SQL(S.me.id, S.peer.id)).lt('id', S.msgs[0].id).order('id', { ascending: false }).limit(40);
    const rows = (data || []).reverse(); S.more = rows.length === 40; rows.forEach((m) => S.byId.set(m.id, m));
    S.msgs = rows.filter(alive).concat(S.msgs);
    const hgt = box.scrollHeight; S.lastDay = ''; box.textContent = ''; S.msgs.forEach((m) => addMsg(m, false)); box.scrollTop = box.scrollHeight - hgt;
    loadReactions(rows.map((m) => m.id));
  } finally { S.loading = false; }
};

/* ---------- Instagram-style status under your last message: "Sent just now", "Seen 2m ago" ---------- */
function rel(t) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(t)) / 1000));
  if (s < 60) return 'just now'; const m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
  const hr = Math.floor(m / 60); if (hr < 24) return hr + 'h ago'; const d = Math.floor(hr / 24);
  return d === 1 ? 'yesterday' : d < 7 ? d + 'd ago' : new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
}
function renderSeen() {
  const box = $('#msgs'), old = $('#seen', box); if (old) old.remove();
  if (!S.peer) return;
  const mine = S.msgs.filter((x) => x.sender === S.me.id && !x.deleted_at);
  const last = mine[mine.length - 1]; if (!last) return;
  box.append(h('div', { id: 'seen', class: 'seen' }, last.read_at ? 'Seen ' + rel(last.read_at) : 'Sent ' + rel(last.created_at)));
}
setInterval(renderSeen, 20000);

/* realtime message events */
function onMsg(m) {
  if (!alive(m)) return;
  S.byId.set(m.id, m);
  const mine = m.sender === S.me.id, other = mine ? m.recipient : m.sender;
  if (S.peer && S.peer.id === other) {
    if (!S.msgs.some((x) => x.id === m.id)) { S.msgs.push(m); addMsg(m, true); }
    if (!mine) sb.rpc('mark_read', { peer: other });
  } else if (!mine) profileOf(other).then((u) => toast(`${u.display}: ${preview(m)}`.slice(0, 70)));
  loadChats();
}
function onMsgUpdate(m) {
  const old = S.byId.get(m.id); S.byId.set(m.id, Object.assign(old || {}, m));
  const i = S.msgs.findIndex((x) => x.id === m.id); if (i >= 0) S.msgs[i] = S.byId.get(m.id);
  refreshBubble(m.id); renderSeen(); loadChats();
}
setInterval(() => { // drop disappearing messages from the screen when their time is up
  if (!S.me) return; let changed = false;
  S.msgs = S.msgs.filter((m) => { if (alive(m)) return true; const n = $(`.m[data-id="${m.id}"]`); if (n) n.remove(); changed = true; return false; });
  if (changed) loadChats();
}, 15000);

/* ---------- reactions ---------- */
async function loadReactions(ids) {
  if (!ids.length) return;
  const { data } = await sb.from('reactions').select('message_id,user_id,emoji').in('message_id', ids);
  if (!data) return;
  ids.forEach((id) => S.reacts.set(id, []));
  data.forEach((r) => S.reacts.get(r.message_id).push(r));
  ids.forEach((id) => (S.reacts.get(id).length || $(`.m[data-id="${id}"] .reacts`)) && refreshBubble(id));
}
function setReact(mid, uid, emoji) {
  const a = (S.reacts.get(mid) || []).filter((r) => r.user_id !== uid); if (emoji) a.push({ message_id: mid, user_id: uid, emoji });
  S.reacts.set(mid, a); refreshBubble(mid);
}
function onReact(r, gone) { if (S.byId.has(r.message_id)) setReact(r.message_id, r.user_id, gone ? null : r.emoji); }
async function react(m, emoji) {
  const mine = (S.reacts.get(m.id) || []).find((r) => r.user_id === S.me.id);
  let res;
  if (mine && mine.emoji === emoji) { setReact(m.id, S.me.id, null); res = await sb.from('reactions').delete().eq('message_id', m.id).eq('user_id', S.me.id); }
  else if (mine) { setReact(m.id, S.me.id, emoji); res = await sb.from('reactions').update({ emoji }).eq('message_id', m.id).eq('user_id', S.me.id); }
  else { setReact(m.id, S.me.id, emoji); res = await sb.from('reactions').insert({ message_id: m.id, emoji }); }
  if (res.error) { fail(res.error); loadReactions([m.id]); }
}

/* ---------- message actions: reply, copy, star, edit, delete ---------- */
function msgMenu(m) {
  const mine = m.sender === S.me.id, myR = (S.reacts.get(m.id) || []).find((r) => r.user_id === S.me.id);
  const starred = S.stars.has(m.id);
  const items = [
    { icon: 'reply', label: 'Reply', fn: () => startReply(m) },
    m.type === 'text' && { icon: 'copy', label: 'Copy', fn: () => navigator.clipboard && navigator.clipboard.writeText(m.body).then(() => toast('Copied')) },
    { icon: 'star', label: starred ? 'Remove star' : 'Star message', fn: () => toggleStar(m) },
    mine && m.type === 'text' && { icon: 'edit', label: 'Edit', fn: () => startEdit(m) },
    mine && { icon: 'trash', label: 'Delete for everyone', danger: true, fn: () => confirmDelete(m) },
  ].filter(Boolean);
  openSheet((card, close) => {
    card.append(h('div', { class: 'emoji-row' }, ['👍', '❤️', '😂', '😮', '😢', '🙏'].map((e) =>
      h('button', { class: myR && myR.emoji === e ? 'mine' : '', onclick: () => { close(); react(m, e); } }, e))));
    items.forEach((it) => card.append(h('button', { class: 'opt' + (it.danger ? ' danger' : ''), onclick: () => { close(); setTimeout(it.fn, 60); } }, icon(it.icon), h('span', {}, it.label))));
  });
}
function confirmDelete(m) {
  optionsSheet('Delete this message for everyone?', [{ icon: 'trash', label: 'Delete', danger: true, fn: async () => {
    const { error } = await sb.rpc('delete_message', { mid: m.id }); if (error) return fail(error);
    m.deleted_at = new Date().toISOString(); m.body = ''; m.url = null; refreshBubble(m.id); loadChats(); toast('Message deleted', 'ok');
  } }, { icon: 'close', label: 'Cancel' }]);
}
async function toggleStar(m) {
  if (S.stars.has(m.id)) { S.stars.delete(m.id); const { error } = await sb.from('starred').delete().eq('message_id', m.id); if (error) { S.stars.add(m.id); return fail(error); } toast('Star removed'); }
  else { S.stars.add(m.id); const { error } = await sb.from('starred').insert({ message_id: m.id }); if (error) { S.stars.delete(m.id); return fail(error); } toast('Message starred', 'ok'); }
}
function startReply(m) {
  cancelEdit(); S.replyTo = m;
  const bar = $('#replyBar'); bar.classList.remove('hidden');
  $('b', bar).textContent = 'Replying to ' + (m.sender === S.me.id ? 'yourself' : S.peer.display); $('span', bar).textContent = preview(m);
  $('#txt').focus();
}
function cancelReply() { S.replyTo = null; if (!S.editing) $('#replyBar').classList.add('hidden'); }
function startEdit(m) {
  cancelReply(); S.editing = m;
  const bar = $('#replyBar'); bar.classList.remove('hidden'); $('b', bar).textContent = 'Editing message'; $('span', bar).textContent = m.body;
  const t = $('#txt'); t.value = m.body; t.dispatchEvent(new Event('input')); t.focus();
}
function cancelEdit() { if (!S.editing) return; S.editing = null; $('#replyBar').classList.add('hidden'); const t = $('#txt'); t.value = ''; t.style.height = 'auto'; syncSend(); }
$('#replyX').onclick = () => { S.editing ? cancelEdit() : cancelReply(); };

/* ---------- disappearing messages ---------- */
const TTL = [[0, 'Off'], [3600, '1 hour'], [86400, '24 hours'], [604800, '7 days']];
async function loadTtl() {
  const peer = S.peer; if (!peer) return;
  const { data } = await sb.rpc('chat_ttl', { peer: peer.id });
  if (S.peer && S.peer.id === peer.id) { S.ttl = data || 0; renderTtl(); }
}
function renderTtl() {
  const b = $('#ttlBar');
  if (!S.ttl) return b.classList.add('hidden');
  const lab = (TTL.find((t) => t[0] === S.ttl) || [0, 'a while'])[1];
  b.classList.remove('hidden'); b.textContent = ''; b.append(icon('timer'), `New messages disappear after ${lab}`);
}
function onSettings(row) {
  if (!row || !S.peer || !S.me) return;
  const [a, b] = pairOf(S.me.id, S.peer.id);
  if (row.a === a && row.b === b) { S.ttl = row.ttl_seconds || 0; renderTtl(); }
}
function disappearingSheet() {
  optionsSheet('Disappearing messages', TTL.map(([secs, label]) => ({
    icon: 'timer', label, check: S.ttl === secs, sub: secs === 0 ? 'Messages stay until deleted' : 'Applies to new messages in this chat',
    fn: async () => {
      const { error } = await sb.rpc('set_disappearing', { peer: S.peer.id, secs }); if (error) return fail(error);
      S.ttl = secs; renderTtl(); toast(secs ? `Messages will disappear after ${label}` : 'Disappearing messages off', 'ok');
    },
  })));
}

/* ---------- composer ---------- */
async function post(row) {
  if (S.replyTo) { row.reply_to = S.replyTo.id; cancelReply(); }
  const { data, error } = await sb.from('messages').insert(row).select().single();
  if (error) return fail(error);
  S.byId.set(data.id, data);
  if (S.peer && S.peer.id === row.recipient && !S.msgs.some((x) => x.id === data.id)) { S.msgs.push(data); addMsg(data, true); }
  loadChats(); return data;
}
const txt = $('#txt');
let recorder, chunks = [];
function syncSend() { const has = txt.value.trim().length > 0; $('#send').innerHTML = ic(has ? 'send' : recorder ? 'stop' : 'mic'); $('#send').classList.toggle('rec', !!recorder); }
txt.oninput = () => {
  txt.style.height = 'auto'; txt.style.height = Math.min(txt.scrollHeight, 140) + 'px'; syncSend();
  if (typeCh && Date.now() - S.typingAt > 2000) { S.typingAt = Date.now(); typeCh.send({ type: 'broadcast', event: 'typing', payload: { from: S.me.id } }); }
};
txt.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !touch) { e.preventDefault(); sendText(); } if (e.key === 'Escape') { cancelEdit(); cancelReply(); } };
async function sendText() {
  const body = txt.value.trim(); if (!body || !S.peer) return;
  if (S.editing) {
    const m = S.editing;
    if (body !== m.body) {
      const { error } = await sb.rpc('edit_message', { mid: m.id, new_body: body }); if (error) return fail(error);
      m.body = body; m.edited_at = new Date().toISOString(); refreshBubble(m.id); loadChats();
    }
    cancelEdit(); return;
  }
  txt.value = ''; txt.style.height = 'auto'; syncSend();
  post({ recipient: S.peer.id, type: 'text', body });
}
$('#send').onclick = () => (txt.value.trim() ? sendText() : toggleRecord());
syncSend();

$('#attach').onclick = () => optionsSheet('Send', [
  { icon: 'image', label: 'Photo or video', fn: () => $('#fMedia').click() },
  { icon: 'camera', label: 'Take a photo', fn: () => $('#fCam').click() },
  { icon: 'video', label: 'Record a video', fn: () => $('#fVid').click() },
  { icon: 'file', label: 'File', fn: () => $('#fAny').click() },
  { icon: 'eye', label: 'Snap (view once)', sub: 'Disappears after they open it', fn: () => $('#fSnap').click() },
]);
['#fMedia', '#fCam', '#fVid', '#fAny'].forEach((id) => ($(id).onchange = (e) => { sendFiles([...e.target.files]); e.target.value = ''; }));
$('#fSnap').onchange = (e) => { sendFiles([...e.target.files], { snap: true }); e.target.value = ''; };

async function sendFiles(files, opt = {}) {
  const peer = S.peer; if (!peer) return;
  for (const f of files) {
    if (f.size > MAX_MB * 1048576) { toast(`${f.name || 'File'} is over ${MAX_MB} MB`, 'err'); continue; }
    const bar = h('i'), p = h('div', { class: 'm me' }, h('div', { class: 'file' }, h('span', {}, h('b', {}, f.name || 'Recording'), h('small', {}, 'Uploading…'))), h('div', { class: 'prog' }, bar));
    $('#msgs').append(p); $('#msgs').scrollTop = 1e9;
    try {
      const up = await upload(f, (v) => (bar.style.width = v * 100 + '%'), opt.snap ? 'snap-' : '');
      if (opt.snap) await post({ recipient: peer.id, type: 'snap', url: up.url, name: up.path, mime: f.type || null, size: f.size });
      else await post({ recipient: peer.id, type: kindOf(f.type || ''), url: up.url, name: f.name || null, mime: f.type || null, size: f.size });
    } catch (err) { fail(err); }
    p.remove();
  }
}
async function openSnap(m) {
  const { data, error } = await sb.rpc('open_snap', { msg: m.id });
  if (error) return fail(error);
  if (!data) { toast('This snap was already opened'); return; }
  const isVid = (m.mime || '').startsWith('video/') || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(data);
  const el = isVid ? h('video', { src: data, autoplay: true, playsinline: true, controls: true }) : h('img', { src: data });
  lightbox(el);
  m.viewed_at = new Date().toISOString(); m.url = null; refreshBubble(m.id);
  const l = $('#lightbox');
  const obs = new MutationObserver(() => { if (l.classList.contains('hidden')) { obs.disconnect(); sb.functions.invoke('snap-purge', { body: { id: m.id } }); } });
  obs.observe(l, { attributes: true, attributeFilter: ['class'] });
}

/* voice notes */
async function toggleRecord() {
  if (recorder) { recorder.stop(); return; }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(st); chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      st.getTracks().forEach((t) => t.stop());
      const type = (recorder.mimeType || 'audio/webm').split(';')[0]; recorder = null; txt.placeholder = 'Message'; syncSend();
      const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
      sendFiles([new File(chunks, `voice-${Date.now()}.${ext}`, { type })]);
    };
    recorder.start(); txt.placeholder = 'Recording… tap to send'; syncSend();
  } catch { toast('Allow microphone access to record', 'err'); }
}

/* ---------- chat tools menu ---------- */
$('#tMore').onclick = () => S.peer && optionsSheet(S.peer.display, [
  { icon: 'game', label: 'Play a game', sub: 'Tic-tac-toe, rock paper scissors, connect 4', fn: gamesMenu },
  { icon: 'pen', label: 'Draw together', sub: 'A shared canvas, live', fn: startDoodle },
  { icon: 'bell', label: 'Nudge', sub: 'Buzz their phone', fn: sendNudge },
  { icon: 'list', label: 'Shared to-do list', fn: openTodo },
  { icon: 'star', label: 'Starred messages', fn: openStarred },
  { icon: 'grid', label: 'Photos and videos', fn: openMedia },
  { icon: 'timer', label: 'Disappearing messages', sub: S.ttl ? (TTL.find((t) => t[0] === S.ttl) || [0, ''])[1] : 'Off', fn: disappearingSheet },
  { icon: 'user', label: 'View profile', fn: () => openProfile(S.peer) },
]);
