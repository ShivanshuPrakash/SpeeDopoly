'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Room } = require('./game');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.map': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (url === '/healthz') { res.writeHead(200); return res.end('ok'); }
  let root = PUB, rel = url === '/' ? 'index.html' : url;
  if (url.startsWith('/vendor/three/')) { root = path.join(__dirname, 'node_modules', 'three'); rel = url.slice('/vendor/three/'.length); }
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
});

const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
}

const wss = new WebSocketServer({ server, path: '/ws' });
const out = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function attach(ws, room, p) {
  p.raw = s => { if (ws.readyState === 1) ws.send(s); };
  p.connected = true;
  ws.ctx = { room, p };
  out(ws, { t: 'joined', code: room.code, id: p.id, token: p.token });
}

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'create' || m.t === 'join') {
      if (ws.ctx) return;
      let room;
      if (m.t === 'create') { room = new Room(newCode()); rooms.set(room.code, room); }
      else {
        room = rooms.get(String(m.code || '').toUpperCase().trim());
        if (!room) return out(ws, { t: 'err', msg: 'No room with that code', fatal: true });
        if (room.phase !== 'lobby') return out(ws, { t: 'err', msg: 'That race has already started', fatal: true });
      }
      const p = room.addPlayer(m.name);
      if (!p) return out(ws, { t: 'err', msg: 'Room is full (8 drivers max)', fatal: true });
      room.customize(p, { car: m.car, color: m.color, mods: m.mods });   // chosen on the landing page
      attach(ws, room, p);
      room.sendState();
      return;
    }

    if (m.t === 'resume') {
      const room = rooms.get(String(m.code || '').toUpperCase());
      const p = room && room.players.find(x => x.token === m.token);
      if (!p) return out(ws, { t: 'noresume' });
      if (ws.ctx) return;
      attach(ws, room, p);
      room.setConnected(p, true);
      return;
    }

    if (m.t === 'ping') return out(ws, { t: 'pong' });
    if (!ws.ctx) return;
    const { room, p } = ws.ctx;
    if (m.t === 'leave') {
      room.removePlayer(p);
      ws.ctx = null;
      room.sendState();
      return out(ws, { t: 'left' });
    }
    room.handle(p, m);
  });

  ws.on('close', () => {
    if (!ws.ctx) return;
    const { room, p } = ws.ctx;
    if (p.raw && ws.ctx.room.players.includes(p)) {
      p.connected = false;
      room.setConnected(p, false);
      // In the lobby a dropped player is removed if they do not come back quickly.
      if (room.phase === 'lobby') {
        setTimeout(() => {
          if (!p.connected && room.phase === 'lobby' && room.players.includes(p)) { room.removePlayer(p); room.sendState(); }
        }, 20000);
      }
    }
  });
});

// Keep connections alive behind proxies and drop dead sockets.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false; ws.ping();
  }
}, 25000);

// Clean up abandoned rooms.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const anyone = room.players.some(p => p.connected);
    if (!anyone && now - room.touched > 30 * 60 * 1000) { room.destroy(); rooms.delete(code); }
  }
}, 5 * 60 * 1000);

server.listen(PORT, () => console.log(`Speedopoly running on http://localhost:${PORT}`));
