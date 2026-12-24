const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const PORT = process.env.PORT || 3000;
// Только эти файлы отдаются браузеру
const PAGES = ['index.html', 'style.css', 'app.js', 'avatar.js', 'anim.js', 'level.js', 'game.js', 'fish.js', 'maker.js', 'sound.js', 'gamemenu.js', 'jailmap.js', 'jailgame.js', 'ugc.js', 'pyscript.js', 'pyhost.js', 'pyworker.js', 'pybridge.py', 'studio.js', 'ugcplay.js'];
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
const SHOP = { glasses: 15, bear: 4, bee: 30, santa: 10 };
// временная распродажа: Костюм пчелки. Время считает только сервер, поэтому часы на телефоне ничего не меняют.
// 19 декабря 00:00 по Омску (UTC+6) — 21 декабря 00:00 по Омску
const EVENT = { id: 'bee', start: Date.parse(process.env.EVENT_START || '2026-12-18T18:00:00Z'), end: Date.parse(process.env.EVENT_END || '2026-12-20T18:00:00Z') };
// Шапка Деда Мороза: в магазине до 30 декабря 01:00 по Омску (UTC+6), у ботов до 6 января 00:00 по Омску
const SANTA = { id: 'santa', start: Date.parse(process.env.SANTA_START || '2026-12-21T18:00:00Z'), end: Date.parse(process.env.SANTA_END || '2026-12-29T19:00:00Z'), botsEnd: Date.parse(process.env.SANTA_BOTS_END || '2027-01-05T18:00:00Z') };
const EVENTS = [EVENT, SANTA];
const eventActive = (id = 'bee') => { const e = EVENTS.find((x) => x.id === id); return !!e && Date.now() >= e.start && Date.now() < e.end; };
// у ботов вещь держится дольше, чем идёт продажа
const botItemOn = (id) => (id === 'santa' ? Date.now() >= SANTA.start && Date.now() < SANTA.botsEnd : eventActive(id));
/* ---------- Вещи, которые делают игроки ---------- */
const MAKE_COST = 50, MAX_PRICE = 3000, GRID = 16, MAX_ITEMS = 300, MAX_PER_PLAYER = 20;
let shopData = { items: {}, order: [] }; // order: сначала новые
/* ---------- ID игроков и админы ---------- */
// ID админов: в Render добавь переменную ADMIN_IDS (через запятую), либо впиши числа сюда
const ADMIN_LIST = [87001]; // сюда можно вписать ID админов числами
const ADMIN_IDS = [...new Set([...ADMIN_LIST.map(String), ...env('ADMIN_IDS').split(/[\s,;]+/).filter(Boolean)])];
const isAdmin = (u) => !!u && u.id != null && ADMIN_IDS.includes(String(u.id));
let meta = { ids: {} }; // ID -> ключ аккаунта
function withMeta(change) {
  const run = (locks.get('meta') || Promise.resolve()).then(change);
  locks.set('meta', run.catch(() => {}));
  return run;
}
async function newId(key) {
  return withMeta(async () => {
    let id;
    do id = 1 + Math.floor(Math.random() * 99999); while (meta.ids[id]);
    meta.ids[id] = key;
    await store.save('meta', meta);
    return id;
  });
}
const customKind = (id) => (typeof id === 'string' ? shopData.items[id]?.kind : undefined);
const pubItem = (i) => ({ id: i.id, kind: i.kind, name: i.name, price: i.price, owner: i.owner, base: i.base, len: i.len, place: i.place, grid: i.grid, back: i.back, left: i.left, right: i.right, star: i.star,
  photos: i.photos ? Object.fromEntries(Object.keys(i.photos).map((k) => [k, `/photo/${i.id}/${k}`])) : undefined });
const designsOf = (av) => {
  const d = {};
  for (const id of [av.shirt, av.pants, av.acc]) if (id && shopData.items[id]) d[id] = pubItem(shopData.items[id]);
  return d;
};
// фильтр плохих слов в названиях: мат, оскорбления, порно и т.п.
const LOOK = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у', '0': 'о', '3': 'з', '@': 'а' };
const STRONG = ['хуй', 'хуе', 'хуя', 'хую', 'пизд', 'пезд', 'ебан', 'ебат', 'ебал', 'ебуч', 'ебну', 'ебло', 'ебла', 'еблы', 'ебыр', 'блят', 'бляд', 'блеат', 'мудак', 'мудил', 'мудозвон', 'пидор', 'пидар', 'пидр', 'педик', 'гандон', 'гондон', 'залуп', 'шлюх', 'шалав', 'проститут', 'порно', 'секс', 'пенис', 'вагин', 'влагалищ', 'клитор', 'сиськ', 'титьк', 'эротик', 'оргазм', 'минет', 'хентай', 'дрочи', 'дрочь', 'говно', 'говен', 'гавно', 'дебил', 'идиот', 'кретин', 'дурак', 'придур', 'ублюд', 'мразь', 'мразо', 'сволоч', 'скотин', 'гнида', 'падла', 'козел', 'козлина', 'чмошн', 'лузер', 'дегенерат', 'подонок', 'выродок', 'обмудок', 'гитлер', 'нацист', 'фашист', 'свастик', 'изнасил', 'сучк', 'сучар', 'лошар'];
const WORDS = /^(лох|лоха|лоху|лохи|лохов|лохам|лохом|лошара|чмо|даун|дауны|дауна|дауном|урод|урода|уроды|уродец|уродина|уродов|тупой|тупая|тупое|тупые|тупого|тупому|тупым|тупых|тупица|тупицы|член|члены|члена|члену|членом|анал|анала|анале|анальный|анальная|сука|суки|суку|сучка|срака|сраный|жопа|жопу|жопе|жопой|голая|голые|голых|голый|трах|траха|трахать|трахаю|трахал|трахну|трахаться|еби|ебу|ебёт|ебет|ебись|нюдс|ню|дура|дуры|дурень|тварь|твари|тварей|отстой|нах|пох|хули|хер|хера|херу|хером|херня|залупа|соси|сосать|пошел|пошёл)$/;
const LATIN = ['porn', 'sex', 'fuck', 'shit', 'bitch', 'dick', 'pussy', 'cock', 'nigg', 'cunt', 'whore', 'slut', 'rape', 'hentai', 'nude', 'nazi', 'hitler', 'asshole', 'xxx', 'idiot', 'stupid', 'loser'];
function badText(text) {
  const low = String(text).toLowerCase().replace(/ё/g, 'е');
  if (/18\s*\+/.test(low)) return true;
  const latin = low.replace(/[^a-z]/g, '');
  if (LATIN.some((w) => latin.includes(w))) return true;
  const ru = [...low].map((ch) => LOOK[ch] || ch).join('').replace(/[^а-я\s]/g, ' ').replace(/(.)\1+/g, '$1');
  const strong = STRONG.map((w) => w.replace(/ё/g, 'е').replace(/(.)\1+/g, '$1'));
  const joined = ru.replace(/\s+/g, '');
  if (strong.some((w) => joined.includes(w))) return true;
  return ru.split(/\s+/).filter(Boolean).some((w) => WORDS.test(w));
}
function cleanDesign(b) {
  if (!['shirt', 'pants', 'acc'].includes(b?.kind)) return { error: 'Выбери, что делаем' };
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 24) return { error: 'Название: от 2 до 24 символов' };
  if (!/^[A-Za-zА-Яа-яЁё0-9 .,!?+_-]+$/.test(name)) return { error: 'В названии только буквы, цифры и простые знаки' };
  if (badText(name)) return { error: 'Так назвать нельзя: в названии запрещённые слова' };
  const price = Number(b.price);
  if (!Number.isInteger(price) || price < 0 || price > MAX_PRICE) return { error: 'Цена: от 0 до 3000 морковок' };
  const place = b.kind === 'acc' ? b.place : 'head';
  if (b.kind === 'acc' && !['glasses', 'hat', 'cap', 'ushanka', 'bandana'].includes(place)) return { error: 'Аксессуар: кепка, ушанка, бандана или очки' };
  const rows = b.kind !== 'acc' ? GRID : place === 'glasses' ? 6 : 8; // очки 16x6, головной убор 16x8, одежда 16x16
  const grid = b.grid;
  if (!Array.isArray(grid) || grid.length !== GRID * rows || !grid.every((c) => c === '' || isColor(c))) return { error: 'Рисунок не подходит' };
  const extra = {};
  for (const k of ['back', 'left', 'right']) {
    if (b[k] == null || place === 'glasses' || place === 'bandana') continue;
    if (!Array.isArray(b[k]) || b[k].length !== GRID * rows || !b[k].every((c) => c === '' || isColor(c))) return { error: 'Рисунок не подходит' };
    if (b[k].some(Boolean)) extra[k] = b[k].map((c) => c.toLowerCase());
  }
  if (b.star != null && place === 'ushanka') {
    if (!Array.isArray(b.star) || b.star.length !== 64 || !b.star.every((c) => c === '' || isColor(c))) return { error: 'Рисунок не подходит' };
    if (b.star.some(Boolean)) extra.star = b.star.map((c) => c.toLowerCase());
  }
  // настоящие фото на одежде (не пиксели): отдельные картинки, их отдаёт /photo/...
  const photoData = {};
  if (b.photos != null && (b.kind !== 'acc' || ['cap', 'ushanka', 'glasses'].includes(place))) {
    if (typeof b.photos !== 'object') return { error: 'Фото не подходит' };
    for (const k of ['grid', 'back', 'left', 'right', 'star']) {
      if (k === 'star' && place !== 'ushanka') continue;
      const v = b.photos[k];
      if (v == null) continue;
      if (typeof v !== 'string' || v.length > 30_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)) return { error: 'Фото не подходит' };
      photoData[k] = v;
    }
  }
  const filled = grid.filter(Boolean).length;
  if (b.kind === 'acc' && ['glasses', 'hat'].includes(place) && filled < 4) return { error: 'Нарисуй аксессуар' };
  return {
    def: {
      kind: b.kind, name, price, grid: grid.map((c) => c.toLowerCase()), ...extra, photoData,
      base: isColor(b.base) ? b.base.toLowerCase() : '#ffffff',
      len: b.len === 'short' ? 'short' : 'long',
      place
    }
  };
}
const wearItem = (id) => { const k = shopData.items[id]?.kind; return k === 'shirt' ? { shirt: id } : k === 'pants' ? { pants: id } : { acc: id }; };

function cleanAvatar(a, owned = []) {
  const custom = (id, kind) => typeof id === 'string' && owned.includes(id) && customKind(id) === kind;
  return {
    skin: cleanColors(a?.skin, DEFAULT_AVATAR.skin),
    shirt: ['carrot', 'stripes'].includes(a?.shirt) || (['bear', 'bee'].includes(a?.shirt) && owned.includes(a.shirt)) || custom(a?.shirt, 'shirt') ? a.shirt : null,
    pants: ['jeans', 'shorts'].includes(a?.pants) || (a?.pants === 'bee' && owned.includes('bee')) || custom(a?.pants, 'pants') ? a.pants : null,
    acc: custom(a?.acc, 'acc') ? a.acc : null,
    hat: a?.hat === true,
    glasses: a?.glasses === true && owned.includes('glasses'),
    santa: a?.santa === true && owned.includes('santa'),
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
  karas: { name: 'Карась', price: 25 }, okun: { name: 'Окунь', price: 60 }, shchuka: { name: 'Щука', price: 120 }, yellow: { name: 'Жёлтая рыба', price: 230 }, carp: { name: 'Карп', price: 300 },
  boot: { name: 'Ботинок', price: 0 }, pen: { name: 'Ручка', price: 0 }, pack: { name: 'Пакет', price: 3 }
};
const MAX_ROD = 15;
const rodPrice = (level) => 50 * 2 ** (level - 1); // каждая прокачка вдвое дороже
const fishView = (u) => {
  const f = u.fishing || {};
  const rod = Math.min(MAX_ROD, Math.max(1, f.rod || 1));
  return { rub: f.rub || 0, bag: f.bag || {}, rod, price: rod < MAX_ROD ? rodPrice(rod) : null };
};
// шансы (%) мусор / обычные / редкие: с уровня 1 до 10 растут обычные и редкие, после 10 — в основном редкие
const lerp = (a, b, t) => a + (b - a) * t;
function tiers(level) {
  const A = [55, 30, 15], B = [20, 50, 30], C = [8, 22, 70];
  const [p, q, t] = level <= 10 ? [A, B, (level - 1) / 9] : [B, C, (level - 10) / 5];
  return [0, 1, 2].map((k) => lerp(p[k], q[k], t));
}
function rollFish(level) {
  if (process.env.FISH_FORCE) return process.env.FISH_FORCE;
  const [junk, common] = tiers(level), r = Math.random() * 100;
  const pickW = (w) => { let n = Math.random() * Object.values(w).reduce((a, b) => a + b, 0); for (const [k, v] of Object.entries(w)) if ((n -= v) < 0) return k; return Object.keys(w)[0]; };
  if (r < junk) return pickW({ boot: 45, pen: 33, pack: 22 });
  if (r < junk + common) return pickW({ karas: 40, okun: 14 + 3 * level, shchuka: 2 + 2.2 * level });
  return pickW({ yellow: 65, carp: 35 });
}

// запреты от админа: u.bans[вид] = время окончания или -1 (навсегда)
const BAN_NAMES = { obby: 'играть в Обби', fish: 'играть в Рыбалку', jail: 'играть в Тюрягу и Бандитов', games: 'играть в игры игроков', catalog: 'создавать вещи для каталога', create: 'создавать игры (Create)' };
const banUntil = (u, k) => { const t = u?.bans?.[k]; return t === -1 || t > Date.now() ? t : 0; };
const activeBans = (u) => Object.fromEntries(Object.keys(BAN_NAMES).map((k) => [k, banUntil(u, k)]).filter(([, t]) => t));
const banned = (res, u, k) => (banUntil(u, k) ? (send(res, 403, { error: `Админ запретил тебе ${BAN_NAMES[k]}` }), true) : false);

const publicUser = (u) => ({
  bans: activeBans(u),
  nick: u.nick, id: u.id, admin: isAdmin(u), avatar: cleanAvatar(u.avatar, u.owned), settings: u.settings, carrots: u.carrots || 0, owned: (u.owned || []).filter((id) => !String(id).startsWith('c_') || shopData.items[id]),
  ownedItems: Object.fromEntries((u.owned || []).filter((id) => shopData.items[id]).map((id) => [id, pubItem(shopData.items[id])])),
  fishing: fishView(u)
});

// изменения одного аккаунта идут по очереди, чтобы не затирать друг друга
const locks = new Map();
function withShop(change) {
  const run = (locks.get('shop') || Promise.resolve()).then(change);
  locks.set('shop', run.catch(() => {}));
  return run;
}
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
  if (!user || user.banned || !user.sessions.includes(sha(token))) return null;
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
function readBody(req, max = 30_000) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > max) { reject(new Error('big')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}


/* ---------- Игры игроков (редактор «Create») ---------- */
const UGC = (() => {
  const f = [path.join(__dirname, 'ugc.js'), path.join(__dirname, 'public', 'ugc.js')].find((p) => fs.existsSync(p));
  return new Function(fs.readFileSync(f, 'utf8') + ';return UGC;')();
})();
const GAME_COST = 100, MAX_GAMES = 5;
let gamesIdx = { games: {}, order: [] };            // только описания; сама игра лежит отдельно
function withGames(change) {
  const run = (locks.get('games') || Promise.resolve()).then(change);
  locks.set('games', run.catch(() => {}));
  return run;
}
const saveIdx = () => store.save('games', gamesIdx);
const gameMeta = (g) => ({ id: g.id, name: g.name, desc: g.desc, emoji: g.emoji, owner: g.owner, status: g.status, img: !!g.img, at: g.at });
const banKind = (room) => (String(room).startsWith('g:') ? 'games' : String(room).startsWith('jail') ? 'jail' : room);
const gameOnline = (id) => [...players.values()].filter((p) => p.room === 'g:' + id).length;

// проверка и очистка игры: всё, что не подходит, выкидываем, числа ограничиваем
function cleanGameData(d) {
  if (!d || typeof d !== 'object') return { error: 'Игра пустая' };
  const num = (v, lo, hi, def = 0) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : def);
  const col = (v, def) => (isColor(v) ? v.toLowerCase() : def);
  let bad = false;
  const str = (v, max, def = '') => { const t = String(v ?? def).replace(/\s+/g, ' ').trim().slice(0, max); if (badText(t)) bad = true; return t; };
  const acts = (list) => (Array.isArray(list) ? list : []).slice(0, 12).map((a) => {
    const def = UGC.ACTS[a?.t];
    if (!def) return null;
    const o = { t: a.t };
    for (const [k, , kind, max] of def.f) {
      if (kind === 'text') o[k] = str(a[k], max);
      else if (kind === 'sound') o[k] = Object.hasOwn(UGC.SOUNDS, a[k]) ? a[k] : 'pop';
      else o[k] = num(a[k], -max, max, 0);
    }
    return o;
  }).filter(Boolean);
  const code = (v) => { const t = String(v ?? '').replace(/\r/g, '').slice(0, 6000); for (const ln of t.split('\n')) if (badText(ln)) bad = true; return t; };
  const out = UGC.blank();
  out.sky = col(d.sky, out.sky);
  out.light = Object.hasOwn(UGC.LIGHTS, d.light) ? d.light : 'day';
  if (d.hero && typeof d.hero === 'object') {
    const h = d.hero;
    out.hero = { name: str(h.name, 16), view: h.view === 'first' ? 'first' : 'third', scale: num(h.scale, 0.4, 3, 1),
      skin: { head: col(h.skin?.head, '#f2b880'), torso: col(h.skin?.torso, '#3a7bd5'), arms: col(h.skin?.arms, '#f2b880'), legs: col(h.skin?.legs, '#2c6e3a') },
      parts: (Array.isArray(h.parts) ? h.parts : []).slice(0, 8).map((p) => ({ c: col(p?.c, '#ffffff'), sx: num(p?.sx, 0.1, 6, 1), sy: num(p?.sy, 0.1, 6, 1), sz: num(p?.sz, 0.1, 6, 1), ox: num(p?.ox, -6, 6), oy: num(p?.oy, -1, 10), oz: num(p?.oz, -6, 6) })) };
  }
  out.base = { c: col(d.base?.c, out.base.c), size: Math.round(num(d.base?.size, 20, 120, 60)) };
  out.blocks = (Array.isArray(d.blocks) ? d.blocks : []).slice(0, 500).filter((b) => UGC.TYPES[b?.t]).map((b) => {
    const t = UGC.TYPES[b.t], o = { t: b.t, x: num(b.x, -100, 100), y: num(b.y, -5, 100), z: num(b.z, -100, 100), sx: num(b.sx, 0.2, 40, t.sx), sy: num(b.sy, 0.1, 40, t.sy), sz: num(b.sz, 0.2, 40, t.sz),
      ...(b.g ? { g: str(b.g, 30) } : {}), ...(b.name ? { name: str(b.name, 24) } : {}), ...(b.vis === false ? { vis: false } : {}), ...(Object.hasOwn(UGC.MATS, b.mat) && b.mat !== 'plastic' ? { mat: b.mat } : {}), ...(b.a != null ? { a: num(b.a, 0, 1) } : {}), ...(b.free === true ? { free: true } : {}), ...(b.r ? { r: Math.round(num(b.r, 0, 3)) } : {}), c: col(b.c, t.c), solid: b.solid !== false && t.solid !== false ? true : false, touch: acts(b.touch), press: acts(b.press), code: code(b.code) };
    if (t.c2) o.c2 = col(b.c2, t.c2);
    return o;
  });
  out.npcs = (Array.isArray(d.npcs) ? d.npcs : []).slice(0, 20).map((n) => ({ x: num(n?.x, -100, 100), z: num(n?.z, -100, 100), name: str(n?.name, 16, 'Житель'), say: str(n?.say, 90), walk: n?.walk === true,
    skin: { head: col(n?.skin?.head, '#9aa0a8'), torso: col(n?.skin?.torso, '#ffffff'), arms: col(n?.skin?.arms, '#ffffff'), legs: col(n?.skin?.legs, '#ffffff') }, scale: num(n?.scale, 0.4, 3, 1),
    parts: (Array.isArray(n?.parts) ? n.parts : []).slice(0, 8).map((p) => ({ c: col(p?.c, '#ffffff'), sx: num(p?.sx, 0.1, 6, 1), sy: num(p?.sy, 0.1, 6, 1), sz: num(p?.sz, 0.1, 6, 1), ox: num(p?.ox, -6, 6), oy: num(p?.oy, -1, 10), oz: num(p?.oz, -6, 6) })), press: acts(n?.press), code: code(n?.code) }));
  out.ui = (Array.isArray(d.ui) ? d.ui : []).slice(0, 20).filter((u) => UGC.UIK[u?.k]).map((u) => ({ k: u.k, ...(u.name ? { name: str(u.name, 24) } : {}), text: str(u.text, 40), pos: Object.hasOwn(UGC.POS, u.pos) ? u.pos : 'tl', c: col(u.c, '#ffffff'), bg: u.bg ? col(u.bg, '') : '', fs: num(u.fs, 10, 60, 18), x: u.x == null ? null : num(u.x, 0, 100), y: u.y == null ? null : num(u.y, 0, 100), press: acts(u.press), code: code(u.code) }));
  out.scripts = (Array.isArray(d.scripts) ? d.scripts : []).slice(0, 20).filter((x) => ['start', 'timer', 'score', 'py'].includes(x?.on)).map((x) => ({ on: x.on, ...(x.name ? { name: str(x.name, 24) } : {}), code: code(x.code), every: num(x.every, 1, 600, 5), n: num(x.n, 0, 100000, 10), acts: acts(x.acts) }));
  if (bad) return { error: 'В тексте игры есть запрещённые слова' };
  return { data: out };
}
const loadGameData = async (id) => (await store.get('game:' + id))?.data || null;
const canSee = (g, key, user) => g && (g.status === 'approved' || g.ownerKey === key || isAdmin(user));
function removeGame(id) { // убирает игру везде: у всех выходят из неё, плитка пропадает
  const g = gamesIdx.games[id]; if (!g) return;
  delete gamesIdx.games[id]; gamesIdx.order = gamesIdx.order.filter((x) => x !== id);
  for (const [sock, o] of [...players]) if (o.room === 'g:' + id) drop(sock, 4010);
  store.save('game:' + id, { data: null }).catch(() => {}); store.save('gimg:' + id, { d: null }).catch(() => {});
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
    return withUser(userKey(nick), async (fresh) => {
      fresh.id = await newId(userKey(nick));
      await store.save(userKey(nick), fresh);
      send(res, 200, { token, user: publicUser(fresh) });
    });
  }

  if (req.method === 'POST' && url === '/api/login') {
    if (tooMany(req)) return send(res, 429, { error: 'Слишком много попыток, подожди минуту' });
    const { nick, password } = await readBody(req);
    const fail = () => send(res, 401, { error: 'Этот аккаунт не существует' });
    if (typeof nick !== 'string' || typeof password !== 'string' || nick.length > 16 || password.length > 64) return fail();
    const user = await store.get(userKey(nick));
    if (!user || (await hashPassword(password, user.salt)) !== user.hash) return fail();
    if (user.banned) return send(res, 403, { error: 'Этот аккаунт заблокирован. Создай новый' });
    return withUser(userKey(nick), async (fresh) => {
      if (!fresh.id) fresh.id = await newId(userKey(nick));
      const token = newSession(fresh);
      await store.save(userKey(nick), fresh);
      send(res, 200, { token, user: publicUser(fresh) });
    });
  }

  // сколько людей сейчас в игре (без обращения к базе)
  if (req.method === 'GET' && url === '/api/online') {
    const count = (room) => [...players.values()].filter((p) => p.room === room).length;
    return send(res, 200, { obby: count('obby'), fish: count('fish'), jail: jail ? jail.count() : 0, ...Object.fromEntries(gamesIdx.order.filter((id) => gamesIdx.games[id]?.status === 'approved').map((id) => [id, gameOnline(id)])) });
  }

  const session = await auth(req.headers.authorization);
  if (!session) return send(res, 401, { error: 'Нужно войти заново' });
  const { key, user, token } = session;
  if (!user.id) await withUser(key, async (u) => { if (!u.id) { u.id = await newId(key); await store.save(key, u); } user.id = u.id; });

  if (url.startsWith('/api/admin/')) {
    if (!isAdmin(user)) return send(res, 403, { error: 'Нет доступа' });
    const body = req.method === 'POST' ? await readBody(req) : {};
    const kick = (match) => { for (const [sock, o] of [...players]) if (match(o)) drop(sock, 4010); };
    if (url === '/api/admin/ban' || url === '/api/admin/unban') {
      const t = String(body.target ?? '').trim().replace(/^#/, '');
      const tkey = /^\d+$/.test(t) ? meta.ids[t] : t ? userKey(t) : null;
      const target = tkey && await store.get(tkey);
      if (!target) return send(res, 404, { error: 'Такого игрока нет' });
      if (isAdmin(target)) return send(res, 400, { error: 'Админа забанить нельзя' });
      const ban = url === '/api/admin/ban';
      await withUser(tkey, async (u) => { u.banned = ban; if (ban) u.sessions = []; await store.save(tkey, u); });
      if (ban) kick((o) => o.key === tkey);
      return send(res, 200, { ok: true, nick: target.nick, id: target.id ?? null, banned: ban });
    }
    if (url === '/api/admin/give') {
      const t = String(body.target ?? '').trim().replace(/^#/, ''), n = Math.floor(Number(body.amount));
      if (!Number.isFinite(n) || n < 1 || n > 1_000_000) return send(res, 400, { error: 'Сколько морковок: от 1 до 1000000' });
      const tkey = /^\d+$/.test(t) ? meta.ids[t] : t ? userKey(t) : null;
      const target = tkey && await store.get(tkey);
      if (!target) return send(res, 404, { error: 'Такого игрока нет' });
      const total = await withUser(tkey, async (u) => { u.carrots = Math.min(10_000_000, (u.carrots || 0) + n); await store.save(tkey, u); return u.carrots; });
      return send(res, 200, { ok: true, nick: target.nick, id: target.id ?? null, given: n, total });
    }
    if (url === '/api/admin/hide-item') { // вещь по id (из списка) или по названию
      const name = String(body.name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
      const ids = body.id ? [String(body.id)].filter((x) => shopData.items[x]) : name ? shopData.order.filter((x) => shopData.items[x]?.name.toLowerCase() === name) : [];
      if (!ids.length) return send(res, 404, { error: name ? 'Одежды с таким названием нет' : 'Такой вещи уже нет' });
      const gone = ids.map((x) => shopData.items[x].name);
      await withShop(async () => {
        for (const id of ids) delete shopData.items[id];
        shopData.order = shopData.order.filter((x) => !ids.includes(x));
        await store.save('shop', shopData);
      });
      return send(res, 200, { ok: true, count: ids.length, name: gone[0] });
    }
    if (url === '/api/admin/players') {
      const keys = [...new Set(Object.values(meta.ids))].slice(-300);
      const users = (await Promise.all(keys.map((k) => store.get(k).catch(() => null)))).filter(Boolean);
      return send(res, 200, { players: users.map((u) => ({ nick: u.nick, id: u.id ?? null, carrots: u.carrots || 0, banned: !!u.banned, admin: isAdmin(u), bans: activeBans(u) })).sort((a, b) => a.nick.localeCompare(b.nick, 'ru')) });
    }
    if (url === '/api/admin/zero' || url === '/api/admin/restrict') {
      const t = String(body.target ?? '').trim().replace(/^#/, '');
      const tkey = /^\d+$/.test(t) ? meta.ids[t] : t ? userKey(t) : null;
      const target = tkey && await store.get(tkey);
      if (!target) return send(res, 404, { error: 'Такого игрока нет' });
      if (url === '/api/admin/zero') {
        await withUser(tkey, async (u) => { u.carrots = 0; await store.save(tkey, u); });
        return send(res, 200, { ok: true, nick: target.nick });
      }
      if (isAdmin(target)) return send(res, 400, { error: 'Админу запретить нельзя' });
      const kinds = (Array.isArray(body.kinds) ? body.kinds : []).filter((k) => Object.hasOwn(BAN_NAMES, k));
      if (!kinds.length) return send(res, 400, { error: 'Отметь, что запретить' });
      // минуты: пусто — навсегда, 0 — снять
      const forever = body.minutes == null || body.minutes === '', minutes = Number(body.minutes);
      if (!forever && !(minutes >= 0 && minutes <= 5_256_000)) return send(res, 400, { error: 'Время: число от 0' });
      const until = forever ? -1 : minutes === 0 ? 0 : Date.now() + Math.round(minutes * 60_000);
      await withUser(tkey, async (u) => {
        u.bans = activeBans(u);
        for (const k of kinds) if (until) u.bans[k] = until; else delete u.bans[k];
        await store.save(tkey, u);
      });
      if (until) kick((o) => o.key === tkey && kinds.includes(banKind(o.room))); // если играет прямо сейчас — в меню
      return send(res, 200, { ok: true, nick: target.nick, kinds, until });
    }
    if (url === '/api/admin/games') {
      const list = gamesIdx.order.map((id) => gamesIdx.games[id]).filter(Boolean);
      return send(res, 200, { pending: list.filter((g) => g.status === 'pending').map(gameMeta), approved: list.filter((g) => g.status === 'approved').map(gameMeta) });
    }
    if (url === '/api/admin/game-review') {
      return withGames(async () => {
        const g = gamesIdx.games[body.id];
        if (!g || g.status !== 'pending') return send(res, 404, { error: 'Игры на проверке нет' });
        if (body.action === 'approve') g.status = 'approved';
        else { g.status = 'rejected'; store.save('game:' + g.id, { data: null }).catch(() => {}); } // не прошла: переделывать с нуля
        await saveIdx();
        send(res, 200, { ok: true, name: g.name, status: g.status });
      });
    }
    if (url === '/api/admin/game-delete') {
      return withGames(async () => {
        const nm = String(body.name ?? '').trim().toLowerCase();
        const g = nm && Object.values(gamesIdx.games).find((x) => x.name.toLowerCase() === nm);
        if (!g) return send(res, 404, { error: 'Игры с таким названием нет' });
        removeGame(g.id); await saveIdx();
        send(res, 200, { ok: true, name: g.name });
      });
    }
    if (url === '/api/admin/reset') { // тихо выкидывает всех из выбранного плейса, без сообщений
      const room = body.room === 'obby' || body.room === 'fish' || body.room === 'jail' ? body.room : null;
      if (room === 'jail') { const n = jail ? [...players.values()].filter((o) => !o.bot && jail.active(o)).length : 0; jail?.reset(); return send(res, 200, { ok: true, kicked: n }); }
      const n = [...players.values()].filter((o) => !o.bot && (!room || o.room === room)).length;
      kick((o) => !room || o.room === room);
      if (!room) jail?.reset();
      botsApi?.cooldown(room, 8_000); // боты тоже уходят и какое-то время не заходят
      return send(res, 200, { ok: true, kicked: n });
    }
    return send(res, 404, { error: 'Не найдено' });
  }


  /* ---- игры игроков ---- */
  if (req.method === 'POST' && url === '/api/game/save') {
    if (banned(res, user, 'create')) return;
    const body = await readBody(req, 220_000);
    const { data, error } = cleanGameData(body.data);
    if (error) return send(res, 400, { error });
    return withGames(async () => {
      let g = body.id && gamesIdx.games[body.id];
      if (g) { if (g.ownerKey !== key || g.status !== 'draft') return send(res, 403, { error: 'Эту игру менять нельзя' }); }
      else {
        if (Object.values(gamesIdx.games).filter((x) => x.ownerKey === key).length >= MAX_GAMES) return send(res, 409, { error: `Можно хранить не больше ${MAX_GAMES} игр. Удали ненужную` });
        const id = 'g' + crypto.randomBytes(5).toString('hex');
        g = gamesIdx.games[id] = { id, name: 'Моя игра', desc: '', emoji: '🎮', owner: user.nick, ownerKey: key, status: 'draft', at: Date.now() };
        gamesIdx.order.unshift(id);
      }
      const nm = String(body.name ?? '').replace(/\s+/g, ' ').trim();
      if (nm && nm.length >= 2 && nm.length <= 24 && !badText(nm)) g.name = nm;
      await store.save('game:' + g.id, { data });
      await saveIdx();
      send(res, 200, { game: gameMeta(g) });
    });
  }
  if (req.method === 'GET' && url === '/api/games') {
    const list = gamesIdx.order.map((id) => gamesIdx.games[id]).filter(Boolean);
    return send(res, 200, {
      games: list.filter((g) => g.status === 'approved').map((g) => ({ ...gameMeta(g), online: gameOnline(g.id) })),
      mine: list.filter((g) => g.ownerKey === key).map(gameMeta)
    });
  }
  if (req.method === 'POST' && url === '/api/game/get') {
    const { id } = await readBody(req);
    const g = gamesIdx.games[id];
    if (!canSee(g, key, user)) return send(res, 404, { error: 'Такой игры нет' });
    const data = await loadGameData(id);
    if (!data) return send(res, 404, { error: 'Игра пустая' });
    return send(res, 200, { game: gameMeta(g), data, mine: g.ownerKey === key });
  }
  if (req.method === 'POST' && url === '/api/game/delete') {
    const { id } = await readBody(req);
    return withGames(async () => {
      const g = gamesIdx.games[id];
      if (!g || g.ownerKey !== key) return send(res, 404, { error: 'Такой игры нет' });
      if (g.status === 'pending' || g.status === 'approved') return send(res, 409, { error: 'Игру на проверке или опубликованную убрать может только админ' });
      removeGame(id); await saveIdx();
      send(res, 200, { ok: true });
    });
  }
  if (req.method === 'POST' && url === '/api/game/publish') {
    if (banned(res, user, 'create')) return;
    const body = await readBody(req, 220_000);
    const name = String(body.name ?? '').replace(/\s+/g, ' ').trim(), desc = String(body.desc ?? '').replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 24) return send(res, 400, { error: 'Название: от 2 до 24 символов' });
    if (!/^[A-Za-zА-Яа-яЁё0-9 .,!?+_-]+$/.test(name)) return send(res, 400, { error: 'В названии только буквы, цифры и простые знаки' });
    if (badText(name) || badText(desc)) return send(res, 400, { error: 'В названии или описании запрещённые слова (18+ и мат нельзя)' });
    if (desc.length > 200) return send(res, 400, { error: 'Описание: до 200 символов' });
    const emoji = String(body.emoji ?? '');
    if (!UGC.EMOJIS.includes(emoji)) return send(res, 400, { error: 'Выбери значок игры' });
    const img = body.img == null ? null : String(body.img);
    if (img && (img.length > 80_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(img))) return send(res, 400, { error: 'Картинка не подходит' });
    let clean = null;
    if (body.data) { clean = cleanGameData(body.data); if (clean.error) return send(res, 400, { error: clean.error }); }
    if (Object.values(gamesIdx.games).some((x) => x.id !== body.id && x.status !== 'rejected' && x.name.toLowerCase() === name.toLowerCase())) return send(res, 409, { error: 'Игра с таким названием уже есть' });
    return withGames(async () => {
      const g = gamesIdx.games[body.id];
      if (!g || g.ownerKey !== key || g.status !== 'draft') return send(res, 404, { error: 'Сначала сохрани игру' });
      const data = clean?.data || await loadGameData(g.id);
      if (!data || !data.blocks.length) return send(res, 400, { error: 'В игре пока нет ни одного блока' });
      const paid = await withUser(key, async (u) => {
        if ((u.carrots || 0) < GAME_COST) return false;
        u.carrots -= GAME_COST; await store.save(key, u); return u;
      });
      if (!paid) return send(res, 402, { error: `Чтобы опубликовать, нужно ${GAME_COST} морковок` });
      Object.assign(g, { name, desc, emoji, status: 'pending', img: !!img, at: Date.now() });
      await store.save('game:' + g.id, { data });
      if (img) await store.save('gimg:' + g.id, { d: img });
      await saveIdx();
      send(res, 200, { game: gameMeta(g), user: publicUser(paid) });
    });
  }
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
    const made = typeof item === 'string' ? shopData.items[item] : null;
    if (!Object.hasOwn(SHOP, item) && !made) return send(res, 400, { error: 'Такого товара нет' });
    if (EVENTS.some((e) => e.id === item) && !eventActive(item)) return send(res, 400, { error: 'Такого товара нет' });
    const price = made ? made.price : SHOP[item];
    const credit = await withUser(key, async (u) => {
      if ((u.owned || []).includes(item)) return send(res, 409, { error: 'Уже куплено' });
      if ((u.carrots || 0) < price) return send(res, 402, { error: 'Не хватает морковок' });
      u.carrots -= price;
      u.owned = [...(u.owned || []), item];
      const wear = made ? wearItem(item) : item === 'bear' ? { shirt: 'bear' } : item === 'bee' ? { shirt: 'bee', pants: 'bee' } : { [item]: true };
      u.avatar = cleanAvatar({ ...u.avatar, ...wear }, u.owned);
      await store.save(key, u);
      send(res, 200, { user: publicUser(u) });
      return made && price > 0 ? { to: made.ownerKey, price } : null;
    });
    // автору вещи достаются морковки покупателя
    if (credit) await withUser(credit.to, async (c) => { c.carrots = (c.carrots || 0) + credit.price; await store.save(credit.to, c); });
    return;
  }
  if (req.method === 'GET' && url === '/api/event') // пока распродажи нет — ничего не сообщаем
    return send(res, 200, { now: Date.now(), events: EVENTS.filter((e) => eventActive(e.id)).map((e) => ({ id: e.id, price: SHOP[e.id], end: e.end })) });
  if (req.method === 'GET' && url === '/api/shop')
    return send(res, 200, { items: shopData.order.map((id) => pubItem(shopData.items[id])) });
  if (req.method === 'POST' && url === '/api/create') {
    if (banned(res, user, 'catalog')) return;
    const { def, error } = cleanDesign(await readBody(req, 260_000));
    if (error) return send(res, 400, { error });
    return withUser(key, async (u) => {
      if ((u.carrots || 0) < MAKE_COST) return send(res, 402, { error: `Нужно ${MAKE_COST} морковок` });
      if (shopData.order.length >= MAX_ITEMS) return send(res, 409, { error: 'В магазине больше нет места' });
      if (Object.values(shopData.items).filter((i) => i.ownerKey === key).length >= MAX_PER_PLAYER)
        return send(res, 409, { error: `Можно сделать не больше ${MAX_PER_PLAYER} вещей` });
      const id = 'c_' + crypto.randomBytes(5).toString('hex');
      const { photoData, ...rest } = def;
      for (const [k, v] of Object.entries(photoData || {})) await store.save(`photo:${id}:${k}`, { d: v });
      const item = { id, ...rest, photos: Object.keys(photoData || {}).length ? Object.fromEntries(Object.keys(photoData).map((k) => [k, true])) : undefined, owner: u.nick, ownerKey: key, at: Date.now() };
      await withShop(async () => { shopData.items[id] = item; shopData.order.unshift(id); await store.save('shop', shopData); });
      u.carrots -= MAKE_COST;
      u.owned = [...(u.owned || []), id];
      u.avatar = cleanAvatar({ ...u.avatar, ...wearItem(id) }, u.owned);
      await store.save(key, u);
      send(res, 200, { user: publicUser(u), item: pubItem(item) });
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

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.py': 'text/plain; charset=utf-8' };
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
    const ph = url.match(/^\/photo\/(c_[a-f0-9]+)\/(grid|back|left|right|star)$/);
    if (ph) {
      if (!shopData.items[ph[1]]?.photos?.[ph[2]]) { res.writeHead(404); return res.end('no'); }
      const rec = await store.get(`photo:${ph[1]}:${ph[2]}`);
      if (!rec?.d) { res.writeHead(404); return res.end('no'); }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' });
      return res.end(Buffer.from(rec.d.split(',')[1], 'base64'));
    }
    const gi = url.match(/^\/gimg\/(g[a-f0-9]+)$/);
    if (gi) {
      const rec = gamesIdx.games[gi[1]]?.img && await store.get('gimg:' + gi[1]);
      if (!rec?.d) { res.writeHead(404); return res.end('no'); }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' });
      return res.end(Buffer.from(rec.d.split(',')[1], 'base64'));
    }
    if (url === '/pic-obby.jpg' || url === '/pic-fish.jpg' || url === '/pic-jail.jpg') {
      const f = [path.join(__dirname, url.slice(1)), path.join(__dirname, 'public', url.slice(1))].find((p) => fs.existsSync(p));
      if (!f) { res.writeHead(404); return res.end('no'); }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' });
      return fs.createReadStream(f).pipe(res);
    }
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
  if (socket.fake) return;
  if (!socket.destroyed && socket.writableLength < 200_000) socket.write(frame(1, Buffer.from(JSON.stringify(data))));
};
const viewOf = (o) => ({ id: o.id, nick: o.nick, avatar: { ...o.avatar, designs: designsOf(o.avatar) }, state: o.state, ago: Date.now() - (o.joined || Date.now()), ...(o.gameBot ? { b: 1 } : {}) });
const broadcast = (data, except, room) => { for (const [s, o] of players) if (s !== except && o.room === room) sendWs(s, data); };

function drop(socket, code) {
  const p = players.get(socket);
  if (p) { players.delete(socket); stopCast(p.key); broadcast({ type: 'leave', id: p.id }, null, p.room); if (jail?.active(p)) jail.onLeave(p); }
  if (code && !socket.destroyed) socket.end(frame(8, Buffer.from([code >> 8, code & 255])));
  else socket.destroy();
}

const num = (v) => (Number.isFinite(v) ? Math.max(-500, Math.min(500, v)) : 0);
const cleanState = (s) => ({ x: num(s?.x), y: num(s?.y), z: num(s?.z), yaw: num(s?.yaw), vy: num(s?.vy), moving: s?.moving === true, ground: s?.ground === true,
  lv: Math.max(1, Math.min(15, Math.round(num(s?.lv)) || 1)), rod: [0, 1, 2].includes(s?.rod) ? s.rod : 0, bite: s?.bite === true, cx: num(s?.cx), cz: num(s?.cz) });

// морковка даётся, только если уровни пройдены по порядку
const STAGES = [55, 92, 121, 157, 172, 206.5, 243, 310.4]; // докуда надо дойти по оси z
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
      sendWs(socket, { type: 'caught', item, fishing: fishView(u) }); // рыба сразу, база сохранится следом
      await store.save(key, u);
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
    if (p.room !== 'obby') return;
    track(p, p.state);
    if (m.type === 'win') await reward(socket, p);
    return;
  }
  if (m.type === 'cmd' && p && p.room.startsWith('g:')) { // команда скрипта другому игроку той же игры
    const CMDS = { teleport: 3, kill: 0, launch: 1, say: 1, speed: 1, score: 1, damage: 1, heal: 1, jump: 1, gravity: 1 };
    if (!Object.hasOwn(CMDS, m.c) || !Array.isArray(m.a) || m.a.length !== CMDS[m.c]) return;
    const now = Date.now(); if (now - (p.cmdAt || 0) > 1000) { p.cmdAt = now; p.cmdN = 0; } if (++p.cmdN > 40) return;
    const a = m.a.map((v) => (m.c === 'say' ? String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) : Math.max(-1000, Math.min(1000, Number.isFinite(+v) ? +v : 0))));
    if (m.c === 'say' && badText(a[0])) return;
    for (const [sock, o] of players) if (o.id === m.to && o.room === p.room && !o.bot && o !== p) sendWs(sock, { type: 'cmd', from: p.id, c: m.c, a });
    return;
  }
  if (p && p.room === 'fish') return fishMessage(socket, p, m);
  if (p && jail?.active(p)) return jail.onMessage(socket, p, m);
  if (m.type !== 'join' || p || socket.joining) return;
  socket.joining = true;
  const session = await auth(m.token);
  if (!session || socket.destroyed || [...players.values()].filter((o) => !o.bot).length >= 300) return drop(socket, 4003);
  const { user, key } = session;
  if (banUntil(user, m.room === 'game' ? 'games' : m.room === 'fish' || m.room === 'jail' ? m.room : 'obby')) return drop(socket, 4010);
  for (const [other, o] of players) if (o.key === key) drop(other, 4001);
  let room = m.room === 'fish' ? 'fish' : m.room === 'jail' && jail ? jail.assign().room : 'obby';
  if (m.room === 'game') { // игра игрока: только опубликованная (или своя / админу на проверку)
    const g = gamesIdx.games[String(m.gid)];
    if (!canSee(g, key, user)) return drop(socket, 4003);
    room = 'g:' + g.id;
    if ([...players.values()].filter((o) => o.room === room).length >= 56) return drop(socket, 4003);
  }
  if (room === 'obby' || room === 'fish') { // в комнате до 56 игроков: если занято ботами, один уступает место
    const inRoom = [...players.entries()].filter(([, o]) => o.room === room);
    if (inRoom.length >= 56) { const bot = inRoom.find(([, o]) => o.bot); if (bot) drop(bot[0], 4000); else return drop(socket, 4003); }
  }
  const me = { id: nextId++, joined: Date.now(), key, room, nick: user.nick, avatar: cleanAvatar(user.avatar, user.owned), state: cleanState(m.state) };
  const view = viewOf;
  if (room.startsWith('jail:')) { me.jrole = 'wait'; me.socket = socket; me.state = { ...me.state, x: 62 + Math.random() * 16, y: 0, z: -7 + Math.random() * 14 }; }
  sendWs(socket, { type: 'welcome', id: me.id, now: Date.now(), fishing: fishView(user),
    players: [...players.values()].filter((o) => o.room === room).map(view), jail: room.startsWith('jail:') ? jail.snapshot(jail.assignByRoom(room)) : undefined });
  broadcast({ type: 'join', player: view(me) }, null, room);
  players.set(socket, me);
  if (room.startsWith('jail:')) setTimeout(() => jail.assignByRoom(room) && broadcast(jail.snapshot(jail.assignByRoom(room)), null, room), 50);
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

let botsApi = null, jail = null;
store.get('meta').then((m) => { if (m?.ids) meta = m; }).catch((e) => console.warn('Список ID не загрузился:', e.message))
  .then(() => store.get('games')).then((d) => { if (d?.games) gamesIdx = d; }).catch((e) => console.warn('Игры не загрузились:', e.message))
  .then(() => store.get('shop')).then((d) => { if (d?.items) shopData = d; }).catch((e) => console.warn('Магазин не загрузился:', e.message)).then(() => {
  botsApi = require('./bots')({ eventOn: botItemOn, players, newId: () => nextId++, viewOf, broadcast, drop, cleanAvatar, shopItems: () => shopData.items });
  jail = require('./jail')({ players, newId: () => nextId++, sendWs, broadcast, drop, cleanAvatar, makeBotAvatar: botsApi.makeAvatar, makeBotName: botsApi.makeName, freeBotName: botsApi.freeName });
  const jmSrc = [path.join(__dirname, 'jailmap.js'), path.join(__dirname, 'public', 'jailmap.js')].find((p) => fs.existsSync(p));
  require('./ugcbots')({ players, newId: () => nextId++, viewOf, broadcast, drop, cleanAvatar, makeBotAvatar: botsApi.makeAvatar, makeBotName: botsApi.makeName, freeBotName: botsApi.freeName,
    approvedIds: () => gamesIdx.order.filter((id) => gamesIdx.games[id]?.status === 'approved'), loadData: loadGameData, UGC, JailMap: new Function(fs.readFileSync(jmSrc, 'utf8') + ';return JailMap;')() });
  server.listen(PORT, () => {
    console.log(`Морковьблокс запущен на порту ${PORT}, хранилище: ${store.name}`);
    if (process.env.RENDER && store.name === 'file')
      console.warn('ВНИМАНИЕ: Upstash не подключён, аккаунты пропадут после перезапуска!');
  });
});
