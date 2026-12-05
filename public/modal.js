/* Modal helper + the optional rules sheet (opened from any "?" button). */
import { $, $$ } from './store.js';

let render = null, live = false, onClose = null;
export function openModal(fn, o = {}) {
  const m = $('#modal');
  live = !!o.live; onClose = o.onClose || null;
  render = () => {
    m.innerHTML = `<div class="sheet ${o.wide ? 'wide' : ''} ${o.narrow ? 'narrow' : ''}" role="dialog" aria-modal="true">${o.noClose ? '' : '<button class="ibtn x" id="mx" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'}${fn()}</div>`;
    const x = $('#mx'); if (x) x.onclick = closeModal;
    if (o.bind) o.bind(m);
    $$('.deed', m).forEach(d => {   // gentle 3D tilt + sheen on deed cards
      d.addEventListener('pointermove', e => { const r = d.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; d.style.setProperty('--ry', ((x - .5) * 16) + 'deg'); d.style.setProperty('--rx', ((.5 - y) * 16) + 'deg'); d.style.setProperty('--gx', (x * 100) + '%'); });
      d.addEventListener('pointerleave', () => { d.style.setProperty('--rx', '0deg'); d.style.setProperty('--ry', '0deg'); });
    });
  };
  m.classList.add('open'); render();
  m.onclick = o.noClose ? null : (e => { if (e.target === m) closeModal(); });
}
export function closeModal() { const m = $('#modal'); m.classList.remove('open'); render = null; live = false; if (onClose) { const f = onClose; onClose = null; f(); } setTimeout(() => { if (!render) m.innerHTML = ''; }, 250); }
export const rerender = () => { if (render) render(); };
export const refreshLive = () => { if (render && live) render(); };
export const isOpen = () => !!render;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && render) closeModal(); });

const RULES = [
  ['01', 'The goal', 'Be the last driver with money left. Buy circuits, collect rent and push your rivals into bankruptcy. Everyone starts with the same cash.'],
  ['02', 'Your turn', 'Press <b>Roll dice</b> and your car drives that many tiles. What you land on decides what happens. Then press <b>End turn</b>. Doubles let you roll again, three doubles in a row sends you to Jail.'],
  ['03', 'Buying and rent', 'Land on an unowned circuit, garage or utility and choose <b>Buy</b> or <b>Pass</b>. Rivals who land on your property pay rent. Own every circuit of one colour and the base rent doubles.'],
  ['04', 'Building', 'With a full colour set you can build houses from <b>Properties</b>. Build evenly across the set. Four houses, then a hotel. More houses means far higher rent.'],
  ['05', 'Mortgage', 'Short on cash? <b>Mortgage</b> a property in Properties and the bank pays half its price now. It earns no rent until you <b>Redeem</b> it (mortgage plus 10%). Sell its houses first.'],
  ['06', 'Chance and Pit Stop', 'Landing on these tiles draws a card. A full-screen reveal shows exactly what you got: money, a move, a free card or Jail. It takes effect right after.'],
  ['07', 'Jail', 'You go to Jail from the Go to Jail tile, a card, or three doubles. Get out by rolling doubles, paying $50 or using a free card. After 3 turns you pay and leave. You still collect rent in Jail.'],
  ['08', 'Money trouble', 'If you owe more than you have, houses are sold and properties mortgaged automatically. Still short? You are bankrupt. If the host set a turn timer, running out of time skips your turn.'],
];
export function openRules() {
  openModal(() => `<h2 class="sheet-title">How to play</h2><p class="sub">A quick reference. Open it any time from the <b>?</b> button.</p>
    <div class="rules-grid">${RULES.map(([n, t, b]) => `<article class="rule"><span class="rn">${n}</span><h4>${t}</h4><p>${b}</p></article>`).join('')}</div>`, { wide: true });
}
