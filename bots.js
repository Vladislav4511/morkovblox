/* Боты: иногда заходят в плейсы по одному, гуляют и играют как люди, потом сами уходят.
   Видны в онлайне и в списке игроков (шестерёнка). Не заходят толпой: не чаще одного за раз. */
const fs = require('fs'), path = require('path');
// та же карта, что у игроков: боты видят движущиеся преграды и обходят их
const Level = new Function(fs.readFileSync(path.join(__dirname, 'level.js'), 'utf8') + '\n;return Level;')();

module.exports = function startBots({ players, newId, viewOf, broadcast, drop, cleanAvatar, shopItems }) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const chance = (p) => Math.random() < p;
  const ROOMS = ['obby', 'fish'];
  const sleepUntil = { obby: 0, fish: 0 };

  const FIRST = ['Кот', 'Лиса', 'Макс', 'Дима', 'Соня', 'Ника', 'Артём', 'Тигр', 'Зайка', 'Рыбак', 'Ёж', 'Саша', 'Влад', 'Лёва', 'Ксюша', 'Пиксель', 'Блок', 'Крош', 'Пират', 'Миша', 'Настя', 'Гоша', 'Рома', 'Алиса', 'Ваня', 'Кирилл', 'Тима', 'Даня', 'Яна', 'Бобик', 'Котик', 'Волк', 'Медвежонок', 'Ромашка', 'Чебурек', 'Снежок', 'Жора', 'Пончик', 'Арбуз', 'Лунтик'];
  const TAIL = ['', '', '', '_про', '2012', '_икс', '07', '123', '_1', '2011', '_играет', '99', '_ГГ', '2010', '777', 'Топ', '228', '_мини', '2013', '_лайт'];
  const usedNames = new Set();
  const makeName = () => {
    for (let i = 0; i < 40; i++) {
      const n = (pick(FIRST) + pick(TAIL)).slice(0, 16);
      if (n.length >= 3 && !usedNames.has(n)) { usedNames.add(n); return n; }
    }
    return 'Игрок' + Math.floor(rnd(100, 9999));
  };
  const hsl = (h, s, l) => {
    s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  };
  const SKIN = ['#f2b880', '#e0a77a', '#c98f62', '#f5cfa0', '#8d5a3b', '#f7d6b8', '#fde0c5', '#b87a50', '#6b4429', '#ffe0bd'];
  const bright = () => hsl(rnd(0, 360), rnd(45, 90), rnd(35, 62));
  const FUN = ['#7ee081', '#6fd0ff', '#ff9ecb', '#ffd23f', '#c7a6ff', '#ffffff', '#222222']; // иногда необычные тела
  function makeAvatar() {
    const skin = pick(SKIN), odd = chance(0.12);
    const head = odd ? pick(FUN) : skin;
    const a = {
      skin: { head, torso: bright(), arms: chance(0.7) ? head : bright(), legs: chance(0.5) ? hsl(rnd(200, 260), rnd(15, 45), rnd(18, 45)) : bright() },
      shirt: pick([null, null, 'carrot', 'stripes', 'bear']), pants: pick([null, null, 'jeans', 'shorts']),
      hat: chance(0.3), glasses: chance(0.12),
      colors: { carrot: bright(), stripes: bright(), jeans: hsl(rnd(200, 235), rnd(35, 70), rnd(28, 50)), shorts: hsl(rnd(20, 50), rnd(25, 60), rnd(30, 55)), ushanka: hsl(rnd(0, 360), rnd(25, 70), rnd(25, 55)), glasses: bright() }
    };
    // иногда боты носят настоящие вещи из магазина
    const items = Object.values(shopItems());
    if (items.length && chance(+(process.env.BOT_ITEM_CHANCE ?? 0.1))) {
      const it = pick(items);
      if (it.kind === 'shirt') a.shirt = it.id; else if (it.kind === 'pants') a.pants = it.id; else a.acc = it.id;
    }
    return a;
  }

  /* ---------- Рыбалка ---------- */
  function fishBrain(b) {
    const s = b.state;
    b.t = 0; b.casts = 0; b.limit = Math.floor(rnd(2, 6)); b.side = chance(0.5) ? 1 : -1; b.tx = b.side * 1.5; b.tz = rnd(4, 30); b.phase = 'walk'; b.wait = 0;
    s.x = rnd(-1, 1); s.z = 6; s.lv = Math.floor(rnd(1, 6)); b.rub = Math.floor(rnd(0, rodPrice(s.lv) * 0.8)); b.bag = 0; s.rod = chance(0.1) ? 0 : 1;
    const toward = (tx, tz) => { s.yaw = Math.atan2(tx - s.x, tz - s.z); };
    return (dt) => {
      b.t += dt; b.wait -= dt;
      // прыжок
      if (!s.ground) { s.vy -= 22 * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; s.ground = true; } }
      if (b.phase === 'walk') {
        const dx = b.tx - s.x, dz = b.tz - s.z, d = Math.hypot(dx, dz), step = 4.6 * dt;
        if (d <= step) { s.x = b.tx; s.z = b.tz; s.moving = false; b.wait = rnd(0.4, 1.5);
          if (b.side === 0) { b.phase = 'shop'; b.wait = rnd(2, 5); s.yaw = Math.PI; } else { b.phase = 'face'; s.yaw = b.side * Math.PI / 2 + rnd(-0.3, 0.3); } }
        else { s.x += dx / d * step; s.z += dz / d * step; s.moving = true; toward(b.tx, b.tz);
          if (s.ground && chance(dt * 0.25)) { s.vy = 7.5; s.ground = false; } }
      } else if (b.phase === 'shop' && b.wait <= 0) { // продал улов и прокачал удочку, если хватило ₽
        b.rub += b.bag; b.bag = 0;
        while (s.lv < 15 && b.rub >= rodPrice(s.lv)) { b.rub -= rodPrice(s.lv); s.lv++; }
        b.phase = 'idle'; b.casts = 0; b.limit = Math.floor(rnd(2, 6)); b.wait = 0.4; b.side = chance(0.5) ? 1 : -1; b.tx = b.side * 1.5; b.tz = rnd(5, 50); b.phase = 'walk';
      } else if (b.phase === 'face' && b.wait <= 0) {
        if (s.rod === 0) s.rod = 1;
        s.rod = 2; s.bite = false; s.cx = s.x + Math.sin(s.yaw) * rnd(3, 5); s.cz = s.z + Math.cos(s.yaw) * rnd(3, 5) ;
        b.phase = 'wait'; b.wait = rnd(3, 9); b.casts++;
      } else if (b.phase === 'wait' && b.wait <= 0) {
        if (chance(0.15)) { s.rod = 1; b.phase = 'idle'; b.wait = rnd(1, 3); } // рыба не клюнула, смотал
        else { s.bite = true; b.phase = 'bite'; b.wait = rnd(0.5, 1.4); }
      } else if (b.phase === 'bite' && b.wait <= 0) {
        s.bite = false; s.rod = 1; b.phase = 'idle'; b.wait = rnd(1.5, 4); b.bag += rollCatch(s.lv);
      } else if (b.phase === 'idle' && b.wait <= 0) {
        const rich = s.lv < 15 && b.rub + b.bag >= rodPrice(s.lv); // хватает на прокачку: идёт к рыбаку
        if (rich || b.casts >= b.limit) {
          b.casts = 0; b.limit = Math.floor(rnd(2, 6)); b.phase = 'walk'; b.side = chance(0.5) ? 1 : -1;
          if (rich || b.bag > 0 && chance(0.35)) { b.tx = rnd(-0.8, 0.8); b.tz = 1.4; b.side = 0; } // к рыбаку в ларёк
          else { b.tx = b.side * 1.5; b.tz = rnd(3, 55); }
        } else { b.phase = 'face'; b.wait = rnd(0.3, 1); s.yaw = b.side * Math.PI / 2 + rnd(-0.4, 0.4); }
      }
    };
  }

  /* ---------- Обби ---------- */
  // маршрут по настоящей карте (level.js): 12 блоков, препятствия, озеро, горка, палка
  const ROUTE = [];
  const step = (m, x, y, z, extra = {}) => ROUTE.push({ m, x, y, z, ...extra });
  [[0, 0, 8], [1.4, .3, 12], [0, .6, 16.2], [-1.6, .6, 20.4], [-1.6, 1.2, 24.4], [0, 1.5, 28.4], [1.8, 1.5, 32.6], [1.8, 2.1, 36.6], [.4, 2.4, 40.6], [-1.4, 2.1, 44.8], [-1.4, 2.7, 48.8], [0, 3, 52.8], [0, 3, 58.7]]
    .forEach(([x, y, z], i, all) => step('hop', x, y, z, i === all.length - 1 ? { cp: true } : {}));
  step('walk', 0, 3, 61.5);                       // 2 уровень: красные планки перепрыгивают
  step('hop', 0, 3, 66.4); step('walk', 0, 3, 67.4); step('hop', 0, 3, 70.4);
  step('walk', 1.8, 3, 71.2); step('walk', 1.8, 3, 73.8); step('walk', -1.8, 3, 74.6); step('walk', -1.8, 3, 76.6);
  step('walk', 0, 3, 78.5, { cp: true });
  step('walk', 2.4, 3, 80.4); step('walk', 2.4, 3, 83.3, { wait: 0.3 }); step('walk', 2.4, 3, 86.7); step('walk', -2.4, 3, 86.7, { wait: 0.3 }); step('walk', -2.4, 3, 90.2);
  step('walk', 0, 3, 94, { cp: true });
  step('walk', 0, 3, 97); step('hop', 0, 2, 99.5);   // 3 уровень: озеро
  step('swim', 0, 2, 120.5); step('hop', 0, 3, 123.6, { cp: true });
  step('walk', 0, 3, 127.3);                        // 4 уровень: горка
  step('slide', 0, -9, 157.7);
  step('walk', 0, -9, 160, { cp: true });          // 5 уровень: крутящаяся палка
  step('walk', 2.5, -9, 163); step('hop', 2.5, -9, 174.2); step('walk', 0, -9, 174.4, { cp: true });
  // 6 уровень: узкие дорожки, идут ровно по центру
  step('walk', 0, -9, 185); step('walk', 5, -9, 185); step('walk', 5, -9, 195); step('walk', -3, -9, 195); step('walk', -3, -9, 205); step('walk', 0, -9, 208.4, { cp: true });
  // 7 уровень: пять блоков над лавой
  step('walk', 1.2, -9, 210.6);
  [[1.2, 215.2], [-1.2, 219.8], [1.4, 224.4], [-1.0, 229], [1.0, 233.6]].forEach(([x, z]) => step('hop', x, -9, z, { lava: true, wait: 0.25 }));
  step('hop', 0, -9, 238.4); step('walk', 0, -9, 248); step('walk', 0, -9, 251.6);
  const CP0 = [0, 0, -1];

  // препятствия: красные блоки, рыбки, крутящаяся палка — боты их пережидают
  const HALF = 0.36, MARGIN = 0.2;
  const hitBox = (x, y, z, bx) => Math.abs(x - bx.pos[0]) < HALF + MARGIN + bx.size[0] / 2 && Math.abs(z - bx.pos[2]) < HALF + MARGIN + bx.size[2] / 2
    && y < bx.pos[1] + bx.size[1] / 2 && y + 1.8 > bx.pos[1] - bx.size[1] / 2;
  function hazard(x, y, z, t) {
    if (Level.moverBoxes(t).some((bx) => hitBox(x, y, z, bx)) || Level.fishBoxes(t).some((bx) => hitBox(x, y, z, bx))) return true;
    const sp = Level.spinner, a = Level.spinnerAngle(t), dx = x - sp.x, dz = z - sp.z;
    const along = dx * Math.cos(a) - dz * Math.sin(a), side = dx * Math.sin(a) + dz * Math.cos(a);
    return Math.abs(along) < sp.length / 2 + 0.3 && Math.abs(side) < 0.25 + HALF * 0.8 + 0.25 && y < sp.y + 0.75 && y + 1.8 > sp.y + 0.25;
  }
  const place = (st, from, u) => [from[0] + (st.x - from[0]) * u, st.m === 'hop' ? from[1] + (st.y - from[1]) * u + 1.3 * 4 * u * (1 - u) : from[1] + (st.y - from[1]) * u, from[2] + (st.z - from[2]) * u];

  // ищем момент, когда весь шаг пройдёт без столкновений (стены, рыбки, палка)
  function plan(st, from, dur) {
    const t0 = Date.now() / 1000;
    for (let delay = 0; delay <= 30; delay += 0.15) {
      if (delay > 0 && hazard(from[0], from[1], from[2], t0 + delay - 0.15)) return -1; // даже стоять на месте нельзя
      let ok = true;
      for (let u = 0; u <= 1.001; u += 0.06 / dur) {
        const p = place(st, from, Math.min(1, u));
        if (hazard(p[0], p[1], p[2], t0 + delay + u * dur)) { ok = false; break; }
      }
      if (ok) return delay + 0.1;
    }
    return -1;
  }

  function obbyBrain(b) {
    const s = b.state;
    s.x = rnd(-1.5, 1.5); s.y = 0; s.z = rnd(-2, 2);
    b.phase = 'warm'; b.wait = rnd(3, 12); b.idx = 0; b.cp = CP0; b.cpIdx = 0;
    const look = () => { s.yaw = rnd(-3, 3); };
    const begin = () => {
      const st = ROUTE[b.idx];
      b.from = [s.x, s.y, s.z]; b.u = 0;
      const d = Math.hypot(st.x - s.x, st.z - s.z) || 0.1;
      const sp = st.m === 'swim' ? 3.8 : st.m === 'slide' ? 10 : st.m === 'hop' ? 5.5 : 5.4;
      b.dur = Math.max(0.35, st.m === 'slide' ? Math.abs(st.z - s.z) / sp : d / sp);
      s.yaw = Math.atan2(st.x - s.x, st.z - s.z);
      // на 2+ уровнях иногда зевают и падают/разбиваются, тогда назад на чекпоинт
      b.hold = 0; b.fall = false;
      if (b.idx > 12 && st.m !== 'slide') { // с 2 уровня могут ошибиться: люди же не идеальны
        b.fall = chance(st.lava ? 0.12 : st.z > 176 && st.z < 209 ? 0.1 : st.m === 'hop' ? 0.07 : 0.05);
        if (!b.fall) {
          const h = plan(st, b.from, b.dur);
          if (h < 0) { b.tries = (b.tries || 0) + 1; if (b.tries < 25) { b.phase = 'pause'; b.wait = 1.2; return; } b.fall = true; } else { b.hold = h; b.tries = 0; }
        }
      } else if (b.idx <= 12 && st.m === 'hop') b.fall = chance(0.03);
      b.phase = 'step';
    };
    const respawn = (to) => { s.x = to[0] + rnd(-0.6, 0.6); s.y = to[1]; s.z = to[2]; s.vy = 0; s.ground = true; s.moving = false; };
    return (dt) => {
      b.wait -= dt;
      if (b.phase === 'warm') { // гуляет по стартовой площадке и прыгает
        if (!s.ground) { s.vy -= 22 * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; s.ground = true; } }
        if (b.wander) {
          const dx = b.wander[0] - s.x, dz = b.wander[1] - s.z, d = Math.hypot(dx, dz), st = 5 * dt;
          if (d <= st) { b.wander = null; s.moving = false; } else { s.x += dx / d * st; s.z += dz / d * st; s.moving = true; s.yaw = Math.atan2(dx, dz); }
        }
        if (b.wait <= 0) {
          if (chance(0.6)) begin();
          else { b.wander = [rnd(-3.5, 3.5), rnd(-3.5, 3.5)]; b.wait = rnd(1.5, 5); if (chance(0.5) && s.ground) { s.vy = 7.5; s.ground = false; } if (chance(.3)) look(); }
        }
      } else if (b.phase === 'pause') {
        s.moving = false;
        if (b.wait <= 0) begin();
      } else if (b.phase === 'step') {
        const st = ROUTE[b.idx];
        if (b.hold > 0) { b.hold -= dt; s.moving = false; return; }
        b.u += dt / b.dur;
        const u = Math.min(1, b.u);
        s.x = b.from[0] + (st.x - b.from[0]) * u; s.z = b.from[2] + (st.z - b.from[2]) * u;
        const baseY = b.from[1] + (st.y - b.from[1]) * u;
        if (st.m === 'hop') { s.y = baseY + 1.3 * 4 * u * (1 - u); s.vy = 10.4 * (1 - 2 * u); s.ground = false; }
        else if (st.m === 'swim') { s.y = st.y + Math.sin(b.u * 9) * 0.05; s.vy = 0; s.ground = false; }
        else { s.y = baseY; s.vy = 0; s.ground = true; }
        s.moving = true;
        if (b.fall && u > 0.5) { b.phase = 'fall'; b.fv = 0; b.slip = 0.3; b.sdir = (s.x >= 0 ? 1 : -1) * (chance(0.5) ? 1 : -1); b.dx = b.sdir * 3.8; }
        else if (u >= 1) {
          s.y = st.y; s.ground = st.m !== 'swim'; s.vy = 0; s.moving = false;
          if (st.cp) { b.cp = [st.x, st.y, st.z - 0.5]; }
          b.idx++;
          if (b.idx >= ROUTE.length) { b.phase = 'win'; b.wait = rnd(3, 6); s.moving = false; }
          else { b.phase = 'pause'; b.wait = (st.wait ?? 0) + rnd(0.05, ROUTE[b.idx].m === 'hop' ? 1.2 : 0.35); if (chance(0.06)) look(); }
        }
      } else if (b.phase === 'fall') {
        s.x += (b.dx || 0) * dt; s.ground = false; s.moving = true;
        if ((b.slip -= dt) > 0) { s.vy = 0; return; } // сначала соскальзывает с края
        b.fv += 25 * dt; s.y -= b.fv * dt; s.vy = -b.fv;
        if (s.y < b.cp[1] - 9) { // вернулся на последний чекпоинт
          respawn(b.cp); b.phase = 'pause'; b.wait = rnd(0.8, 2.5);
          // шаг, с которого продолжить: ближайший после чекпоинта
          while (b.idx > 0 && !(ROUTE[b.idx - 1].cp)) b.idx--;
          if (b.cp === CP0) b.idx = 0;
        }
      } else if (b.phase === 'win') { // прошёл всё: радуется
        if (s.ground && chance(dt * 1.2)) { s.vy = 8; s.ground = false; }
        if (!s.ground) { s.vy -= 24 * dt; s.y += s.vy * dt; if (s.y <= -9) { s.y = -9; s.vy = 0; s.ground = true; } }
        if (b.wait <= 0) { if (chance(0.5)) b.leaveSoon = true; else { respawn(CP0); b.cp = CP0; b.idx = 0; b.phase = 'warm'; b.wait = rnd(3, 8); } }
      }
    };
  }

  /* ---------- Рыбалка: рыбки продаются, удочка прокачивается ---------- */
  const rodPrice = (lv) => 50 * 2 ** (lv - 1);
  function rollCatch(lv) {
    const r = Math.random(), yellow = Math.min(0.2, 0.012 + 0.012 * lv);
    if (r < yellow) return 230;
    if (r < yellow + 0.1) return pick([0, 3]); // мусор
    const q = Math.random();
    return q < 0.5 ? 25 : q < 0.82 ? 60 : 120;
  }

  /* ---------- Вход и выход ---------- */
  const bots = new Set();
  const countIn = (room) => [...players.values()].filter((p) => p.room === room).length;
  function join(room) {
    const socket = { fake: true, destroyed: false, writableLength: 0, write() {}, end() { this.destroyed = true; }, destroy() { this.destroyed = true; } };
    const avatar = cleanAvatar(makeAvatar(), Object.keys(shopItems()));
    const nick = makeName();
    const b = { id: newId(), joined: Date.now(), key: 'bot:' + nick, room, nick, avatar, bot: true, dirty: true, socket,
      state: { x: 0, y: 0, z: 0, yaw: 0, vy: 0, moving: false, ground: true, lv: 1, rod: 0, bite: false, cx: 0, cz: 0 },
      leaveAt: Date.now() + rnd(2, 14) * 60_000 };
    b.tick = room === 'fish' ? fishBrain(b) : obbyBrain(b);
    players.set(socket, b); bots.add(b);
    broadcast({ type: 'join', player: viewOf(b) }, socket, room);
  }
  function leave(b) {
    bots.delete(b); usedNames.delete(b.nick);
    if (players.get(b.socket) === b) drop(b.socket);
  }

  // сколько ботов хотим в комнате сейчас: от 0 (редко) до 30
  const want = process.env.BOT_TEST ? { obby: 6, fish: 6 } : { obby: Math.floor(rnd(4, 18)), fish: Math.floor(rnd(4, 18)) };
  setInterval(() => {
    for (const r of ROOMS) want[r] = chance(0.05) ? 0 : Math.max(1, Math.min(30, want[r] + pick([-4, -2, -1, 0, 1, 2, 3, 5, 6])));
  }, 90_000).unref();

  const nextJoin = { obby: Date.now() + rnd(2, 20) * 1000, fish: Date.now() + rnd(8, 40) * 1000 };
  setInterval(() => {
    const now = Date.now();
    for (const b of [...bots]) {
      if (!players.has(b.socket)) { bots.delete(b); usedNames.delete(b.nick); continue; } // выкинули (сброс сервера)
      if (b.leaveSoon || now > b.leaveAt) leave(b);
    }
    for (const r of ROOMS) {
      const mine = [...bots].filter((b) => b.room === r).length;
      if (now < sleepUntil[r] || now < nextJoin[r]) continue;
      if (mine < want[r] && countIn(r) < 45) join(r);
      nextJoin[r] = now + rnd(6, 40) * 1000 / (process.env.BOT_TEST ? 20 : 1); // заходят по одному, не толпой
    }
  }, 1000).unref();

  let last = Date.now();
  setInterval(() => {
    const now = Date.now(), dt = Math.min(0.2, (now - last) / 1000); last = now;
    for (const b of bots) { if (players.has(b.socket)) { b.tick(dt); b.dirty = true; } }
  }, 66).unref();

  return { cooldown(room, ms) { for (const r of room ? [room] : ROOMS) sleepUntil[r] = Date.now() + ms; } };
};
