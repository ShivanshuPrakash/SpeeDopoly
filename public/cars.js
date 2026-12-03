/* Top-down SVG cars. Car faces UP. carSVG(id, {color, stripe, spoiler, neon, rims}) -> svg string */
(function () {
  'use strict';
  let uid = 0;

  const clamp = v => Math.max(0, Math.min(255, v));
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const r = clamp((n >> 16) + amt), g = clamp(((n >> 8) & 255) + amt), b = clamp((n & 255) + amt);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  function lum(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }
  const rr = (x, y, w, h, r) =>
    `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;

  const GLASS = '#10152b';
  const LIGHT = '#fff6c9';
  const TAIL = '#ff2d3d';

  const MODELS = {
    f1: {
      body: 'M27 8h6l2 22 7 10 1 18-3 22H22l-3-22 1-18 7-10z',
      wheels: [[4, 13, 11, 19], [45, 13, 11, 19], [3, 66, 13, 22], [44, 66, 13, 22]], spY: 85,
      under: d => `<path d="M4 3h52v8H4z" fill="${d}"/><path d="M2 2h4v10H2zM54 2h4v10h-4z" fill="#0b0d14"/><path d="M6 89h48v8H6z" fill="${d}"/><path d="M4 87h4v12H4zM52 87h4v12h-4z" fill="#0b0d14"/><path d="M15 34h30v4H15zM17 70h26v4H17z" fill="#0b0d14" opacity=".55"/>`,
      over: (c, d) => `<rect x="26.5" y="60" width="7" height="14" rx="3" fill="${d}"/><ellipse cx="30" cy="52" rx="6" ry="9" fill="${GLASS}"/><circle cx="30" cy="51" r="3.4" fill="#f2f2f2"/><path d="M26 12h8" stroke="${LIGHT}" stroke-width="1.4"/>`,
    },
    urus: {
      body: rr(7, 4, 46, 92, 12),
      wheels: [[2, 12, 8, 20], [50, 12, 8, 20], [2, 66, 8, 20], [50, 66, 8, 20]], spY: 90,
      over: (c, d) => `<path d="M14 33h32l-2 9H16z" fill="${GLASS}"/><path d="${rr(15, 40, 30, 34, 6)}" fill="${GLASS}"/><path d="M16 74h28l2 8H14z" fill="${GLASS}"/><path d="M13 42v30M47 42v30" stroke="${d}" stroke-width="1.6"/><path d="M22 8v22M38 8v22" stroke="${d}" stroke-width="1" opacity=".7"/><rect x="11" y="5" width="12" height="3" rx="1.5" fill="${LIGHT}"/><rect x="37" y="5" width="12" height="3" rx="1.5" fill="${LIGHT}"/><rect x="12" y="92" width="14" height="2.4" rx="1" fill="${TAIL}"/><rect x="34" y="92" width="14" height="2.4" rx="1" fill="${TAIL}"/>`,
    },
    huracan: {
      body: 'M30 2L46 18L53 42L52 78L44 97H16L8 78L7 42L14 18Z',
      wheels: [[3, 14, 8, 20], [49, 14, 8, 20], [2, 64, 9, 22], [49, 64, 9, 22]], spY: 90,
      over: (c, d) => `<path d="M23 35h14l4 19-3 16H22l-3-16z" fill="${GLASS}"/><path d="M24 74v18M30 74v18M36 74v18" stroke="${d}" stroke-width="1.4"/><path d="M17 22L27 12M43 22L33 12" stroke="${LIGHT}" stroke-width="3" stroke-linecap="round"/><path d="M14 95h12M34 95h12" stroke="${TAIL}" stroke-width="2.4"/><path d="M30 4V30" stroke="${d}" stroke-width="1" opacity=".6"/>`,
    },
    ferrari: {
      body: 'M30 2C44 2 52 14 52 30L53 60C53 84 46 97 30 97C14 97 7 84 7 60L8 30C8 14 16 2 30 2Z',
      wheels: [[3, 13, 8, 20], [49, 13, 8, 20], [2, 64, 9, 22], [49, 64, 9, 22]], spY: 88,
      over: (c, d) => `<ellipse cx="30" cy="54" rx="11" ry="15" fill="${GLASS}"/><ellipse cx="23" cy="24" rx="3" ry="8" fill="${d}"/><ellipse cx="37" cy="24" rx="3" ry="8" fill="${d}"/><ellipse cx="17" cy="14" rx="5" ry="2" transform="rotate(-35 17 14)" fill="${LIGHT}"/><ellipse cx="43" cy="14" rx="5" ry="2" transform="rotate(35 43 14)" fill="${LIGHT}"/><circle cx="17" cy="91" r="2.6" fill="${TAIL}"/><circle cx="23" cy="93" r="2.6" fill="${TAIL}"/><circle cx="43" cy="91" r="2.6" fill="${TAIL}"/><circle cx="37" cy="93" r="2.6" fill="${TAIL}"/>`,
    },
    rolls: {
      body: rr(10, 2, 40, 96, 9),
      wheels: [[4, 12, 8, 20], [48, 12, 8, 20], [4, 68, 8, 20], [48, 68, 8, 20]], spY: 91,
      over: (c, d) => `<rect x="22" y="3" width="16" height="4" rx="1" fill="#d9dce6"/><circle cx="30" cy="12" r="2.2" fill="#f5f5f5"/><path d="M15 32h30l-2 8H17z" fill="${GLASS}"/><path d="${rr(16, 39, 28, 36, 5)}" fill="${GLASS}"/><path d="M17 75h26l2 6H15z" fill="${GLASS}"/><path d="M30 14V30" stroke="${d}" stroke-width="1.2"/><rect x="14" y="94" width="32" height="2.4" rx="1" fill="${TAIL}"/>`,
    },
    bugatti: {
      body: 'M30 2C42 2 50 10 51 26L54 60C54 82 46 98 30 98C14 98 6 82 6 60L9 26C10 10 18 2 30 2Z',
      wheels: [[3, 13, 8, 20], [49, 13, 8, 20], [2, 64, 9, 22], [49, 64, 9, 22]], spY: 90,
      over: (c, d) => `<path d="M30 16V94" stroke="${d}" stroke-width="2.4"/><path d="M24 6Q30 -1 36 6Q36 13 30 13Q24 13 24 6Z" fill="#0b0d14" stroke="#d9dce6" stroke-width="1"/><path d="M21 38Q30 34 39 38L41 62Q30 68 19 62Z" fill="${GLASS}"/><path d="M14 15L22 10M46 15L38 10" stroke="${LIGHT}" stroke-width="2.6" stroke-linecap="round"/><path d="M16 95h28" stroke="${TAIL}" stroke-width="2.2"/>`,
    },
    mclaren: {
      body: 'M30 3L44 12L52 34L50 60L54 80L46 96H14L6 80L10 60L8 34L16 12Z',
      wheels: [[3, 14, 8, 20], [49, 14, 8, 20], [2, 64, 9, 22], [49, 64, 9, 22]], spY: 89,
      over: (c, d) => `<path d="M30 32C38 36 40 52 37 68H23C20 52 22 36 30 32Z" fill="${GLASS}"/><path d="M12 52L20 58L12 66ZM48 52L40 58L48 66Z" fill="#0b0d14" opacity=".8"/><path d="M18 17L27 11M42 17L33 11" stroke="${LIGHT}" stroke-width="2.6" stroke-linecap="round"/><path d="M18 94h8M34 94h8" stroke="${TAIL}" stroke-width="2.4"/>`,
    },
    porsche: {
      body: 'M30 4C46 4 52 18 52 34L52 72C52 88 44 96 30 96C16 96 8 88 8 72L8 34C8 18 14 4 30 4Z',
      wheels: [[3, 14, 8, 19], [49, 14, 8, 19], [2, 66, 9, 21], [49, 66, 9, 21]], spY: 90,
      over: (c, d) => `<circle cx="16" cy="15" r="4.6" fill="${LIGHT}"/><circle cx="44" cy="15" r="4.6" fill="${LIGHT}"/><path d="M18 40Q30 30 42 40L44 66Q30 76 16 66Z" fill="${GLASS}"/><path d="M22 76v14M30 76v14M38 76v14" stroke="${d}" stroke-width="1.2"/><path d="M14 92h32" stroke="${TAIL}" stroke-width="2.2"/>`,
    },
  };

  function carSVG(id, o) {
    o = o || {};
    const m = MODELS[id] || MODELS.ferrari;
    const c = o.color || '#ff3b4e';
    const d = shade(c, -55);
    const n = ++uid;
    const rim = (window.Shared && Shared.RIMS[o.rims]) || '#cfd3dc';
    const neon = o.neon && o.neon !== 'none' ? o.neon : null;
    const ink = lum(c) > 0.55 ? '#14161f' : '#f6f7fb';
    let s = `<svg viewBox="-6 -4 72 108" xmlns="http://www.w3.org/2000/svg" class="carsvg"${neon ? ` style="filter:drop-shadow(0 0 3px ${neon}) drop-shadow(0 0 9px ${neon})"` : ''}>`;
    s += `<defs><linearGradient id="g${n}" x1="0" x2="1"><stop offset="0" stop-color="${shade(c, 34)}"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${shade(c, -38)}"/></linearGradient><clipPath id="c${n}"><path d="${m.body}"/></clipPath></defs>`;
    s += `<ellipse cx="30" cy="54" rx="34" ry="52" fill="#000" opacity=".28" transform="translate(2 4)"/>`;
    if (m.under) s += m.under(d);
    for (const [x, y, w, h] of m.wheels) {
      s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2.6" fill="#0b0d14"/><rect x="${x + w * 0.28}" y="${y + h * 0.22}" width="${w * 0.44}" height="${h * 0.56}" rx="1.6" fill="${rim}"/>`;
    }
    s += `<path d="${m.body}" fill="url(#g${n})" stroke="${d}" stroke-width="1.2" stroke-linejoin="round"/>`;
    if (o.stripe === 'single') s += `<rect x="25" y="0" width="10" height="100" fill="${ink}" opacity=".9" clip-path="url(#c${n})"/>`;
    if (o.stripe === 'double') s += `<rect x="20" y="0" width="6" height="100" fill="${ink}" opacity=".9" clip-path="url(#c${n})"/><rect x="34" y="0" width="6" height="100" fill="${ink}" opacity=".9" clip-path="url(#c${n})"/>`;
    s += m.over(c, d);
    s += `<path d="${m.body}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width=".8"/>`;
    if (o.cop) s += `<rect x="9" y="36" width="9" height="28" fill="#111"/><rect x="42" y="36" width="9" height="28" fill="#111"/><rect x="17" y="46" width="26" height="7" rx="2" fill="#111"/><rect x="17" y="46" width="13" height="7" rx="2" class="siren-l"/><rect x="30" y="46" width="13" height="7" rx="2" class="siren-r"/>`;
    if (o.spoiler) {
      const y = m.spY;
      s += `<path d="M14 ${y - 3}h4v4h-4zM42 ${y - 3}h4v4h-4z" fill="#0b0d14"/><rect x="6" y="${y}" width="48" height="6" rx="2" fill="#14161f" stroke="${c}" stroke-width="1.4"/>`;
    }
    return s + '</svg>';
  }

  window.carSVG = carSVG;
  window.carShade = shade;
})();
