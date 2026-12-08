'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = { '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.txt': 'text/plain' };
const CLIENT = "<script>(()=>{const connect=()=>{const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/__jstools');ws.onmessage=()=>location.reload();ws.onclose=()=>setTimeout(connect,1000);};connect();})();</script>";
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function inject(html) {
  const i = html.toLowerCase().lastIndexOf('</body>');
  return i < 0 ? html + CLIENT : html.slice(0, i) + CLIENT + html.slice(i);
}

async function listen(server, preferred) {
  const attempt = (port) => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve(server.address().port); });
  });
  try { return await attempt(preferred); } catch (e) {
    if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e;
    return attempt(0);
  }
}

async function start(root, preferredPort = 5500) {
  const { WebSocketServer } = require('ws');
  const base = fs.realpathSync(root);
  const server = http.createServer(async (req, res) => {
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    try {
      // Reject foreign Host headers (DNS rebinding).
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return send(403, 'text/plain', 'Forbidden');
      const url = decodeURIComponent(req.url.split('?')[0]);
      let file = path.join(base, path.normalize('/' + url));
      if ((await fs.promises.stat(file)).isDirectory()) {
        if (!url.endsWith('/')) { res.writeHead(301, { Location: encodeURI(url.replace(/^\/+/, '/')) + '/' }); return res.end(); }
        const index = path.join(file, 'index.html');
        if (fs.existsSync(index)) file = index;
        else {
          const names = (await fs.promises.readdir(file)).filter((n) => !n.startsWith('.'));
          return send(200, 'text/html; charset=utf-8', inject(`<!doctype html><meta charset="utf-8"><ul>${names.map((n) => `<li><a href="${encodeURIComponent(n)}">${escapeHtml(n)}</a></li>`).join('')}</ul>`));
        }
      }
      const real = await fs.promises.realpath(file);
      const relative = path.relative(base, real);
      if (relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep).some((p) => p.startsWith('.'))) return send(403, 'text/plain', 'Forbidden');
      const type = MIME[path.extname(real).toLowerCase()] || 'application/octet-stream';
      const data = await fs.promises.readFile(real);
      const full = /^text|json|svg/.test(type) ? `${type}; charset=utf-8` : type;
      return send(200, full, type === 'text/html' ? inject(data.toString('utf8')) : data);
    } catch (e) {
      return send(e.code === 'ENOENT' ? 404 : 500, 'text/plain', e.code === 'ENOENT' ? 'Not found' : 'Server error');
    }
  });
  const port = await listen(server, preferredPort);
  const wss = new WebSocketServer({ server, path: '/__jstools' });
  return {
    port,
    root: base,
    reload() { for (const client of wss.clients) if (client.readyState === 1) client.send('reload'); },
    stop() {
      for (const client of wss.clients) client.terminate();
      wss.close();
      if (server.closeAllConnections) server.closeAllConnections();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

module.exports = { start };
