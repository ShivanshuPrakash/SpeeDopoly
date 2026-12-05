'use strict';
const assert = require('assert');
const L = require('../public/lane.js');
const near = (a, b, e = 1e-6, m = '') => assert(Math.abs(a - b) <= e, `${m} expected ${b} got ${a}`);

// the lane is a closed loop: continuous, unit-speed, and the directions are unit vectors
let prev = L.lanePoint(0);
for (let s = 0.02; s <= L.P + 0.02; s += 0.02) {
  const p = L.lanePoint(s);
  assert(Math.hypot(p.x - prev.x, p.z - prev.z) < 0.0201, 'lane jumps at s=' + s);
  near(Math.hypot(p.dx, p.dz), 1, 1e-9, 'dir not unit');
  prev = p;
}
near(L.lanePoint(0).x, L.lanePoint(L.P).x, 1e-6); near(L.lanePoint(0).z, L.lanePoint(L.P).z, 1e-6);

// cars go clockwise seen from above: START corner -> left along the bottom edge -> up the left side
const a = L.lanePoint(L.tileS(1)), b = L.lanePoint(L.tileS(9)), c = L.lanePoint(L.tileS(15)), d = L.lanePoint(L.tileS(25)), e = L.lanePoint(L.tileS(35));
assert(a.x > 3.9 && a.z > 4.7 && a.dx < 0, 'tile 1 is on the bottom edge heading left');
assert(b.x < -3.9 && b.z > 4.7, 'tile 9 is at the bottom-left end');
assert(c.x < -4.7 && c.dz < 0, 'tile 15 is on the left edge heading up');
assert(d.z < -4.7 && d.dx > 0, 'tile 25 is on the top edge heading right');
assert(e.x > 4.7 && e.dz > 0, 'tile 35 is on the right edge heading down');

// tiles are in increasing s order and roughly one tile apart on straights
let last = L.tileS(0);
for (let i = 1; i < 40; i++) { const s = L.tileS(i); assert(s > last, 'tileS not increasing at ' + i); if (i % 10 && (i - 1) % 10) near(s - last, 1, 0.05, 'spacing ' + i); last = s; }
assert(L.tileS(39) < L.P);

// tiles tile the board exactly (total area) and labels face outward
let area = 0;
for (let i = 0; i < 40; i++) { const t = L.tileRect(i); area += t.w * t.d; assert(Math.abs(t.cx) <= L.HALF && Math.abs(t.cz) <= L.HALF); }
near(area, 4 * 1.6 * 1.6 + 36 * 1.6, 1e-9, 'ring area');
// yaw (rotation about Y of a +X-facing car) points the car along the travel direction
const p0 = L.lanePoint(10), yaw = L.yawOf(p0.dx, p0.dz);
near(Math.cos(yaw), p0.dx, 1e-9); near(-Math.sin(yaw), p0.dz, 1e-9);
// camera side: outward() is axis aligned at edge centres
const o = L.outward(0, 4.8); near(o.z, 1, 1e-9); near(o.x, 0, 1e-9);
const o2 = L.outward(4.8, 4.8); near(o2.x, o2.z, 1e-9);
console.log('ok - lane geometry (loop, order, spacing, headings, tiles)');
