/* Shared client state and small helpers (ES module). */
export const Sh = window.Shared;
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const html = h => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const money = n => '$' + Math.round(n).toLocaleString('en-US');
export const carDef = id => Sh.CARS.find(c => c.id === id) || Sh.CARS[0];

// everything the screens share
export const S = { st: null, me: { id: null, code: null }, ws: null, net: false, view: null, onState: null };

export function send(o) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(o)); }

// what the player picked on the landing page (kept in the browser)
const DEFAULT_PREFS = { name: '', car: 'sf90', paint: 'none', neon: 'none', color: Sh.COLORS[0] };
export const prefs = (() => { try { return Object.assign({}, DEFAULT_PREFS, JSON.parse(localStorage.getItem('speedo-prefs'))); } catch { return Object.assign({}, DEFAULT_PREFS); } })();
if (!Sh.CARS.some(c => c.id === prefs.car)) prefs.car = DEFAULT_PREFS.car;
export const savePrefs = () => localStorage.setItem('speedo-prefs', JSON.stringify(prefs));
export const prefsPayload = () => ({ car: prefs.car, color: prefs.color, mods: { paint: prefs.paint, neon: prefs.neon } });

export function toast(text, kind) {
  const t = html(`<div class="toast ${kind || ''}">${esc(text)}</div>`);
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

// the page background glows in the colour of the car you are looking at
export function setAccent(hex) { document.documentElement.style.setProperty('--accent', hex || '#c9a24a'); }
export const CAR_BASE_COLORS = { terzo: '#e0742a', sf90: '#d3202c', m3: '#8e98ad', phantom: '#4a5aa8', gt3: '#6f8a4e', agera: '#e6e8ee', veyron: '#e8742a', gt500: '#2f6bd6', defender: '#c8ccd4' };
export const accentFor = (car, paint) => (paint && paint !== 'none' ? paint : CAR_BASE_COLORS[car] || '#c9a24a');

// Real car photo (transparent PNG) with optional paint tint and underglow.
export function carOf(p, opt) {
  opt = opt || {};
  const d = carDef(p.car), m = opt.plain ? {} : (p.mods || {});
  const paint = m.paint && m.paint !== 'none' ? m.paint : null;
  const neon = m.neon && m.neon !== 'none' ? m.neon : null;
  const url = `cars/${d.id}.png`;
  return `<span class="cimg"${neon ? ` style="filter:drop-shadow(0 0 3px ${neon}) drop-shadow(0 0 10px ${neon}) drop-shadow(0 0 22px ${neon})"` : ''}><img src="${url}" alt="${esc(d.name)}" draggable="false"${opt.lazy ? ' loading="lazy"' : ''}>${paint ? `<i class="tint" style="background:${paint};-webkit-mask-image:url(${url});mask-image:url(${url})"></i>` : ''}</span>`;
}

export const ICONS = {
  cam: '<svg viewBox="0 0 24 24"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h8A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 16.5zM16 10l5-3v10l-5-3z"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2-2.5 3.6M12 17.2v.1"/></svg>',
  exit: '<svg viewBox="0 0 24 24"><path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/></svg>',
  cube: '<svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7M6 10v10h12V10"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
};
