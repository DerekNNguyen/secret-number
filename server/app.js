import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { GameError, Room, makeCode } from './room.js';
import { viewFor } from './view.js';

export function createApp({ distDir, now = Date.now, randInt, maxRooms = 200, ttlMinutes = 120, clientOrigin } = {}) {
  const rooms = new Map();
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:",
    });
    next();
  });
  app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.size }));
  if (distDir && fs.existsSync(distDir)) {
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    maxHttpBufferSize: 20_000,
    cors: clientOrigin ? { origin: clientOrigin } : undefined,
  });

  const roomOpts = { now, ...(randInt ? { randInt } : {}) };
  const broadcast = (room) => {
    for (const p of room.players.values()) {
      if (p.connected && p.socketId) io.to(p.socketId).emit('state', viewFor(room, p.id));
    }
  };
  const reply = (cb, fn) => {
    if (typeof cb !== 'function') cb = () => {};
    try { cb({ ok: true, ...(fn() || {}) }); }
    catch (e) {
      if (e instanceof GameError) cb({ ok: false, error: e.message });
      else { console.error(e); cb({ ok: false, error: 'Server error.' }); }
    }
  };
  const attach = (socket, room, player) => {
    if (player.socketId && player.socketId !== socket.id) io.to(player.socketId).emit('session:replaced');
    player.socketId = socket.id;
    room.setConnected(player.id, true);
    socket.data = { code: room.code, pid: player.id };
    broadcast(room);
  };

  io.on('connection', (socket) => {
    let tokens = 20;
    let last = Date.now();
    const allowed = () => {
      const t = Date.now();
      tokens = Math.min(20, tokens + (t - last) / 250);
      last = t;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    };
    const guard = (cb, fn) => (allowed() ? reply(cb, fn) : reply(cb, () => { throw new GameError('Slow down a little.'); }));
    const str = (v, n) => String(v ?? '').slice(0, n);

    socket.on('room:create', (p, cb) => guard(cb, () => {
      if (rooms.size >= maxRooms) throw new GameError('The server is busy. Try again in a few minutes.');
      let code;
      do { code = makeCode(); } while (rooms.has(code));
      const room = new Room(code, roomOpts);
      const player = room.addPlayer(str(p?.name, 40));
      rooms.set(code, room);
      attach(socket, room, player);
      return { code, token: player.token };
    }));

    socket.on('room:join', (p, cb) => guard(cb, () => {
      const room = rooms.get(str(p?.code, 8).trim().toUpperCase());
      if (!room) throw new GameError('No room with that code.');
      if (room.phase !== 'lobby') throw new GameError('That game has already started.');
      const player = room.addPlayer(str(p?.name, 40));
      attach(socket, room, player);
      return { code: room.code, token: player.token };
    }));

    socket.on('session:resume', (p, cb) => guard(cb, () => {
      const room = rooms.get(str(p?.code, 8).trim().toUpperCase());
      const player = room?.findByToken(str(p?.token, 100));
      if (!room || !player) throw new GameError('That session has expired.');
      attach(socket, room, player);
      return { code: room.code };
    }));

    socket.on('act', (a, cb) => guard(cb, () => {
      const room = rooms.get(socket.data?.code);
      const pid = socket.data?.pid;
      if (!room || !pid || !room.players.has(pid)) throw new GameError('You are not in a room.');
      if (typeof a !== 'object' || a === null) throw new GameError('Invalid action.');
      let out;
      switch (a.type) {
        case 'settings': room.updateSettings(pid, a.settings); break;
        case 'start': room.start(pid); break;
        case 'endEarly': room.endInvestigation(pid); break;
        case 'contact:enter': out = room.enterContact(pid, { room: a.room, type: a.ticket, withId: a.withId }); break;
        case 'contact:leave': room.leaveContact(pid); break;
        case 'ticket:buy': room.buyExtraSet(pid); break;
        case 'ticket:give': room.giveTicket(pid, { to: a.to, type: a.ticket }); break;
        case 'dm': room.sendDm(pid, { to: a.to, text: a.text }); break;
        case 'sheet:save': room.saveSheet(pid, a.sheet); break;
        case 'sheet:submit': room.submitSheet(pid, a.sheet); break;
        case 'rematch': room.rematch(pid); break;
        case 'leave': {
          room.leave(pid);
          const p = room.players.get(pid);
          if (p) p.socketId = null;
          socket.data = {};
          broadcast(room);
          return {};
        }
        default: throw new GameError('Unknown action.');
      }
      broadcast(room);
      return out;
    }));

    socket.on('disconnect', () => {
      const room = rooms.get(socket.data?.code);
      const p = room?.players.get(socket.data?.pid);
      if (room && p && p.socketId === socket.id) {
        p.socketId = null;
        room.leaveContact(p.id);
        room.setConnected(p.id, false);
        broadcast(room);
      }
    });
  });

  const timer = setInterval(() => {
    const t = now();
    for (const [code, room] of rooms) {
      if (room.tick()) broadcast(room);
      const anyone = [...room.players.values()].some((p) => p.connected);
      if (room.players.size === 0 || (!anyone && t - room.lastActive > ttlMinutes * 60_000)) rooms.delete(code);
    }
  }, 1000);
  timer.unref();

  return {
    app, httpServer, io, rooms,
    listen: (port) => new Promise((resolve) => httpServer.listen(port, () => resolve(httpServer.address().port))),
    close: () => new Promise((resolve) => { clearInterval(timer); io.close(() => resolve()); }),
  };
}
