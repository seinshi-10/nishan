// Nishan server: rooms, players, authoritative health/score. Run: node server.js
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'black'];
const CFG = { maxPlayers: 8, hp: 100, dmg: 25, fireGapMs: 450, respawnMs: 5000, shieldMs: 3000, roundSec: 180, countdownSec: 3 };

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
const server = http.createServer(app);
const io = new Server(server);
const rooms = new Map();

const newCode = () => {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join(''); } while (rooms.has(c));
  return c;
};
const cleanName = (n) => String(n || '').replace(/[<>]/g, '').trim().slice(0, 14) || 'Player';
const publicState = (r) => ({
  code: r.code, phase: r.phase, host: r.host, endsAt: r.endsAt,
  players: [...r.players.values()].map((p) => ({
    id: p.id, name: p.name, color: p.color, hp: p.hp, alive: p.alive,
    score: p.score, kills: p.kills, deaths: p.deaths,
  })),
});
const push = (r) => io.to(r.code).emit('state', publicState(r));

function endGame(r) {
  if (r.phase !== 'playing') return;
  r.phase = 'over';
  clearTimeout(r.timer);
  const ranking = [...r.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.score - a.score)
    .map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, kills: p.kills, deaths: p.deaths }));
  io.to(r.code).emit('game_over', ranking);
  push(r);
}

io.on('connection', (socket) => {
  let room = null;
  const me = () => room && room.players.get(socket.id);

  function join(code, name, color) {
    const r = rooms.get(code);
    if (!r) return socket.emit('err', 'no_room');
    if (r.phase === 'playing') return socket.emit('err', 'in_progress');
    if (r.players.size >= CFG.maxPlayers) return socket.emit('err', 'full');
    if (!COLORS.includes(color) || [...r.players.values()].some((p) => p.color === color)) return socket.emit('err', 'color_taken');
    room = r;
    socket.join(code);
    r.players.set(socket.id, { id: socket.id, name: cleanName(name), color, hp: CFG.hp, alive: true, shieldUntil: 0, lastShot: 0, score: 0, kills: 0, deaths: 0 });
    if (!r.host) r.host = socket.id;
    r.phase = r.phase === 'over' ? 'lobby' : r.phase;
    socket.emit('joined', { code, id: socket.id });
    push(r);
  }

  socket.on('create_room', ({ name, color }) => {
    const code = newCode();
    rooms.set(code, { code, phase: 'lobby', host: null, players: new Map(), endsAt: 0, timer: null });
    join(code, name, color);
  });
  socket.on('join_room', ({ code, name, color }) => join(String(code || '').toUpperCase().trim(), name, color));

  socket.on('set_color', (color) => {
    const p = me();
    if (!p || room.phase === 'playing') return;
    if (!COLORS.includes(color) || [...room.players.values()].some((q) => q.color === color && q.id !== p.id)) return socket.emit('err', 'color_taken');
    p.color = color; push(room);
  });

  socket.on('start_game', () => {
    if (!room || room.host !== socket.id || room.phase === 'playing' || room.players.size < 2) return;
    room.phase = 'countdown';
    for (const p of room.players.values()) Object.assign(p, { hp: CFG.hp, alive: true, score: 0, kills: 0, deaths: 0, shieldUntil: 0 });
    io.to(room.code).emit('countdown', CFG.countdownSec);
    push(room);
    const r = room;
    setTimeout(() => {
      if (!rooms.has(r.code) || r.phase !== 'countdown') return;
      r.phase = 'playing';
      r.endsAt = Date.now() + CFG.roundSec * 1000;
      r.timer = setTimeout(() => endGame(r), CFG.roundSec * 1000);
      push(r);
    }, CFG.countdownSec * 1000);
  });

  // Client says: I fired. color = shirt color of the person under my crosshair (or null),
  // targetId = manual pick (fallback/test mode when AI detection is unavailable).
  socket.on('shoot', ({ color, targetId } = {}) => {
    const s = me();
    if (!s || room.phase !== 'playing' || !s.alive) return;
    const now = Date.now();
    if (now - s.lastShot < CFG.fireGapMs) return;
    s.lastShot = now;
    const others = [...room.players.values()].filter((p) => p.id !== s.id && p.alive);
    let t = null;
    if (targetId) t = others.find((p) => p.id === targetId);
    else if (color) t = others.find((p) => p.color === color) || (others.length === 1 ? others[0] : null);
    if (!t) return socket.emit('shot_result', { hit: false });
    if (now < t.shieldUntil) return socket.emit('shot_result', { hit: false, shield: true });
    t.hp = Math.max(0, t.hp - CFG.dmg);
    s.score += 10;
    let kill = false;
    if (t.hp === 0) {
      kill = true; t.alive = false; t.deaths++; s.kills++; s.score += 50;
      const r = room;
      setTimeout(() => {
        if (r.phase !== 'playing' || !r.players.has(t.id)) return;
        Object.assign(t, { hp: CFG.hp, alive: true, shieldUntil: Date.now() + CFG.shieldMs });
        io.to(t.id).emit('respawn'); push(r);
      }, CFG.respawnMs);
    }
    socket.emit('shot_result', { hit: true, kill, target: t.name });
    io.to(t.id).emit('got_hit', { by: s.name, hp: t.hp, dead: kill });
    push(room);
  });

  socket.on('disconnect', () => {
    if (!room) return;
    room.players.delete(socket.id);
    if (room.players.size === 0) { clearTimeout(room.timer); rooms.delete(room.code); return; }
    if (room.host === socket.id) room.host = room.players.keys().next().value;
    if (room.phase !== 'lobby' && room.players.size < 2) endGame(room);
    push(room);
  });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) server.listen(PORT, () => console.log(`Nishan running on http://localhost:${PORT}`));
module.exports = { server, CFG };
