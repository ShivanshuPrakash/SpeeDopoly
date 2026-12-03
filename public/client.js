(() => {
'use strict';
const { BOARD, CARS, COLORS, NEONS, RIMS, STRIPES, GROUPS, LIMITS } = Shared;
const $ = (s, r = document) => r.querySelector(s);
const html = h => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const money = n => '$' + Math.round(n).toLocaleString('en-US');
const carDef = id => CARS.find(c => c.id === id) || CARS[0];
const carOf = (p, extra) => carSVG(p.car, Object.assign({ color: p.color }, p.mods, extra));

/* =============== connection =============== */
let ws, st = null, me = { id: null, code: null };
const store = {
  get() { try { return JSON.parse(localStorage.getItem('speedo')); } catch { return null; } },
  set(v) { localStorage.setItem('speedo', JSON.stringify(v)); },
  clear() { localStorage.removeItem('speedo'); },
};
const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => {
    $('#conn').classList.add('hidden');
    const s = store.get();
    if (s) send({ t: 'resume', code: s.code, token: s.token });
  };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    ({ joined: onJoined, state: onState, anim: onAnim, err: onErr, noresume: onNoResume, kicked: onKicked, left: onLeft }[m.t] || (() => {}))(m);
  };
  ws.onclose = () => { $('#conn').classList.remove('hidden'); setTimeout(connect, 1500); };
}
setInterval(() => send({ t: 'ping' }), 20000);

function onJoined(m) { me = { id: m.id, code: m.code }; store.set({ code: m.code, token: m.token, id: m.id }); }
function onNoResume() { store.clear(); st = null; show('home'); }
function onKicked() { toast('The host removed you from the room', 'bad'); resetToHome(); }
function onLeft() { resetToHome(); }
function onErr(m) {
  if (m.fatal) { $('#home-err').textContent = m.msg; return; }
  toast(m.msg, 'bad');
}
function resetToHome() { store.clear(); st = null; me = { id: null, code: null }; boardBuilt = false; lobbyBuilt = false; closeModal(); show('home'); }

function show(name) {
  for (const s of ['home', 'lobby', 'game']) $('#screen-' + s).classList.toggle('hidden', s !== name);
}
function toast(text, kind) {
  const t = html(`<div class="toast ${kind || ''}">${esc(text)}</div>`);
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

/* =============== home =============== */
(function home() {
  const roadCars = $('#road-cars');
  CARS.slice(0, 5).forEach((c, i) => {
    const d = document.createElement('div');
    d.className = 'rc';
    d.style.cssText = `top:${i % 2 ? 66 : 20}px;animation-duration:${5 + i * 1.3}s;animation-delay:${-i * 1.7}s`;
    d.innerHTML = carSVG(c.id, { color: COLORS[(i * 3) % COLORS.length], stripe: i % 2 ? 'single' : 'none', spoiler: i === 2 });
    roadCars.appendChild(d);
  });
  const nameEl = $('#name');
  nameEl.value = localStorage.getItem('speedo-name') || '';
  const getName = () => {
    const n = nameEl.value.trim();
    if (!n) { $('#home-err').textContent = 'Pick a driver name first'; nameEl.focus(); return null; }
    localStorage.setItem('speedo-name', n); $('#home-err').textContent = ''; return n;
  };
  $('#btn-create').onclick = () => { const n = getName(); if (n) { Snd.click(); send({ t: 'create', name: n }); } };
  $('#btn-join').onclick = () => {
    const n = getName(); if (!n) return;
    const c = $('#code').value.trim().toUpperCase();
    if (c.length !== 4) { $('#home-err').textContent = 'Room codes have 4 letters'; return; }
    Snd.click(); send({ t: 'join', code: c, name: n });
  };
  $('#home-form').addEventListener('submit', e => { e.preventDefault(); $('#btn-join').click(); });
  const q = new URLSearchParams(location.search).get('room');
  if (q) $('#code').value = q.toUpperCase().slice(0, 4);
})();

/* =============== state router =============== */
let boardBuilt = false, lobbyBuilt = false;
function myP() { return st && st.players.find(p => p.id === me.id); }

function onState(m) {
  const prev = st;
  st = m.s;
  me.code = st.code;
  if (st.phase !== 'ended') shownWinner = false;
  if (st.phase === 'lobby') {
    if (boardBuilt) { boardBuilt = false; closeModal(); }
    show('lobby'); renderLobby();
  } else {
    if (!boardBuilt) buildGame();
    show('game'); renderGame(prev);
  }
}

/* =============== lobby / garage =============== */
function buildLobby() {
  const root = $('#screen-lobby');
  root.innerHTML = `
  <header class="topbar">
    <div class="logo">SPEEDO<span>POLY</span></div>
    <div class="sp"></div>
    <div class="roomcode">Room <b id="rc"></b><button class="btn sm" id="copy">Copy invite link</button></div>
    <button class="btn sm ghost" id="leave">Leave</button>
  </header>
  <main class="garage">
    <section class="bay">
      <div class="pad"><div class="preview" id="prev"></div></div>
      <div class="carname"><b id="cname"></b><span id="ctag"></span></div>
    </section>
    <section class="tune">
      <h3>Pick your car</h3><div class="cargrid" id="cargrid"></div>
      <h3>Paint</h3>
      <div class="swatches" id="paint"></div>
      <h3>Livery</h3>
      <div class="row">
        <div class="seg" id="stripe"></div>
        <div class="seg" id="spoiler"><button data-v="0">No spoiler</button><button data-v="1">Spoiler</button></div>
      </div>
      <h3>Underglow</h3><div class="swatches" id="neon"></div>
      <h3>Rims</h3><div class="swatches" id="rims"></div>
    </section>
    <aside class="grid">
      <h3>On the grid <span id="count"></span></h3>
      <ul id="roster"></ul>
      <div class="startbox"><button class="btn primary" id="start">Start race</button><p class="hint" id="hint"></p></div>
    </aside>
  </main>`;
  $('#rc').textContent = st.code;
  $('#copy').onclick = async () => {
    const url = `${location.origin}${location.pathname}?room=${st.code}`;
    try { await navigator.clipboard.writeText(url); toast('Invite link copied'); } catch { toast(url); }
  };
  $('#leave').onclick = () => send({ t: 'leave' });
  $('#start').onclick = () => { Snd.click(); send({ t: 'start' }); };

  $('#cargrid').onclick = e => { const b = e.target.closest('.cc'); if (b && !b.disabled) { Snd.click(); send({ t: 'customize', car: b.dataset.id }); } };
  const mods = () => Object.assign({}, myP().mods);
  $('#paint').onclick = e => { const b = e.target.closest('.sw'); if (b) send({ t: 'customize', color: b.dataset.v }); };
  let ct = 0;
  $('#paint').addEventListener('input', e => {
    if (e.target.type !== 'color') return;
    const now = Date.now(); if (now - ct < 90) return; ct = now;
    send({ t: 'customize', color: e.target.value });
  });
  $('#paint').addEventListener('change', e => { if (e.target.type === 'color') send({ t: 'customize', color: e.target.value }); });
  $('#stripe').onclick = e => { const b = e.target.closest('button'); if (b) send({ t: 'customize', mods: Object.assign(mods(), { stripe: b.dataset.v }) }); };
  $('#spoiler').onclick = e => { const b = e.target.closest('button'); if (b) send({ t: 'customize', mods: Object.assign(mods(), { spoiler: b.dataset.v === '1' }) }); };
  $('#neon').onclick = e => { const b = e.target.closest('.sw'); if (b) send({ t: 'customize', mods: Object.assign(mods(), { neon: b.dataset.v }) }); };
  $('#rims').onclick = e => { const b = e.target.closest('.sw'); if (b) send({ t: 'customize', mods: Object.assign(mods(), { rims: b.dataset.v }) }); };

  $('#stripe').innerHTML = STRIPES.map(s => `<button data-v="${s}">${{ none: 'Plain', single: 'Racing stripe', double: 'Twin stripes' }[s]}</button>`).join('');
  $('#paint').innerHTML = COLORS.map(c => `<button class="sw" data-v="${c}" style="background:${c}" aria-label="Paint ${c}"></button>`).join('') + '<input type="color" id="custom" aria-label="Custom paint colour">';
  $('#neon').innerHTML = NEONS.map(c => `<button class="sw ${c === 'none' ? 'none' : ''}" data-v="${c}" style="${c === 'none' ? '' : 'background:' + c}" aria-label="Underglow ${c}"></button>`).join('');
  $('#rims').innerHTML = Object.entries(RIMS).map(([k, c]) => `<button class="sw" data-v="${k}" style="background:${c}" aria-label="${k} rims"></button>`).join('');
  lobbyBuilt = true;
}

function renderLobby() {
  if (!lobbyBuilt) buildLobby();
  const p = myP(); if (!p) return;
  const taken = new Set(st.players.filter(o => o.id !== p.id).map(o => o.car));
  $('#cargrid').innerHTML = CARS.map(c => {
    const dis = taken.has(c.id);
    return `<button class="cc" data-id="${c.id}" aria-pressed="${p.car === c.id}" ${dis ? 'disabled' : ''}>${carSVG(c.id, { color: p.car === c.id ? p.color : '#5b648f', stripe: 'none' })}<span>${esc(c.name)}</span>${dis ? '<em class="taken">taken</em>' : ''}</button>`;
  }).join('');
  $('#prev').innerHTML = carOf(p);
  $('#cname').textContent = carDef(p.car).name;
  $('#ctag').textContent = carDef(p.car).tag;
  document.querySelectorAll('#paint .sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === p.color)));
  const cust = $('#custom'); if (cust && document.activeElement !== cust) cust.value = p.color;
  document.querySelectorAll('#stripe button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === p.mods.stripe)));
  document.querySelectorAll('#spoiler button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === '1') === p.mods.spoiler)));
  document.querySelectorAll('#neon .sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === p.mods.neon)));
  document.querySelectorAll('#rims .sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === p.mods.rims)));

  $('#count').textContent = `(${st.players.length}/${LIMITS.maxPlayers})`;
  const host = st.hostId === me.id;
  $('#roster').innerHTML = st.players.map(o => `
    <li class="${o.id === me.id ? 'me' : ''}">
      ${carOf(o)}
      <div><b>${esc(o.name)}</b>${o.id === st.hostId ? '<span class="tag">HOST</span>' : ''}${o.connected ? '' : '<span class="tag off">AWAY</span>'}<small>${esc(carDef(o.car).name)}</small></div>
      ${host && o.id !== me.id ? `<button class="btn sm danger" data-kick="${o.id}" aria-label="Remove ${esc(o.name)}">✕</button>` : ''}
    </li>`).join('');
  $('#roster').onclick = e => { const b = e.target.closest('[data-kick]'); if (b) send({ t: 'kick', pid: b.dataset.kick }); };
  const start = $('#start');
  start.disabled = !host || st.players.length < 2;
  start.style.display = host ? '' : 'none';
  $('#hint').textContent = host
    ? (st.players.length < 2 ? 'Share the invite link. You need at least 2 drivers.' : 'Everyone ready? Start when the grid is full.')
    : 'Waiting for the host to start the race…';
}

/* =============== board =============== */
const W = [1.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6], TOT = 12.2;
const CUM = W.map((_, i) => W.slice(0, i).reduce((a, b) => a + b, 0));
const CEN = W.map((w, i) => CUM[i] + w / 2);
const LANE = 1.34;

function gridPos(i) {
  if (i <= 10) return { col: 10 - i, row: 10 };
  if (i <= 19) return { col: 0, row: 10 - (i - 10) };
  if (i <= 30) return { col: i - 20, row: 0 };
  return { col: 10, row: i - 30 };
}
const sideOf = i => (i % 10 === 0 ? 'c' : ['b', 'l', 't', 'r'][Math.floor(i / 10)]);

function tileHTML(t) {
  const { col, row } = gridPos(t.i), side = sideOf(t.i);
  const corner = side === 'c';
  let inner;
  if (corner) {
    inner = `<div class="cn"><div class="ico">${t.icon}</div><div>${esc(t.name)}</div></div>${t.type === 'jail' ? '<div class="cell"></div>' : ''}`;
  } else {
    const color = t.group ? GROUPS[t.group].color : '#3a4486';
    const showIco = t.type !== 'prop';
    const price = t.price ? money(t.price) : t.amount ? money(t.amount) : '';
    inner = `<div class="band" style="background:${color}"></div><div class="lb">${showIco ? `<div class="ico">${t.icon}</div>` : ''}<div class="nm">${esc(t.name)}</div>${price ? `<div class="pr">${price}</div>` : ''}</div><div class="lane"></div>`;
  }
  return `<div class="tile ${corner ? 'corner' : 'side-' + side} t-${t.type}" data-i="${t.i}" style="grid-row:${row + 1};grid-column:${col + 1}">${inner}</div>`;
}

const tokens = {}, disp = {};
let dieRot = [{ x: 0, y: 0 }, { x: 0, y: 0 }];

function buildGame() {
  const root = $('#screen-game');
  root.innerHTML = `
  <div class="game" id="game">
    <div class="stagewrap" id="stagewrap">
      <div class="hud">
        <button class="btn" id="b-tilt" title="Toggle 3D tilt">3D view</button>
        <button class="btn" id="b-zin" aria-label="Zoom in">+</button>
        <button class="btn" id="b-zout" aria-label="Zoom out">−</button>
        <button class="btn" id="b-snd">Sound on</button>
        <button class="btn" id="b-col">My garage</button>
      </div>
      <div class="stage"><div class="frame" id="frame"><div class="board" id="board">
        ${BOARD.map(tileHTML).join('')}
        <div class="center">
          <div class="c-logo">SPEEDO<span>POLY</span></div>
          <div class="dice" id="dice">${[0, 1].map(() => dieHTML()).join('')}</div>
          <div class="c-status" id="cstatus"></div>
          <div class="cardpop hidden" id="cardpop"></div>
        </div>
        <div class="cars" id="cars"></div>
      </div></div></div>
    </div>
    <aside class="side">
      <div class="pl" id="pl"></div>
      <div class="actions" id="actions"></div>
      <div class="logbox" id="log" aria-live="polite"></div>
      <button class="btn sm ghost" id="b-leave">Leave race</button>
    </aside>
  </div>`;
  const game = $('#game');
  let tilt = true, zoom = 1;
  $('#b-tilt').onclick = () => { tilt = !tilt; game.style.setProperty('--tilt', tilt ? '38deg' : '0deg'); $('#b-tilt').textContent = tilt ? '3D view' : 'Flat view'; };
  $('#b-zin').onclick = () => { zoom = Math.min(2.2, zoom + .2); game.style.setProperty('--zoom', zoom); };
  $('#b-zout').onclick = () => { zoom = Math.max(.5, zoom - .2); game.style.setProperty('--zoom', zoom); };
  $('#b-snd').textContent = Snd.on ? 'Sound on' : 'Sound off';
  $('#b-snd').onclick = () => { $('#b-snd').textContent = Snd.toggle() ? 'Sound on' : 'Sound off'; Snd.click(); };
  $('#b-col').onclick = () => openCollection();
  $('#b-leave').onclick = () => { if (confirm('Leave the race? You will be bankrupted.')) send({ t: 'leave' }); };
  $('#board').addEventListener('click', e => { const t = e.target.closest('.tile'); if (t) openDeed(Number(t.dataset.i)); });

  for (const k of Object.keys(tokens)) delete tokens[k];
  for (const k of Object.keys(disp)) delete disp[k];
  const layer = $('#cars');
  for (const p of st.players) {
    const el = document.createElement('div');
    el.className = 'car';
    el.dataset.pid = p.id;
    el.style.setProperty('--step', (carDef(p.car).speed) + 's');
    el.style.setProperty('--glow', p.mods.neon !== 'none' ? p.mods.neon : p.color + 'aa');
    el.innerHTML = carOf(p);
    layer.appendChild(el);
    tokens[p.id] = el;
    disp[p.id] = { idx: p.pos, jailed: p.jailed, ang: 0, init: false };
  }
  boardBuilt = true;
  dieRot = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  setDice([1, 1], false);
  renderCars();
  requestAnimationFrame(() => { renderCars(); });
}

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
function dieHTML() {
  let f = '';
  for (let v = 1; v <= 6; v++) {
    let cells = '';
    for (let c = 1; c <= 9; c++) cells += PIPS[v].includes(c) ? `<i class="${v === 1 ? 'r' : ''}"></i>` : '<span></span>';
    f += `<div class="f f${v}">${cells}</div>`;
  }
  return `<div class="die-wrap"><div class="die">${f}</div></div>`;
}
const FACE = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
function setDice(vals, spin = true) {
  document.querySelectorAll('#dice .die').forEach((d, i) => {
    const [rx, ry] = FACE[vals[i]] || [0, 0];
    if (spin) { dieRot[i].x += 360 * (2 + Math.floor(Math.random() * 2)); dieRot[i].y += 360 * (2 + Math.floor(Math.random() * 2)); }
    d.style.transition = spin ? '' : 'none';
    d.style.transform = `rotateX(${dieRot[i].x + rx}deg) rotateY(${dieRot[i].y + ry}deg)`;
  });
}

/* ----- car placement ----- */
const HEAD = [270, 0, 90, 180];
function slotXY(idx, jailed) {
  if (jailed) return { x: 0.62, y: TOT - 0.62, h: 0 };
  const side = sideOf(idx), seg = Math.floor(idx / 10) % 4;
  const { col, row } = gridPos(idx);
  if (idx === 10) return { x: 1.28, y: TOT - 1.2, h: 0 };
  if (side === 'c') return { x: CEN[col], y: CEN[row], h: HEAD[seg] };
  if (side === 'b') return { x: CEN[col], y: TOT - LANE, h: HEAD[0] };
  if (side === 'l') return { x: LANE, y: CEN[row], h: HEAD[1] };
  if (side === 't') return { x: CEN[col], y: LANE, h: HEAD[2] };
  return { x: TOT - LANE, y: CEN[row], h: HEAD[3] };
}
const SLOTS = [[0, 0], [.27, 0], [-.27, 0], [0, .34], [.27, .34], [-.27, .34], [0, -.34], [.27, -.34]];

function renderCars() {
  if (!st) return;
  const groups = {};
  for (const p of st.players) {
    const d = disp[p.id]; if (!d) continue;
    (groups[d.idx + (d.jailed ? 'j' : '')] ||= []).push(p);
  }
  const turnPid = st.turn && st.phase === 'playing' ? st.turn.pid : null;
  for (const list of Object.values(groups)) {
    list.forEach((p, k) => {
      const d = disp[p.id], el = tokens[p.id]; if (!el) return;
      const s = slotXY(d.idx, d.jailed);
      const [al, pe] = SLOTS[k % SLOTS.length];
      const r = s.h * Math.PI / 180;
      const x = s.x + al * Math.sin(r) + pe * Math.cos(r);
      const y = s.y - al * Math.cos(r) + pe * Math.sin(r);
      if (!d.init) { d.ang = s.h; d.init = true; el.style.transition = 'none'; requestAnimationFrame(() => { el.style.transition = ''; }); }
      const delta = ((s.h - d.ang + 540) % 360) - 180;
      d.ang += delta;
      el.style.left = (x / TOT * 100) + '%';
      el.style.top = (y / TOT * 100) + '%';
      el.style.transform = `translate(-50%,-50%) rotate(${d.ang}deg)`;
      el.classList.toggle('active', p.id === turnPid && !p.bankrupt);
      el.classList.toggle('jailed', d.jailed);
      el.classList.toggle('gone', p.bankrupt);
    });
  }
}

function syncPositions() {
  for (const p of st.players) { const d = disp[p.id]; if (d) { d.idx = p.pos; d.jailed = p.jailed; } }
  renderCars();
}

/* =============== animation queue =============== */
const aq = []; let running = false;
function enqueue(fn) { aq.push(fn); if (!running) runQueue(); }
async function runQueue() {
  running = true;
  while (aq.length) { try { await aq.shift()(); } catch (e) { console.error(e); } }
  running = false;
  if (st && boardBuilt) { syncPositions(); renderGame(null, true); }
}

function onAnim(m) {
  if (!boardBuilt && m.k !== 'start') return;
  switch (m.k) {
    case 'start': Snd.turn(); break;
    case 'dice': enqueue(async () => { const p = pById(m.pid); setStatusText(`${p ? esc(p.name) : ''} rolls…`); Snd.dice(); setDice(m.dice, true); await sleep(1300); setStatusText(`${m.dice[0]} + ${m.dice[1]} = <b>${m.dice[0] + m.dice[1]}</b>${m.dice[0] === m.dice[1] ? ' doubles!' : ''}`); }); break;
    case 'move': enqueue(() => animateMove(m.pid, m.path)); break;
    case 'jail': enqueue(() => playJail(m.pid)); break;
    case 'card': enqueue(() => showCard(m)); break;
    case 'cash': floatCash(m.pid, m.amt); break;
    case 'bankrupt': enqueue(async () => { const p = pById(m.pid); toast(`${p ? p.name : 'A driver'} is bankrupt!`, 'bad'); Snd.slam(); await sleep(600); }); break;
    case 'set': { const p = pById(m.pid); toast(`${p ? p.name : ''} completed the ${GROUPS[m.group].label} set!`); break; }
    case 'build': { const t = document.querySelector(`.tile[data-i="${m.idx}"]`); if (t) { t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); } Snd.card(); break; }
    case 'win': Snd.win(); break;
  }
}
const pById = id => st && st.players.find(p => p.id === id);
function setStatusText(h) { const s = $('#cstatus'); if (s) s.innerHTML = h; }

async function animateMove(pid, path) {
  const d = disp[pid], el = tokens[pid], p = pById(pid);
  if (!d || !el) return;
  const step = carDef(p.car).speed * 1000;
  d.jailed = false;
  el.classList.add('moving');
  Snd.rev(path.length * step / 1000);
  for (const idx of path) {
    d.idx = idx; renderCars();
    if (document.querySelector('.game') && $('#stagewrap').scrollWidth > $('#stagewrap').clientWidth + 4) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    await sleep(step);
  }
  el.classList.remove('moving');
  const tile = document.querySelector(`.tile[data-i="${path[path.length - 1]}"]`);
  if (tile) { tile.classList.remove('flash'); void tile.offsetWidth; tile.classList.add('flash'); }
}

function floatCash(pid, amt) {
  const el = tokens[pid]; if (!el || !amt) return;
  const f = document.createElement('div');
  f.className = 'fx ' + (amt > 0 ? 'up' : 'down');
  f.textContent = (amt > 0 ? '+' : '−') + money(Math.abs(amt));
  f.style.left = el.style.left; f.style.top = el.style.top;
  $('#cars').appendChild(f);
  setTimeout(() => f.remove(), 1700);
  if (pid === me.id) Snd.cash(amt > 0);
}

async function showCard(m) {
  const pop = $('#cardpop'); if (!pop) return;
  const p = pById(m.pid);
  pop.className = 'cardpop';
  pop.innerHTML = `<div class="card ${m.deck}"><b>${m.deck === 'chance' ? 'Chance' : 'Pit Stop'}</b><p>${esc(m.text)}</p></div>`;
  setStatusText(`${p ? esc(p.name) : ''} drew a card`);
  Snd.card();
  await sleep(2300);
  pop.classList.add('out');
  await sleep(350);
  pop.className = 'cardpop hidden';
}

async function playJail(pid) {
  const p = pById(pid), d = disp[pid];
  const ov = $('#jail-ov');
  const name = p ? esc(p.name) : 'Driver';
  ov.innerHTML = `<div class="siren"></div><div class="cop">${carSVG('porsche', { color: '#f3f5fa', cop: true })}</div>
    <div class="bars">${'<i></i>'.repeat(14)}</div><div class="busted">BUSTED!</div><div class="sub">${name} goes to Jail</div>`;
  ov.style.animation = 'none'; void ov.offsetWidth; ov.style.animation = '';
  ov.classList.remove('hidden');
  Snd.siren();
  await sleep(1150);
  document.body.classList.add('shake'); Snd.slam();
  setTimeout(() => document.body.classList.remove('shake'), 450);
  await sleep(450);
  if (d) { d.idx = 10; d.jailed = true; renderCars(); }
  setStatusText(`${name} is behind bars`);
  await sleep(1900);
  ov.classList.add('hidden'); ov.innerHTML = '';
}

/* =============== game rendering =============== */
function renderGame(prev, fromQueue) {
  if (!st || !boardBuilt) return;
  if (!running) syncPositions();
  const turnChanged = !prev || !prev.turn || !st.turn || prev.turn.pid !== st.turn.pid;
  renderTiles();
  renderPlayers(prev);
  renderActions();
  renderLog();
  renderModal();
  if (st.phase === 'ended') showWinner();
  else if (!fromQueue && st.turn && turnChanged && st.turn.pid === me.id && st.turn.phase === 'roll') { Snd.turn(); toast('Your turn. Roll the dice!'); }
  if (!running && st.turn && st.turn.phase !== 'wait') {
    const p = pById(st.turn.pid);
    if (p) setStatusDefault(p);
  }
}
function setStatusDefault(p) {
  if (running) return;
  const t = st.turn;
  const txt = t.phase === 'roll' ? `${esc(p.name)} to roll` : t.phase === 'buy' ? `${esc(p.name)} is deciding…` : `${esc(p.name)}'s move`;
  setStatusText(`${carOf(p)} ${txt}`);
}

function renderTiles() {
  document.querySelectorAll('.tile').forEach(el => {
    const i = Number(el.dataset.i), s = st.props[i], t = BOARD[i];
    if (!t.price) return;
    const o = s && pById(s.owner);
    el.classList.toggle('owned', !!o);
    el.classList.toggle('mortg', !!(s && s.mortgaged));
    if (o) el.style.setProperty('--own', o.color);
    const band = el.querySelector('.band');
    if (band && t.type === 'prop') {
      const h = s ? s.houses : 0;
      const want = h === 5 ? '<i class="h hotel"></i>' : '<i class="h"></i>'.repeat(h);
      if (band.dataset.h !== want) { band.innerHTML = want; band.dataset.h = want; }
    }
  });
}

const lastCash = {};
function renderPlayers(prev) {
  const T = st.turn;
  $('#pl').innerHTML = st.players.map(p => {
    const owned = Object.values(st.props).filter(x => x.owner === p.id).length;
    const dir = lastCash[p.id] != null && lastCash[p.id] !== p.cash ? (p.cash > lastCash[p.id] ? 'up' : 'down') : '';
    lastCash[p.id] = p.cash;
    return `<div class="pc ${T && T.pid === p.id && !p.bankrupt ? 'turn' : ''} ${p.bankrupt ? 'out' : ''}">
      ${carOf(p)}<div><div class="nm">${esc(p.name)}${p.id === me.id ? ' (you)' : ''}</div><small>${p.bankrupt ? 'Bankrupt' : `${owned} owned${p.jailed ? ' · in Jail' : ''}${p.jailCards ? ' · 🎫×' + p.jailCards : ''}${p.connected ? '' : ' · away'}`}</small></div>
      <div class="cash ${dir}">${money(p.cash)}</div></div>`;
  }).join('');
  if (prev) setTimeout(() => document.querySelectorAll('.cash.up,.cash.down').forEach(e => e.classList.remove('up', 'down')), 900);
}

function renderActions() {
  const box = $('#actions'), T = st.turn, p = myP();
  if (st.phase === 'ended') { box.innerHTML = '<p class="msg">The race is over.</p>'; return; }
  if (!T || !p) { box.innerHTML = ''; return; }
  const cur = pById(T.pid);
  if (p.bankrupt) { box.innerHTML = '<p class="msg">You are out of the race. Watch the finish!</p>'; return; }
  if (T.pid !== me.id) {
    box.innerHTML = `<p class="msg">Waiting for <b>${esc(cur.name)}</b>${cur.connected ? '' : ' (away)'}…</p><button class="btn" id="a-col">Manage my garage</button>`;
    $('#a-col').disabled = true;
    return;
  }
  let h = '';
  if (T.phase === 'roll') {
    if (p.jailed) {
      h = `<p class="msg"><b>You are in Jail.</b> Roll doubles to escape, or pay the fine.</p>
        <button class="btn roll primary" id="a-roll">Roll for doubles</button>
        <div class="two"><button class="btn" id="a-pay" ${p.cash < LIMITS.jailFine ? 'disabled' : ''}>Pay ${money(LIMITS.jailFine)}</button><button class="btn" id="a-card" ${p.jailCards ? '' : 'disabled'}>Use free card</button></div>`;
    } else h = `<button class="btn roll primary" id="a-roll">Roll dice</button>${T.doubles ? '<p class="msg">Doubles! Roll again.</p>' : ''}`;
    h += '<button class="btn" id="a-col">Manage my garage</button>';
  } else if (T.phase === 'buy') {
    const t = BOARD[T.offer.idx], col = t.group ? GROUPS[t.group].color : '#7a86c8';
    h = `<div class="offer"><i style="background:${col}"></i><div><b>${esc(t.name)}</b><br>For sale: ${money(T.offer.price)}</div></div>
      <div class="two"><button class="btn primary" id="a-buy">Buy</button><button class="btn" id="a-pass">Pass</button></div>`;
  } else if (T.phase === 'post') {
    h = `<button class="btn ${T.again && !p.jailed ? 'roll primary' : 'primary'}" id="a-end">${T.again && !p.jailed ? 'Roll again' : 'End turn'}</button><button class="btn" id="a-col">Manage my garage</button>`;
  } else h = '<p class="msg">…</p>';
  box.innerHTML = h;
  const on = (id, f) => { const e = $(id); if (e) e.onclick = () => { Snd.click(); f(); }; };
  on('#a-roll', () => send({ t: 'roll' }));
  on('#a-pay', () => send({ t: 'jailPay' }));
  on('#a-card', () => send({ t: 'jailCard' }));
  on('#a-buy', () => send({ t: 'buy' }));
  on('#a-pass', () => send({ t: 'pass' }));
  on('#a-end', () => send({ t: 'end' }));
  on('#a-col', () => openCollection());
}

let lastLogLen = 0;
function renderLog() {
  const el = $('#log');
  el.innerHTML = st.log.map(l => `<div>${esc(l)}</div>`).join('');
  if (st.log.length !== lastLogLen) { el.scrollTop = el.scrollHeight; lastLogLen = st.log.length; }
}

/* =============== deeds, collection, modal =============== */
let modalRender = null, modalLive = false;
function openModal(fn, narrow, live) {
  const m = $('#modal');
  modalLive = !!live;
  modalRender = () => { m.innerHTML = `<div class="sheet ${narrow ? 'narrow' : ''}" role="dialog" aria-modal="true"><button class="btn x" id="mx" aria-label="Close">✕</button>${fn()}</div>`; $('#mx').onclick = closeModal; bindDeeds(m); };
  m.classList.remove('hidden');
  modalRender();
  m.onclick = e => { if (e.target === m) closeModal(); };
}
function closeModal() { const m = $('#modal'); m.classList.add('hidden'); m.innerHTML = ''; modalRender = null; }
function renderModal() { if (modalRender && modalLive) modalRender(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalRender) closeModal(); });

function deedHTML(i) {
  const t = BOARD[i], s = st.props[i], o = s && pById(s.owner);
  const col = t.group ? GROUPS[t.group].color : '#c9cfe8';
  const lum = c => { const n = parseInt(c.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  let body = '';
  if (t.type === 'prop') {
    const lbl = ['Rent', '1 house', '2 houses', '3 houses', '4 houses', 'Hotel'];
    body = t.rent.map((r, k) => `<div class="${s && s.houses === k ? 'cur' : ''}"><span>${lbl[k]}</span><b>${money(r)}</b></div>`).join('')
      + `<hr><div><span>House cost</span><b>${money(t.houseCost)}</b></div><div><span>Mortgage</span><b>${money(t.price / 2)}</b></div>`;
  } else if (t.type === 'garage') {
    body = [1, 2, 3, 4].map(n => `<div><span>${n} garage${n > 1 ? 's' : ''} owned</span><b>${money(25 * 2 ** (n - 1))}</b></div>`).join('') + `<hr><div><span>Mortgage</span><b>${money(t.price / 2)}</b></div>`;
  } else if (t.type === 'util') {
    body = `<div><span>One owned</span><b>4× dice</b></div><div><span>Both owned</span><b>10× dice</b></div><hr><div><span>Mortgage</span><b>${money(t.price / 2)}</b></div>`;
  } else {
    body = `<div style="text-align:center;padding:10px 0;font-size:34px">${t.icon || ''}</div>${t.amount ? `<div><span>Pay</span><b>${money(t.amount)}</b></div>` : ''}`;
  }
  const kind = t.type === 'prop' ? `Circuit · ${GROUPS[t.group].label} set` : t.type === 'garage' ? 'Garage' : t.type === 'util' ? 'Utility' : 'Space';
  const foot = t.price
    ? (o ? `<span class="dot" style="background:${o.color}"></span>${esc(o.name)}${s.mortgaged ? ' · mortgaged' : ''}${s.houses ? ` · ${s.houses === 5 ? 'hotel' : s.houses + ' 🏠'}` : ''}` : `For sale ${money(t.price)}`)
    : '';
  return `<div class="deed ${s && s.mortgaged ? 'mort' : ''} ${t.price && !o ? 'unowned' : ''}" data-deed="${i}">
    <div class="dhead" style="background:${col};color:${lum(col) > .6 ? '#1b1d2b' : '#fff'}"><small>${kind}</small><h4 style="color:inherit">${esc(t.name)}</h4></div>
    <div class="dbody">${body}</div>${foot ? `<div class="dfoot">${foot}</div>` : '<div class="dfoot"></div>'}</div>`;
}
function bindDeeds(root) {
  root.querySelectorAll('.deed').forEach(d => {
    d.addEventListener('pointermove', e => {
      const r = d.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      d.style.setProperty('--ry', ((x - .5) * 22) + 'deg'); d.style.setProperty('--rx', ((.5 - y) * 22) + 'deg'); d.style.setProperty('--gx', (x * 100) + '%');
    });
    d.addEventListener('pointerleave', () => { d.style.setProperty('--rx', '0deg'); d.style.setProperty('--ry', '0deg'); });
  });
  root.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { Snd.click(); send({ t: b.dataset.act, idx: Number(b.dataset.idx) }); });
}
function openDeed(i) { openModal(() => `<div style="display:grid;place-items:center;padding:20px 0 10px;perspective:900px"><div style="transform:scale(1.35);margin:30px 0">${deedHTML(i)}</div></div>`, true); }

function openCollection() {
  openModal(() => {
    const p = myP();
    const mine = Object.keys(st.props).map(Number).filter(i => st.props[i].owner === me.id);
    const myTurn = st.turn && st.turn.pid === me.id && ['roll', 'post'].includes(st.turn.phase);
    if (!mine.length) return `<h2>My garage</h2><p class="empty">You do not own any circuits yet. Land on one and buy it.</p>`;
    const byGroup = {};
    for (const i of mine) { const t = BOARD[i]; (byGroup[t.group || t.type] ||= []).push(i); }
    const order = [...Object.keys(GROUPS), 'garage', 'util'].filter(k => byGroup[k]);
    return `<h2>My garage</h2><p class="hint">${money(p.cash)} in the bank. ${myTurn ? 'Build, sell or mortgage below.' : 'You can manage your properties on your own turn.'}</p>` + order.map(k => {
      const g = GROUPS[k], total = g ? Shared.groupIdx(k).length : (k === 'garage' ? 4 : 2), have = byGroup[k].length;
      const pips = Array.from({ length: total }, (_, n) => `<i class="${n < have ? 'on' : ''}"></i>`).join('');
      return `<div class="setrow"><div class="sethead"><b>${g ? g.label : k === 'garage' ? 'Garages' : 'Utilities'}</b><div class="pips" style="--pip:${g ? g.color : '#9aa4d6'}">${pips}</div><small>${have === total ? (g ? 'Set complete. Build away.' : 'Full set') : `${have}/${total}`}</small></div>
      <div class="cardrow">${byGroup[k].map(i => {
        const s = st.props[i], t = BOARD[i];
        const ok = (e) => myTurn && !e;
        const b = t.type === 'prop' ? `<button class="btn" data-act="build" data-idx="${i}" ${ok(Shared.buildError(st.props, me.id, p.cash, i)) ? '' : 'disabled'} title="${money(t.houseCost)}">Build</button><button class="btn" data-act="sell" data-idx="${i}" ${ok(Shared.sellError(st.props, me.id, i)) ? '' : 'disabled'}>Sell</button>` : '';
        const m = s.mortgaged
          ? `<button class="btn" data-act="unmortgage" data-idx="${i}" ${ok(Shared.unmortgageError(st.props, me.id, p.cash, i)) ? '' : 'disabled'}>Redeem ${money(Shared.unmortgageCost(i))}</button>`
          : `<button class="btn" data-act="mortgage" data-idx="${i}" ${ok(Shared.mortgageError(st.props, me.id, i)) ? '' : 'disabled'}>Mortgage +${money(Shared.mortgageValue(i))}</button>`;
        return `<div class="dwrap">${deedHTML(i)}<div class="mini">${b}${m}</div></div>`;
      }).join('')}</div></div>`;
    }).join('');
  }, false, true);
}

/* =============== winner =============== */
let shownWinner = false;
function showWinner() {
  const w = pById(st.winner);
  if (shownWinner) return;
  shownWinner = true;
  const host = st.hostId === me.id;
  const conf = Array.from({ length: 70 }, () => `<i style="left:${Math.random() * 100}vw;background:${COLORS[Math.floor(Math.random() * COLORS.length)]};animation-duration:${2 + Math.random() * 2.5}s;animation-delay:${-Math.random() * 3}s"></i>`).join('');
  openModal(() => `<div class="win"><h2>Chequered flag!</h2>${w ? carOf(w) : ''}<p style="font-size:22px;margin:0 0 6px"><b>${w ? esc(w.name) : 'Nobody'}</b> wins the championship</p>
    <p class="hint">${w && w.id === me.id ? 'That was you. Take a bow.' : 'Better luck next race.'}</p>
    ${host ? '<button class="btn primary" id="rm">Rematch with the same grid</button>' : '<p class="hint">Waiting for the host to start a rematch…</p>'}
    <div style="margin-top:10px"><button class="btn sm ghost" id="lv">Leave</button></div><div class="confetti">${conf}</div></div>`, true);
  const rm = $('#rm'); if (rm) rm.onclick = () => send({ t: 'rematch' });
  $('#lv').onclick = () => send({ t: 'leave' });
}
window.__speedo = { get st() { return st; }, anim: m => onAnim(m) }; // debug hook (handy for testing animations from the console)
connect();
})();
