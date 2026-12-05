'use strict';
/* Authoritative game rules. Transport-agnostic: players expose `raw(str)` to receive messages. */
const crypto = require('crypto');
const S = require('./public/shared.js');
const { BOARD, CARS, COLORS, LIMITS } = S;

const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const HEX = /^#[0-9a-f]{6}$/i;
const STEP_MS = 340;           // server wait per tile (client animates faster or equal)

const CHANCE = [
  { k: 'moveTo', idx: 0,  text: 'Advance to START. Collect $200.' },
  { k: 'moveTo', idx: 37, text: 'Take a victory lap at Monaco.' },
  { k: 'moveTo', idx: 13, text: 'Qualify at Silverstone. Pass START, collect $200.' },
  { k: 'moveTo', idx: 39, text: 'Drive to Le Mans for the 24-hour race.' },
  { k: 'cash', amt: 50,   text: 'A sponsor pays you a $50 bonus.' },
  { k: 'cash', amt: 150,  text: 'Fastest lap award. Collect $150.' },
  { k: 'cash', amt: -15,  text: 'Speeding in the pit lane. Pay $15.' },
  { k: 'back', n: 3,      text: 'Reverse three spaces.' },
  { k: 'jail',             text: 'Illegal street racing! Go directly to Jail.' },
  { k: 'jailCard',         text: 'Get Out of Jail Free. Keep it until you need it.' },
  { k: 'eachPay', amt: 50, text: 'You win the grid party. Pay each player $50.' },
];
const PIT = [
  { k: 'cash', amt: 200,  text: 'Bank error in your favour. Collect $200.' },
  { k: 'cash', amt: -50,  text: 'New tyres. Pay $50.' },
  { k: 'cash', amt: 100,  text: 'You sell a spare engine. Collect $100.' },
  { k: 'cash', amt: -100, text: 'Crash repairs. Pay $100.' },
  { k: 'cash', amt: 20,   text: 'Fuel refund. Collect $20.' },
  { k: 'eachGet', amt: 10, text: 'Pit crew bonus. Collect $10 from every player.' },
  { k: 'jailCard',         text: 'Get Out of Jail Free. Keep it until you need it.' },
  { k: 'jail',             text: 'Caught drifting in the paddock. Go directly to Jail.' },
  { k: 'moveTo', idx: 0,  text: 'Advance to START. Collect $200.' },
  { k: 'back', n: 2,       text: 'Missed the apex. Reverse two spaces.' },
];

function cardFx(c) {
  switch (c.k) {
    case 'cash': return c.amt >= 0 ? { tone: 'good', big: `+$${c.amt}`, sub: 'The bank pays you' } : { tone: 'bad', big: `−$${-c.amt}`, sub: 'You pay the bank' };
    case 'moveTo': return { tone: 'move', big: 'DRIVE TO', sub: BOARD[c.idx].name };
    case 'back': return { tone: 'bad', big: `BACK ${c.n}`, sub: 'Reverse your car' };
    case 'jail': return { tone: 'bad', big: 'JAIL', sub: 'Go directly to Jail' };
    case 'jailCard': return { tone: 'good', big: 'FREE CARD', sub: 'Use it to leave Jail' };
    case 'eachPay': return { tone: 'bad', big: `−$${c.amt} each`, sub: 'Pay every other player' };
    case 'eachGet': return { tone: 'good', big: `+$${c.amt} each`, sub: 'Collect from every player' };
  }
  return { tone: 'move', big: '', sub: '' };
}

class Room {
  constructor(code) {
    this.code = code;
    this.players = [];
    this.hostId = null;
    this.seq = 0;
    this.tc = 0;
    this.timers = new Set();
    this.touched = Date.now();
    this.settings = { timer: 0, endMode: 'manual', cash: LIMITS.startCash };
    this.dl = null; this.dlTimer = null; this.armKey = '';
    this.resetGame();
  }

  resetGame() {
    this.phase = 'lobby';
    this.props = {};
    this.turn = null;
    this.turnIdx = -1;
    this.logs = [];
    this.winner = null;
    this.decks = { chance: [], pit: [] };
    this.ready = new Set();
    this.clearDl();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  destroy() { this.clearDl(); for (const t of this.timers) clearTimeout(t); this.timers.clear(); }

  /* ---------- turn timer / auto end ---------- */
  clearDl() { if (this.dlTimer) clearTimeout(this.dlTimer); this.dlTimer = null; this.dl = null; this.armKey = ''; }
  armTimer() {
    if (this.phase !== 'playing' || !this.turn) { if (this.dlTimer) this.clearDl(); return; }
    const T = this.turn;
    const key = `${this.tc}:${T.phase}:${T.again ? 1 : 0}:${T.dice.join('')}:${T.offer ? 1 : 0}`;
    if (key === this.armKey) return;
    if (this.dlTimer) clearTimeout(this.dlTimer);
    this.dlTimer = null; this.dl = null; this.armKey = key;
    const p = this.byId(T.pid);
    if (this.settings.endMode === 'auto' && T.phase === 'post') {
      this.dlTimer = setTimeout(() => {
        if (this.armKey !== key || this.phase !== 'playing') return;
        this.endTurn(p); this.sendState();
      }, 2200);
      return;
    }
    const sec = this.settings.timer;
    if (sec > 0 && ['roll', 'buy', 'post'].includes(T.phase)) {
      const ms = (T.phase === 'post' ? sec * 2 : sec) * 1000;
      this.dl = Date.now() + ms;
      this.dlTimer = setTimeout(() => {
        if (this.armKey !== key || this.phase !== 'playing') return;
        this.expire(p, T.phase); this.sendState();
      }, ms + 50);
    }
  }
  expire(p, phase) {
    const T = this.turn;
    if (phase === 'roll') {
      this.log(`${p.name} ran out of time and misses the turn`);
      this.anim({ k: 'missed', pid: p.id });
      T.again = false; T.phase = 'wait';
      this.later(1600, () => this.nextTurn());
    } else if (phase === 'buy') {
      this.log(`${p.name} ran out of time and passed`);
      T.offer = null; T.phase = 'post';
    } else if (phase === 'post') {
      this.log(`${p.name} ran out of time. Turn ended.`);
      this.endTurn(p);
    }
  }

  /* ---------- plumbing ---------- */
  byId(id) { return this.players.find(p => p.id === id); }
  send(p, msg) { if (p.raw && p.connected) p.raw(JSON.stringify(msg)); }
  broadcast(msg) { const s = JSON.stringify(msg); for (const p of this.players) if (p.raw && p.connected) p.raw(s); }
  sendState() { this.armTimer(); this.broadcast({ t: 'state', s: this.state() }); }
  anim(o) { this.broadcast(Object.assign({ t: 'anim' }, o)); }
  log(s) { this.logs.push(s); if (this.logs.length > 60) this.logs.shift(); }
  err(p, msg) { this.send(p, { t: 'err', msg }); }
  cashFx(p, amt) { if (amt) this.anim({ k: 'cash', pid: p.id, amt }); }
  later(ms, fn) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (this.phase !== 'playing') return;
      fn();
      this.sendState();
    }, ms);
    this.timers.add(t);
  }

  pub(p) {
    return { id: p.id, name: p.name, car: p.car, color: p.color, mods: p.mods, cash: p.cash, pos: p.pos,
      jailed: p.jailed, jailCards: p.jailCards, bankrupt: p.bankrupt, connected: p.connected };
  }
  state() {
    const T = this.turn;
    return {
      code: this.code, phase: this.phase, hostId: this.hostId, winner: this.winner,
      settings: this.settings, ready: [...this.ready], dlMs: this.dl ? Math.max(0, this.dl - Date.now()) : null,
      players: this.players.map(p => this.pub(p)),
      turn: T && { pid: T.pid, phase: T.phase, doubles: T.doubles, dice: T.dice, again: T.again, offer: T.offer },
      props: this.props, log: this.logs.slice(-40),
    };
  }

  /* ---------- lobby ---------- */
  addPlayer(name) {
    if (this.phase !== 'lobby' || this.players.length >= LIMITS.maxPlayers) return null;
    const usedCars = new Set(this.players.map(p => p.car));
    const usedCols = new Set(this.players.map(p => p.color));
    const p = {
      id: 'p' + (++this.seq), token: crypto.randomBytes(12).toString('hex'),
      name: String(name || 'Driver').replace(/[<>]/g, '').trim().slice(0, 14) || 'Driver',
      car: CARS.find(c => !usedCars.has(c.id)).id,
      color: COLORS.find(c => !usedCols.has(c)) || COLORS[0],
      mods: { paint: 'none', neon: 'none' },
      cash: LIMITS.startCash, pos: 0, jailed: false, jailTurns: 0, jailCards: 0,
      bankrupt: false, connected: true, raw: null,
    };
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    return p;
  }

  customize(p, m) {
    if (this.phase !== 'lobby') return;
    if (m.car && CARS.some(c => c.id === m.car) && !this.players.some(o => o !== p && o.car === m.car)) p.car = m.car;
    if (typeof m.color === 'string' && HEX.test(m.color) && !this.players.some(o => o !== p && o.color === m.color.toLowerCase())) p.color = m.color.toLowerCase();   // team colours are unique
    const o = m.mods;
    if (o && typeof o === 'object') {
      if (o.paint === 'none' || (typeof o.paint === 'string' && HEX.test(o.paint))) p.mods.paint = o.paint;
      if (o.neon === 'none' || (typeof o.neon === 'string' && HEX.test(o.neon))) p.mods.neon = o.neon;
    }
  }

  start(p) {
    if (p.id !== this.hostId || this.phase !== 'lobby') return;
    const active = this.players.filter(x => x.connected);
    if (active.length < 2) return this.err(p, 'You need at least 2 players to start');
    this.players = shuffle(active.slice());
    for (const x of this.players) Object.assign(x, { cash: this.settings.cash, pos: 0, jailed: false, jailTurns: 0, jailCards: 0, bankrupt: false });
    this.props = {};
    this.decks = { chance: shuffle(CHANCE.map((_, i) => i)), pit: shuffle(PIT.map((_, i) => i)) };
    this.logs = [];
    this.winner = null;
    this.ready = new Set();
    this.phase = 'briefing';
    this.turnIdx = -1;
    this.begin();   // rules are optional (? button), the race starts right away
  }

  checkReady() {
    if (this.phase !== 'briefing') return;
    if (this.players.every(x => !x.connected || this.ready.has(x.id))) this.begin();
  }
  begin() {
    if (this.phase !== 'briefing') return;
    this.phase = 'playing';
    this.log('Lights out and away we go!');
    this.anim({ k: 'start' });
    this.nextTurn();
  }

  rematch(p) {
    if (p.id !== this.hostId || this.phase !== 'ended') return;
    this.players = this.players.filter(x => x.connected);
    this.resetGame();
    for (const x of this.players) Object.assign(x, { cash: this.settings.cash, pos: 0, jailed: false, jailTurns: 0, jailCards: 0, bankrupt: false });
  }

  removePlayer(p) {
    if (this.phase === 'lobby' || this.phase === 'ended' || this.phase === 'briefing') {
      this.players = this.players.filter(x => x !== p);
      if (this.hostId === p.id) this.hostId = this.players.length ? this.players[0].id : null;
      this.checkReady();
      return;
    }
    const wasTurn = this.turn && this.turn.pid === p.id;
    p.connected = false;
    if (!p.bankrupt) { this.log(`${p.name} left the race`); this.bankrupt(p, null); }
    if (this.hostId === p.id) { const h = this.players.find(x => x.connected && !x.bankrupt); if (h) this.hostId = h.id; }
    if (wasTurn && this.phase === 'playing') { this.turn.phase = 'wait'; this.later(800, () => this.nextTurn()); }
  }

  setConnected(p, on) {
    p.connected = on;
    if (!on) this.checkReady();
    if (!on && this.phase === 'playing' && this.turn && this.turn.pid === p.id) {
      const tc = this.tc;
      const check = () => this.later(on ? 0 : 30000, () => {
        if (p.connected || p.bankrupt || this.tc !== tc) return;
        if (this.turn.phase === 'wait') return check();
        this.log(`${p.name} is away. Turn skipped.`);
        this.nextTurn();
      });
      check();
    }
    this.sendState();
  }

  /* ---------- message router ---------- */
  handle(p, m) {
    this.touched = Date.now();
    switch (m.t) {
      case 'customize': this.customize(p, m); break;
      case 'start': this.start(p); break;
      case 'settings':
        if (p.id === this.hostId && this.phase === 'lobby') {
          if ([0, 15, 30, 45, 60, 90].includes(m.timer)) this.settings.timer = m.timer;
          if (['manual', 'auto'].includes(m.endMode)) this.settings.endMode = m.endMode;
          if ([1000, 1500, 2000, 3000].includes(m.cash)) this.settings.cash = m.cash;
        }
        break;
      case 'ready': if (this.phase === 'briefing') { this.ready.add(p.id); this.checkReady(); } break;
      case 'forceStart': if (p.id === this.hostId) this.begin(); break;
      case 'rematch': this.rematch(p); break;
      case 'roll': this.roll(p); break;
      case 'buy': this.buy(p); break;
      case 'pass': if (this.isTurn(p, ['buy'])) { this.turn.offer = null; this.turn.phase = 'post'; } break;
      case 'end': this.endTurn(p); break;
      case 'jailPay': this.jailPay(p); break;
      case 'jailCard': this.jailCard(p); break;
      case 'build': case 'sell': case 'mortgage': case 'unmortgage': this.manage(p, m.t, Number(m.idx)); break;
      case 'kick': {
        if (p.id !== this.hostId) break;
        const v = this.byId(m.pid);
        if (v && v !== p) { this.send(v, { t: 'kicked' }); this.removePlayer(v); if (this.phase === 'lobby') this.players = this.players.filter(x => x !== v); }
        break;
      }
    }
    this.sendState();
  }

  isTurn(p, phases) {
    return this.phase === 'playing' && this.turn && this.turn.pid === p.id && !p.bankrupt && phases.includes(this.turn.phase);
  }

  /* ---------- turn flow ---------- */
  nextTurn() {
    if (this.phase !== 'playing') return;
    const n = this.players.length;
    let i = this.turnIdx, tries = 0;
    do { i = (i + 1) % n; tries++; }
    while ((this.players[i].bankrupt || (!this.players[i].connected && tries <= n)) && tries <= n + 1);
    if (this.players[i].bankrupt) return;
    this.turnIdx = i;
    this.tc++;
    const p = this.players[i];
    this.turn = { pid: p.id, phase: 'roll', doubles: 0, dice: [0, 0], again: false, offer: null };
    this.log(`${p.name}'s turn`);
  }

  roll(p) {
    if (!this.isTurn(p, ['roll'])) return;
    const T = this.turn;
    const d = [1 + rnd(6), 1 + rnd(6)], dbl = d[0] === d[1], sum = d[0] + d[1];
    T.dice = d; T.phase = 'wait';
    this.anim({ k: 'dice', pid: p.id, dice: d });
    this.log(`${p.name} rolled ${d[0]} + ${d[1]} = ${sum}${dbl ? ' (doubles)' : ''}`);
    this.later(1500, () => {
      if (p.jailed) {
        if (dbl) {
          p.jailed = false; p.jailTurns = 0; T.again = false;
          this.log(`${p.name} rolled doubles and drove out of Jail`);
          return this.move(p, sum);
        }
        p.jailTurns++;
        if (p.jailTurns >= 3) {
          p.jailed = false; p.jailTurns = 0; T.again = false;
          this.log(`${p.name} pays the $${LIMITS.jailFine} fine and leaves Jail`);
          if (!this.charge(p, LIMITS.jailFine, null)) return this.afterBankrupt();
          return this.move(p, sum);
        }
        this.log(`${p.name} stays in Jail (${p.jailTurns}/3)`);
        T.again = false; T.phase = 'post';
        return;
      }
      if (dbl) {
        T.doubles++;
        if (T.doubles >= 3) { this.log(`${p.name} was caught speeding (3 doubles)`); return this.jail(p); }
        T.again = true;
      } else T.again = false;
      this.move(p, sum);
    });
  }

  move(p, steps) {
    const path = []; let pos = p.pos;
    for (let i = 0; i < steps; i++) { pos = (pos + 1) % 40; path.push(pos); }
    this.travel(p, path, true, () => this.land(p));
  }

  travel(p, path, forward, cb) {
    this.turn.phase = 'wait';
    const pass = forward && path.includes(0);
    p.pos = path[path.length - 1];
    this.anim({ k: 'move', pid: p.id, path, reverse: !forward });
    this.later(path.length * STEP_MS + 500, () => {
      if (pass) { p.cash += LIMITS.goBonus; this.cashFx(p, LIMITS.goBonus); this.log(`${p.name} passed START and collected $${LIMITS.goBonus}`); }
      cb();
    });
  }

  land(p) {
    const T = this.turn, tile = BOARD[p.pos];
    switch (tile.type) {
      case 'prop': case 'garage': case 'util': {
        const st = this.props[p.pos];
        if (!st) {
          if (p.cash >= tile.price) { T.phase = 'buy'; T.offer = { idx: p.pos, price: tile.price }; }
          else { this.log(`${p.name} can't afford ${tile.name}`); T.phase = 'post'; }
          return;
        }
        if (st.owner === p.id) { T.phase = 'post'; return; }
        if (st.mortgaged) { this.log(`${tile.name} is mortgaged. No rent.`); T.phase = 'post'; return; }
        const owner = this.byId(st.owner), rent = this.rent(p.pos);
        this.log(`${p.name} pays $${rent} rent to ${owner.name} at ${tile.name}`);
        if (!this.charge(p, rent, owner)) return this.afterBankrupt();
        T.phase = 'post';
        return;
      }
      case 'tax':
        this.log(`${p.name} pays $${tile.amount} (${tile.name})`);
        if (!this.charge(p, tile.amount, null)) return this.afterBankrupt();
        T.phase = 'post';
        return;
      case 'gotojail': return this.jail(p);
      case 'chance': case 'pit': return this.drawCard(p, tile.type);
      default: T.phase = 'post';
    }
  }

  rent(idx) {
    const t = BOARD[idx], st = this.props[idx];
    if (t.type === 'prop') {
      if (st.houses > 0) return t.rent[st.houses];
      const full = S.groupIdx(t.group).every(j => this.props[j] && this.props[j].owner === st.owner);
      return t.rent[0] * (full ? 2 : 1);
    }
    if (t.type === 'garage') {
      const n = BOARD.filter(x => x.type === 'garage' && this.props[x.i] && this.props[x.i].owner === st.owner).length;
      return 25 * Math.pow(2, n - 1);
    }
    const n = BOARD.filter(x => x.type === 'util' && this.props[x.i] && this.props[x.i].owner === st.owner).length;
    return (this.turn.dice[0] + this.turn.dice[1]) * (n >= 2 ? 10 : 4);
  }

  jail(p) {
    const T = this.turn;
    T.phase = 'wait'; T.again = false; T.doubles = 0;
    p.pos = 10; p.jailed = true; p.jailTurns = 0;
    this.log(`${p.name} was busted and sent to Jail`);
    this.anim({ k: 'jail', pid: p.id });
    this.later(3500, () => { T.phase = 'post'; });
  }

  drawCard(p, deck) {
    const list = deck === 'chance' ? CHANCE : PIT;
    if (!this.decks[deck].length) this.decks[deck] = shuffle(list.map((_, i) => i));
    const c = list[this.decks[deck].pop()];
    this.turn.phase = 'wait';
    this.anim({ k: 'card', deck, text: c.text, pid: p.id, fx: cardFx(c) });
    this.log(`${p.name} drew: ${c.text}`);
    this.later(4200, () => this.applyCard(p, c));
  }

  applyCard(p, c) {
    const T = this.turn;
    const others = () => this.players.filter(x => x !== p && !x.bankrupt);
    switch (c.k) {
      case 'cash':
        if (c.amt >= 0) { p.cash += c.amt; this.cashFx(p, c.amt); }
        else if (!this.charge(p, -c.amt, null)) return this.afterBankrupt();
        T.phase = 'post'; return;
      case 'moveTo': {
        const path = []; let pos = p.pos;
        do { pos = (pos + 1) % 40; path.push(pos); } while (pos !== c.idx);
        return this.travel(p, path, true, () => this.land(p));
      }
      case 'back': {
        const path = []; let pos = p.pos;
        for (let i = 0; i < c.n; i++) { pos = (pos + 39) % 40; path.push(pos); }
        return this.travel(p, path, false, () => this.land(p));
      }
      case 'jail': return this.jail(p);
      case 'jailCard': p.jailCards++; T.phase = 'post'; return;
      case 'eachPay':
        for (const o of others()) if (!this.charge(p, c.amt, o)) return this.afterBankrupt();
        T.phase = 'post'; return;
      case 'eachGet':
        for (const o of others()) this.charge(o, c.amt, p);
        if (this.phase !== 'playing') return;
        T.phase = 'post'; return;
    }
  }

  /* ---------- money ---------- */
  charge(p, amt, creditor) {
    if (p.cash < amt) this.liquidate(p, amt - p.cash);
    if (p.cash >= amt) {
      p.cash -= amt; this.cashFx(p, -amt);
      if (creditor) { creditor.cash += amt; this.cashFx(creditor, amt); }
      return true;
    }
    this.bankrupt(p, creditor);
    return false;
  }

  liquidate(p, need) {
    const mine = () => Object.keys(this.props).map(Number).filter(i => this.props[i].owner === p.id);
    let raised = 0;
    while (raised < need) {
      const dev = mine().filter(i => this.props[i].houses > 0).sort((a, b) => this.props[b].houses - this.props[a].houses);
      if (dev.length) {
        const i = dev[0], v = BOARD[i].houseCost / 2;
        this.props[i].houses--; p.cash += v; raised += v;
        this.log(`${p.name} sold a house on ${BOARD[i].name} for $${v}`);
        continue;
      }
      const free = mine().filter(i => !this.props[i].mortgaged);
      if (!free.length) break;
      const i = free[0], v = S.mortgageValue(i);
      this.props[i].mortgaged = true; p.cash += v; raised += v;
      this.log(`${p.name} mortgaged ${BOARD[i].name} for $${v}`);
    }
  }

  bankrupt(p, creditor) {
    p.bankrupt = true; p.jailed = false; p.jailCards = 0;
    this.log(`${p.name} is bankrupt!`);
    this.anim({ k: 'bankrupt', pid: p.id });
    if (creditor) { creditor.cash += p.cash; this.cashFx(creditor, p.cash); }
    p.cash = 0;
    for (const k of Object.keys(this.props)) {
      const st = this.props[k];
      if (st.owner !== p.id) continue;
      if (creditor) { st.owner = creditor.id; st.houses = 0; } else delete this.props[k];
    }
    const alive = this.players.filter(x => !x.bankrupt);
    if (alive.length <= 1) this.endGame(alive[0]);
  }

  afterBankrupt() {
    if (this.phase !== 'playing') return;
    this.turn.phase = 'wait';
    this.later(1800, () => this.nextTurn());
  }

  endGame(w) {
    this.phase = 'ended';
    this.winner = w ? w.id : null;
    if (w) this.log(`${w.name} wins the championship!`);
    this.anim({ k: 'win', pid: w && w.id });
    this.clearDl();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  /* ---------- player actions ---------- */
  buy(p) {
    if (!this.isTurn(p, ['buy'])) return;
    const { idx, price } = this.turn.offer, t = BOARD[idx];
    if (p.cash < price) return this.err(p, 'Not enough cash');
    p.cash -= price; this.cashFx(p, -price);
    this.props[idx] = { owner: p.id, houses: 0, mortgaged: false };
    this.turn.offer = null; this.turn.phase = 'post';
    this.log(`${p.name} bought ${t.name} for $${price}`);
    if (t.group && S.groupIdx(t.group).every(j => this.props[j] && this.props[j].owner === p.id)) {
      this.log(`${p.name} completed the ${S.GROUPS[t.group].label} set!`);
      this.anim({ k: 'set', pid: p.id, group: t.group });
    }
  }

  endTurn(p) {
    if (!this.isTurn(p, ['post'])) return;
    const T = this.turn;
    if (T.again && !p.jailed) { T.phase = 'roll'; T.again = false; this.log(`${p.name} rolls again`); }
    else this.nextTurn();
  }

  jailPay(p) {
    if (!this.isTurn(p, ['roll']) || !p.jailed) return;
    if (p.cash < LIMITS.jailFine) return this.err(p, 'Not enough cash for the fine');
    this.charge(p, LIMITS.jailFine, null);
    p.jailed = false; p.jailTurns = 0;
    this.log(`${p.name} paid $${LIMITS.jailFine} to leave Jail`);
  }

  jailCard(p) {
    if (!this.isTurn(p, ['roll']) || !p.jailed || p.jailCards < 1) return;
    p.jailCards--; p.jailed = false; p.jailTurns = 0;
    this.log(`${p.name} used a Get Out of Jail Free card`);
  }

  manage(p, kind, i) {
    if (!this.isTurn(p, ['roll', 'post'])) return this.err(p, 'You can only manage on your own turn');
    if (!(i >= 0 && i < 40)) return;
    const t = BOARD[i], st = this.props[i];
    let e;
    if (kind === 'build') {
      e = S.buildError(this.props, p.id, p.cash, i);
      if (!e) { st.houses++; p.cash -= t.houseCost; this.cashFx(p, -t.houseCost); this.log(`${p.name} built on ${t.name}`); this.anim({ k: 'build', idx: i }); }
    } else if (kind === 'sell') {
      e = S.sellError(this.props, p.id, i);
      if (!e) { st.houses--; p.cash += t.houseCost / 2; this.cashFx(p, t.houseCost / 2); this.log(`${p.name} sold a house on ${t.name}`); }
    } else if (kind === 'mortgage') {
      e = S.mortgageError(this.props, p.id, i);
      if (!e) { st.mortgaged = true; p.cash += S.mortgageValue(i); this.cashFx(p, S.mortgageValue(i)); this.log(`${p.name} mortgaged ${t.name}`); }
    } else {
      e = S.unmortgageError(this.props, p.id, p.cash, i);
      if (!e) { st.mortgaged = false; p.cash -= S.unmortgageCost(i); this.cashFx(p, -S.unmortgageCost(i)); this.log(`${p.name} unmortgaged ${t.name}`); }
    }
    if (e) this.err(p, e);
  }
}

module.exports = { Room, CHANCE, PIT };
