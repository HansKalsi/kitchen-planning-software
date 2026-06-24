// A tiny backend embedded in Vite's dev/preview server.
// Persists the kitchen plan to a JSON file on disk so it survives
// browser/localStorage resets, different browsers, and machine restarts.
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PLAN_FILE = path.join(DATA_DIR, 'plan.json');
const LAYOUTS_DIR = path.join(DATA_DIR, 'layouts');

function ensureDir(dir = DATA_DIR) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const slugify = (name) =>
  String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'layout';

function sendJson(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 5_000_000) reject(new Error('payload too large')); // 5MB guard
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

// ---- named saved layouts: /api/layouts and /api/layouts/<slug> ----
function layoutsHandler(req, res, next) {
  const url = (req.url || '').split('?')[0];
  if (!url.startsWith('/api/layouts')) return next();
  const rest = url.slice('/api/layouts'.length).replace(/^\//, ''); // '' or '<slug>'

  // list all saved layouts
  if (req.method === 'GET' && !rest) {
    try {
      ensureDir(LAYOUTS_DIR);
      const files = fs.readdirSync(LAYOUTS_DIR).filter((f) => f.endsWith('.json'));
      const list = files.map((f) => {
        try {
          const j = JSON.parse(fs.readFileSync(path.join(LAYOUTS_DIR, f), 'utf8'));
          return { slug: f.replace(/\.json$/, ''), name: j.name || f, savedAt: j.savedAt || null };
        } catch {
          return { slug: f.replace(/\.json$/, ''), name: f, savedAt: null };
        }
      });
      list.sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
      return sendJson(res, 200, list);
    } catch (err) {
      return sendJson(res, 500, { error: String(err) });
    }
  }

  // load one layout
  if (req.method === 'GET' && rest) {
    const file = path.join(LAYOUTS_DIR, slugify(rest) + '.json');
    if (!fs.existsSync(file)) return sendJson(res, 404, { error: 'not found' });
    return sendJson(res, 200, JSON.parse(fs.readFileSync(file, 'utf8')));
  }

  // save a layout: PUT /api/layouts/<slug>  body { name, plan }
  if ((req.method === 'PUT' || req.method === 'POST') && rest) {
    readBody(req)
      .then((body) => {
        const { name, plan } = JSON.parse(body);
        ensureDir(LAYOUTS_DIR);
        const slug = slugify(name || rest);
        const file = path.join(LAYOUTS_DIR, slug + '.json');
        const record = { name: name || slug, savedAt: new Date().toISOString(), plan };
        fs.writeFileSync(file + '.tmp', JSON.stringify(record, null, 2));
        fs.renameSync(file + '.tmp', file);
        sendJson(res, 200, { ok: true, slug, savedAt: record.savedAt });
      })
      .catch((err) => sendJson(res, 400, { error: String(err) }));
    return;
  }

  // delete a layout
  if (req.method === 'DELETE' && rest) {
    const file = path.join(LAYOUTS_DIR, slugify(rest) + '.json');
    fs.rmSync(file, { force: true });
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 405, { error: 'method not allowed' });
}

function handler(req, res, next) {
  if (!req.url || !req.url.startsWith('/api/plan')) return next();

  // GET — return the saved plan (204 if nothing saved yet)
  if (req.method === 'GET') {
    try {
      if (!fs.existsSync(PLAN_FILE)) {
        res.statusCode = 204;
        return res.end();
      }
      const raw = fs.readFileSync(PLAN_FILE, 'utf8');
      res.setHeader('Content-Type', 'application/json');
      return res.end(raw);
    } catch (err) {
      res.statusCode = 500;
      return res.end(JSON.stringify({ error: String(err) }));
    }
  }

  // PUT — overwrite the saved plan (atomic write via temp file + rename)
  if (req.method === 'PUT' || req.method === 'POST') {
    readBody(req)
      .then((body) => {
        const parsed = JSON.parse(body); // validate it's JSON before writing
        ensureDir();
        const tmp = PLAN_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(parsed, null, 2));
        fs.renameSync(tmp, PLAN_FILE);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, savedAt: new Date().toISOString() }));
      })
      .catch((err) => {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: String(err) }));
      });
    return;
  }

  res.statusCode = 405;
  res.end('Method Not Allowed');
}

export default function planApiPlugin() {
  const attach = (server) => {
    server.middlewares.use(layoutsHandler);
    server.middlewares.use(handler);
  };
  return {
    name: 'kitchen-plan-api',
    configureServer: attach,
    configurePreviewServer: attach,
  };
}
