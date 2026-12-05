/* Boot, networking, landing page and lobby. The race itself lives in game.js. */
import { S, Sh, $, $$, html, esc, money, send, carDef, carOf, toast, prefs, savePrefs, prefsPayload, setAccent, accentFor, ICONS } from './store.js';
import { openRules, closeModal } from './modal.js';
import * as Game from './game.js';

const { CARS, COLORS, NEONS, LIMITS } = Sh;
let screen = '';

/* ---------------- connection ---------------- */
const store = {
  get() { try { return JSON.parse(localStorage.getItem('speedo')); } catch { return null; } },
  set(v) { localStorage.setItem('speedo', JSON.stringify(v)); },
  clear() { localStorage.removeItem('speedo'); },
};
function connect() {
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  S.ws = ws;
  ws.onopen = () => { setNet(true); const s = store.get(); if (s) send({ t: 'resume', code: s.code, token: s.token }); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    ({ joined: onJoined, state: onState, anim: m2 => Game.onAnim(m2), err: onErr, noresume: onNoResume, kicked: onKicked, left: onLeft }[m.t] || (() => {}))(m);
  };
  ws.onclose = () => { setNet(false); setTimeout(connect, 1500); };
}
setInterval(() => send({ t: 'ping' }), 20000);

function onJoined(m) { S.me = { id: m.id, code: m.code }; store.set({ code: m.code, token: m.token, id: m.id }); }
function onNoResume() { store.clear(); S.st = null; route(); }
function onKicked() { toast('The host removed you from the room', 'bad'); resetToHome(); }
function onLeft() { resetToHome(); }
function onErr(m) { if (m.fatal) { setErr(m.msg); return; } toast(m.msg, 'bad'); }
function resetToHome() { store.clear(); S.st = null; S.me = { id: null, code: null }; Game.leave(); closeModal(); route(); }

function onState(m) {
  const prev = S.st;
  S.st = m.s; S.me.code = S.st.code;
  route(prev);
}
let lastNet = null;
function setNet(on) {
  S.net = on;
  if (lastNet === on) return; lastNet = on;
  const n = $('#net'); if (n) { n.classList.toggle('on', on); $('span', n).textContent = on ? 'Connected' : 'Connecting to server…'; }
  const c = $('#btn-create'), j = $('#btn-join'); if (c) c.disabled = !on; if (j) j.disabled = !on;
  const b = $('#conn'); if (b) b.classList.toggle('open', !on && !!S.st);
}

/* ---------------- routing ---------------- */
function show(name) {
  if (screen === name) return false;
  screen = name;
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === 'screen-' + name));
  return true;
}
function route(prev) {
  const st = S.st;
  if (!st) { Game.leave(); show('home'); renderLanding(); return; }
  if (st.phase === 'lobby') { Game.leave(); show('lobby'); renderLobby(); return; }
  show('game'); Game.enter(); Game.onState(prev);
}

/* ---------------- shared garage (car, paint, underglow, team colour) ---------------- */
function mountGarage(root, io) {
  root.innerHTML = `
    <div class="g-stage"><div class="g-floor"></div><div class="g-car" id="g-car"></div></div>
    <div class="g-info"><b id="g-name"></b><span id="g-tag"></span></div>
    <div class="g-strip" id="g-strip"></div>
    <div class="g-rows">
      <div class="g-row"><label>Paint</label><div class="swatches" id="g-paint"></div></div>
      <div class="g-row"><label>Underglow</label><div class="swatches" id="g-neon"></div></div>
      <div class="g-row"><label>Team colour</label><div class="swatches" id="g-team"></div></div>
    </div>`;
  $('#g-paint', root).innerHTML = '<button class="sw none" data-k="paint" data-v="none" title="Original colour" aria-label="Original colour"></button>'
    + COLORS.map(c => `<button class="sw" data-k="paint" data-v="${c}" style="--c:${c}" aria-label="Paint ${c}"></button>`).join('')
    + '<label class="sw custom" title="Custom colour"><input type="color" id="g-custom" value="#d3202c" aria-label="Custom paint colour"></label>';
  $('#g-neon', root).innerHTML = NEONS.map(c => `<button class="sw ${c === 'none' ? 'none' : ''}" data-k="neon" data-v="${c}" style="--c:${c}" aria-label="Underglow ${c}"></button>`).join('');
  $('#g-team', root).innerHTML = COLORS.map(c => `<button class="sw" data-k="color" data-v="${c}" style="--c:${c}" aria-label="Team colour ${c}"></button>`).join('');
  $('#g-strip', root).innerHTML = CARS.map(c => `<button class="thumb" data-id="${c.id}" aria-label="${esc(c.name)}">${carOf({ car: c.id, mods: {} }, { lazy: true })}</button>`).join('');

  root.addEventListener('click', e => {
    const th = e.target.closest('.thumb'), sw = e.target.closest('.sw[data-k]');
    if (th && !th.disabled) { window.Snd.click(); io.set({ car: th.dataset.id }); }
    else if (sw) { window.Snd.click(); io.set({ [sw.dataset.k]: sw.dataset.v }); }
  });
  let ct = 0;
  const custom = $('#g-custom', root);
  custom.addEventListener('input', () => { const n = Date.now(); if (n - ct > 80) { ct = n; io.set({ paint: custom.value }); } });
  custom.addEventListener('change', () => io.set({ paint: custom.value }));

  let lastCar = null;
  return function update() {
    const v = io.get(), taken = io.taken ? io.taken() : new Set(), takenCol = io.takenColors ? io.takenColors() : new Set();
    const d = carDef(v.car);
    if (lastCar !== v.car) {   // new car slides in
      lastCar = v.car;
      const holder = $('#g-car', root); holder.classList.remove('in'); void holder.offsetWidth; holder.classList.add('in');
    }
    $('#g-car', root).innerHTML = carOf({ car: v.car, mods: { paint: v.paint, neon: v.neon } });
    $('#g-name', root).textContent = d.name; $('#g-tag', root).textContent = d.tag;
    $$('.thumb', root).forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.id === v.car)); b.disabled = taken.has(b.dataset.id) && b.dataset.id !== v.car; });
    $$('.sw[data-k]', root).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v[b.dataset.k])));
    $$('#g-team .sw', root).forEach(b => { b.disabled = takenCol.has(b.dataset.v) && b.dataset.v !== v.color; });
    if (v.paint !== 'none' && document.activeElement !== custom) custom.value = v.paint;
    $('.custom', root).setAttribute('aria-pressed', String(v.paint !== 'none' && !COLORS.includes(v.paint)));
    setAccent(accentFor(v.car, v.paint));
  };
}

/* ---------------- landing ---------------- */
let landingBuilt = false, updateLandingGarage = null;
function setErr(t) { const e = $('#home-err'); if (e) e.textContent = t || ''; }
function renderLanding() {
  if (!landingBuilt) {
    landingBuilt = true;
    $('#screen-home').innerHTML = `
      <header class="top"><div class="brand">SPEEDO<span>POLY</span></div><div class="grow"></div>
        <button class="ibtn" id="l-help" aria-label="How to play" title="How to play">${ICONS.help}</button>
        <button class="ibtn" id="l-snd" aria-label="Sound" title="Sound"></button></header>
      <main class="l-main">
        <div class="l-left">
          <p class="eyebrow">Multiplayer property racing</p>
          <h1 class="l-title">Own the circuit.<br><em>Drive the grid.</em></h1>
          <div class="garage" id="l-garage"></div>
        </div>
        <div class="l-card glass">
          <div class="net" id="net"><i></i><span>Connecting to server…</span></div>
          <h2>Join the race</h2>
          <label for="name">Driver name</label>
          <input id="name" type="text" maxlength="14" placeholder="Your name" autocomplete="off" spellcheck="false">
          <button class="btn gold" id="btn-create" disabled>Create room</button>
          <div class="or"><span>or join with a code</span></div>
          <div class="join-row"><input id="code" type="text" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Room code"><button class="btn" id="btn-join" disabled>Join</button></div>
          <p class="err" id="home-err" role="alert"></p>
          <p class="hint">The car, paint and colours you pick are used in the room.</p>
        </div>
      </main>`;
    const nameEl = $('#name'), codeEl = $('#code');
    nameEl.value = prefs.name;
    nameEl.addEventListener('input', () => { prefs.name = nameEl.value; savePrefs(); });
    codeEl.addEventListener('input', () => { codeEl.value = codeEl.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); });
    const needName = () => { const n = nameEl.value.trim(); if (!n) { setErr('Type your driver name first'); nameEl.focus(); return null; } setErr(''); return n; };
    $('#btn-create').onclick = () => { const n = needName(); if (n) { window.Snd.click(); send({ t: 'create', name: n, ...prefsPayload() }); } };
    $('#btn-join').onclick = () => {
      const n = needName(); if (!n) return;
      if (codeEl.value.length !== 4) { setErr('Room codes have 4 letters'); codeEl.focus(); return; }
      window.Snd.click(); send({ t: 'join', code: codeEl.value, name: n, ...prefsPayload() });
    };
    codeEl.addEventListener('keydown', e => { if (e.key === 'Enter') $('#btn-join').click(); });
    nameEl.addEventListener('keydown', e => { if (e.key === 'Enter') (codeEl.value.length === 4 ? $('#btn-join') : $('#btn-create')).click(); });
    $('#l-help').onclick = openRules;
    wireSound('#l-snd');
    updateLandingGarage = mountGarage($('#l-garage'), { get: () => prefs, set: patch => { Object.assign(prefs, patch); savePrefs(); updateLandingGarage(); } });
    const q = new URLSearchParams(location.search).get('room');
    if (q) { codeEl.value = q.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); (nameEl.value ? codeEl : nameEl).focus(); }
    lastNet = null; setNet(S.net);
  }
  updateLandingGarage();
}
function wireSound(sel) {
  const b = $(sel); const paint = () => { b.innerHTML = window.Snd.on ? ICONS.sound : ICONS.mute; };
  paint(); b.onclick = () => { window.Snd.toggle(); paint(); window.Snd.click(); };
}

/* ---------------- lobby ---------------- */
let lobbyBuilt = false, updateLobbyGarage = null;
const myP = () => S.st && S.st.players.find(p => p.id === S.me.id);
function renderLobby() {
  const st = S.st, me = myP(); if (!me) return;
  if (!lobbyBuilt) {
    lobbyBuilt = true;
    $('#screen-lobby').innerHTML = `
      <header class="top"><div class="brand">SPEEDO<span>POLY</span></div><div class="grow"></div>
        <button class="pill" id="lb-copy" title="Copy invite link"><span>ROOM</span><b id="lb-code"></b>${ICONS.copy}</button>
        <button class="ibtn" id="lb-help" aria-label="How to play" title="How to play">${ICONS.help}</button>
        <button class="ibtn" id="lb-snd" aria-label="Sound"></button>
        <button class="ibtn" id="lb-leave" aria-label="Leave room" title="Leave room">${ICONS.exit}</button></header>
      <main class="lobby-main">
        <div class="l-left"><p class="eyebrow">Your car</p><div class="garage" id="lb-garage"></div></div>
        <div class="l-right">
          <section class="glass card"><h3>On the grid <small id="lb-count"></small></h3><ul id="roster"></ul></section>
          <section class="glass card"><h3>Race settings <small id="s-who"></small></h3>
            <div class="srow"><label>Turn timer</label><div class="seg" id="s-timer">${[0, 15, 30, 45, 60, 90].map(v => `<button data-v="${v}">${v ? v + 's' : 'Off'}</button>`).join('')}</div><small>Miss the roll window and you lose your turn.</small></div>
            <div class="srow"><label>End of turn</label><div class="seg" id="s-end"><button data-v="manual">Manual</button><button data-v="auto">Automatic</button></div><small id="s-end-help"></small></div>
            <div class="srow"><label>Starting cash</label><div class="seg" id="s-cash">${[1000, 1500, 2000, 3000].map(v => `<button data-v="${v}">$${v.toLocaleString('en-US')}</button>`).join('')}</div></div>
          </section>
          <button class="btn gold big" id="start">Start race</button><p class="hint" id="hint"></p>
        </div>
      </main>`;
    $('#lb-copy').onclick = async () => { const url = `${location.origin}${location.pathname}?room=${S.st.code}`; try { await navigator.clipboard.writeText(url); toast('Invite link copied'); } catch { toast(url); } };
    $('#lb-help').onclick = openRules; $('#lb-leave').onclick = () => send({ t: 'leave' }); wireSound('#lb-snd');
    $('#start').onclick = () => { window.Snd.click(); send({ t: 'start' }); };
    const setting = (sel, key, conv) => { $(sel).onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) send(Object.assign({ t: 'settings' }, S.st.settings, { [key]: conv(b.dataset.v) })); }; };
    setting('#s-timer', 'timer', Number); setting('#s-end', 'endMode', String); setting('#s-cash', 'cash', Number);
    updateLobbyGarage = mountGarage($('#lb-garage'), {
      get: () => { const p = myP(); return { car: p.car, paint: p.mods.paint, neon: p.mods.neon, color: p.color }; },
      taken: () => new Set(S.st.players.filter(o => o.id !== S.me.id).map(o => o.car)),
      takenColors: () => new Set(S.st.players.filter(o => o.id !== S.me.id).map(o => o.color)),
      set: patch => {
        const p = myP(), mods = Object.assign({}, p.mods);
        if ('paint' in patch) mods.paint = patch.paint; if ('neon' in patch) mods.neon = patch.neon;
        Object.assign(prefs, { car: patch.car ?? p.car, paint: mods.paint, neon: mods.neon, color: patch.color ?? p.color }); savePrefs();
        send({ t: 'customize', car: patch.car, color: patch.color, mods });
      },
    });
  }
  $('#lb-code').textContent = st.code;
  updateLobbyGarage();
  $('#lb-count').textContent = `${st.players.length} / ${LIMITS.maxPlayers}`;
  const host = st.hostId === S.me.id;
  $('#roster').innerHTML = st.players.map(o => `
    <li class="${o.id === S.me.id ? 'me' : ''}"><span class="rcar">${carOf(o)}</span>
      <div class="rname"><b>${esc(o.name)}</b>${o.id === st.hostId ? '<span class="tag">HOST</span>' : ''}${o.connected ? '' : '<span class="tag off">AWAY</span>'}<small>${esc(carDef(o.car).name)}</small></div>
      <i class="dot" style="background:${o.color}" title="Team colour"></i>
      ${host && o.id !== S.me.id ? `<button class="ibtn sm" data-kick="${o.id}" aria-label="Remove ${esc(o.name)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}
    </li>`).join('');
  $('#roster').onclick = e => { const b = e.target.closest('[data-kick]'); if (b) send({ t: 'kick', pid: b.dataset.kick }); };
  const cfg = st.settings || { timer: 0, endMode: 'manual', cash: 1500 };
  for (const [sel, v] of [['#s-timer', cfg.timer], ['#s-end', cfg.endMode], ['#s-cash', cfg.cash]])
    $$(sel + ' button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); b.disabled = !host; });
  $('#s-who').textContent = host ? '' : 'host decides';
  $('#s-end-help').textContent = cfg.endMode === 'manual' ? 'Drivers press End turn when they are done.' : 'The turn ends by itself after landing. Build before you roll.';
  const start = $('#start');
  start.disabled = !host || st.players.length < 2; start.style.visibility = host ? 'visible' : 'hidden';
  $('#hint').textContent = host ? (st.players.length < 2 ? 'Share the invite link. You need at least 2 drivers.' : 'Start whenever everyone is in.') : 'Waiting for the host to start…';
}

/* ---------------- boot ---------------- */
$('#screen-game').innerHTML = '';
route();
connect();

window.__speedo = { get st() { return S.st; }, anim: m => Game.onAnim(m), view: () => S.view };   // debug hook for testing animations from the console
