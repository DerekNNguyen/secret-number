import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = createApp({
  distDir: path.join(here, '..', 'dist'),
  maxRooms: Number(process.env.MAX_ROOMS) || 200,
  ttlMinutes: Number(process.env.ROOM_TTL_MINUTES) || 120,
  clientOrigin: process.env.CLIENT_ORIGIN || undefined,
});
const port = Number(process.env.PORT) || 3001;
server.listen(port).then((p) => console.log(`Secret Number server listening on ${p}`));
