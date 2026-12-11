// Serves the repository on one port, for an Android emulator reached through
// `adb reverse`. The phone sees it as http://localhost, which browsers treat as
// a secure page, as they do the live https site.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../../', import.meta.url);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

const fileOf = (url) => fileURLToPath(new URL(new URL(url, 'http://x').pathname.slice(1) || 'index.html', ROOT));

const MISSING = new Set(['ENOENT', 'EISDIR']);

async function answer(request, response) {
  const file = fileOf(request.url);
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch (err) {
    response.writeHead(MISSING.has(err.code) ? 404 : 500).end();
  }
}

export const serve = (port) => new Promise((done) => {
  const server = createServer(answer).listen(port, '127.0.0.1', () => done(server));
});
