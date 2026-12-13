const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const PORT = process.env.PORT || 3000;
// Только эти файлы отдаются браузеру
const PAGES = ['index.html', 'style.css', 'app.js', 'avatar.js', 'anim.js', 'game.js'];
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
async function auth(bearer) {
  const [nick64, token] = String(bearer || '').replace('Bearer ', '').split('.');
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

  // сколько людей сейчас в игре (без обращения к базе)
  if (req.method === 'GET' && url === '/api/online') return send(res, 200, { obby: players.size });

  const session = await auth(req.headers.authorization);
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

/* ---------- Мультиплеер (WebSocket без сторонних библиотек) ---------- */
const players = new Map(); // socket -> игрок
let nextId = 1;

function frame(opcode, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | opcode, n])
    : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
    : Buffer.concat([Buffer.from([0x80 | opcode, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])]);
  return Buffer.concat([head, payload]);
}
const sendWs = (socket, data) => {
  if (!socket.destroyed && socket.writableLength < 200_000) socket.write(frame(1, Buffer.from(JSON.stringify(data))));
};
const broadcast = (data, except) => { for (const s of players.keys()) if (s !== except) sendWs(s, data); };

function drop(socket, code) {
  const p = players.get(socket);
  if (p) { players.delete(socket); broadcast({ type: 'leave', id: p.id }); }
  if (code && !socket.destroyed) socket.end(frame(8, Buffer.from([code >> 8, code & 255])));
  else socket.destroy();
}

const num = (v) => (Number.isFinite(v) ? Math.max(-500, Math.min(500, v)) : 0);
const cleanState = (s) => ({ x: num(s?.x), y: num(s?.y), z: num(s?.z), yaw: num(s?.yaw), vy: num(s?.vy), moving: s?.moving === true, ground: s?.ground === true });

async function onMessage(socket, m) {
  const p = players.get(socket);
  if (m.type === 'state' && p) { p.state = cleanState(m.state); p.dirty = true; return; }
  if (m.type !== 'join' || p || socket.joining) return;
  socket.joining = true;
  const session = await auth(m.token);
  if (!session || socket.destroyed || players.size >= 40) return drop(socket, 4003);
  const { user, key } = session;
  for (const [other, o] of players) if (o.key === key) drop(other, 4001);
  const me = { id: nextId++, key, nick: user.nick, avatar: user.avatar, state: cleanState(m.state) };
  const view = (o) => ({ id: o.id, nick: o.nick, avatar: o.avatar, state: o.state });
  sendWs(socket, { type: 'welcome', id: me.id, players: [...players.values()].map(view) });
  broadcast({ type: 'join', player: view(me) });
  players.set(socket, me);
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (req.url !== '/ws' || !key) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setTimeout(45_000, () => drop(socket));
  let buf = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 15, masked = buf[1] & 128;
      let len = buf[1] & 127, at = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
      if (!masked || len === 127 || len > 4000) return drop(socket, 1009);
      if (buf.length < at + 4 + len) return;
      const mask = buf.subarray(at, at + 4);
      const data = Buffer.from(buf.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      buf = buf.subarray(at + 4 + len);
      if (opcode === 8) return drop(socket, 1000);
      if (opcode === 9) socket.write(frame(10, data));
      if (opcode !== 1) continue;
      let message;
      try { message = JSON.parse(data.toString()); } catch { return drop(socket, 1007); }
      onMessage(socket, message || {}).catch((e) => { console.error(e.message); drop(socket, 1011); });
    }
  });
  socket.on('close', () => drop(socket));
  socket.on('end', () => drop(socket));
  socket.on('error', () => drop(socket));
});

// 15 раз в секунду рассылаем, кто где стоит
setInterval(() => {
  const moved = [...players.values()].filter((p) => p.dirty);
  if (!moved.length) return;
  for (const p of moved) p.dirty = false;
  for (const [socket, me] of players) {
    const list = moved.filter((p) => p !== me).map((p) => [p.id, p.state]);
    if (list.length) sendWs(socket, { type: 'states', list });
  }
}, 66).unref();

server.listen(PORT, () => {
  console.log(`Морковьблокс запущен на порту ${PORT}, хранилище: ${store.name}`);
  if (process.env.RENDER && store.name === 'file')
    console.warn('ВНИМАНИЕ: Upstash не подключён, аккаунты пропадут после перезапуска!');
});
