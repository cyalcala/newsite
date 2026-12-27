'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CANDIDATE_DIR = path.join(ROOT, 'build-portfolio-candidate');
const RIVER_BUILD_DIR = path.join(ROOT, 'build');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf'
};

function isRiverRoute(pathname) {
  return (
    pathname === '/freebies' ||
    pathname.startsWith('/freebies/') ||
    pathname === '/work/ai-freebies-river' ||
    pathname.startsWith('/work/ai-freebies-river/')
  );
}

function safeJoin(base, reqPath) {
  const clean = path.posix.normalize(reqPath).replace(/^\/+/, '');
  const full = path.resolve(base, clean);
  if (!full.startsWith(base)) return null;
  return full;
}

function resolveFile(base, pathname) {
  const direct = safeJoin(base, pathname);
  if (direct && fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const idx = safeJoin(base, pathname.replace(/\/?$/, '/index.html'));
  if (idx && fs.existsSync(idx) && fs.statSync(idx).isFile()) return idx;
  return null;
}

function createServer({ withLocalRiver = false } = {}) {
  return http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/resume' || pathname === '/resume/') {
      res.writeHead(302, { Location: '/assets/Cyrus-Alcala-Resume-2026.pdf' });
      res.end();
      return;
    }

    let filePath = null;
    if (isRiverRoute(pathname)) {
      if (withLocalRiver) {
        if (pathname === '/freebies') {
          res.writeHead(301, { Location: '/freebies/' });
          res.end();
          return;
        }
        filePath = resolveFile(RIVER_BUILD_DIR, pathname);
      } else {
        // Pages-only preview: clearly indicate River Worker ownership
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Pages-only preview: /freebies/* and /work/ai-freebies-river/* are served by Worker ai-freebies-river-static in production. Pass --with-local-river to mount local build/ for combined preview.\n');
        return;
      }
    } else {
      filePath = resolveFile(CANDIDATE_DIR, pathname);
    }

    if (!filePath) {
      const notFound = path.join(CANDIDATE_DIR, '404.html');
      const body = fs.existsSync(notFound) ? fs.readFileSync(notFound) : Buffer.from('Not Found');
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(body);
      return;
    }

    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Accept-Ranges': 'bytes'
    };

    const range = req.headers.range;
    if (range && /^bytes=\d*-\d*$/.test(range)) {
      const [startStr, endStr] = range.replace(/^bytes=/, '').split('-');
      const start = startStr ? parseInt(startStr, 10) : 0;
      const end = endStr ? Math.min(parseInt(endStr, 10), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        res.writeHead(206, {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': end - start + 1
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }

    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4195);
  const withLocalRiver = process.argv.includes('--with-local-river') || process.env.WITH_LOCAL_RIVER === '1';
  const server = createServer({ withLocalRiver });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Serving isolated portfolio candidate on http://127.0.0.1:${port}/ (${withLocalRiver ? 'with local River build/ mounted on the 4 Worker patterns' : 'Pages-only preview'})`);
  });
}

module.exports = { createServer, CANDIDATE_DIR };
