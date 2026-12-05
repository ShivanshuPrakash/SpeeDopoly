/* The race screen: 3D (or flat) board, HUD, dock, animation queue, deeds, properties, cards, jail, winner. */
import { S, Sh, $, $$, html, esc, sleep, money, send, carDef, carOf, toast, ICONS } from './store.js';
import { openModal, closeModal, refreshLive, openRules, isOpen } from './modal.js';
import { createView2D } from './view2d.js';

const { BOARD, GROUPS, LIMITS, COLORS } = Sh;
let built = false, view = null, readyResolve = null, ready = null, camMode = localStorage.getItem('speedo-cam') || 'follow';
let running = false, dlEnd = null, focusOverride = null, lastTurnPid = null, shownWinner = false, dockKey = '';
const aq = [];
const myP = () => S.st && S.st.players.find(p => p.id === S.me.id);
const pById = id => S.st && S.st.players.find(p => p.id === id);
const tileInfo = i => BOARD[i];

/* =============== lifecycle =============== */
export function enter() {
  if (built) return;
  built = true; shownWinner = false; lastTurnPid = null; dockKey = '';
  ready = new Promise(r => { readyResolve = r; });
  $('#screen-game').innerHTML = `
  <div class="game" id="game">
    <div class="stage" id="stage"></div>
    <div class="vignette"></div>
    <header class="hud-top">
      <div class="brand">SPEEDO<span>POLY</span></div>
      <button class="pill" id="h-code" title="Copy invite link"><span>ROOM</span><b>${esc(S.st.code)}</b>${ICONS.copy}</button>
      <div class="grow"></div>
      <div class="tools">
        <button class="ibtn" id="h-cam" aria-label="Camera"></button>
        <button class="ibtn" id="h-zin" aria-label="Zoom in">${ICONS.plus}</button>
        <button class="ibtn" id="h-zout" aria-label="Zoom out">${ICONS.minus}</button>
        <button class="ibtn txt" id="h-view" aria-label="Switch 2D or 3D"></button>
        <button class="ibtn" id="h-snd" aria-label="Sound"></button>
        <button class="ibtn" id="h-help" aria-label="How to play" title="How to play">${ICONS.help}</button>
        <button class="ibtn" id="h-leave" aria-label="Leave race" title="Leave race">${ICONS.exit}</button>
      </div>
    </header>
    <section class="turncard glass" id="turncard">
      <div class="tc-main">
        <div class="tc-car" id="tc-car"></div>
        <div class="tc-text"><span class="tc-label" id="tc-label"></span><b id="tc-name"></b></div>
        <div class="dice" id="dice">${dieHTML()}${dieHTML()}</div>
        <div class="tc-time" id="tc-time"></div>
      </div>
      <div class="tc-loc" id="tc-loc"></div>
      <div class="tc-bar"><i id="tc-bar"></i></div>
    </section>
    <aside class="rail" id="rail"></aside>
    <div class="offer-wrap" id="offer"></div>
    <section class="dock glass" id="dock"></section>
    <section class="feed" id="feed" aria-live="polite"></section>
  </div>`;
  $('#h-code').onclick = async () => { const url = `${location.origin}${location.pathname}?room=${S.st.code}`; try { await navigator.clipboard.writeText(url); toast('Invite link copied'); } catch { toast(url); } };
  $('#h-help').onclick = openRules;
  $('#h-leave').onclick = confirmLeave;
  $('#h-zin').onclick = () => view && view.zoom(-1);
  $('#h-zout').onclick = () => view && view.zoom(1);
  $('#h-cam').onclick = () => { camMode = camMode === 'follow' ? 'overview' : 'follow'; localStorage.setItem('speedo-cam', camMode); view && view.setCamera(camMode); camLabel(); };
  $('#h-view').onclick = switchView;
  $('#h-snd').onclick = () => { window.Snd.toggle(); sndLabel(); window.Snd.click(); };
  camLabel(); sndLabel();
  setDice([1, 1], false);
  initView();
}
export function leave() {
  if (!built) return;
  built = false;
  if (view) { try { view.dispose(); } catch { /* already gone */ } view = null; S.view = null; }
  aq.length = 0; running = false; closeModal();
  $('#screen-game').innerHTML = '';
}
const camLabel = () => { const b = $('#h-cam'); if (b) { b.innerHTML = ICONS.cam; b.title = camMode === 'follow' ? 'Camera: following the car (click for board view)' : 'Camera: board view (click to follow the car)'; b.classList.toggle('on', camMode === 'follow'); } };
const sndLabel = () => { const b = $('#h-snd'); if (b) b.innerHTML = window.Snd.on ? ICONS.sound : ICONS.mute; };
const viewLabel = () => { const b = $('#h-view'); if (b && view) { b.textContent = view.kind === '3d' ? '3D' : '2D'; b.title = view.kind === '3d' ? 'Switch to the flat board' : 'Switch to the 3D board'; } };

async function initView(kind) {
  const host = $('#stage'); if (!host) return;
  const pref = kind || new URLSearchParams(location.search).get('view') || localStorage.getItem('speedo-view') || '3d';
  let v = null;
  if (pref !== '2d') {
    try {
      const mod = await Promise.race([import('./view3d.js'), new Promise((_, rej) => setTimeout(() => rej(new Error('3D module timed out')), 12000))]);
      v = await mod.createView3D(host, { onTileClick: openDeed });
    } catch (e) { console.warn('3D board unavailable, using the flat board:', e); host.innerHTML = ''; if (pref === '3d' && !kind) toast('3D view is unavailable here. Using the flat board.'); }
  }
  if (!v) v = createView2D(host, { onTileClick: openDeed });
  if (!built) { v.dispose(); return; }
  view = v; S.view = v; v.onStep = onStep; v.setCamera(camMode);
  v.setState(S.st); v.setFocus(focusPid()); viewLabel();
  if (readyResolve) { readyResolve(); readyResolve = null; }
}
async function switchView() {
  if (!view) return;
  const next = view.kind === '3d' ? '2d' : '3d';
  localStorage.setItem('speedo-view', next);
  view.dispose(); view = null; S.view = null;
  await initView(next);
}
const focusPid = () => focusOverride || (S.st.turn && S.st.phase === 'playing' ? S.st.turn.pid : S.me.id);

/* =============== state =============== */
export function onState(prev) {
  const st = S.st;
  if (!built) return;
  dlEnd = st.dlMs != null ? Date.now() + st.dlMs : null;
  const pid = st.turn ? st.turn.pid : null;
  if (pid !== lastTurnPid) {
    focusOverride = null;
    if (pid === S.me.id && st.turn.phase === 'roll' && !(prev && prev.turn && prev.turn.pid === pid)) { window.Snd.turn(); toast('Your turn. Roll the dice.'); }
    lastTurnPid = pid;
  }
  if (view) { view.setState(st); view.setFocus(focusPid()); }
  renderAll();
  if (st.phase === 'ended') showWinner();
}
function renderAll() {
  if (!built || !S.st) return;
  renderTurn(); renderRail(); renderDock(); renderFeed(); refreshLive();
}

/* =============== turn card, dice, location =============== */
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
function dieHTML() {
  let f = '';
  for (let v = 1; v <= 6; v++) { let cells = ''; for (let c = 1; c <= 9; c++) cells += PIPS[v].includes(c) ? `<i class="${v === 1 ? 'r' : ''}"></i>` : '<span></span>'; f += `<div class="f f${v}">${cells}</div>`; }
  return `<div class="die-wrap"><div class="die">${f}</div></div>`;
}
const FACE = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
const dieRot = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
function setDice(vals, spin = true) {
  $$('#dice .die').forEach((d, i) => {
    const [rx, ry] = FACE[vals[i]] || [0, 0];
    if (spin) { dieRot[i].x += 360 * (2 + Math.floor(Math.random() * 2)); dieRot[i].y += 360 * (2 + Math.floor(Math.random() * 2)); }
    d.style.transition = spin ? '' : 'none';
    d.style.transform = `rotateX(${dieRot[i].x + rx}deg) rotateY(${dieRot[i].y + ry}deg)`;
  });
}
let statusLock = null;
function renderTurn() {
  const st = S.st, T = st.turn; if (!T) return;
  const p = pById(T.pid); if (!p) return;
  $('#tc-car').innerHTML = carOf(p);
  $('#tc-name').textContent = p.id === S.me.id ? `${p.name} (you)` : p.name;
  const label = statusLock || (T.phase === 'roll' ? (p.id === S.me.id ? 'YOUR TURN' : 'ON THE GRID') : T.phase === 'buy' ? 'DECIDING' : T.phase === 'wait' ? 'DRIVING' : 'PLAYING');
  $('#tc-label').textContent = label;
  updateWhere();
}
function updateWhere() {
  if (!view || !S.st) return;
  const pid = focusPid(), w = view.where(pid), p = pById(pid); if (!w || !p) return;
  const t = tileInfo(w.jailed ? 10 : w.idx), s = S.st.props[t.i], o = s && pById(s.owner);
  let line = '';
  if (t.type === 'prop') line = `${GROUPS[t.group].label} set · ${money(t.price)} · ${o ? 'Owned by ' + esc(o.name) : 'For sale'}`;
  else if (t.type === 'garage' || t.type === 'util') line = `${t.type === 'garage' ? 'Garage' : 'Utility'} · ${money(t.price)} · ${o ? 'Owned by ' + esc(o.name) : 'For sale'}`;
  else if (t.type === 'tax') line = `Pay ${money(t.amount)}`;
  else if (t.type === 'chance' || t.type === 'pit') line = 'Draws a card';
  else if (t.type === 'jail') line = w.jailed ? 'Locked up' : 'Just visiting';
  else if (t.type === 'gotojail') line = 'Straight to jail';
  else if (t.type === 'go') line = 'Collect $200 when you pass';
  else line = 'Free space';
  const col = t.group ? GROUPS[t.group].color : '#8a8f9b';
  const el = $('#tc-loc'); if (!el) return;
  const k = t.i + line + col; if (el.dataset.k === k) return; el.dataset.k = k;
  el.innerHTML = `<span class="pin">${ICONS.pin}</span><i class="swatch" style="background:${col}"></i><b>${esc(t.name)}</b><span>${line}</span>`;
}
function onStep(pid, idx) { if (pid === focusPid()) updateWhere(); }

/* =============== players rail, feed =============== */
const lastCash = {};
function renderRail() {
  const st = S.st, T = st.turn;
  $('#rail').innerHTML = st.players.map(p => {
    const owned = Object.values(st.props).filter(x => x.owner === p.id).length;
    const dir = lastCash[p.id] != null && lastCash[p.id] !== p.cash ? (p.cash > lastCash[p.id] ? 'up' : 'down') : ''; lastCash[p.id] = p.cash;
    return `<button class="pcard ${T && T.pid === p.id && !p.bankrupt ? 'turn' : ''} ${p.bankrupt ? 'out' : ''}" data-pid="${p.id}" style="--tc:${p.color}">
      <span class="pc-car">${carOf(p)}</span>
      <span class="pc-info"><b>${esc(p.name)}${p.id === S.me.id ? ' <em>you</em>' : ''}</b><small>${p.bankrupt ? 'Bankrupt' : `${owned} ${owned === 1 ? 'property' : 'properties'}${p.jailed ? ' · Jail' : ''}${p.jailCards ? ' · free card' : ''}${p.connected ? '' : ' · away'}`}</small></span>
      <span class="pc-cash ${dir}">${money(p.cash)}</span></button>`;
  }).join('');
  $$('#rail .pcard').forEach(b => b.onclick = () => { focusOverride = b.dataset.pid === focusPid() && focusOverride ? null : b.dataset.pid; if (view) view.setFocus(focusPid()); updateWhere(); });
  setTimeout(() => $$('.pc-cash.up,.pc-cash.down').forEach(e => e.classList.remove('up', 'down')), 900);
}
let lastLog = 0;
function renderFeed() {
  const log = S.st.log.slice(-5);
  $('#feed').innerHTML = log.map((l, i) => `<div class="fl" style="opacity:${0.35 + 0.65 * (i + 1) / log.length}">${esc(l)}</div>`).join('');
  lastLog = S.st.log.length;
}

/* =============== dock (all the player's actions, fixed positions) =============== */
function canBuildSomething(p) { return Object.keys(S.st.props).some(i => S.st.props[i].owner === p.id && !Sh.buildError(S.st.props, p.id, p.cash, Number(i))); }
function renderDock() {
  const st = S.st, T = st.turn, me = myP(), dock = $('#dock'), offer = $('#offer'); if (!T || !me) return;
  const cur = pById(T.pid), mine = T.pid === S.me.id, auto = st.settings.endMode === 'auto';
  const glow = mine && ['roll', 'post'].includes(T.phase) && canBuildSomething(me);
  const key = [st.phase, T.pid, T.phase, T.again, T.offer && T.offer.idx, me.jailed, me.jailCards, me.cash >= LIMITS.jailFine, me.bankrupt, glow, auto, cur.connected, st.dlMs != null].join('|');
  if (key === dockKey) return;
  dockKey = key;
  let main = '', extra = '', off = '';
  if (st.phase === 'ended') main = '<div class="dock-msg">The race is over.</div>';
  else if (me.bankrupt) main = '<div class="dock-msg">You are out of the race. Enjoy the finish.</div>';
  else if (!mine) main = `<div class="dock-msg"><span class="pulse"></span>${esc(cur.name)} is playing${cur.connected ? '' : ' (away)'}…</div>`;
  else if (T.phase === 'roll') {
    main = `<button class="btn gold xl" id="a-roll">${me.jailed ? 'Roll for doubles' : 'Roll dice'}</button>`;
    if (me.jailed) extra = `<button class="btn" id="a-pay" ${me.cash < LIMITS.jailFine ? 'disabled' : ''}>Pay ${money(LIMITS.jailFine)}</button><button class="btn" id="a-card" ${me.jailCards ? '' : 'disabled'}>Use free card</button>`;
  } else if (T.phase === 'buy') {
    const t = tileInfo(T.offer.idx);
    main = `<button class="btn gold xl" id="a-buy">Buy · ${money(T.offer.price)}</button>`;
    extra = `<button class="btn" id="a-pass">Pass</button>`;
    off = `<div class="offer glass">${deedHTML(t.i)}</div>`;
  } else if (T.phase === 'post') {
    const again = T.again && !me.jailed;
    main = `<button class="btn gold xl" id="a-end">${again ? 'Roll again' : auto ? 'End turn now' : 'End turn'}</button>`;
    extra = auto ? `<span class="dock-note">${again ? 'Doubles! You roll again shortly.' : 'Your turn ends automatically…'}</span>` : '';
  } else main = '<div class="dock-msg">…</div>';
  dock.innerHTML = `<div class="dock-time ${st.dlMs != null ? 'on' : ''}"><i id="dock-bar"></i><span id="dock-sec"></span></div>
    <div class="dock-main">${main}</div><div class="dock-extra">${extra}</div>
    <div class="dock-sub"><button class="btn ghost ${glow ? 'glow' : ''}" id="a-col">${ICONS.home}<span>Properties${glow ? ' · you can build' : ''}</span></button><button class="btn ghost" id="a-rules">${ICONS.help}<span>Rules</span></button></div>`;
  offer.innerHTML = off;
  const on = (id, f) => { const e = $(id); if (e) e.onclick = () => { window.Snd.click(); f(); }; };
  on('#a-roll', () => send({ t: 'roll' })); on('#a-pay', () => send({ t: 'jailPay' })); on('#a-card', () => send({ t: 'jailCard' }));
  on('#a-buy', () => send({ t: 'buy' })); on('#a-pass', () => send({ t: 'pass' })); on('#a-end', () => send({ t: 'end' }));
  on('#a-col', openCollection); on('#a-rules', openRules);
  bindDeeds(offer);
}
// countdown (bar in the dock + seconds on the turn card)
let lastSec = -1;
setInterval(() => {
  const st = S.st; if (!built || !st) return;
  const bar = $('#dock-bar'), sec = $('#dock-sec'), tb = $('#tc-bar'), tt = $('#tc-time');
  if (dlEnd == null || !st.turn) { if (tt) tt.textContent = ''; if (tb) tb.style.width = '0'; return; }
  const left = Math.max(0, dlEnd - Date.now()), total = (st.settings.timer || 1) * 1000 * (st.turn.phase === 'post' ? 2 : 1), pct = Math.min(100, left / total * 100), s = Math.ceil(left / 1000);
  if (bar) bar.style.width = pct + '%'; if (sec) sec.textContent = s + 's'; if (tb) tb.style.width = pct + '%';
  if (tt) { tt.textContent = s + 's'; tt.classList.toggle('low', s <= 5); }
  if (bar) bar.parentElement.classList.toggle('low', s <= 5);
  if (s !== lastSec) { lastSec = s; if (s <= 5 && s > 0 && st.turn.pid === S.me.id) window.Snd.click(); }
}, 200);

/* =============== animation queue =============== */
function enqueue(fn) { aq.push(fn); if (!running) runQueue(); }
async function runQueue() {
  running = true;
  await ready;
  while (aq.length) { try { await aq.shift()(); } catch (e) { console.error(e); } }
  running = false; statusLock = null;
  if (view && S.st) { view.sync(); renderAll(); }
}
export function onAnim(m) {
  if (!built && m.k !== 'start') return;
  switch (m.k) {
    case 'start': window.Snd.turn(); break;
    case 'dice': enqueue(async () => { statusLock = 'ROLLING'; renderTurn(); window.Snd.dice(); setDice(m.dice, true); await sleep(1300); statusLock = null; renderTurn(); }); break;
    case 'move': enqueue(async () => { statusLock = 'DRIVING'; renderTurn(); window.Snd.rev(.7); await view.drive(m.pid, m.path, !!m.reverse); const last = m.path[m.path.length - 1]; if (view) view.flashTile(last); statusLock = null; renderTurn(); }); break;
    case 'jail': enqueue(() => playJail(m.pid)); break;
    case 'card': enqueue(() => showCard(m)); break;
    case 'cash': if (view) view.floatCash(m.pid, m.amt); if (m.pid === S.me.id) window.Snd.cash(m.amt > 0); break;
    case 'bankrupt': enqueue(async () => { const p = pById(m.pid); toast(`${p ? p.name : 'A driver'} is bankrupt`, 'bad'); window.Snd.slam(); await sleep(500); }); break;
    case 'set': { const p = pById(m.pid); toast(`${p ? p.name : ''} completed the ${GROUPS[m.group].label} set`); break; }
    case 'build': if (view) view.flashTile(m.idx); window.Snd.card(); break;
    case 'win': window.Snd.win(); break;
    case 'missed': { const p = pById(m.pid); toast(`${p ? p.name : 'A driver'} ran out of time and misses the turn`, 'bad'); window.Snd.slam(); break; }
  }
}

/* =============== card reveal, jail, winner =============== */
async function showCard(m) {
  const ov = $('#card-ov'), p = pById(m.pid), fx = m.fx || {}, name = m.deck === 'chance' ? 'CHANCE' : 'PIT STOP';
  statusLock = 'DRAWING A CARD'; renderTurn();
  ov.innerHTML = `<div class="cscene ${m.deck}"><div class="cwho">${p ? esc(p.name) : 'Driver'} drew a card</div>
    <div class="cflip"><div class="cback"><span class="cmark">${m.deck === 'chance' ? '?' : '◎'}</span><em>${name}</em></div><div class="cfront"><em>${name}</em><p>${esc(m.text)}</p></div></div>
    <div class="cres ${fx.tone || ''}"><b>${esc(fx.big || '')}</b><span>${esc(fx.sub || '')}</span></div></div>`;
  ov.classList.add('open'); window.Snd.card();
  await sleep(1900);
  if (fx.tone === 'good') window.Snd.win(); else if (fx.tone === 'bad') window.Snd.slam(); else window.Snd.rev(.8);
  await sleep(2300);
  ov.classList.remove('open');
  await sleep(300); ov.innerHTML = '';
}
async function playJail(pid) {
  const p = pById(pid), ov = $('#jail-ov'), name = p ? esc(p.name) : 'Driver', threeD = view && view.kind === '3d';
  statusLock = 'BUSTED'; renderTurn();
  ov.innerHTML = `<div class="siren"></div>${threeD ? '' : `<div class="cop">${window.carSVG('porsche', { color: '#f3f5fa', cop: true })}</div>`}
    <div class="bars">${'<i></i>'.repeat(14)}</div><div class="busted">BUSTED</div><div class="sub">${name} goes to jail</div>`;
  ov.style.animation = 'none'; void ov.offsetWidth; ov.style.animation = '';
  ov.classList.add('open'); window.Snd.siren();
  const overlay = (async () => { await sleep(1150); document.body.classList.add('shake'); window.Snd.slam(); setTimeout(() => document.body.classList.remove('shake'), 450); await sleep(2150); })();
  await Promise.all([overlay, view.jail(pid)]);
  ov.classList.remove('open'); ov.innerHTML = '';
}
function showWinner() {
  if (shownWinner) return; shownWinner = true;
  const w = pById(S.st.winner), host = S.st.hostId === S.me.id;
  const conf = Array.from({ length: 60 }, () => `<i style="left:${Math.random() * 100}vw;background:${COLORS[Math.floor(Math.random() * COLORS.length)]};animation-duration:${2.2 + Math.random() * 2.4}s;animation-delay:${-Math.random() * 3}s"></i>`).join('');
  openModal(() => `<div class="win"><span class="eyebrow">Chequered flag</span><h2 class="sheet-title">${w ? esc(w.name) : 'Nobody'} wins</h2>${w ? `<div class="win-car">${carOf(w)}</div>` : ''}
    <p class="sub">${w && w.id === S.me.id ? 'That was you. Take a bow.' : 'Better luck next race.'}</p>
    ${host ? '<button class="btn gold xl" id="rm">Rematch with the same grid</button>' : '<p class="sub">Waiting for the host to start a rematch…</p>'}
    <div style="margin-top:12px"><button class="btn ghost" id="lv">Leave</button></div><div class="confetti">${conf}</div></div>`,
    { narrow: true, noClose: true, bind: m => { const rm = $('#rm', m); if (rm) rm.onclick = () => send({ t: 'rematch' }); $('#lv', m).onclick = () => send({ t: 'leave' }); } });
}
function confirmLeave() {
  openModal(() => `<h2 class="sheet-title">Leave the race?</h2><p class="sub">Your properties return to the bank and you are out of the game.</p>
    <div class="row-btns"><button class="btn ghost" id="c-no">Stay</button><button class="btn danger" id="c-yes">Leave race</button></div>`,
    { narrow: true, bind: m => { $('#c-no', m).onclick = closeModal; $('#c-yes', m).onclick = () => { closeModal(); send({ t: 'leave' }); }; } });
}

/* =============== deeds and properties =============== */
function deedHTML(i) {
  const t = BOARD[i], s = S.st.props[i], o = s && pById(s.owner);
  const col = t.group ? GROUPS[t.group].color : '#8a8f9b';
  let body = '';
  if (t.type === 'prop') {
    const lbl = ['Rent', '1 house', '2 houses', '3 houses', '4 houses', 'Hotel'];
    body = t.rent.map((r, k) => `<div class="${s && s.houses === k ? 'cur' : ''}"><span>${lbl[k]}</span><b>${money(r)}</b></div>`).join('') + `<hr><div><span>House cost</span><b>${money(t.houseCost)}</b></div><div><span>Mortgage</span><b>${money(t.price / 2)}</b></div>`;
  } else if (t.type === 'garage') body = [1, 2, 3, 4].map(n => `<div><span>${n} garage${n > 1 ? 's' : ''}</span><b>${money(25 * 2 ** (n - 1))}</b></div>`).join('') + `<hr><div><span>Mortgage</span><b>${money(t.price / 2)}</b></div>`;
  else if (t.type === 'util') body = `<div><span>One owned</span><b>4× dice</b></div><div><span>Both owned</span><b>10× dice</b></div><hr><div><span>Mortgage</span><b>${money(t.price / 2)}</b></div>`;
  else body = `<div class="plain">${t.amount ? `Pay <b>${money(t.amount)}</b>` : esc(t.name)}</div>`;
  const kind = t.type === 'prop' ? `${GROUPS[t.group].label} set` : t.type === 'garage' ? 'Garage' : t.type === 'util' ? 'Utility' : 'Space';
  const foot = t.price ? (o ? `<span class="dot" style="background:${o.color}"></span>${esc(o.name)}${s.mortgaged ? ' · mortgaged' : ''}${s.houses ? ` · ${s.houses === 5 ? 'hotel' : s.houses + (s.houses === 1 ? ' house' : ' houses')}` : ''}` : `For sale · ${money(t.price)}`) : '';
  return `<div class="deed ${s && s.mortgaged ? 'mort' : ''}" data-deed="${i}"><div class="dhead" style="--c:${col}"><small>${kind}</small><h4>${esc(t.name)}</h4></div><div class="dbody">${body}</div><div class="dfoot">${foot}</div></div>`;
}
function bindDeeds(root) {
  $$('[data-act]', root).forEach(b => b.onclick = () => { window.Snd.click(); send({ t: b.dataset.act, idx: Number(b.dataset.idx) }); });
}
function rentNow(i) {
  const t = BOARD[i], s = S.st.props[i], P = S.st.props;
  if (t.type === 'prop') return s.houses > 0 ? t.rent[s.houses] : t.rent[0] * (Sh.groupIdx(t.group).every(j => P[j] && P[j].owner === s.owner) ? 2 : 1);
  if (t.type === 'garage') { const n = BOARD.filter(x => x.type === 'garage' && P[x.i] && P[x.i].owner === s.owner).length; return 25 * 2 ** (n - 1); }
  return null;
}
function actButtons(i, myTurn) {
  const p = myP(), t = BOARD[i], s = S.st.props[i], P = S.st.props, ok = e => myTurn && !e;
  let b = '';
  if (t.type === 'prop') {
    b += `<button class="btn" data-act="build" data-idx="${i}" ${ok(Sh.buildError(P, S.me.id, p.cash, i)) ? '' : 'disabled'}>+ House ${money(t.houseCost)}</button>`;
    b += `<button class="btn" data-act="sell" data-idx="${i}" ${ok(Sh.sellError(P, S.me.id, i)) ? '' : 'disabled'}>Sell house +${money(t.houseCost / 2)}</button>`;
  }
  b += s.mortgaged
    ? `<button class="btn" data-act="unmortgage" data-idx="${i}" ${ok(Sh.unmortgageError(P, S.me.id, p.cash, i)) ? '' : 'disabled'}>Redeem ${money(Sh.unmortgageCost(i))}</button>`
    : `<button class="btn" data-act="mortgage" data-idx="${i}" ${ok(Sh.mortgageError(P, S.me.id, i)) ? '' : 'disabled'}>Mortgage +${money(Sh.mortgageValue(i))}</button>`;
  return b;
}
function whyHTML(i, myTurn) {
  if (!myTurn) return '';
  const p = myP(), t = BOARD[i], s = S.st.props[i], P = S.st.props, why = [];
  if (t.type === 'prop' && s.houses < 5) { const e = Sh.buildError(P, S.me.id, p.cash, i); if (e) why.push('Build: ' + e); }
  if (!s.mortgaged) { const e = Sh.mortgageError(P, S.me.id, i); if (e) why.push('Mortgage: ' + e); }
  return why.length ? `<div class="pwhy">${why.join(' · ')}</div>` : '';
}
const isMyTurn = () => S.st.turn && S.st.turn.pid === S.me.id && ['roll', 'post'].includes(S.st.turn.phase);
function openDeed(i) {
  openModal(() => {
    const s = S.st.props[i], mine = s && s.owner === S.me.id, myTurn = isMyTurn();
    return `<div class="deed-stage">${deedHTML(i)}</div>${mine ? `<div class="mini">${actButtons(i, myTurn)}</div>${whyHTML(i, myTurn)}` : ''}`;
  }, { narrow: true, live: true, bind: bindDeeds });
}
let manageTab = 'manage';
function manageBody() {
  const p = myP(), myTurn = isMyTurn(), P = S.st.props;
  const mine = Object.keys(P).map(Number).filter(i => P[i].owner === S.me.id);
  const head = `<h2 class="sheet-title">Properties</h2><p class="sub">Cash in the bank <b class="gold-t">${money(p.cash)}</b></p>
    <div class="seg" style="margin:6px 0 16px"><button data-tab="manage" aria-pressed="${manageTab === 'manage'}">Build &amp; mortgage</button><button data-tab="cards" aria-pressed="${manageTab === 'cards'}">Deed cards</button></div>`;
  if (!mine.length) return head + '<p class="empty">You do not own anything yet. Land on a circuit and press Buy.</p>';
  const byGroup = {};
  for (const i of mine) { const t = BOARD[i]; (byGroup[t.group || t.type] ||= []).push(i); }
  const order = [...Object.keys(GROUPS), 'garage', 'util'].filter(k => byGroup[k]);
  let body = manageTab === 'manage' ? `<div class="helpbox"><b>How it works</b><ul>
      <li><b>+ House</b> needs every circuit of one colour. More houses, much higher rent.</li>
      <li><b>Mortgage</b> pays you half the price now. It earns no rent until you <b>Redeem</b> it.</li>
      <li>${myTurn ? 'It is your turn, so the buttons are active.' : 'You can only build or mortgage during your own turn.'}</li></ul></div>` : '';
  body += order.map(k => {
    const g = GROUPS[k], total = g ? Sh.groupIdx(k).length : (k === 'garage' ? 4 : 2), have = byGroup[k].length;
    const pips = Array.from({ length: total }, (_, n) => `<i class="${n < have ? 'on' : ''}"></i>`).join('');
    const status = have === total ? (g ? 'Full set: rent doubled, you can build' : 'Full set') : `${have} of ${total}${g ? '. Own all to build' : ''}`;
    const sh = `<div class="sethead"><b>${g ? g.label + ' set' : k === 'garage' ? 'Garages' : 'Utilities'}</b><div class="pips" style="--pip:${g ? g.color : '#8a8f9b'}">${pips}</div><small>${status}</small></div>`;
    if (manageTab === 'cards') return `<div class="setrow">${sh}<div class="cardrow">${byGroup[k].map(i => `<div class="dwrap">${deedHTML(i)}</div>`).join('')}</div></div>`;
    return `<div class="setrow">${sh}${byGroup[k].map(i => {
      const t = BOARD[i], s = P[i], col = g ? g.color : '#8a8f9b', r = rentNow(i);
      const houses = t.type === 'prop' ? (s.houses === 5 ? ' · hotel' : s.houses ? ` · ${s.houses} ${s.houses === 1 ? 'house' : 'houses'}` : ' · no houses') : '';
      return `<div class="prow ${s.mortgaged ? 'mort' : ''}"><i class="pdot" style="background:${col}"></i>
        <div class="pinfo"><b>${esc(t.name)}</b><small>${s.mortgaged ? 'Mortgaged · earns no rent' : r != null ? 'Rent now ' + money(r) : 'Rent 4× or 10× dice'}${houses}</small></div>
        <div class="pbtns">${actButtons(i, myTurn)}</div>${whyHTML(i, myTurn)}</div>`;
    }).join('')}</div>`;
  }).join('');
  return head + body;
}
function openCollection() {
  openModal(manageBody, { wide: true, live: true, bind: m => { bindDeeds(m); $$('[data-tab]', m).forEach(b => b.onclick = () => { manageTab = b.dataset.tab; refreshLive(); }); } });
}
