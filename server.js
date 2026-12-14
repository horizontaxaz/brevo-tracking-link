import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clearHistory,
  generateTrackingLinks,
  getPublicConfigStatus,
  readHistory,
  readLatestLinksFile,
  validateTargetUrl,
} from './lib/brevo.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = resolve(__dirname, 'public');
const PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = resolve(process.env.DATA_DIR || resolve(__dirname, 'data'));

// Ensure DATA_DIR is propagated to lib/brevo helpers when unset
process.env.DATA_DIR = DATA_DIR;

const STATIC_FILES = new Map([
  ['/', { path: resolve(PUBLIC_DIR, 'index.html'), type: 'text/html; charset=utf-8' }],
  ['/index.html', { path: resolve(PUBLIC_DIR, 'index.html'), type: 'text/html; charset=utf-8' }],
  ['/styles.css', { path: resolve(PUBLIC_DIR, 'styles.css'), type: 'text/css; charset=utf-8' }],
  ['/app.js', { path: resolve(PUBLIC_DIR, 'app.js'), type: 'text/javascript; charset=utf-8' }],
]);

const MAX_BODY_BYTES = 32 * 1024;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request body too large.'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON payload.'), { statusCode: 400 });
  }
}

function writeSseEvent(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;
  const method = req.method || 'GET';

  try {
    // Health endpoint for Docker / Dockhand HEALTHCHECK
    if (method === 'GET' && pathname === '/health') {
      const cfg = getPublicConfigStatus();
      return sendJson(res, 200, {
        status: 'ok',
        configured: cfg.configured,
        missing: cfg.missing,
      });
    }

    // Status + config overview (no secrets exposed)
    if (method === 'GET' && pathname === '/api/status') {
      return sendJson(res, 200, {
        config: getPublicConfigStatus(),
        history: readHistory(DATA_DIR),
      });
    }

    // History endpoints
    if (method === 'GET' && pathname === '/api/history') {
      return sendJson(res, 200, { history: readHistory(DATA_DIR) });
    }

    if (method === 'DELETE' && pathname === '/api/history') {
      clearHistory(DATA_DIR);
      return sendJson(res, 200, { ok: true, history: [] });
    }

    // Download or read latest links.txt
    if (method === 'GET' && pathname === '/api/links.txt') {
      const content = readLatestLinksFile(DATA_DIR);
      const headers = {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
      };
      if (url.searchParams.get('download') === '1') {
        headers['content-disposition'] = 'attachment; filename="links.txt"';
      }
      res.writeHead(200, headers);
      res.end(content);
      return;
    }

    // Generate tracking links (supports both standard JSON and SSE streaming)
    if (method === 'POST' && pathname === '/api/track') {
      const body = await readJsonBody(req);
      let targetUrl;
      try {
        targetUrl = validateTargetUrl(body.url);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }

      const subject = typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim()
        : undefined;
      const recipient = typeof body.recipient === 'string' && body.recipient.trim()
        ? body.recipient.trim()
        : undefined;

      const wantsStream = (req.headers.accept || '').includes('text/event-stream');

      if (wantsStream) {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });

        try {
          const result = await generateTrackingLinks({
            url: targetUrl,
            subject,
            recipient,
            onProgress: (event) => {
              if (!res.writableEnded) {
                writeSseEvent(res, 'progress', event);
              }
            },
          });
          if (!res.writableEnded) {
            writeSseEvent(res, 'result', result);
            res.end();
          }
        } catch (err) {
          if (!res.writableEnded) {
            writeSseEvent(res, 'error', {
              error: err.message,
              code: err.code || 'TRACKING_ERROR',
              messageId: err.messageId || null,
            });
            res.end();
          }
        }
        return;
      }

      try {
        const result = await generateTrackingLinks({
          url: targetUrl,
          subject,
          recipient,
        });
        return sendJson(res, 200, result);
      } catch (err) {
        const statusCode = err.code === 'MESSAGE_NOT_FOUND' ? 504 : 502;
        return sendJson(res, statusCode, {
          error: err.message,
          code: err.code || 'TRACKING_ERROR',
          messageId: err.messageId || null,
        });
      }
    }

    // Static assets for Web UI
    if (method === 'GET' && STATIC_FILES.has(pathname)) {
      const asset = STATIC_FILES.get(pathname);
      const content = readFileSync(asset.path);
      res.writeHead(200, {
        'content-type': asset.type,
        'cache-control': pathname === '/' || pathname === '/index.html' ? 'no-cache' : 'public, max-age=3600',
      });
      res.end(content);
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    const statusCode = err.statusCode || 500;
    console.error(`[${method} ${pathname}]`, err);
    if (!res.headersSent) {
      sendJson(res, statusCode, { error: err.message || 'Internal server error' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  const status = getPublicConfigStatus();
  console.log(`Brevo Tracking Link server listening on http://${HOST}:${PORT}`);
  console.log(`Data directory: ${DATA_DIR}`);
  if (!status.configured) {
    console.warn(`Warning: Missing environment variables: ${status.missing.join(', ')}`);
  }
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
