// Servidor local para probar la página sin Vercel.
//   GOOGLE_MAPS_API_KEY=... npm run dev     → usa Google de verdad
//   MOCK_GOOGLE=1 npm run dev               → simula Google (sin clave, sin costo)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// Carga muga-rutas/.env (no se sube a GitHub) para tener la clave en tu computadora.
try {
  for (const line of (await readFile(join(root, '.env'), 'utf8')).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {
  /* sin .env: se usan las variables del sistema */
}

const PORT = Number(process.env.PORT || 3000);

if (process.env.MOCK_GOOGLE) {
  process.env.GOOGLE_MAPS_API_KEY ||= 'mock';
  const { installGoogleMock } = await import('./google-mock.mjs');
  installGoogleMock();
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5).replace(/[^a-z]/g, '');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    req.body = raw ? JSON.parse(raw) : {};
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; };
    try {
      const mod = await import(join(root, 'api', `${name}.js`));
      return await mod.default(req, res);
    } catch (e) {
      res.statusCode = 404;
      return res.end(String(e.message));
    }
  }
  const file = normalize(join(root, 'public', url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(join(root, 'public'))) { res.statusCode = 403; return res.end(); }
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch {
    res.statusCode = 404;
    res.end('No encontrado');
  }
}).listen(PORT, () => console.log(`Rutas MuGa en http://localhost:${PORT}${process.env.MOCK_GOOGLE ? ' (Google simulado)' : ''}`));
