/* Track geometry shared by the 3D view and its tests (pure math, no THREE).
   World units: 1 = one board tile. The board is 12.2 wide; x right, z toward the viewer (START bottom-right).
   Cars drive clockwise (seen from above) along a rounded-rectangle lane that runs through the inner part of the tiles. */
(function (root) {
  'use strict';
  const T = 12.2, HALF = T / 2;
  const W = [1.6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6];
  const CUM = W.map((_, i) => W.slice(0, i).reduce((a, b) => a + b, 0));
  const CEN = W.map((w, i) => CUM[i] + w / 2);
  const DEPTH = 1.6;

  function gridPos(i) {
    if (i <= 10) return { col: 10 - i, row: 10 };
    if (i <= 19) return { col: 0, row: 10 - (i - 10) };
    if (i <= 30) return { col: i - 20, row: 0 };
    return { col: 10, row: i - 30 };
  }
  const sideOf = i => (i % 10 === 0 ? 'c' : ['b', 'l', 't', 'r'][Math.floor(i / 10)]);

  // Tile rectangle in world coordinates plus the yaw that makes a label read upright from outside the board.
  function tileRect(i) {
    const { col, row } = gridPos(i), side = sideOf(i);
    const x0 = CUM[col] - HALF, z0 = CUM[row] - HALF, w = W[col], d = W[row];
    const yaw = { b: 0, l: -Math.PI / 2, t: Math.PI, r: Math.PI / 2 }[side] ?? (i === 0 || i === 10 ? 0 : Math.PI);
    const inward = { b: [0, -1], l: [1, 0], t: [0, 1], r: [-1, 0] }[side] || [i === 0 ? -1 : i === 10 ? 1 : i === 20 ? 1 : -1, i === 0 || i === 10 ? -1 : 1].map(v => v * Math.SQRT1_2);
    const along = side === 'b' || side === 't' ? w : side === 'l' || side === 'r' ? d : w;   // extent along the edge
    const depth = side === 'b' || side === 't' ? d : side === 'l' || side === 'r' ? w : d;   // extent toward the centre
    return { i, side, x0, z0, w, d, cx: x0 + w / 2, cz: z0 + d / 2, yaw, inward, along, depth, corner: side === 'c' };
  }

  // ---- the lane: 4 quarter-arcs joined by 4 straights, parametrised by distance s from the start of arc 0
  const R = 4.8, RC = 0.75, S = R - RC;
  const ARC = Math.PI / 2 * RC, LINE = 2 * S, P = 4 * ARC + 4 * LINE;
  const segs = [
    { t: 'arc', c: [S, S], a0: 0 }, { t: 'line', p: [S, R], d: [-1, 0] },
    { t: 'arc', c: [-S, S], a0: Math.PI / 2 }, { t: 'line', p: [-R, S], d: [0, -1] },
    { t: 'arc', c: [-S, -S], a0: Math.PI }, { t: 'line', p: [-S, -R], d: [1, 0] },
    { t: 'arc', c: [S, -S], a0: 1.5 * Math.PI }, { t: 'line', p: [R, -S], d: [0, 1] },
  ];
  const BASE = [0, ARC, ARC + LINE, 2 * ARC + LINE, 2 * ARC + 2 * LINE, 3 * ARC + 2 * LINE, 3 * ARC + 3 * LINE, 4 * ARC + 3 * LINE];

  // position and travel direction at distance s along the lane (wraps around)
  function lanePoint(s) {
    s = ((s % P) + P) % P;
    for (let k = 0; k < segs.length; k++) {
      const g = segs[k], len = g.t === 'arc' ? ARC : LINE, loc = s - BASE[k];
      if (loc <= len || k === segs.length - 1) {
        if (g.t === 'arc') {
          const a = g.a0 + loc / RC;
          return { x: g.c[0] + RC * Math.cos(a), z: g.c[1] + RC * Math.sin(a), dx: -Math.sin(a), dz: Math.cos(a) };
        }
        return { x: g.p[0] + g.d[0] * loc, z: g.p[1] + g.d[1] * loc, dx: g.d[0], dz: g.d[1] };
      }
    }
  }
  // yaw (rotation about +Y) for a car that faces +X in its own space
  const yawOf = (dx, dz) => Math.atan2(-dz, dx);

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // distance along the lane at the centre of each tile
  function tileS(i) {
    const { col, row } = gridPos(i);
    if (i === 0) return BASE[0] + ARC / 2;
    if (i < 10) return BASE[1] + clamp(S - (CEN[col] - HALF), 0, LINE);
    if (i === 10) return BASE[2] + ARC / 2;
    if (i < 20) return BASE[3] + clamp(S - (CEN[row] - HALF), 0, LINE);
    if (i === 20) return BASE[4] + ARC / 2;
    if (i < 30) return BASE[5] + clamp((CEN[col] - HALF) + S, 0, LINE);
    if (i === 30) return BASE[6] + ARC / 2;
    return BASE[7] + clamp((CEN[row] - HALF) + S, 0, LINE);
  }

  // when several cars share a tile: offset along the lane (ds) and sideways (lat, + = to the right of travel)
  const SLOTS = [[0, -0.2], [0, 0.2], [-0.62, -0.2], [-0.62, 0.2], [0.62, -0.2], [0.62, 0.2], [-1.24, -0.2], [-1.24, 0.2]];
  const JAIL = { x: -5.6, z: 5.6 };   // inside the jail cell (bottom-left corner tile)

  // direction from the board centre out to a lane position, squared off so each side's camera looks straight at it
  function outward(x, z) {
    const k = 3, nx = Math.sign(x) * Math.pow(Math.abs(x) / HALF, k), nz = Math.sign(z) * Math.pow(Math.abs(z) / HALF, k);
    const l = Math.hypot(nx, nz) || 1;
    return nz === 0 && nx === 0 ? { x: 0, z: 1 } : { x: nx / l, z: nz / l };
  }

  const api = { T, HALF, W, CUM, CEN, DEPTH, gridPos, sideOf, tileRect, R, RC, S, ARC, LINE, P, lanePoint, yawOf, tileS, SLOTS, JAIL, outward };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lane = api;
})(typeof window !== 'undefined' ? window : globalThis);
