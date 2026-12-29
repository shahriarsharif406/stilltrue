// Zero-dependency server for local use or any Node host.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handle } from './src/handler.mjs';
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const root = import.meta.dirname, allowed = /^(index\.html|app\.mjs|style\.css|src\/[\w-]+\.mjs|assets\/[\w.-]+)$/;
createServer(async (req, res) => {
  if (req.url === '/api/agent' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 1000) return res.writeHead(413).end(); }
    let body; try { body = JSON.parse(raw); } catch { body = {}; }
    const [status, out] = await handle(body, process.env.GEMINI_API_KEY);
    return res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(out));
  }
  const path = normalize(req.url.split('?')[0]).replace(/^\//, '') || 'index.html';
  if (!allowed.test(path)) return res.writeHead(404).end('not found');
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(join(root, path))); }
  catch { res.writeHead(404).end('not found'); }
}).listen(process.env.PORT || 3000, () => console.log('StillTrue on http://localhost:' + (process.env.PORT || 3000)));
