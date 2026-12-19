// Статический сервер для макета: node elementor/serve.mjs → http://localhost:5178/preview/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };

createServer(async (req, res) => {
	if (req.method === 'POST' && req.url === '/__log') {
		let body = '';
		req.on('data', (c) => (body += c));
		req.on('end', () => { console.log('[page]', body); res.writeHead(204).end(); });
		return;
	}
	let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	if (path === '/') path = '/preview/index.html';
	if (path.endsWith('/')) path += 'index.html';
	const file = normalize(join(root, path));
	if (!file.startsWith(normalize(root))) return res.writeHead(403).end();
	try {
		const data = await readFile(file);
		res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
	} catch {
		res.writeHead(404).end('Not found');
	}
}).listen(5178, () => console.log('http://localhost:5178/preview/'));
