/* Flat board (fallback when WebGL / Three.js is unavailable, or when the player prefers 2D). Same interface as view3d. */
import { Sh, $, esc, sleep, money, carDef, carOf } from './store.js';
const { BOARD, GROUPS } = Sh;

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
const SYM = { go: '⚑', jail: '▥', parking: 'P', gotojail: '!', chance: '?', pit: '◎', tax: '$', garage: '⌂', util: '⚡' };

function tileHTML(t) {
  const { col, row } = gridPos(t.i), side = sideOf(t.i), corner = side === 'c';
  let inner;
  if (corner) inner = `<div class="cn"><div class="ico">${SYM[t.type]}</div><div>${esc(t.name)}</div></div>${t.type === 'jail' ? '<div class="cell"></div>' : ''}`;
  else {
    const color = t.group ? GROUPS[t.group].color : '#3a4156';
    const price = t.price ? money(t.price) : t.amount ? money(t.amount) : '';
    inner = `<div class="band" style="background:${color}"></div><div class="lb">${t.type !== 'prop' ? `<div class="ico">${SYM[t.type]}</div>` : ''}<div class="nm">${esc(t.name)}</div>${price ? `<div class="pr">${price}</div>` : ''}</div><div class="lane"></div>`;
  }
  return `<div class="tile ${corner ? 'corner' : 'side-' + side} t-${t.type}" data-i="${t.i}" style="grid-row:${row + 1};grid-column:${col + 1}">${inner}</div>`;
}
const HEAD = [270, 0, 90, 180];
function slotXY(idx, jailed) {
  if (jailed) return { x: 0.62, y: TOT - 0.62 };
  const side = sideOf(idx), { col, row } = gridPos(idx);
  if (idx === 10) return { x: 1.28, y: TOT - 1.2 };
  if (side === 'c') return { x: CEN[col], y: CEN[row] };
  if (side === 'b') return { x: CEN[col], y: TOT - LANE };
  if (side === 'l') return { x: LANE, y: CEN[row] };
  if (side === 't') return { x: CEN[col], y: LANE };
  return { x: TOT - LANE, y: CEN[row] };
}
const SLOTS = [[0, 0], [.22, -.34], [-.22, .34], [.22, .34], [-.22, -.34], [0, -.68], [0, .68], [.35, 0]];

export function createView2D(host, opts = {}) {
  host.innerHTML = `<div class="v2d cam" id="v2wrap"><div class="v2-stage"><div class="v2-frame" id="v2frame"><div class="board" id="v2board">${BOARD.map(tileHTML).join('')}
    <div class="center"><div class="c-logo">SPEEDO<span>POLY</span></div></div><div class="cars" id="v2cars"></div></div></div></div></div>`;
  const wrap = $('#v2wrap', host), frame = $('#v2frame', host), board = $('#v2board', host), layer = $('#v2cars', host);
  const S = { st: null, players: new Map(), mode: 'follow', mul: 1, focus: null, busy: 0 };
  const tokens = {}, disp = {};
  board.addEventListener('click', e => { const t = e.target.closest('.tile'); if (t && opts.onTileClick) opts.onTileClick(Number(t.dataset.i)); });

  function ensureTokens(st) {
    for (const p of st.players) {
      if (tokens[p.id]) continue;
      const el = document.createElement('div');
      el.className = 'car'; el.style.setProperty('--step', carDef(p.car).speed + 's');
      el.style.setProperty('--glow', p.mods.neon !== 'none' ? p.mods.neon : p.color + 'aa');
      el.innerHTML = '<i class="sh"></i>' + carOf(p);
      layer.appendChild(el); tokens[p.id] = el;
      disp[p.id] = { idx: p.pos, jailed: p.jailed, init: false };
    }
  }
  function camera() {
    if (S.mode !== 'follow') { frame.style.transform = `scale(${Math.min(1, S.mul)})`; return; }
    const d = disp[S.focus]; if (!d) return;
    const s = slotXY(d.idx, d.jailed), B = board.offsetWidth || 1;
    const sc = Math.max(1.3, Math.min(3.2, Math.min(wrap.clientWidth, wrap.clientHeight) / (B * 0.46))) * S.mul;
    const tx = -(s.x / TOT - .5) * B * sc, ty = -(s.y / TOT - .5) * B * sc;
    frame.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`;
  }
  let whereKey = '';
  function render() {
    if (!S.st) return;
    const groups = {};
    for (const p of S.st.players) { const d = disp[p.id]; if (d) (groups[d.idx + (d.jailed ? 'j' : '')] ||= []).push(p); }
    for (const list of Object.values(groups)) list.forEach((p, k) => {
      const d = disp[p.id], el = tokens[p.id]; if (!el) return;
      const s = slotXY(d.idx, d.jailed), [dx, dy] = SLOTS[k % SLOTS.length];
      if (!d.init) { d.init = true; el.style.transition = 'none'; requestAnimationFrame(() => { el.style.transition = ''; }); }
      const seg = Math.floor(d.idx / 10) % 4, face = d.jailed || seg < 2 ? 'left' : 'right';
      const flip = carDef(p.car).facing === face ? 1 : -1, tilt = d.jailed ? 0 : (seg % 2 ? 12 : 0);
      el.style.left = ((s.x + dx) / TOT * 100) + '%'; el.style.top = ((s.y + dy) / TOT * 100) + '%';
      el.style.zIndex = 30 + Math.round((s.y + dy) * 4);
      el.style.transform = `translate(-50%,-50%) rotate(${tilt}deg) scaleX(${flip})`;
      el.classList.toggle('active', p.id === S.focus && !p.bankrupt);
      el.classList.toggle('jailed', d.jailed);
      el.classList.toggle('gone', p.bankrupt);
    });
    const d = disp[S.focus], idx = d ? (d.jailed ? 10 : d.idx) : -1;
    const key = S.focus + ':' + idx;
    if (key !== whereKey) { whereKey = key; document.querySelectorAll('.tile.here').forEach(x => x.classList.remove('here')); const te = board.querySelector(`.tile[data-i="${idx}"]`); if (te) te.classList.add('here'); }
    camera();
  }
  function tiles() {
    board.querySelectorAll('.tile').forEach(el => {
      const i = Number(el.dataset.i), s = S.st.props[i], t = BOARD[i];
      if (!t.price) return;
      const o = s && S.players.get(s.owner);
      el.classList.toggle('owned', !!o); el.classList.toggle('mortg', !!(s && s.mortgaged));
      if (o) el.style.setProperty('--own', o.color);
      const band = el.querySelector('.band');
      if (band && t.type === 'prop') {
        const h = s ? s.houses : 0, want = h === 5 ? '<i class="h hotel"></i>' : '<i class="h"></i>'.repeat(h);
        if (band.dataset.h !== want) { band.innerHTML = want; band.dataset.h = want; }
      }
    });
  }
  function sync() { if (!S.st) return; for (const p of S.st.players) { const d = disp[p.id]; if (d) { d.idx = p.pos; d.jailed = p.jailed; } } render(); }
  window.addEventListener('resize', camera);

  const api = {
    kind: '2d', onStep: null,
    setState(st) { S.st = st; S.players = new Map(st.players.map(p => [p.id, p])); ensureTokens(st); if (!S.focus) S.focus = st.players[0].id; tiles(); if (!S.busy) sync(); else render(); },
    sync,
    async drive(pid, path) {
      const d = disp[pid], el = tokens[pid], p = S.players.get(pid); if (!d || !el) return;
      S.busy++; d.jailed = false; el.classList.add('moving');
      const step = carDef(p.car).speed * 1000;
      for (const idx of path) { d.idx = idx; render(); if (api.onStep) api.onStep(pid, idx); await sleep(step); }
      el.classList.remove('moving'); S.busy--;
    },
    async jail(pid) {
      const d = disp[pid]; if (!d) return;
      S.busy++; await sleep(1600); d.idx = 10; d.jailed = true; render(); await sleep(900); S.busy--;
    },
    where: pid => (disp[pid] ? { idx: disp[pid].idx, jailed: disp[pid].jailed } : null),
    setFocus(pid) { S.focus = pid; render(); },
    setCamera(m) { S.mode = m; camera(); }, getCamera: () => S.mode,
    zoom(d) { S.mul = Math.max(.6, Math.min(1.8, S.mul * (d > 0 ? 0.88 : 1.14))); camera(); },
    flashTile(i) { const t = board.querySelector(`.tile[data-i="${i}"]`); if (t) { t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); } },
    floatCash(pid, amt) {
      const el = tokens[pid]; if (!el || !amt) return;
      const f = document.createElement('div'); f.className = 'fx ' + (amt > 0 ? 'up' : 'down');
      f.textContent = (amt > 0 ? '+' : '−') + money(Math.abs(amt)); f.style.left = el.style.left; f.style.top = el.style.top;
      layer.appendChild(f); setTimeout(() => f.remove(), 1700);
    },
    dispose() { window.removeEventListener('resize', camera); host.innerHTML = ''; },
  };
  return api;
}
