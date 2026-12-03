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

(async () => {
  let ended = 0;
  for (let s = 0; s < 12; s++) {
    const r = await play(s);
    if (r.phase === 'ended') { ended++; assert.strictEqual(r.alive, 1); }
  }
  console.log(`ok - 12 random games ran without invariant errors (${ended} reached a winner)`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
