/* Shared by server (require) and browser (window.Shared): board, cars, rules helpers. */
(function (root) {
  'use strict';

  const CARS = [
    { id: 'f1',      name: 'F1 Racer',            tag: 'Open-wheel rocket', speed: 0.22 },
    { id: 'urus',    name: 'Lamborghini Urus',    tag: 'Super-SUV',         speed: 0.30 },
    { id: 'huracan', name: 'Lamborghini Huracán', tag: 'V10 wedge',         speed: 0.25 },
    { id: 'ferrari', name: 'Ferrari',             tag: 'Prancing classic',  speed: 0.24 },
    { id: 'rolls',   name: 'Rolls-Royce',         tag: 'Silent luxury',     speed: 0.33 },
    { id: 'bugatti', name: 'Bugatti',             tag: 'Hypercar',          speed: 0.23 },
    { id: 'mclaren', name: 'McLaren',             tag: 'Track weapon',      speed: 0.24 },
    { id: 'porsche', name: 'Porsche',             tag: 'Rear-engine icon',  speed: 0.27 },
  ];

  const COLORS = ['#ff3b4e', '#ff8a1f', '#ffc247', '#9be34a', '#27d9c4', '#2f9bff',
                  '#6b5bff', '#c04bff', '#ff4fa3', '#f2f2f2', '#2b2f45', '#c9a24a'];
  const NEONS = ['none', '#27d9c4', '#ff4fa3', '#ffc247', '#6b5bff', '#ff3b4e'];
  const RIMS = { silver: '#cfd3dc', gold: '#e2b94d', black: '#14161f', red: '#ff3b4e' };
  const STRIPES = ['none', 'single', 'double'];

  const LIMITS = { maxPlayers: 8, startCash: 1500, goBonus: 200, jailFine: 50 };

  const GROUPS = {
    brown:  { color: '#8a5a44', houseCost: 50,  label: 'Brown' },
    lblue:  { color: '#7fd3ff', houseCost: 50,  label: 'Sky' },
    pink:   { color: '#ff6fb5', houseCost: 100, label: 'Pink' },
    orange: { color: '#ff9f2e', houseCost: 100, label: 'Orange' },
    red:    { color: '#ff3b4e', houseCost: 150, label: 'Red' },
    yellow: { color: '#ffd93b', houseCost: 150, label: 'Yellow' },
    green:  { color: '#3ddc84', houseCost: 200, label: 'Green' },
    dblue:  { color: '#3a5bff', houseCost: 200, label: 'Royal' },
  };

  const P = (name, group, price) => ({ type: 'prop', name, group, price });
  const RAW = [
    { type: 'go', name: 'START', icon: '🏁' },
    P('Buddh Circuit', 'brown', 60),
    { type: 'pit', name: 'Pit Stop', icon: '🛠️' },
    P('Sepang', 'brown', 60),
    { type: 'tax', name: 'Entry Fee', amount: 200, icon: '💸' },
    { type: 'garage', name: 'North Garage', price: 200, icon: '🏎️' },
    P('Suzuka', 'lblue', 100),
    { type: 'chance', name: 'Chance', icon: '❓' },
    P('Interlagos', 'lblue', 100),
    P('Zandvoort', 'lblue', 120),
    { type: 'jail', name: 'Jail', icon: '🚔' },
    P('Spa', 'pink', 140),
    { type: 'util', name: 'Fuel Station', price: 150, icon: '⛽' },
    P('Silverstone', 'pink', 140),
    P('Monza', 'pink', 160),
    { type: 'garage', name: 'East Garage', price: 200, icon: '🏎️' },
    P('Imola', 'orange', 180),
    { type: 'pit', name: 'Pit Stop', icon: '🛠️' },
    P('Barcelona', 'orange', 180),
    P('Red Bull Ring', 'orange', 200),
    { type: 'parking', name: 'Rest Stop', icon: '☕' },
    P('Baku', 'red', 220),
    { type: 'chance', name: 'Chance', icon: '❓' },
    P('Jeddah', 'red', 220),
    P('Miami', 'red', 240),
    { type: 'garage', name: 'South Garage', price: 200, icon: '🏎️' },
    P('Austin', 'yellow', 260),
    P('Montreal', 'yellow', 260),
    { type: 'util', name: 'Tyre Works', price: 150, icon: '🛞' },
    P('Melbourne', 'yellow', 280),
    { type: 'gotojail', name: 'Go to Jail', icon: '👮' },
    P('Singapore', 'green', 300),
    P('Abu Dhabi', 'green', 300),
    { type: 'pit', name: 'Pit Stop', icon: '🛠️' },
    P('Las Vegas', 'green', 320),
    { type: 'garage', name: 'West Garage', price: 200, icon: '🏎️' },
    { type: 'chance', name: 'Chance', icon: '❓' },
    P('Monaco', 'dblue', 350),
    { type: 'tax', name: 'Luxury Tax', amount: 100, icon: '💎' },
    P('Le Mans', 'dblue', 400),
  ];

  const RENT_F = [0.08, 0.4, 1.2, 3.4, 4.8, 6.0];
  const BOARD = RAW.map((t, i) => {
    const o = Object.assign({ i }, t);
    if (t.type === 'prop') {
      o.houseCost = GROUPS[t.group].houseCost;
      o.rent = RENT_F.map(f => Math.round(t.price * f));
    }
    return o;
  });

  const groupIdx = g => BOARD.filter(t => t.group === g).map(t => t.i);
  const mortgageValue = i => Math.floor(BOARD[i].price / 2);
  const unmortgageCost = i => Math.ceil(BOARD[i].price / 2 * 1.1);

  // Each returns an error string, or null when the action is allowed.
  function buildError(props, pid, cash, i) {
    const t = BOARD[i], st = props[i];
    if (!t || t.type !== 'prop' || !st || st.owner !== pid) return 'You do not own that circuit';
    const grp = groupIdx(t.group);
    if (!grp.every(j => props[j] && props[j].owner === pid && !props[j].mortgaged))
      return 'Own the whole colour set (none mortgaged) to build';
    if (st.houses >= 5) return 'Already a hotel';
    if (st.houses > Math.min(...grp.map(j => props[j].houses))) return 'Build evenly across the set';
    if (cash < t.houseCost) return 'Not enough cash';
    return null;
  }
  function sellError(props, pid, i) {
    const t = BOARD[i], st = props[i];
    if (!t || t.type !== 'prop' || !st || st.owner !== pid) return 'You do not own that circuit';
    if (st.houses < 1) return 'No houses to sell';
    if (st.houses < Math.max(...groupIdx(t.group).map(j => props[j].houses))) return 'Sell evenly across the set';
    return null;
  }
  function mortgageError(props, pid, i) {
    const t = BOARD[i], st = props[i];
    if (!t || !t.price || !st || st.owner !== pid) return 'You do not own that';
    if (st.mortgaged) return 'Already mortgaged';
    if (t.group && groupIdx(t.group).some(j => props[j] && props[j].houses > 0)) return 'Sell the houses in this set first';
    return null;
  }
  function unmortgageError(props, pid, cash, i) {
    const st = props[i];
    if (!st || st.owner !== pid || !st.mortgaged) return 'Not mortgaged';
    if (cash < unmortgageCost(i)) return 'Not enough cash';
    return null;
  }

  const api = { CARS, COLORS, NEONS, RIMS, STRIPES, LIMITS, GROUPS, BOARD,
    groupIdx, mortgageValue, unmortgageCost, buildError, sellError, mortgageError, unmortgageError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Shared = api;
})(typeof window !== 'undefined' ? window : globalThis);
