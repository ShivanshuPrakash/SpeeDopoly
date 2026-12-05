/* Shared by server (require) and browser (window.Shared): board, cars, rules helpers. */
(function (root) {
  'use strict';

  // Real car photos live in public/cars/<id>.png (transparent cutouts).
  // facing = which way the car points in the photo. speed = seconds per tile when driving.
  const CARS = [
    { id: 'terzo',    name: 'Lamborghini Terzo Millennio', tag: 'Electric concept',   facing: 'left',  w: 720, h: 260, speed: 0.22 },
    { id: 'sf90',     name: 'Ferrari SF90',                tag: 'Hybrid supercar',    facing: 'left',  w: 720, h: 274, speed: 0.22 },
    { id: 'm3',       name: 'BMW M3',                      tag: 'Tuned super-saloon', facing: 'left',  w: 720, h: 316, speed: 0.26 },
    { id: 'phantom',  name: 'Rolls-Royce Phantom',         tag: 'Silent luxury',      facing: 'right', w: 720, h: 365, speed: 0.34 },
    { id: 'gt3',      name: 'Porsche 911 GT3',             tag: 'Track-day weapon',   facing: 'left',  w: 720, h: 358, speed: 0.25 },
    { id: 'agera',    name: 'Koenigsegg Agera',            tag: 'Hypercar',           facing: 'left',  w: 720, h: 294, speed: 0.22 },
    { id: 'veyron',   name: 'Bugatti Veyron',              tag: 'Super Sport',        facing: 'left',  w: 720, h: 285, speed: 0.23 },
    { id: 'gt500',    name: 'Ford Mustang Shelby GT500',   tag: 'American muscle',    facing: 'right', w: 720, h: 355, speed: 0.26 },
    { id: 'defender', name: 'Land Rover Defender',         tag: 'Off-road king',      facing: 'left',  w: 720, h: 375, speed: 0.32 },
  ];

  const COLORS = ['#ff3b4e', '#ff8a1f', '#ffc247', '#9be34a', '#27d9c4', '#2f9bff',
                  '#6b5bff', '#c04bff', '#ff4fa3', '#f2f2f2', '#2b2f45', '#c9a24a'];
  const NEONS = ['none', '#27d9c4', '#ff4fa3', '#ffc247', '#6b5bff', '#ff3b4e'];

  const LIMITS = { maxPlayers: 8, startCash: 1500, goBonus: 200, jailFine: 50 };

  const GROUPS = {
    brown:  { color: '#8f6b55', houseCost: 50,  label: 'Brown' },
    lblue:  { color: '#6fb4d8', houseCost: 50,  label: 'Sky' },
    pink:   { color: '#d17ba6', houseCost: 100, label: 'Rose' },
    orange: { color: '#de8a3e', houseCost: 100, label: 'Amber' },
    red:    { color: '#c9484f', houseCost: 150, label: 'Crimson' },
    yellow: { color: '#d8b94c', houseCost: 150, label: 'Gold' },
    green:  { color: '#4fa878', houseCost: 200, label: 'Emerald' },
    dblue:  { color: '#4d66cf', houseCost: 200, label: 'Royal' },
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

  const api = { CARS, COLORS, NEONS, LIMITS, GROUPS, BOARD,
    groupIdx, mortgageValue, unmortgageCost, buildError, sellError, mortgageError, unmortgageError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Shared = api;
})(typeof window !== 'undefined' ? window : globalThis);
