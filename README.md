# Secret Number

A multiplayer web recreation of the **Secret Number** match from season 1 of *The Devil's Plan*. 2–12 players, real-time, with a server that owns every secret. A fan project, not affiliated with Netflix or the show's producers. No official logos or artwork are used.

## Rules as implemented

Each player is secretly assigned a distinct number from 1 to 100. Nobody sees theirs, including its owner.

**Tickets.** Everyone starts with one ticket each of Plus, Multiply, Divide and Zero. One extra set can be bought (costs points, host-configurable, default 1).
**Contact.** Two players enter one of two contact rooms and play the *same* ticket type. Both see the clue, which describes the two numbers together:

| Ticket | Clue |
|---|---|
| Plus | Sum. 20 or less shows as "3–20"; 180 or more shows as "180–199" |
| Multiply | Last digit of the product |
| Divide | Larger ÷ smaller, remainder dropped |
| Zero | Count of zero digits in the numbers strictly between the two |

The clue engine is tested against every contact logged from the original broadcast (`tests/rules.test.js`).

**Answer sheet and scoring (points only, per game).** Own number +5 right / −5 wrong / 0 blank. Each other player +1 right / −1 wrong / 0 blank. +5 for getting every number right. −1 for each other player who guesses *your* number. Extra ticket set −1 (configurable). Highest score wins. Pieces, elimination and prison from the TV format are not used, and nothing carries over between games.

### Adaptations (not in the original rules)
Point scoring in place of Pieces; the extra-set point cost; a configurable timer (original: 2 hours); private 1-to-1 messaging standing in for in-person talk; the note-taking number board; a 90-second limit on waiting in a contact room; ticket transfers (seen on air, host toggle).

### Unverified details and how they are handled
Physical number assignment (uniform random, server side); blank own-number guess (scores 0); duplicate guesses on one sheet (warned, not blocked); who sees contact results (only the two participants; everyone sees *that* a contact happened and in which room, never the ticket or result).

## Privacy model
The server holds all numbers. `server/view.js` is the only code that builds what a client receives, and it never includes the numbers, other players' sheets, tickets, contact results or DMs. Numbers and every guess are sent only in the results phase. Tests assert this at the unit level and by recording every packet received by every client in a real multiplayer session.
Reconnection uses a random 192-bit session token kept in the browser's localStorage.

## Run locally
```bash
npm install
npm run dev:server   # terminal 1: server on :3001
npm run dev:client   # terminal 2: client on :5173 (proxies sockets)
```
Production-style: `npm run build && npm start`, then open http://localhost:3001.

## Tests
`npm test` runs the clue engine, scoring, room state machine, projection/secrecy checks and a full multiplayer session over real WebSockets (create, join, contact, DM, reconnect, answers, results, rematch).

## Environment variables (all optional)
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | 3001 | Set automatically by Render |
| `MAX_ROOMS` | 200 | Cap on simultaneous in-memory rooms |
| `ROOM_TTL_MINUTES` | 120 | Delete rooms with nobody connected after this long |
| `CLIENT_ORIGIN` | unset | Only if the client is hosted on a different origin |

No secrets or credentials are used.

## Deploy to Render (separate from your Game Hub)
1. Put this folder in its own GitHub repository.
2. Render → New → **Web Service** → connect that repo.
3. Build command `npm ci && npm run build`; start command `npm start`; health check path `/healthz`; set `NODE_VERSION=20`.
   (Or use the included `render.yaml` Blueprint.)
4. Keep it to **one instance**: rooms are held in memory.

Caveats: a restart or redeploy ends active games, and Render's free tier sleeps when idle (the first visit after sleeping is slow). A paid instance avoids the sleep.

## Layout
`shared/rules.js` clue engine and scoring · `server/room.js` state machine · `server/view.js` per-player projection · `server/app.js` Express + Socket.IO · `client/` React UI · `tests/`.
