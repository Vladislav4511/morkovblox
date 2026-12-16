const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const PORT = process.env.PORT || 3000;
// Только эти файлы отдаются браузеру
const PAGES = ['index.html', 'style.css', 'app.js', 'avatar.js', 'anim.js', 'level.js', 'game.js', 'fish.js'];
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
  shirt: null, pants: null, hat: false, glasses: false,
  colors: { carrot: '#2fa36b', stripes: '#e8505b', jeans: '#3f6fb5', shorts: '#8a6a45', ushanka: '#7a5236', glasses: '#21f07a', bear: '#161616' }
};
const DEFAULT_SETTINGS = { sensitivity: 1, theme: 'light' };

const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
function cleanColors(input, defaults) {
  const out = {};
  for (const k of Object.keys(defaults)) out[k] = isColor(input?.[k]) ? input[k] : defaults[k];
  return out;
}
// что продаётся в магазине и за сколько морковок
const SHOP = { glasses: 15, bear: 4 };
function cleanAvatar(a, owned = []) {
  return {
    skin: cleanColors(a?.skin, DEFAULT_AVATAR.skin),
    shirt: ['carrot', 'stripes'].includes(a?.shirt) || (a?.shirt === 'bear' && owned.includes('bear')) ? a.shirt : null,
    pants: ['jeans', 'shorts'].includes(a?.pants) ? a.pants : null,
    hat: a?.hat === true,
    glasses: a?.glasses === true && owned.includes('glasses'),
    colors: { ...cleanColors(a?.colors, DEFAULT_AVATAR.colors), bear: DEFAULT_AVATAR.colors.bear }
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
/* ---------- Рыбалка: рубли, улов и удочка ---------- */
const FISH = {
  karas: { name: 'Карась', price: 25 }, okun: { name: 'Окунь', price: 60 }, shchuka: { name: 'Щука', price: 120 },
  boot: { name: 'Ботинок', price: 0 }, pack: { name: 'Пакет', price: 3 }
};
const MAX_ROD = 15;
const rodPrice = (level) => 50 * 2 ** (level - 1); // каждая прокачка вдвое дороже
const fishView = (u) => {
  const f = u.fishing || {};
  const rod = Math.min(MAX_ROD, Math.max(1, f.rod || 1));
  return { rub: f.rub || 0, bag: f.bag || {}, rod, price: rod < MAX_ROD ? rodPrice(rod) : null };
};
// чем выше уровень удочки, тем чаще окунь и щука и реже мусор
function rollFish(level) {
  const w = { karas: 40, okun: 14 + 3 * level, shchuka: 2 + 2.2 * level, boot: Math.max(2, 16 - 2 * level), pack: Math.max(2, 12 - 1.5 * level) };
  let n = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
  for (const [name, weight] of Object.entries(w)) if ((n -= weight) < 0) return name;
  return 'karas';
}

const publicUser = (u) => ({
  nick: u.nick, avatar: cleanAvatar(u.avatar, u.owned), settings: u.settings, carrots: u.carrots || 0, owned: u.owned || [],
  fishing: fishView(u)
});

// изменения одного аккаунта идут по очереди, чтобы не затирать друг друга
const locks = new Map();
function withUser(key, change) {
  const run = (locks.get(key) || Promise.resolve()).then(async () => {
    const user = await store.get(key);
    return user ? change(user) : null;
  });
  locks.set(key, run.catch(() => {}));
  return run;
}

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
      avatar: cleanAvatar(), settings: cleanSettings(), sessions: [], carrots: 0, owned: []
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
    return withUser(userKey(nick), async (fresh) => {
      const token = newSession(fresh);
      await store.save(userKey(nick), fresh);
      send(res, 200, { token, user: publicUser(fresh) });
    });
  }

  // сколько людей сейчас в игре (без обращения к базе)
  if (req.method === 'GET' && url === '/api/online') {
    const count = (room) => [...players.values()].filter((p) => p.room === room).length;
    return send(res, 200, { obby: count('obby'), fish: count('fish') });
  }

  const session = await auth(req.headers.authorization);
  if (!session) return send(res, 401, { error: 'Нужно войти заново' });
  const { key, user, token } = session;

  if (req.method === 'GET' && url === '/api/me') return send(res, 200, { user: publicUser(user) });
  if (req.method === 'POST' && url === '/api/save') {
    const body = await readBody(req);
    return withUser(key, async (u) => {
      if (body.avatar) u.avatar = cleanAvatar(body.avatar, u.owned);
      if (body.settings) u.settings = cleanSettings(body.settings);
      await store.save(key, u);
      send(res, 200, { ok: true });
    });
  }
  if (req.method === 'POST' && url === '/api/buy') {
    const { item } = await readBody(req);
    if (!Object.hasOwn(SHOP, item)) return send(res, 400, { error: 'Такого товара нет' });
    return withUser(key, async (u) => {
      if ((u.owned || []).includes(item)) return send(res, 409, { error: 'Уже куплено' });
      if ((u.carrots || 0) < SHOP[item]) return send(res, 402, { error: 'Не хватает морковок' });
      u.carrots -= SHOP[item];
      u.owned = [...(u.owned || []), item];
      u.avatar = cleanAvatar({ ...u.avatar, ...(item === 'bear' ? { shirt: 'bear' } : { [item]: true }) }, u.owned);
      await store.save(key, u);
      send(res, 200, { user: publicUser(u) });
    });
  }
  if (req.method === 'POST' && url === '/api/logout') {
    return withUser(key, async (u) => {
      u.sessions = u.sessions.filter((h) => h !== sha(token));
      await store.save(key, u);
      send(res, 200, { ok: true });
    });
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
const broadcast = (data, except, room) => { for (const [s, o] of players) if (s !== except && o.room === room) sendWs(s, data); };

function drop(socket, code) {
  const p = players.get(socket);
  if (p) { players.delete(socket); stopCast(p.key); broadcast({ type: 'leave', id: p.id }, null, p.room); }
  if (code && !socket.destroyed) socket.end(frame(8, Buffer.from([code >> 8, code & 255])));
  else socket.destroy();
}

const num = (v) => (Number.isFinite(v) ? Math.max(-500, Math.min(500, v)) : 0);
const cleanState = (s) => ({ x: num(s?.x), y: num(s?.y), z: num(s?.z), yaw: num(s?.yaw), vy: num(s?.vy), moving: s?.moving === true, ground: s?.ground === true,
  lv: Math.max(1, Math.min(15, Math.round(num(s?.lv)) || 1)), rod: [0, 1, 2].includes(s?.rod) ? s.rod : 0, bite: s?.bite === true, cx: num(s?.cx), cz: num(s?.cz) });

// морковка даётся, только если уровни пройдены по порядку
const STAGES = [55, 92, 121, 157, 172]; // докуда надо дойти по оси z
const MIN_RUN = 25_000; // быстрее пройти невозможно
const progress = new Map(); // аккаунт -> { stage, start }
function track(p, state) {
  let run = progress.get(p.key);
  if (!run || (run.stage > 0 && state.z < 10)) progress.set(p.key, (run = { stage: 0, start: Date.now() }));
  if (state.z >= STAGES[run.stage]) run.stage++;
}
async function reward(socket, p) {
  const run = progress.get(p.key);
  if (!run || run.stage < STAGES.length || Date.now() - run.start < MIN_RUN) return sendWs(socket, { type: 'noreward' });
  progress.delete(p.key);
  await withUser(p.key, async (u) => {
    u.carrots = (u.carrots || 0) + 1;
    await store.save(p.key, u);
    sendWs(socket, { type: 'reward', carrots: u.carrots });
  });
}

/* Рыбалка: поклёвку, улов и деньги считает сервер, чтобы нельзя было подделать */
const casts = new Map(); // аккаунт -> { wait, bite }
function stopCast(key) {
  const c = casts.get(key);
  if (c) { clearTimeout(c.wait); clearTimeout(c.bite); casts.delete(key); }
}
const CAST_DISTANCE = 5, STALL = { x: 0, z: -2.3 };
const isLand = (x, z) => Math.abs(x) < 2.4 && z > -4.5 && z < 62;
const nearStall = (s) => Math.hypot(s.x - STALL.x, s.z - STALL.z) < 7;

async function fishMessage(socket, p, m) {
  const key = p.key, s = p.state;
  if (m.type === 'cast') {
    stopCast(key);
    // забросить можно только в воду недалеко от себя (те же размеры острова, что и в игре)
    const tx = Number(m.cx), tz = Number(m.cz);
    if (!Number.isFinite(tx) || !Number.isFinite(tz) || Math.hypot(tx - s.x, tz - s.z) > CAST_DISTANCE + 3 ||
        isLand(tx, tz) || Math.abs(tx) > 80 || Math.abs(tz) > 80) return sendWs(socket, { type: 'nocast' });
    const level = (await withUser(key, fishView)).rod;
    const c = {};
    casts.set(key, c);
    c.wait = setTimeout(() => {
      sendWs(socket, { type: 'bite' });
      c.biting = true;
      c.bite = setTimeout(() => { casts.delete(key); sendWs(socket, { type: 'escaped' }); }, 2500);
    }, (3000 + Math.random() * 4500) / (1 + 0.07 * (level - 1)));
    return;
  }
  if (m.type === 'reel') {
    const c = casts.get(key);
    if (!c || !c.biting) { stopCast(key); return sendWs(socket, { type: 'cancel' }); }
    stopCast(key);
    await withUser(key, async (u) => {
      const f = u.fishing ||= { rub: 0, bag: {}, rod: 1 };
      const item = rollFish(fishView(u).rod);
      f.bag[item] = (f.bag[item] || 0) + 1;
      await store.save(key, u);
      sendWs(socket, { type: 'caught', item, fishing: fishView(u) });
    });
    return;
  }
  if (m.type !== 'sell' && m.type !== 'upgrade') return;
  if (!nearStall(s)) return sendWs(socket, { type: 'inv', error: 'Подойди к рыбаку', fishing: await withUser(key, fishView) });
  await withUser(key, async (u) => {
    const f = u.fishing ||= { rub: 0, bag: {}, rod: 1 };
    const view = fishView(u);
    let sold = 0, error = null;
    if (m.type === 'sell') {
      for (const [item, count] of Object.entries(f.bag)) sold += (FISH[item]?.price || 0) * count;
      f.rub = (f.rub || 0) + sold; f.bag = {};
    } else if (view.price === null) error = 'Удочка уже самая лучшая';
    else if (view.rub < view.price) error = 'Не хватает рублей';
    else { f.rub -= view.price; f.rod = view.rod + 1; }
    await store.save(key, u);
    sendWs(socket, { type: 'inv', sold, error, fishing: fishView(u) });
  });
}

async function onMessage(socket, m) {
  const p = players.get(socket);
  if ((m.type === 'state' || m.type === 'win') && p) {
    p.state = cleanState(m.state); p.dirty = true;
    if (p.room === 'fish') return;
    track(p, p.state);
    if (m.type === 'win') await reward(socket, p);
    return;
  }
  if (p && p.room === 'fish') return fishMessage(socket, p, m);
  if (m.type !== 'join' || p || socket.joining) return;
  socket.joining = true;
  const session = await auth(m.token);
  if (!session || socket.destroyed || players.size >= 40) return drop(socket, 4003);
  const { user, key } = session;
  for (const [other, o] of players) if (o.key === key) drop(other, 4001);
  const room = m.room === 'fish' ? 'fish' : 'obby';
  const me = { id: nextId++, key, room, nick: user.nick, avatar: cleanAvatar(user.avatar, user.owned), state: cleanState(m.state) };
  const view = (o) => ({ id: o.id, nick: o.nick, avatar: o.avatar, state: o.state });
  sendWs(socket, { type: 'welcome', id: me.id, now: Date.now(), fishing: fishView(user),
    players: [...players.values()].filter((o) => o.room === room).map(view) });
  broadcast({ type: 'join', player: view(me) }, null, room);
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
      const marker = buf[1] & 127;
      let len = marker, at = 2;
      if (marker === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
      // marker 127 значит 64-битная длина: такие огромные сообщения нам не нужны
      if (!masked || marker === 127 || len > 4000) return drop(socket, 1009);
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
    const list = moved.filter((p) => p !== me && p.room === me.room).map((p) => [p.id, p.state]);
    if (list.length) sendWs(socket, { type: 'states', list });
  }
}, 66).unref();

server.listen(PORT, () => {
  console.log(`Морковьблокс запущен на порту ${PORT}, хранилище: ${store.name}`);
  if (process.env.RENDER && store.name === 'file')
    console.warn('ВНИМАНИЕ: Upstash не подключён, аккаунты пропадут после перезапуска!');
});
