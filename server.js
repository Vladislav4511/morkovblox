const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const PORT = process.env.PORT || 3000;
// Только эти файлы отдаются браузеру
const PAGES = ['index.html', 'style.css', 'app.js', 'avatar.js'];
// убираем пробелы, кавычки и «ИМЯ=», если они попали в значение при копировании
const env = (name) => (process.env[name] || '').trim()
  .replace(new RegExp('^' + name + '\\s*=\\s*'), '').replace(/^["']|["']$/g, '').trim();
const REDIS_URL = env('UPSTASH_REDIS_REST_URL');
const REDIS_TOKEN = env('UPSTASH_REDIS_REST_TOKEN');

/* ---------- Хранилище: Upstash (на Render) или файл (на своём компьютере) ---------- */
function redisStore() {
  async function cmd(...args) {
    const r = await fetch(REDIS_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + REDIS_TOKEN },
      body: JSON.stringify(args)
    });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error('Redis: ' + (j.error || r.status));
    return j.result;
  }
  return {
    name: 'upstash',
    async get(key) { const v = await cmd('GET', 'mb:' + key); return v ? JSON.parse(v) : null; },
    async create(key, user) { return (await cmd('SET', 'mb:' + key, JSON.stringify(user), 'NX')) === 'OK'; },
    async save(key, user) { await cmd('SET', 'mb:' + key, JSON.stringify(user)); }
  };
}

function fileStore() {
  const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
  const file = path.join(dir, 'users.json');
  fs.mkdirSync(dir, { recursive: true });
  const users = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const flush = () => {
    fs.writeFileSync(file + '.tmp', JSON.stringify(users));
    fs.renameSync(file + '.tmp', file);
  };
  return {
    name: 'file',
    async get(key) { return users[key] ? structuredClone(users[key]) : null; },
    async create(key, user) { if (users[key]) return false; users[key] = user; flush(); return true; },
    async save(key, user) { users[key] = user; flush(); }
  };
}

const store = REDIS_URL && REDIS_TOKEN ? redisStore() : fileStore();

// понятное объяснение проблемы с базой (без самих секретов)
function storageHint(message) {
  if (!/^https:\/\//.test(REDIS_URL)) return 'UPSTASH_REDIS_REST_URL должен начинаться с https://';
  if (/NOPERM/i.test(message)) return 'Стоит токен только для чтения, нужен обычный UPSTASH_REDIS_REST_TOKEN';
  if (/WRONGPASS|unauthorized|401|header/i.test(message)) return 'Неверный UPSTASH_REDIS_REST_TOKEN';
  return 'Не получается подключиться, проверь UPSTASH_REDIS_REST_URL';
}

/* ---------- Данные игрока ---------- */
const DEFAULT_AVATAR = {
  skin: { head: '#f2b880', torso: '#8e6cc9', arms: '#f2b880', legs: '#5b6475' },
  shirt: null, pants: null, hat: false,
  colors: { carrot: '#2fa36b', stripes: '#e8505b', jeans: '#3f6fb5', shorts: '#8a6a45', ushanka: '#7a5236' }
};
const DEFAULT_SETTINGS = { sensitivity: 1, theme: 'light' };

const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
function cleanColors(input, defaults) {
  const out = {};
  for (const k of Object.keys(defaults)) out[k] = isColor(input?.[k]) ? input[k] : defaults[k];
  return out;
}
function cleanAvatar(a) {
  return {
    skin: cleanColors(a?.skin, DEFAULT_AVATAR.skin),
    shirt: ['carrot', 'stripes'].includes(a?.shirt) ? a.shirt : null,
    pants: ['jeans', 'shorts'].includes(a?.pants) ? a.pants : null,
    hat: a?.hat === true,
    colors: cleanColors(a?.colors, DEFAULT_AVATAR.colors)
  };
}
function cleanSettings(s) {
  const n = Number(s?.sensitivity);
  return {
    sensitivity: Number.isFinite(n) ? Math.min(3, Math.max(0.2, n)) : 1,
    theme: s?.theme === 'dark' ? 'dark' : 'light'
  };
}

/* ---------- Пароли и сессии ---------- */
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hashPassword = async (password, salt) => (await scrypt(password, salt, 64)).toString('hex');
const userKey = (nick) => 'user:' + nick.toLowerCase();
const publicUser = (u) => ({ nick: u.nick, avatar: u.avatar, settings: u.settings });

function newSession(user) {
  const token = crypto.randomBytes(24).toString('hex');
  user.sessions = [...(user.sessions || []), sha(token)].slice(-5);
  return Buffer.from(user.nick).toString('base64url') + '.' + token;
}
async function auth(req) {
  const [nick64, token] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (!nick64 || !token) return null;
  const key = userKey(Buffer.from(nick64, 'base64url').toString());
  const user = await store.get(key);
  if (!user || !user.sessions.includes(sha(token))) return null;
  return { key, user, token };
}

/* ---------- Защита от перебора паролей ---------- */
const hits = new Map();
setInterval(() => hits.clear(), 60_000).unref();
function tooMany(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').pop().trim();
  hits.set(ip, (hits.get(ip) || 0) + 1);
  return hits.get(ip) > 30;
}

/* ---------- HTTP ---------- */
function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 10_000) { reject(new Error('big')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function api(req, res, url) {
  if (req.method === 'POST' && url === '/api/register') {
    if (tooMany(req)) return send(res, 429, { error: 'Слишком много попыток, подожди минуту' });
    const { nick = '', password = '', password2 = '' } = await readBody(req);
    if (typeof nick !== 'string' || !/^[A-Za-zА-Яа-яЁё0-9_]{3,16}$/.test(nick))
      return send(res, 400, { error: 'Никнейм: от 3 до 16 букв, цифр или _' });
    if (typeof password !== 'string' || password.length < 4 || password.length > 64)
      return send(res, 400, { error: 'Пароль: от 4 до 64 символов' });
    if (password !== password2) return send(res, 400, { error: 'Пароли не совпадают' });
    const salt = crypto.randomBytes(16).toString('hex');
    const user = {
      nick, salt, hash: await hashPassword(password, salt),
      avatar: cleanAvatar(), settings: cleanSettings(), sessions: []
    };
    const token = newSession(user);
    if (!(await store.create(userKey(nick), user)))
      return send(res, 409, { error: 'Этот никнейм занят' });
    return send(res, 200, { token, user: publicUser(user) });
  }

  if (req.method === 'POST' && url === '/api/login') {
    if (tooMany(req)) return send(res, 429, { error: 'Слишком много попыток, подожди минуту' });
    const { nick, password } = await readBody(req);
    const fail = () => send(res, 401, { error: 'Этот аккаунт не существует' });
    if (typeof nick !== 'string' || typeof password !== 'string' || nick.length > 16 || password.length > 64) return fail();
    const user = await store.get(userKey(nick));
    if (!user || (await hashPassword(password, user.salt)) !== user.hash) return fail();
    const token = newSession(user);
    await store.save(userKey(nick), user);
    return send(res, 200, { token, user: publicUser(user) });
  }

  const session = await auth(req);
  if (!session) return send(res, 401, { error: 'Нужно войти заново' });
  const { key, user, token } = session;

  if (req.method === 'GET' && url === '/api/me') return send(res, 200, { user: publicUser(user) });
  if (req.method === 'POST' && url === '/api/save') {
    const body = await readBody(req);
    if (body.avatar) user.avatar = cleanAvatar(body.avatar);
    if (body.settings) user.settings = cleanSettings(body.settings);
    await store.save(key, user);
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && url === '/api/logout') {
    user.sessions = user.sessions.filter((h) => h !== sha(token));
    await store.save(key, user);
    return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'Не найдено' });
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(async (req, res) => {
  try {
    const url = req.url.split('?')[0];
    if (url === '/health') {
      try {
        await store.save('health', { at: Date.now() });
        return send(res, 200, { ok: true, storage: store.name });
      } catch (e) {
        console.error(e.message);
        return send(res, 500, { ok: false, storage: store.name, problem: storageHint(e.message) });
      }
    }
    if (url.startsWith('/api/')) return await api(req, res, url);
    const name = url === '/' ? 'index.html' : url.slice(1);
    // файлы могут лежать рядом с server.js или в папке public
    const file = PAGES.includes(name) &&
      [path.join(__dirname, name), path.join(__dirname, 'public', name)].find((f) => fs.existsSync(f));
    if (!file) { res.writeHead(404); return res.end('Not found: ' + url); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) send(res, 500, { error: 'Ошибка сервера, попробуй ещё раз' });
  }
});

server.listen(PORT, () => {
  console.log(`Морковьблокс запущен на порту ${PORT}, хранилище: ${store.name}`);
  if (process.env.RENDER && store.name === 'file')
    console.warn('ВНИМАНИЕ: Upstash не подключён, аккаунты пропадут после перезапуска!');
});
