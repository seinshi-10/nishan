// Server logic test: 2 players, room, start, shoot until a knockout. Run: npm test
const { io } = require('socket.io-client');
const { server, CFG } = require('./server');
const assert = require('assert');
server.listen(0, async () => {
  const url = 'http://localhost:' + server.address().port;
  const a = io(url), b = io(url);
  const once = (s, e) => new Promise((r) => s.once(e, r));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  a.emit('create_room', { name: 'Ali', color: 'red' });
  const { code } = await once(a, 'joined');
  b.emit('join_room', { code, name: 'Bek', color: 'red' });
  assert.strictEqual(await once(b, 'err'), 'color_taken');
  b.emit('join_room', { code, name: 'Bek', color: 'blue' });
  await once(b, 'joined');
  a.emit('start_game');
  await wait((CFG.countdownSec + 0.5) * 1000);
  let last, kills = 0;
  a.on('shot_result', (r) => { last = r; if (r.kill) kills++; });
  for (let i = 0; i < 4; i++) { a.emit('shoot', { color: 'blue' }); await wait(CFG.fireGapMs + 50); }
  assert.ok(last.hit && last.kill && kills === 1, 'four hits should knock out');
  a.emit('shoot', { color: 'blue' }); await wait(CFG.fireGapMs + 50);
  assert.strictEqual(last.hit, false, 'dead players cannot be hit');
  console.log('all tests passed'); process.exit(0);
});
