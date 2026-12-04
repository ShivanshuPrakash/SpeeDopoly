'use strict';
// Plays full random bot games with instant timers and checks invariants.
const assert = require('assert');
const { Room } = require('../game');
const S = require('../public/shared.js');

const origLater = Room.prototype.later;
Room.prototype.later = function (ms, fn) { return origLater.call(this, 0, fn); };

function play(seed) {
  const room = new Room('TEST');
  const bots = [];
  const n = 2 + (seed % 5);
  for (let i = 0; i < n; i++) { const p = room.addPlayer('Bot' + i); p.raw = () => {}; bots.push(p); }
  room.handle(bots[0], { t: 'start' });
  assert.strictEqual(room.phase, 'briefing');
  for (const b of bots) room.handle(b, { t: 'ready' });
  assert.strictEqual(room.phase, 'playing');
  let steps = 0;
  const tick = () => new Promise(r => setTimeout(r, 1));
  return (async () => {
    while (room.phase === 'playing' && steps++ < 6000) {
      await tick();
      const T = room.turn; if (!T) continue;
      const p = room.byId(T.pid);
      for (const q of room.players) {
        assert(q.cash >= 0, 'negative cash');
        assert(q.pos >= 0 && q.pos < 40);
      }
      for (const [i, st] of Object.entries(room.props)) {
        const o = room.byId(st.owner);
        assert(o && !o.bankrupt, 'prop owned by missing/bankrupt player ' + i);
        assert(st.houses >= 0 && st.houses <= 5);
      }
      if (T.phase === 'roll') {
        if (p.jailed && p.jailCards) room.handle(p, { t: 'jailCard' });
        else if (p.jailed && p.cash > 400 && Math.random() < 0.5) room.handle(p, { t: 'jailPay' });
        else room.handle(p, { t: 'roll' });
      } else if (T.phase === 'buy') {
        room.handle(p, { t: Math.random() < 0.85 ? 'buy' : 'pass' });
      } else if (T.phase === 'post') {
        for (const i of Object.keys(room.props)) if (room.props[i].owner === p.id && Math.random() < 0.5) room.handle(p, { t: 'build', idx: i });
        room.handle(p, { t: 'end' });
      }
    }
    return { phase: room.phase, steps, alive: room.players.filter(x => !x.bankrupt).length };
  })();
}

async function settingsTests() {
  const room = new Room('SET');
  const a = room.addPlayer('A'), b = room.addPlayer('B'); a.raw = b.raw = () => {};
  room.handle(b, { t: 'settings', timer: 30 });            // non-host is ignored
  assert.strictEqual(room.settings.timer, 0);
  room.handle(a, { t: 'settings', timer: 30, endMode: 'auto', cash: 2000 });
  assert.deepStrictEqual(room.settings, { timer: 30, endMode: 'auto', cash: 2000 });
  room.handle(a, { t: 'start' }); room.handle(a, { t: 'ready' }); room.handle(b, { t: 'forceStart' }); // only host may force
  assert.strictEqual(room.phase, 'briefing');
  room.handle(a, { t: 'forceStart' });
  assert.strictEqual(room.phase, 'playing');
  assert(room.players.every(p => p.cash === 2000));
  room.sendState();
  assert(room.dl && room.dl > Date.now(), 'roll deadline armed');
  const first = room.turn.pid;
  room.expire(room.byId(first), 'roll');                    // missed turn
  await new Promise(r => setTimeout(r, 30));
  assert.notStrictEqual(room.turn.pid, first, 'turn passes after timeout');
  room.destroy();
  // auto end: after a roll resolves the turn passes by itself
  const r2 = new Room('AUT'); const c = r2.addPlayer('C'), d = r2.addPlayer('D'); c.raw = d.raw = () => {};
  r2.settings.endMode = 'auto'; r2.handle(c, { t: 'start' }); r2.handle(c, { t: 'ready' }); r2.handle(d, { t: 'ready' });
  const cur = r2.byId(r2.turn.pid); const tc = r2.tc;
  r2.handle(cur, { t: 'roll' });
  for (let i = 0; i < 400 && r2.tc === tc; i++) {
    await new Promise(r => setTimeout(r, 10));
    const t = r2.turn;
    if (t.phase === 'buy') r2.handle(cur, { t: 'pass' });
    if (i > 20 && t.phase === 'roll' && r2.turn.dice[0] === r2.turn.dice[1]) break;   // doubles: same player rolls again
  }
  assert(r2.tc !== tc || r2.turn.phase === 'roll', 'auto end moved on or rolled again');
  r2.destroy();
  console.log('ok - settings, briefing, timer expiry and auto end');
}

(async () => {
  await settingsTests();
  let ended = 0;
  for (let s = 0; s < 12; s++) {
    const r = await play(s);
    if (r.phase === 'ended') { ended++; assert.strictEqual(r.alive, 1); }
  }
  console.log(`ok - 12 random games ran without invariant errors (${ended} reached a winner)`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
