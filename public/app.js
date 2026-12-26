// Nishan client: camera + AI person detection + socket.io multiplayer
const $ = (s) => document.querySelector(s);
const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'black'];
const T = {
  kaa: { tagline: 'Dosıńdı kamera arqalı at. Haqıyqıy oyın.', name: 'Atıń', shirt: 'Kóylegińniń reńi', create: 'Bólme ashıw', join: 'Qosılıw',
    roomcode: 'Bólme kodı', start: 'Oyındı baslaw', wait: 'Doslarıńdı kút. Keminde 2 oyınshı kerek.', down: 'Seni urdı. Tez arada qaytasań...',
    practice: 'Jalǵız sınap kóriw', exit: 'Shıǵıw', phint: 'Sınaw rejimi: adamǵa nıshanlap atıń, kóylek reńi kórsetiledi.', phit: 'Tiydi (sınaw)! Anıqlanǵan kóylek reńi:', over: 'Oyın tamam', again: 'Qayta oynaw', hit: 'Tiydi!', kill: 'Shıǵardıń!', miss: 'Tiymedi', hurt: 'Saǵan tiydi!', shield: 'Qorǵanıs bar',
    loadai: 'Jasalma intellekt júklenbekte...', aiok: 'Kamera tayın.', ainot: 'Avtomatik tabıw islemedi: nıshandı tańlap atıń.',
    nocam: 'Kamera ashılmadı. Sayt HTTPS arqalı ashılıwı hám kameraǵa ruqsat berilgen bolıwı kerek.',
    no_room: 'Bunday bólme joq.', in_progress: 'Oyın baslanıp ketken.', full: 'Bólme toltı.', color_taken: 'Bul reń bos emes.', need: 'Atıńdı jaz.' },
  en: { tagline: 'Shoot your friends through your camera. Real world, real players.', name: 'Your name', shirt: 'Your shirt color', create: 'Create room', join: 'Join',
    roomcode: 'Room code', start: 'Start game', wait: 'Waiting for friends. You need at least 2 players.', down: 'You were hit. Back in a few seconds...',
    practice: 'Practice alone', exit: 'Exit', phint: 'Practice mode: aim at a person and shoot, their shirt color is shown.', phit: 'Practice hit! Detected shirt color:', over: 'Game over', again: 'Play again', hit: 'Hit!', kill: 'Knocked out!', miss: 'Miss', hurt: 'You got hit!', shield: 'Shielded',
    loadai: 'Loading person detection...', aiok: 'Detection ready.', ainot: 'Auto-detect unavailable: pick your target by name.',
    nocam: 'Camera unavailable. Open the site over HTTPS and allow camera access.',
    no_room: 'No such room.', in_progress: 'Game already started.', full: 'Room is full.', color_taken: 'That color is taken.', need: 'Enter your name.' },
};
let lang = localStorage.getItem('lang') || 'kaa';
const tr = (k) => T[lang][k] || k;
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach((e) => (e.textContent = tr(e.dataset.t)));
  document.querySelectorAll('#langs button').forEach((b) => b.classList.toggle('sel', b.dataset.l === lang));
}
document.querySelectorAll('#langs button').forEach((b) => (b.onclick = () => { lang = b.dataset.l; localStorage.setItem('lang', lang); applyLang(); renderLobby(); }));

const socket = io();
let practice = false, myColor = localStorage.getItem('color') || 'red', S = null, myId = null, detector = null, stream = null, target = null, shield = false;
$('#name').value = localStorage.getItem('name') || '';

const show = (id) => { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id)); };
const say = (k) => ($('#msg').textContent = k ? tr(k) : '');

function drawSwatches(taken = []) {
  $('#swatches').innerHTML = '';
  COLORS.forEach((c) => {
    const b = document.createElement('button');
    b.className = 'sw' + (c === myColor ? ' sel' : '') + (taken.includes(c) && c !== myColor ? ' taken' : '');
    b.style.background = `var(--c-${c})`; b.setAttribute('aria-label', c);
    b.onclick = () => { myColor = c; localStorage.setItem('color', c); drawSwatches(taken); if (S) socket.emit('set_color', c); };
    $('#swatches').appendChild(b);
  });
}
drawSwatches();

const info = () => {
  const name = $('#name').value.trim();
  if (!name) { say('need'); return null; }
  localStorage.setItem('name', name); return { name, color: myColor };
};
$('#create').onclick = () => { const i = info(); if (i) socket.emit('create_room', i); };
$('#join').onclick = () => { const i = info(); if (i) socket.emit('join_room', { ...i, code: $('#code').value }); };
$('#start').onclick = () => socket.emit('start_game');
$('#again').onclick = () => show('lobby');

socket.on('err', (e) => { say(e); if (e === 'color_taken' && S) drawSwatches(S.players.map((p) => p.color)); });
socket.on('joined', ({ id }) => { myId = id; say(''); show('lobby'); loadAI(); });
socket.on('state', (s) => { S = s; renderLobby(); renderGame(); });
socket.on('countdown', async (n) => {
  practice = false; $('#game').classList.remove('practice'); show('game'); await startCam();
  const c = $('#count'); c.classList.add('on');
  for (let i = n; i > 0; i--) { c.textContent = i; await new Promise((r) => setTimeout(r, 1000)); }
  c.classList.remove('on');
});
socket.on('shot_result', (r) => { if (r.shield) toast(tr('shield')); else if (!r.hit) toast(tr('miss')); else toast(r.kill ? tr('kill') : tr('hit'), 'var(--hot)'); });
socket.on('got_hit', (r) => { $('#flash').classList.remove('on'); void $('#flash').offsetWidth; $('#flash').classList.add('on'); navigator.vibrate && navigator.vibrate(r.dead ? [200, 80, 200] : 120); beep(120, 'sawtooth', 0.2); toast(tr('hurt'), 'var(--red)'); if (r.dead) $('#down').classList.add('on'); });
socket.on('respawn', () => $('#down').classList.remove('on'));
socket.on('game_over', (rank) => {
  stopCam(); show('over');
  $('#rank').innerHTML = rank.map((p) => `<li><span class="dot" style="display:inline-block;background:var(--c-${p.color})"></span> <b>${esc(p.name)}</b> — ${p.score} (${p.kills}/${p.deaths})</li>`).join('');
});
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function renderLobby() {
  if (!S) return;
  $('#roomcode').textContent = S.code;
  $('#plist').innerHTML = S.players.map((p) => `<li><span class="dot" style="background:var(--c-${p.color})"></span>${esc(p.name)}${p.id === S.host ? ' ★' : ''}</li>`).join('');
  const host = S.host === myId;
  $('#start').style.display = host ? '' : 'none';
  $('#start').disabled = S.players.length < 2;
  $('#wait').style.display = host && S.players.length >= 2 ? 'none' : '';
  drawSwatches(S.players.map((p) => p.color));
}

// ---------- game HUD ----------
let tick = null;
function renderGame() {
  if (!S) return;
  const me = S.players.find((p) => p.id === myId);
  if (!me) return;
  $('#hp i').style.width = me.hp + '%';
  $('#hp i').style.background = me.hp > 50 ? 'var(--c-green)' : me.hp > 25 ? 'var(--c-orange)' : 'var(--c-red)';
  $('#myscore').textContent = me.score;
  $('#board').innerHTML = [...S.players].sort((a, b) => b.score - a.score).map((p) => `<div><span class="dot" style="background:var(--c-${p.color});width:12px;height:12px"></span>${esc(p.name)} ${p.score}</div>`).join('');
  if (!detector) {
    $('#picks').innerHTML = '';
    S.players.filter((p) => p.id !== myId && p.alive).forEach((p) => {
      const b = document.createElement('button'); b.textContent = p.name; b.style.borderLeft = `10px solid var(--c-${p.color})`;
      if (target === p.id) b.classList.add('sel'); b.onclick = () => { target = p.id; renderGame(); }; $('#picks').appendChild(b);
    });
  } else $('#picks').innerHTML = '';
  clearInterval(tick);
  tick = setInterval(() => { const s = Math.max(0, Math.ceil((S.endsAt - Date.now()) / 1000)); if (practice) return; $('#timer').textContent = S.phase === 'playing' ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '–:––'; }, 250);
}
function toast(t, c = '#fff') { const e = $('#toast'); e.textContent = t; e.style.color = c; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
let actx; function beep(ms, type = 'square', vol = 0.15) { try { actx = actx || new AudioContext(); const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(type === 'square' ? 900 : 160, actx.currentTime); o.frequency.exponentialRampToValueAtTime(80, actx.currentTime + ms / 1000); g.gain.value = vol; g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + ms / 1000); o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + ms / 1000); } catch (e) {} }

// ---------- camera + AI ----------
async function loadAI() {
  if (detector || !window.cocoSsd) { if (!window.cocoSsd) $('#ai').textContent = tr('ainot'); return; }
  $('#ai').textContent = tr('loadai');
  try { detector = await cocoSsd.load({ base: 'lite_mobilenet_v2' }); $('#ai').textContent = tr('aiok'); }
  catch (e) { $('#ai').textContent = tr('ainot'); }
}
async function startCam() {
  if (stream) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 960 } }, audio: false });
    $('#cam').srcObject = stream; await $('#cam').play();
    try { navigator.wakeLock && navigator.wakeLock.request('screen'); } catch (e) {}
    loop();
  } catch (e) { toast(tr('nocam')); }
}
function stopCam() { running = false; stream && stream.getTracks().forEach((t) => t.stop()); stream = null; }

let people = [], running = false, loopId = 0;
const vid = $('#cam'), ov = $('#ov'), ctx = ov.getContext('2d');
function geo() { const W = innerWidth, H = innerHeight, vw = vid.videoWidth, vh = vid.videoHeight, k = Math.max(W / vw, H / vh); return { W, H, vw, vh, k, ox: (W - vw * k) / 2, oy: (H - vh * k) / 2 }; }
async function loop() {
  const id = ++loopId; running = true;
  while (running && id === loopId) {
    if (detector && vid.videoWidth) {
      try {
        const r = await detector.detect(vid, 6, 0.5);
        people = r.filter((d) => d.class === 'person').map((d) => ({ x: d.bbox[0], y: d.bbox[1], w: d.bbox[2], h: d.bbox[3] }));
      } catch (e) { people = []; }
      draw();
    }
    await new Promise((r) => setTimeout(r, 90));
  }
}
function underCrosshair() {
  const g = geo(), cx = (g.W / 2 - g.ox) / g.k, cy = (g.H / 2 - g.oy) / g.k;
  return people.find((p) => cx > p.x - p.w * 0.05 && cx < p.x + p.w * 1.05 && cy > p.y && cy < p.y + p.h) || null;
}
function draw() {
  const g = geo(); ov.width = g.W; ov.height = g.H; ctx.lineWidth = 3; ctx.strokeStyle = '#ffb703';
  const hit = underCrosshair();
  people.forEach((p) => {
    const X = p.x * g.k + g.ox, Y = p.y * g.k + g.oy;
    ctx.strokeRect(X, Y, p.w * g.k, p.h * g.k);
    if (practice) { const c = shirtColor(p); ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--c-' + c); ctx.beginPath(); ctx.arc(X + 14, Y + 16, 9, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.strokeStyle = '#ffb703'; ctx.fillStyle = '#fff'; ctx.font = '14px sans-serif'; ctx.fillText(c, X + 30, Y + 21); }
  });
  $('#reticle').classList.toggle('lock', !!hit); $('#fire').classList.toggle('lock', !!hit);
}
// Shirt color of a detected person (torso area) -> one of the 8 palette names.
const cvs = document.createElement('canvas'); cvs.width = cvs.height = 16; const cx2 = cvs.getContext('2d', { willReadFrequently: true });
function shirtColor(p) {
  cx2.drawImage(vid, p.x + p.w * 0.3, p.y + p.h * 0.2, p.w * 0.4, p.h * 0.3, 0, 0, 16, 16);
  const d = cx2.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4; r /= n * 255; g /= n * 255; b /= n * 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx, s = mx ? (mx - mn) / mx : 0;
  if (v < 0.22) return 'black';
  if (s < 0.2) return v > 0.5 ? 'white' : 'black';
  let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
  h = (h * 60 + 360) % 360;
  return h < 15 || h >= 340 ? 'red' : h < 40 ? 'orange' : h < 70 ? 'yellow' : h < 170 ? 'green' : h < 260 ? 'blue' : 'purple';
}
function kick() {
  for (const [el, cls] of [[$('#gun'), 'shot'], [$('#reticle'), 'kick'], [$('#fire'), 'pulse']]) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
}
function shoot() {
  if (practice) {
    kick(); beep(90); navigator.vibrate && navigator.vibrate(25);
    const p = detector && underCrosshair();
    if (!detector) toast(tr('loadai')); else if (!p) toast(tr('miss')); else { const c = shirtColor(p); toast(tr('phit') + ' ' + c, `var(--c-${c})`); beep(120, 'sawtooth', 0.2); }
    return;
  }
  if (!S || S.phase !== 'playing') return;
  kick(); beep(90); navigator.vibrate && navigator.vibrate(25);
  if (detector) { const p = underCrosshair(); socket.emit('shoot', p ? { color: shirtColor(p) } : {}); }
  else socket.emit('shoot', { targetId: target });
}
// press = one shot; hold = automatic fire
let auto = null; const fireBtn = $('#fire');
const stopAuto = () => { clearInterval(auto); auto = null; fireBtn.classList.remove('down'); };
fireBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); fireBtn.classList.add('down'); shoot(); clearInterval(auto); auto = setInterval(shoot, 470); });
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => fireBtn.addEventListener(ev, stopAuto));
function startPractice() {
  practice = true; $('#game').classList.add('practice'); $('#down').classList.remove('on'); $('#count').classList.remove('on');
  $('#timer').textContent = 'TEST'; $('#pinfo').textContent = tr('phint'); show('game'); startCam(); loadAI();
}
$('#practice').onclick = startPractice; $('#test').onclick = startPractice;
$('#exit').onclick = () => { stopCam(); practice = false; $('#game').classList.remove('practice'); show(S ? 'lobby' : 'home'); };
applyLang();
