import { createServer } from 'node:http';
import { getAISettings, waterMiddleware } from './verify-water.js';
import { photoAuthSettings } from './photoAuth.js';

// Deploy behind HTTPS. The mobile client points VITE_API_BASE_URL at this server.
const handler = waterMiddleware({ ...getAISettings(process.env), ...photoAuthSettings(process.env) });
const server = createServer((request, response) => handler(request, response, () => {
  response.writeHead(404); response.end();
}));
server.headersTimeout = 15000;
server.requestTimeout = 20000;
server.listen(Number(process.env.PORT || 8787), process.env.HOST || '127.0.0.1');
