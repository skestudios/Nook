/* Nook extras: status, profile, to-do, starred, media, games, nudge, draw together */
'use strict';

/* ---------- starred ids ---------- */
async function loadStars() { const { data } = await sb.from('starred').select('message_id'); if (data) S.stars = new Set(data.map((r) => r.message_id)); }

/* ---------- status (24 hours) ---------- */
const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem('nook.seen') || '[]')); } catch { return new Set(); } };
const markSeen = (id) => { const s = seenSet(); s.add(id); try { localStorage.setItem('nook.seen', JSON.stringify([...s].slice(-300))); } catch { /* storage unavailable */ } };
async function loadStories() {
  const { data } = await sb.from('statuses').select('*').order('created_at', { ascending: true });
  S.stories = (data || []).filter((x) => new Date(x.expires_at) > new Date());
  await Promise.all([...new Set(S.stories.map((x) => x.user_id))].map(profileOf));
  renderStories();
}
function renderStories() {
  const box = $('#stories'); if (!S.me) return; box.textContent = '';
  const groups = new Map(); S.stories.forEach((x) => { if (!groups.has(x.user_id)) groups.set(x.user_id, []); groups.get(x.user_id).push(x); });
  const seen = seenSet(), mine = groups.get(S.me.id) || [];
  const myRing = h('div', { class: 'ring add' + (mine.length ? ' new' : '') }, avatar(S.me, 52), h('span', { class: 'plus', html: ic('plus') }));
  box.append(h('button', { class: 'story', onclick: () => (mine.length ? optionsSheet('Your status', [
    { icon: 'eye', label: 'View my status', fn: () => viewStories({ user: S.me, items: mine }) }, { icon: 'plus', label: 'Add to my status', fn: addStatusSheet }]) : addStatusSheet()) },
    myRing, h('span', { class: 'n' }, 'My status')));
  [...groups.entries()].filter(([uid]) => uid !== S.me.id).sort((a, b) => b[1][b[1].length - 1].id - a[1][a[1].length - 1].id).forEach(([uid, items]) => {
    const u = S.profiles[uid] || { id: uid, display: '?' }, fresh = items.some((x) => !seen.has(x.id));
    box.append(h('button', { class: 'story', onclick: () => viewStories({ user: u, items }) },
      h('div', { class: 'ring' + (fresh ? ' new' : '') }, avatar(u, 52)), h('span', { class: 'n' }, u.display)));
  });
}
function addStatusSheet() {
  optionsSheet('New status', [
    { icon: 'type', label: 'Text', fn: textStatus },
    { icon: 'image', label: 'Photo or video', fn: () => $('#fStatus').click() },
  ]);
}
$('#fStatus').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (f.size > MAX_MB * 1048576) return toast(`File is over ${MAX_MB} MB`, 'err');
  toast('Uploading status…');
  try {
    const up = await upload(f, null, 'status-');
    const { error } = await sb.from('statuses').insert({ type: f.type.startsWith('video/') ? 'video' : 'image', url: up.url });
    if (error) throw error; toast('Status posted', 'ok'); loadStories();
  } catch (err) { fail(err); }
};
const BGS = ['#2F6FED', '#0EA5A4', '#7C3AED', '#E5484D', '#F59E0B', '#111827'];
function textStatus() {
  let bg = BGS[0];
  const ta = h('textarea', { rows: 5, maxlength: 500, placeholder: "What's on your mind?", style: { color: '#fff', background: bg, fontSize: '22px', textAlign: 'center', borderRadius: '18px', minHeight: '220px' } });
  const sw = h('div', { class: 'swatches' }, BGS.map((c, i) => h('button', { class: i ? '' : 'on', style: { background: c }, 'aria-label': 'Colour', onclick: (ev) => {
    bg = c; ta.style.background = c; [...sw.children].forEach((b) => b.classList.remove('on')); ev.currentTarget.classList.add('on'); } })));
  const go = h('button', { class: 'primary', onclick: async () => {
    const body = ta.value.trim(); if (!body) return toast('Write something first');
    busy(go, true, 'Posting…');
    const { error } = await sb.from('statuses').insert({ type: 'text', body, bg });
    if (error) { busy(go, false, 'Post status'); return fail(error); }
    m.close(); toast('Status posted', 'ok'); loadStories();
  } }, 'Post status');
  const m = openModal('Text status'); m.body.append(h('div', { class: 'form' }, ta, sw, go));
}
function viewStories({ user, items }) {
  let i = 0, timer, vid; const mine = user.id === S.me.id;
  const bars = items.map(() => h('i', {}, h('b'))), stage = h('div', { class: 'stage' });
  const who = h('div', { class: 'who2' }, avatar(user, 36), h('div', {}, h('b', {}, mine ? 'My status' : user.display), h('div', { class: 'ago' })));
  const xBtn = h('button', { class: 'icon', 'aria-label': 'Close', onclick: () => end(), html: ic('close') });
  if (mine) who.append(h('button', { class: 'icon', style: { marginLeft: 'auto' }, 'aria-label': 'Delete', html: ic('trash'), onclick: () => { pause(); optionsSheet('Delete this status?', [
    { icon: 'trash', label: 'Delete', danger: true, fn: async () => { const { error } = await sb.from('statuses').delete().eq('id', items[i].id); if (error) return fail(error); end(); loadStories(); toast('Status deleted'); } },
    { icon: 'close', label: 'Cancel', fn: () => show(i) }]); } }), xBtn); else who.append(h('span', { style: { marginLeft: 'auto' } }), xBtn);
  const root = h('div', { class: 'sv' }, h('div', { class: 'bars' }, bars), who, stage);
  const pause = () => { clearTimeout(timer); if (vid) vid.pause(); };
  const end = () => { pause(); root.remove(); document.removeEventListener('keydown', key); renderStories(); };
  const key = (e) => { if (e.key === 'Escape') end(); if (e.key === 'ArrowRight') show(i + 1); if (e.key === 'ArrowLeft') show(i - 1); };
  function show(n) {
    pause(); if (n >= items.length) return end(); if (n < 0) n = 0; i = n; vid = null;
    const it = items[i]; markSeen(it.id); $('.ago', who).textContent = ago(it.created_at);
    bars.forEach((b, k) => { const f = $('b', b); f.style.transition = 'none'; f.style.width = k < i ? '100%' : '0'; });
    stage.textContent = '';
    stage.append(h('div', { class: 'tap l', onclick: () => show(i - 1) }), h('div', { class: 'tap r', onclick: () => show(i + 1) }));
    const fill = $('b', bars[i]);
    const run = (ms) => { void fill.offsetWidth; fill.style.transition = `width ${ms}ms linear`; fill.style.width = '100%'; timer = setTimeout(() => show(i + 1), ms); };
    if (it.type === 'text') { stage.prepend(h('div', { class: 'txt', style: { background: /^#[0-9a-f]{6}$/i.test(it.bg) ? it.bg : '#2F6FED' } }, it.body)); run(6000); }
    else if (!safeUrl(it.url)) { stage.prepend(h('div', { class: 'txt' }, 'Unavailable')); run(3000); }
    else if (it.type === 'image') { stage.prepend(h('img', { src: it.url, alt: '' })); run(6000); }
    else { vid = h('video', { src: it.url, autoplay: true, playsinline: true }); stage.prepend(vid);
      vid.onended = () => show(i + 1); vid.ontimeupdate = () => { if (vid.duration) { fill.style.transition = 'none'; fill.style.width = (vid.currentTime / vid.duration) * 100 + '%'; } }; }
  }
  document.addEventListener('keydown', key); document.body.append(root); show(0);
}

/* ---------- profile ---------- */
function squareImage(file, px) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = px;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, px, px); URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? res(new File([b], 'avatar.jpg', { type: 'image/jpeg' })) : rej(new Error('Could not read the image'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read the image')); };
    img.src = url;
  });
}
async function openProfile(u) {
  if (u.id !== S.me.id) {
    const m = openModal(u.display), box = h('div', { class: 'prof' }); m.body.append(box);
    const { data } = await sb.from('profiles').select('id,username,display,about,avatar').eq('id', u.id).maybeSingle();
    const p = Object.assign({}, u, data || {}); S.profiles[u.id] = p;
    box.append(avatar(p), h('h3', {}, p.display), h('p', {}, '@' + p.username), h('p', {}, p.about || 'No about yet'), h('p', {}, S.online.has(p.id) ? 'Online now' : 'Offline'));
    return;
  }
  const m = openModal('Your profile'), ava = h('div', {}, avatar(S.me, 112));
  const pick = h('button', { class: 'link', onclick: () => $('#fAvatar').click() }, 'Change photo');
  const name = h('input', { value: S.me.display || '', maxlength: 40 }), about = h('textarea', { rows: 3, maxlength: 200, placeholder: 'A few words about you' }, S.me.about || '');
  const save = h('button', { class: 'primary', onclick: async () => {
    const display = name.value.trim(); if (!display) return toast('Add a display name', 'err');
    busy(save, true, 'Saving…');
    const { error } = await sb.from('profiles').update({ display, about: about.value.trim() }).eq('id', S.me.id);
    busy(save, false, 'Save changes'); if (error) return fail(error);
    S.me.display = display; S.me.about = about.value.trim(); toast('Profile saved', 'ok');
  } }, 'Save changes');
  $('#fAvatar').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return; toast('Updating photo…');
    try {
      const up = await upload(await squareImage(f, 320), null, 'avatar-');
      const { error } = await sb.from('profiles').update({ avatar: up.url }).eq('id', S.me.id); if (error) throw error;
      S.me.avatar = up.url; ava.replaceChildren(avatar(S.me, 112)); renderMeButton(); toast('Photo updated', 'ok');
    } catch (err) { fail(err); }
  };
  const out = h('button', { class: 'ghost', onclick: () => optionsSheet('Sign out of Nook?', [{ icon: 'logout', label: 'Sign out', danger: true, fn: () => { m.close(); logout(); } }, { icon: 'close', label: 'Cancel' }]) }, 'Sign out');
  m.body.append(h('div', { class: 'form' }, h('div', { class: 'prof' }, ava, pick, h('p', {}, '@' + S.me.username)),
    h('label', {}, 'Display name', name), h('label', {}, 'About', about), save, out));
}

/* ---------- shared to-do ---------- */
let todoUi = null;
function onTasksChanged() { if (todoUi) todoUi.reload(); }
function openTodo() {
  const peer = S.peer, [a, b] = pairOf(S.me.id, peer.id), list = h('div');
  const input = h('input', { placeholder: 'Add a task', maxlength: 200 });
  const add = h('button', { class: 'primary', style: { marginTop: 0 }, onclick: async () => {
    const text = input.value.trim(); if (!text) return;
    input.value = ''; const { error } = await sb.from('tasks').insert({ a, b, text }); if (error) fail(error); else reload();
  } }, 'Add');
  input.onkeydown = (e) => { if (e.key === 'Enter') add.click(); };
  const m = openModal('To-do with ' + peer.display, { onClose: () => (todoUi = null) });
  m.body.append(h('div', { class: 'form' }, h('div', { class: 'todo-add' }, input, add), list));
  async function reload() {
    const { data, error } = await sb.from('tasks').select('*').eq('a', a).eq('b', b).order('id'); if (error) return fail(error);
    list.textContent = '';
    if (!data.length) list.append(h('div', { class: 'nothing' }, 'Nothing here yet. Add something you both need to do.'));
    data.forEach((t) => list.append(h('div', { class: 'todo' + (t.done ? ' done' : '') },
      h('button', { class: 'cb', 'aria-label': 'Done', html: t.done ? ic('check') : '', onclick: async () => { const r = await sb.from('tasks').update({ done: !t.done }).eq('id', t.id); r.error ? fail(r.error) : reload(); } }),
      h('span', { class: 'tx' }, t.text),
      h('button', { class: 'icon', 'aria-label': 'Remove', html: ic('close'), onclick: async () => { const r = await sb.from('tasks').delete().eq('id', t.id); r.error ? fail(r.error) : reload(); } }))));
  }
  todoUi = { reload }; reload();
}

/* ---------- starred + media ---------- */
async function openStarred() {
  const peer = S.peer, m = openModal('Starred messages');
  const { data, error } = await sb.from('starred').select('message_id, messages(id,sender,recipient,type,body,name,created_at,deleted_at)');
  if (error) return fail(error);
  const rows = (data || []).map((r) => r.messages).filter((x) => x && !x.deleted_at && (x.sender === peer.id || x.recipient === peer.id)).sort((p, q) => q.id - p.id);
  if (!rows.length) m.body.append(h('div', { class: 'nothing' }, 'No starred messages here.', h('br'), 'Press and hold a message and choose Star.'));
  rows.forEach((x) => {
    const row = h('div', { class: 'star-item' }, h('div', { class: 'tx' }, h('small', {}, (x.sender === S.me.id ? 'You' : peer.display) + ' · ' + dayLabel(x.created_at) + ' ' + hm(x.created_at)), preview(x)),
      h('button', { class: 'icon', 'aria-label': 'Remove star', html: ic('star'), style: { color: '#F59E0B' }, onclick: async () => { S.stars.delete(x.id); row.remove(); await sb.from('starred').delete().eq('message_id', x.id); } }));
    m.body.append(row);
  });
}
async function openMedia() {
  const peer = S.peer, m = openModal('Photos and videos');
  const { data, error } = await sb.from('messages').select('id,type,url,deleted_at,expires_at').or(MSG_SQL(S.me.id, peer.id)).in('type', ['image', 'video']).order('id', { ascending: false }).limit(150);
  if (error) return fail(error);
  const rows = (data || []).filter((x) => !x.deleted_at && alive(x) && safeUrl(x.url));
  if (!rows.length) return m.body.append(h('div', { class: 'nothing' }, 'No photos or videos yet.'));
  m.body.append(h('div', { class: 'grid' }, rows.map((x) => x.type === 'image'
    ? h('img', { src: x.url, loading: 'lazy', alt: '', onclick: () => lightbox(h('img', { src: x.url })) })
    : h('video', { src: x.url + '#t=0.1', preload: 'metadata', onclick: () => lightbox(h('video', { src: x.url, controls: true, autoplay: true, playsinline: true })) }))));
}

/* ---------- games ---------- */
const GAME_NAMES = { ttt: 'Tic-tac-toe', rps: 'Rock paper scissors', c4: 'Connect 4' };
function gamesMenu() {
  optionsSheet('Play a game', [
    { icon: 'game', label: 'Tic-tac-toe', fn: () => newGame('ttt') },
    { icon: 'game', label: 'Rock paper scissors', sub: 'First to 2 wins', fn: () => newGame('rps') },
    { icon: 'game', label: 'Connect 4', fn: () => newGame('c4') },
  ]);
}
async function newGame(kind) {
  const peer = S.peer;
  const state = kind === 'ttt' ? { board: Array(9).fill('') } : kind === 'c4' ? { board: Array(42).fill(0) } : { picks: {}, score: {} };
  const { data: g, error } = await sb.from('games').insert({ kind, p2: peer.id, state, turn: kind === 'rps' ? null : S.me.id }).select().single();
  if (error) return fail(error);
  S.games.set(g.id, g);
  await post({ recipient: peer.id, type: 'game', body: kind, game_id: g.id });
}
function repaintGame(id) { document.querySelectorAll(`.game[data-game="${id}"]`).forEach(renderGameBox); }
function onGame(g) { S.games.set(g.id, g); repaintGame(g.id); }
async function gameUpdate(g, patch) {
  S.games.set(g.id, Object.assign({}, g, patch)); repaintGame(g.id);
  const { error } = await sb.from('games').update(Object.assign({ updated_at: new Date().toISOString() }, patch)).eq('id', g.id).eq('turn', S.me.id);
  if (error) { S.games.set(g.id, g); repaintGame(g.id); fail(error); }
}
const LINES3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function c4Win(b, mark) {
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    let k = 0; for (; k < 4; k++) { const rr = r + dr * k, cc = c + dc * k; if (rr < 0 || rr > 5 || cc < 0 || cc > 6 || b[rr * 7 + cc] !== mark) break; }
    if (k === 4) return true;
  }
  return false;
}
function renderGameBox(box) {
  const id = box.dataset.game, g = S.games.get(id);
  if (!g) {
    box.textContent = 'Loading game…';
    sb.from('games').select('*').eq('id', id).maybeSingle().then(({ data }) => { if (data) { S.games.set(id, data); renderGameBox(box); } else box.textContent = 'This game is no longer available'; });
    return;
  }
  const me = S.me.id, other = g.p1 === me ? g.p2 : g.p1, oname = (S.profiles[other] && S.profiles[other].display) || 'them';
  const mineTurn = g.status === 'active' && g.turn === me;
  let status;
  if (g.status === 'done') status = g.winner === me ? 'You won! 🎉' : g.winner ? `${oname} won` : 'Draw';
  else status = g.kind === 'rps' ? (g.state.picks && g.state.picks[me] ? `Waiting for ${oname}…` : 'Pick one') : mineTurn ? 'Your turn' : `Waiting for ${oname}…`;
  box.textContent = ''; box.append(h('h4', {}, GAME_NAMES[g.kind] || 'Game'));
  if (g.kind === 'ttt') {
    const b = g.state.board || [];
    box.append(h('div', { class: 'ttt' }, b.map((v, i) => h('button', { class: v === 'O' ? 'o' : '', disabled: !mineTurn || !!v, 'aria-label': 'Cell ' + (i + 1), onclick: () => {
      const board = b.slice(), mark = g.p1 === me ? 'X' : 'O'; board[i] = mark;
      const win = LINES3.some((l) => l.every((k) => board[k] === mark));
      gameUpdate(g, { state: { board }, turn: other, status: win || board.every(Boolean) ? 'done' : 'active', winner: win ? me : null });
    } }, v))));
  } else if (g.kind === 'c4') {
    const b = g.state.board || [];
    box.append(h('div', { class: 'c4' }, b.map((v, i) => h('button', { class: v === 1 ? 'p1' : v === 2 ? 'p2' : '', disabled: !mineTurn, 'aria-label': 'Column ' + ((i % 7) + 1), onclick: () => {
      const col = i % 7; let r = 5; while (r >= 0 && b[r * 7 + col]) r--; if (r < 0) return toast('That column is full');
      const board = b.slice(), mark = g.p1 === me ? 1 : 2; board[r * 7 + col] = mark; const win = c4Win(board, mark);
      gameUpdate(g, { state: { board }, turn: other, status: win || board.every(Boolean) ? 'done' : 'active', winner: win ? me : null });
    } }))));
  } else {
    const picks = g.state.picks || {}, sc = g.state.score || {}, mine = picks[me], E = { r: '🪨', p: '📄', s: '✂️' };
    box.append(h('div', { class: 'rps' }, ['r', 'p', 's'].map((k) => h('button', { class: mine === k ? 'pick' : '', disabled: g.status !== 'active' || !!mine, 'aria-label': { r: 'Rock', p: 'Paper', s: 'Scissors' }[k], onclick: async () => {
      g.state = Object.assign({}, g.state, { picks: Object.assign({}, picks, { [me]: k }) }); repaintGame(g.id);
      const { error } = await sb.rpc('rps_pick', { gid: g.id, choice: k }); if (error) fail(error);
    } }, E[k]))));
    box.append(h('div', { class: 'st' }, `You ${sc[me] || 0} – ${sc[other] || 0} ${oname}`));
    const last = g.state.last;
    if (last && last.picks) box.append(h('div', { class: 'st' }, `Last round: ${E[last.picks[me]] || '?'} vs ${E[last.picks[other]] || '?'} · ${last.winner === me ? 'you won' : last.winner ? 'they won' : 'draw'}`));
  }
  box.append(h('div', { class: 'st' }, status));
}

/* ---------- nudge ---------- */
async function sendNudge() {
  const { error } = await sig(S.peer.id, 'nudge'); if (error) return fail(error); toast('Nudge sent 👋', 'ok');
}
function onNudge(from) {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
  if (S.peer && S.peer.id === from) { const t = $('#thread'); t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); }
  profileOf(from).then((u) => toast(`${u.display} nudged you 👋`));
}

/* ---------- draw together (strokes travel as small signals) ---------- */
let D = null;
const INK = ['#111827', '#E5484D', '#F59E0B', '#2FA66A', '#2F6FED', '#7C3AED'];
function seg(ctx, a, b, c, w) {
  ctx.strokeStyle = ctx.fillStyle = c; ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = 'round';
  if (!a || (a[0] === b[0] && a[1] === b[1])) { ctx.beginPath(); ctx.arc(b[0] * 1000, b[1] * 1000, w / 2, 0, 7); ctx.fill(); }
  else { ctx.beginPath(); ctx.moveTo(a[0] * 1000, a[1] * 1000); ctx.lineTo(b[0] * 1000, b[1] * 1000); ctx.stroke(); }
}
function startDoodle() { sig(S.peer.id, 'doodle', { t: 'invite' }).then((r) => r.error && fail(r.error)); openDoodle(S.peer, false); }
function openDoodle(peer, accepted) {
  if (D) closeDoodle(false);
  const cv = h('canvas', { id: 'dcanvas', width: 1000, height: 1000 }), ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1000, 1000);
  const status = h('p', { style: { textAlign: 'center', color: 'var(--dim)', margin: '8px 0' } });
  D = { peer, accepted, cv, ctx, status, color: INK[0], w: 6, buf: [], last: null, rlast: null, draw: false, fresh: true };
  const setStat = () => { status.textContent = D.accepted ? `Drawing together with ${peer.display}` : `Waiting for ${peer.display} to join…`; cv.style.opacity = D.accepted ? 1 : 0.6; };
  D.setStat = setStat; setStat();
  const sws = INK.map((c, i) => h('button', { class: 'sw' + (i ? '' : ' on'), style: { background: c }, 'aria-label': 'Colour', onclick: (e) => { D.color = c; sws.forEach((s) => s.classList.remove('on')); e.currentTarget.classList.add('on'); } }));
  const szs = [6, 14, 28].map((w, i) => h('button', { class: 'sz' + (i ? '' : ' on'), 'aria-label': 'Brush size', onclick: (e) => { D.w = w; szs.forEach((s) => s.classList.remove('on')); e.currentTarget.classList.add('on'); } }, h('i', { style: { width: 4 + i * 5 + 'px', height: 4 + i * 5 + 'px' } })));
  const flush = () => {
    if (!D.buf.length || !D.accepted) return;
    sig(D.peer.id, 'doodle', { t: 's', n: D.fresh ? 1 : 0, c: D.color, w: D.w, p: D.buf }); D.fresh = false; D.buf = [D.buf[D.buf.length - 1]];
  };
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, +((e.clientX - r.left) / r.width).toFixed(3))), Math.min(1, Math.max(0, +((e.clientY - r.top) / r.height).toFixed(3)))]; };
  cv.onpointerdown = (e) => { if (!D.accepted) return; cv.setPointerCapture(e.pointerId); D.draw = true; D.fresh = true; const p = pos(e); D.last = p; D.buf = [p]; seg(ctx, null, p, D.color, D.w); };
  cv.onpointermove = (e) => { if (!D.draw) return; const p = pos(e); seg(ctx, D.last, p, D.color, D.w); D.last = p; D.buf.push(p); if (D.buf.length >= 10) flush(); };
  cv.onpointerup = cv.onpointercancel = () => { if (!D.draw) return; D.draw = false; flush(); D.buf = []; };
  const clear = h('button', { class: 'ghost', onclick: () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1000, 1000); if (D.accepted) sig(D.peer.id, 'doodle', { t: 'clear' }); } }, 'Clear');
  const sendImg = h('button', { class: 'primary', style: { marginTop: 0 }, onclick: () => cv.toBlob((b) => {
    if (!b) return; if (!S.peer || S.peer.id !== D.peer.id) return toast('Open the chat with ' + D.peer.display + ' to send it');
    sendFiles([new File([b], 'drawing.png', { type: 'image/png' })]); toast('Sending drawing…');
  }, 'image/png') }, 'Send as photo');
  const m = openModal('Draw with ' + peer.display, { onClose: () => closeDoodle(true) });
  D.modal = m;
  m.body.append(h('div', { class: 'form', style: { maxWidth: '640px', alignItems: 'center' } }, status, cv, h('div', { class: 'dtools' }, sws), h('div', { class: 'dtools' }, szs), h('div', { class: 'dtools' }, clear, sendImg)));
}
function closeDoodle(notify) {
  if (!D) return; const d = D; D = null;
  if (notify) sig(d.peer.id, 'doodle', { t: 'end' }); else if (d.modal) d.modal.root.remove();
}
async function onDoodle(from, p) {
  if (p.t === 'invite') {
    if (D || C) return sig(from, 'doodle_no');
    const u = await profileOf(from);
    openSheet((card, close) => {
      card.append(h('h3', {}, `${u.display} wants to draw with you`),
        h('button', { class: 'opt', onclick: () => { close(); openDoodle(u, true); sig(from, 'doodle', { t: 'accept' }); } }, icon('pen'), h('span', {}, 'Join')),
        h('button', { class: 'opt danger', onclick: () => { close(); sig(from, 'doodle_no'); } }, icon('close'), h('span', {}, 'Not now')));
    });
    return;
  }
  if (!D || D.peer.id !== from) return;
  if (p.t === 'accept') { D.accepted = true; D.setStat(); }
  else if (p.t === 's' && Array.isArray(p.p)) {
    if (p.n) D.rlast = null;
    const c = /^#[0-9a-f]{6}$/i.test(p.c) ? p.c : '#111827', w = Math.min(40, Math.max(2, +p.w || 6));
    p.p.slice(0, 40).forEach((pt) => { if (Array.isArray(pt) && pt.length === 2) { seg(D.ctx, D.rlast, [+pt[0] || 0, +pt[1] || 0], c, w); D.rlast = [+pt[0] || 0, +pt[1] || 0]; } });
  } else if (p.t === 'clear') { D.ctx.fillStyle = '#fff'; D.ctx.fillRect(0, 0, 1000, 1000); }
  else if (p.t === 'end') { D.accepted = false; D.status.textContent = `${D.peer.display} left the drawing. You can still send it as a photo.`; }
}
