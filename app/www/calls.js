/* Nook calls: WebRTC peer to peer. Supabase only relays the handshake (signals table). */
'use strict';
const sig = (to, kind, payload = {}) => sb.from('signals').insert({ recipient: to, kind, payload });

/* ICE servers: STUN + any TURN from config.js + short-lived Cloudflare TURN from the "turn" edge function */
let iceCache = null, iceAt = 0;
async function getIce() {
  if (iceCache && Date.now() - iceAt < 3600e3) return iceCache;
  let list = (CFG.ice || []).slice(), hasTurn = list.some((s) => [].concat(s.urls).some((u) => /^turns?:/.test(u)));
  try {
    const r = await Promise.race([sb.functions.invoke('turn'), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
    const d = r && r.data;
    if (d && Array.isArray(d.iceServers) && d.iceServers.length) { list = list.concat(d.iceServers); hasTurn = true; }
  } catch { /* fall back to what config.js has */ }
  S.turnReady = hasTurn; iceCache = list; iceAt = Date.now(); return list;
}

let C = null, inc = null, ringTimer, actx;
function ring(on) {
  clearInterval(ringTimer); if (!on) return;
  const beep = () => {
    try { actx = actx || new AudioContext(); const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = 440; g.gain.value = 0.08; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.35); } catch { /* no audio */ }
    if (navigator.vibrate) navigator.vibrate(300);
  };
  beep(); ringTimer = setInterval(beep, 1600);
}
async function media(video, facing = 'user') {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Calls are not available here. Use the Nook app or an https address.', 'err'); return null; }
  try { return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { facingMode: facing } : false }); }
  catch (e) {
    toast(e && e.name === 'NotFoundError' ? 'No microphone or camera found' : 'Allow camera and microphone access in your phone settings, then try again', 'err');
    return null;
  }
}
function newPC(peer, stream, ice) {
  const pc = new RTCPeerConnection({ iceServers: ice, iceCandidatePoolSize: 4 });
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => { if (e.candidate) sig(peer.id, 'ice', { candidate: e.candidate.toJSON() }); };
  pc.ontrack = (e) => {
    const r = $('#remote'); r.srcObject = e.streams[0]; r.play().catch(() => {});
    if (C && C.video) $('#callInfo').classList.add('gone');
  };
  pc.onconnectionstatechange = () => {
    if (!C || C.pc !== pc) return;
    if (pc.connectionState === 'connected') {
      ring(false); clearTimeout(C.noAnswer); clearTimeout(C.connectTimer); C.connected = true;
      const t0 = Date.now(); clearInterval(C.timer);
      C.timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $('#cStat').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }, 500);
    }
    if (pc.connectionState === 'failed') { toast(S.turnReady ? 'The call could not connect' : 'The call could not connect. On mobile data, calls need a TURN server (see README).', 'err'); endCall(true); }
    if (pc.connectionState === 'closed') endCall(false);
  };
  return pc;
}
function watchConnect() {
  clearTimeout(C.connectTimer);
  C.connectTimer = setTimeout(() => {
    if (C && !C.connected) { toast(S.turnReady ? 'The call could not connect' : 'The call could not connect. On mobile data, calls need a TURN server (see README).', 'err'); endCall(true); }
  }, 30000);
}
function callUI(peer, video, status) {
  $('#cAvBox').replaceChildren(avatar(peer, 112)); $('#cName').textContent = peer.display; $('#cStat').textContent = status;
  $('#callInfo').classList.remove('gone'); $('#remote').srcObject = null;
  $('#local').classList.toggle('off', !video); $('#bCam').classList.toggle('hidden', !video); $('#bFlip').classList.toggle('hidden', !video);
  setIcon('#bMute', 'mic'); setIcon('#bCam', 'video'); $('#bMute').classList.remove('off'); $('#bCam').classList.remove('off');
  $('#call').classList.remove('hidden');
}
async function startCall(video) {
  if (C || inc || !S.peer) return;
  const peer = S.peer, stream = await media(video); if (!stream) return;
  C = { peer, video, stream, queue: [], facing: 'user', connected: false };
  callUI(peer, video, 'Calling…'); $('#local').srcObject = stream;
  try {
    const ice = await getIce();
    C.pc = newPC(peer, stream, ice);
    const o = await C.pc.createOffer(); await C.pc.setLocalDescription(o);
    const r = await sig(peer.id, 'invite', { video, offer: { type: o.type, sdp: o.sdp } });
    if (r.error) throw r.error;
    ring(true); C.noAnswer = setTimeout(() => { toast('No answer'); endCall(true); }, 45000);
  } catch (e) { toast('Could not start the call: ' + ((e && e.message) || 'unknown error'), 'err'); endCall(false); }
}
async function onSignal(s) {
  if (!S.me || s.recipient !== S.me.id) return;
  sb.from('signals').delete().eq('id', s.id).then(() => {});
  const p = s.payload || {};
  if (s.kind === 'nudge') return onNudge(s.sender);
  if (s.kind === 'doodle') return onDoodle(s.sender, p);
  if (s.kind === 'doodle_no') { if (D && D.peer.id === s.sender) { toast(`${D.peer.display} can't draw right now`); closeDoodle(false); } return; }
  if (s.kind === 'invite') {
    if (C || inc) return sig(s.sender, 'busy');
    const u = await profileOf(s.sender);
    inc = { from: s.sender, user: u, video: p.video, offer: p.offer, queue: [] };
    $('#iAvBox').replaceChildren(avatar(u, 112)); $('#iName').textContent = u.display; $('#iKind').textContent = p.video ? 'Video call' : 'Voice call';
    $('#incoming').classList.remove('hidden'); ring(true);
  } else if (s.kind === 'answer') {
    if (!C || !C.pc || C.peer.id !== s.sender) return;
    clearTimeout(C.noAnswer); ring(false); $('#cStat').textContent = 'Connecting…'; watchConnect();
    try { await C.pc.setRemoteDescription(p.answer); flush(); } catch { toast('Call setup failed', 'err'); endCall(true); }
  } else if (s.kind === 'ice') {
    if (inc && inc.from === s.sender) return inc.queue.push(p.candidate);
    if (C && C.peer.id === s.sender) { C.queue.push(p.candidate); flush(); }
  } else if (s.kind === 'end') {
    if (inc && inc.from === s.sender) { toast(`Missed call from ${inc.user.display}`); return dropIncoming(); }
    if (C && C.peer.id === s.sender) { toast('Call ended'); endCall(false); }
  } else if (s.kind === 'busy') { if (C && C.peer.id === s.sender) { toast('They are on another call'); endCall(false); } }
}
async function flush() { if (C && C.pc && C.pc.remoteDescription) while (C.queue.length) { try { await C.pc.addIceCandidate(C.queue.shift()); } catch { /* ignore a bad candidate */ } } }
function dropIncoming() { inc = null; ring(false); $('#incoming').classList.add('hidden'); }
$('#iNo').onclick = () => { sig(inc.from, 'end'); dropIncoming(); };
$('#iYes').onclick = async () => {
  const d = inc; dropIncoming();
  const stream = await media(d.video); if (!stream) return sig(d.from, 'end');
  C = { peer: d.user, video: d.video, stream, queue: d.queue, facing: 'user', connected: false };
  callUI(d.user, d.video, 'Connecting…'); $('#local').srcObject = stream; watchConnect();
  try {
    const ice = await getIce();
    C.pc = newPC(d.user, stream, ice);
    await C.pc.setRemoteDescription(d.offer); await flush();
    const a = await C.pc.createAnswer(); await C.pc.setLocalDescription(a);
    const r = await sig(d.from, 'answer', { answer: { type: a.type, sdp: a.sdp } }); if (r.error) throw r.error;
  } catch (e) { toast('Could not answer the call: ' + ((e && e.message) || 'unknown error'), 'err'); endCall(true); }
};
function endCall(notify) {
  ring(false); if (!C) return;
  const c = C; C = null;
  if (notify) sig(c.peer.id, 'end');
  clearTimeout(c.noAnswer); clearTimeout(c.connectTimer); clearInterval(c.timer);
  c.stream.getTracks().forEach((t) => t.stop()); if (c.pc) { c.pc.onconnectionstatechange = null; c.pc.close(); }
  $('#local').srcObject = $('#remote').srcObject = null; $('#call').classList.add('hidden');
}
$('#callA').onclick = () => startCall(false); $('#callV').onclick = () => startCall(true);
$('#bEnd').onclick = () => endCall(true);
$('#bMute').onclick = () => { const t = C.stream.getAudioTracks()[0]; t.enabled = !t.enabled; setIcon('#bMute', t.enabled ? 'mic' : 'micOff'); $('#bMute').classList.toggle('off', !t.enabled); };
$('#bCam').onclick = () => { const t = C.stream.getVideoTracks()[0]; t.enabled = !t.enabled; setIcon('#bCam', t.enabled ? 'video' : 'videoOff'); $('#bCam').classList.toggle('off', !t.enabled); };
$('#bFlip').onclick = async () => {
  C.facing = C.facing === 'user' ? 'environment' : 'user';
  try {
    const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: C.facing } }), nt = ns.getVideoTracks()[0];
    const old = C.stream.getVideoTracks()[0]; old.stop(); C.stream.removeTrack(old); C.stream.addTrack(nt);
    await C.pc.getSenders().find((s) => s.track && s.track.kind === 'video').replaceTrack(nt);
    $('#local').style.transform = C.facing === 'user' ? 'scaleX(-1)' : 'none';
  } catch { toast('Could not switch camera', 'err'); }
};
