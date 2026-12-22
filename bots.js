/* Боты: иногда заходят в плейсы по одному, гуляют и играют как люди, потом сами уходят.
   Видны в онлайне и в списке игроков (шестерёнка). Не заходят толпой: не чаще одного за раз. */
const fs = require('fs'), path = require('path');
// та же карта, что у игроков: боты видят движущиеся преграды и обходят их
const Level = new Function(fs.readFileSync(path.join(__dirname, 'level.js'), 'utf8') + '\n;return Level;')();

module.exports = function startBots({ eventOn = () => false, players, newId, viewOf, broadcast, drop, cleanAvatar, shopItems }) {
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
    const items = [...Object.values(shopItems()), { kind: 'glasses' }, { kind: 'bear' }, ...(eventOn('bee') ? [{ kind: 'bee' }, { kind: 'bee' }] : [])];
    if (eventOn('santa') && chance(+(process.env.BOT_SANTA_CHANCE ?? 0.12))) { a.santa = true; a.hat = false; } // шапка Деда Мороза встречается заметно чаще других вещей
    else if (chance(+(process.env.BOT_ITEM_CHANCE ?? 0.1))) {
      const it = pick(items);
      if (it.kind === 'bee') { a.shirt = 'bee'; a.pants = 'bee'; } else if (it.kind === 'santa') { a.santa = true; a.hat = false; } else if (it.kind === 'glasses') a.glasses = true; else if (it.kind === 'bear') a.shirt = 'bear';
      else if (it.kind === 'shirt') a.shirt = it.id; else if (it.kind === 'pants') a.pants = it.id; else a.acc = it.id;
    }
    return a;
  }

  /* ---------- Столкновения: боты не проходят сквозь друг друга и сквозь игроков ---------- */
  const bots = new Set();
  const isMoving = (o) => o.phase === 'step' || o.phase === 'walk' || o.phase === 'fall';
  // стоит ли кто-то в точке (x,y,z): уступает дорогу тот, у кого id больше; стоящих и настоящих игроков обходят всегда
  function blockedAt(me, x, y, z) {
    for (const o of players.values()) {
      if (o === me || o.room !== me.room || !o.state) continue;
      const st = o.state;
      if (Math.abs(st.y - y) > 1.4 || Math.hypot(st.x - x, st.z - z) > 0.8) continue;
      if (!o.bot || !isMoving(o) || o.id < me.id) return true;
    }
    return false;
  }

  // место, куда бот собрался, уже занято или туда идёт бот с меньшим id — подождём в очереди
  function destBlocked(me, st) {
    for (const o of players.values()) {
      if (o === me || o.room !== me.room || !o.bot || !o.state) continue;
      if (Math.abs(o.state.y - st.y) < 1.4 && Math.hypot(o.state.x - st.x, o.state.z - st.z) < 0.85 && (!isMoving(o) || o.id < me.id)) return true;
      if (o.dest && o.id < me.id && Math.abs(o.dest[1] - st.y) < 1.4 && Math.hypot(o.dest[0] - st.x, o.dest[2] - st.z) < 0.85) return true;
    }
    return false;
  }

  /* ---------- Рыбалка ---------- */
  // места на пирсе: боты расходятся по всей длине, а не толпятся в одной точке
  function freeSpot(me) {
    const taken = [...players.values()].filter((o) => o !== me && o.room === 'fish' && o.bot).map((o) => [o.tx, o.tz]);
    const real = [...players.values()].filter((o) => !o.bot && o.room === 'fish' && o.state).map((o) => [o.state.x, o.state.z]);
    const slots = [];
    for (let z = 4; z <= 56; z += 2.3) for (const side of [-1, 1]) slots.push([side, side * 1.5, z + rnd(-0.3, 0.3)]);
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    return slots.find(([, x, z]) => taken.every(([tx, tz]) => !(Math.abs(tx - x) < 0.6 && Math.abs(tz - z) < 2.0)) && real.every(([rx, rz]) => !(Math.abs(rx - x) < 1.0 && Math.abs(rz - z) < 1.6))) || slots[0];
  }
  function freeStall(me) {
    for (const x of [-1.4, 0, 1.4].sort(() => Math.random() - 0.5)) {
      if ([...players.values()].every((o) => o === me || o.room !== 'fish' || !((o.state && Math.hypot(o.state.x - x, o.state.z - 1.4) < 1.0) || (o.bot && o.side === 0 && Math.hypot(o.tx - x, o.tz - 1.4) < 1.0)))) return x;
    }
    return null;
  }

  function fishBrain(b) {
    const s = b.state;
    b.t = 0; b.casts = 0; b.limit = Math.floor(rnd(2, 6)); { const sp = freeSpot(b); b.side = sp[0]; b.tx = sp[1]; b.tz = sp[2]; } b.phase = 'walk'; b.wait = 0;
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
        else if ((b.blk || 0) < 40 && blockedAt(b, s.x + dx / d * step, 0, s.z + dz / d * step)) { b.blk = (b.blk || 0) + 1; s.x += (s.x > 0.2 ? -1 : 1) * step * 0.9; s.moving = true; } // обходим стоящего рыбака, а не стоим в очереди
        else { b.blk = 0; s.x += dx / d * step; s.z += dz / d * step; s.moving = true; toward(b.tx, b.tz);
          if (s.ground && chance(dt * 0.25)) { s.vy = 7.5; s.ground = false; } }
      } else if (b.phase === 'shop' && b.wait <= 0) { // продал улов и прокачал удочку, если хватило ₽
        b.rub += b.bag; b.bag = 0;
        while (s.lv < 15 && b.rub >= rodPrice(s.lv)) { b.rub -= rodPrice(s.lv); s.lv++; }
        b.phase = 'idle'; b.casts = 0; b.limit = Math.floor(rnd(2, 6)); b.wait = 0.4; { const sp = freeSpot(b); b.side = sp[0]; b.tx = sp[1]; b.tz = sp[2]; } b.phase = 'walk';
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
          b.casts = 0; b.limit = Math.floor(rnd(2, 6)); b.phase = 'walk';
          const stall = (rich || b.bag > 0 && chance(0.35)) ? freeStall(b) : null; // у ларька место свободно — идём, иначе рыбачим дальше
          if (stall !== null) { b.tx = stall; b.tz = 1.4; b.side = 0; }
          else { const sp = freeSpot(b); b.side = sp[0]; b.tx = sp[1]; b.tz = sp[2]; }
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
  step('hop', 0, 3, 66.8); step('hop', 0, 3, 70.4);
  step('walk', 1.8, 3, 71.2); step('walk', 1.8, 3, 73.8); step('walk', -1.8, 3, 74.6); step('walk', -1.8, 3, 76.6);
  step('walk', 0, 3, 78.5, { cp: true });
  step('walk', 2.4, 3, 80.4); step('walk', 2.4, 3, 83.3, { wait: 0.3 }); step('walk', 2.4, 3, 86.7); step('walk', -2.4, 3, 86.7, { wait: 0.3 }); step('walk', -2.4, 3, 90.2);
  step('walk', 0, 3, 94, { cp: true });
  step('walk', 0, 3, 97); step('hop', 0, 2, 99.5, { nopause: true });   // 3 уровень: озеро
  step('swim', 0, 2, 120.5); step('hop', 0, 3, 123.6, { cp: true });
  step('walk', 0, 3, 127.3);                        // 4 уровень: горка
  step('slide', 0, -9, 157.7);
  step('walk', 0, -9, 160, { cp: true });          // 5 уровень: крутящаяся палка
  step('walk', 2.5, -9, 159.6); step('hop', 2.5, -9, 174.2); step('walk', 0, -9, 174.4, { cp: true });
  // 6 уровень: узкие дорожки, идут ровно по центру
  step('walk', 0, -9, 185); step('walk', 5, -9, 185); step('walk', 5, -9, 195); step('walk', -3, -9, 195); step('walk', -3, -9, 205); step('walk', 0, -9, 208.4, { cp: true });
  // 7 уровень: пять блоков над лавой
  step('walk', 1.2, -9, 210.6);
  [[1.2, 215.2], [-1.2, 219.8], [1.4, 224.4], [-1.0, 229], [1.0, 233.6]].forEach(([x, z]) => step('hop', x, -9, z, { lava: true, wait: 0.25 }));
  step('hop', 0, -9, 238.4); step('walk', 0, -9, 243, { cp: true });
  // 8 уровень: прыжок на зелёный блок, полёт между чёрными блоками, посадка и финиш
  step('walk', 0, -9, 247.5); step('hop', 0, -8, 250.5, { pad: true });
  step('fly', 0, -5, 254, { nopause: true }); step('fly', 2.3, -2, 258.5, { nopause: true }); step('fly', 2.3, -2, 266, { nopause: true });
  step('fly', -2.3, -2, 271, { nopause: true }); step('fly', -2.3, -2, 292, { nopause: true });
  step('fly', -1.6, -9, 297.5, { land: true });
  step('walk', 0, -9, 308); step('walk', 0, -9, 311.6);
  const CP0 = [0, 0, -1];

  // препятствия: красные блоки, рыбки, крутящаяся палка — боты их пережидают
  const HALF = 0.36, MARGIN = 0.3, MAXW = 0.9; // дольше 0.9 с бот не ждёт
  const hitBox = (x, y, z, bx) => Math.abs(x - bx.pos[0]) < HALF + (tight ? 0.02 : MARGIN) + bx.size[0] / 2 && Math.abs(z - bx.pos[2]) < HALF + (tight ? 0.02 : MARGIN) + bx.size[2] / 2
    && y < bx.pos[1] + bx.size[1] / 2 + 0.2 && y + 1.8 > bx.pos[1] - bx.size[1] / 2;
  let tight = false;
  function hazard(x, y, z, t, hit) {
    tight = !!hit;
    if (Level.still.some((bx) => hitBox(x, y, z, bx)) || Level.air.some((bx) => hitBox(x, y, z, bx))) return true;
    for (const dt of hit ? [0] : [-0.25, 0, 0.25]) { // у игроков картинка чуть запаздывает, берём запас по времени
      const tt = t + dt;
      if (Level.moverBoxes(tt).some((bx) => hitBox(x, y, z, bx)) || Level.fishBoxes(tt).some((bx) => hitBox(x, y, z, bx))) return true;
      const sp = Level.spinner, a = Level.spinnerAngle(tt), dx = x - sp.x, dz = z - sp.z;
      const along = dx * Math.cos(a) - dz * Math.sin(a), side = dx * Math.sin(a) + dz * Math.cos(a);
      if (Math.abs(along) < sp.length / 2 + 0.3 && Math.abs(side) < 0.25 + HALF * 0.8 + 0.3 && y < sp.y + 0.95 && y + 1.8 > sp.y + 0.25) return true;
    }
    return false;
  }
  const place = (st, from, u) => [from[0] + (st.x - from[0]) * u, st.m === 'hop' && !st.pad ? from[1] + (st.y - from[1]) * u + 1.6 * 4 * u * (1 - u) : from[1] + (st.y - from[1]) * u, from[2] + (st.z - from[2]) * u];

  // ищем момент, когда весь шаг пройдёт без столкновений (стены, рыбки, палка)
  function plan(st, from, dur) {
    const t0 = Date.now() / 1000;
    for (let delay = 0; delay <= MAXW; delay += 0.1) {
      if (delay > 0 && hazard(from[0], from[1], from[2], t0 + delay - 0.1)) return 0; // стоять нельзя — идём сразу
      let ok = true;
      for (let u = 0; u <= 1.001; u += 0.06 / dur) {
        const p = place(st, from, Math.min(1, u));
        if (hazard(p[0], p[1], p[2], t0 + delay + u * dur)) { ok = false; break; }
      }
      if (ok) return delay;
    }
    return 0; // окна нет — не думаем, идём сразу (если заденет, респаун)
  }

  const leg = (st, from, dur, t0) => {
    for (let u = 0; u <= 1.001; u += 0.06 / dur) { const p = place(st, from, Math.min(1, u)); if (hazard(p[0], p[1], p[2], t0 + u * dur)) return false; }
    return true;
  };
  // прыжок в озеро и заплыв между рыбками планируем вместе: ждём на берегу, пока найдётся дорожка
  function planChain(st1, st2, from, dur1) {
    const t0 = Date.now() / 1000, mid = [st1.x, st1.y, st1.z];
    for (let delay = 0; delay <= MAXW; delay += 0.1) {
      if (delay > 0 && hazard(from[0], from[1], from[2], t0 + delay - 0.1)) return null;
      if (!leg(st1, from, dur1, t0 + delay)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const alt = { ...st2, x: st2.x + dx }, dd = Math.hypot(alt.x - mid[0], alt.z - mid[2]) / 3.8;
        if (leg(alt, mid, dd, t0 + delay + dur1)) return { h: delay, dx };
      }
    }
    return null;
  }

  // у каждого бота своя «дорожка»: на широких площадках они встают в разные места, а не в одну кучу
  function laneAt(b, st) {
    if (['fly', 'swim', 'slide'].includes(st.m) || st.pad || st.lava) return st;
    if (!(st.cp || st.z < 58 || st.z >= 296)) return st;
    const fl = Level.solids.find((bx) => Math.abs(bx.pos[1] + bx.size[1] / 2 - st.y) < 0.2 && Math.abs(st.x - bx.pos[0]) <= bx.size[0] / 2 && Math.abs(st.z - bx.pos[2]) <= bx.size[2] / 2);
    if (!fl) return st;
    const hw = fl.size[0] / 2 - 0.7;
    if (hw < 0.8) return st;
    return { ...st, x: Math.max(fl.pos[0] - hw, Math.min(fl.pos[0] + hw, st.x + (b.lane || 0))) };
  }

  function obbyBrain(b) {
    const s = b.state;
    s.x = rnd(-1.5, 1.5); s.y = 0; s.z = rnd(-2, 2);
    b.phase = 'warm'; b.wait = rnd(1, 5); b.idx = 0; b.cp = CP0; b.cpIdx = 0;
    const look = () => { s.yaw = rnd(-3, 3); };
    b.lane = rnd(-1.7, 1.7);
    const begin = () => {
      let st = laneAt(b, ROUTE[b.idx]);
      b.from = [s.x, s.y, s.z]; b.u = 0;
      b.ox = 0; b.oz = 0;
      b.dq = 0; b.dest = [st.x, st.y, st.z];
      const d = Math.hypot(st.x - s.x, st.z - s.z) || 0.1;
      const sp = st.m === 'fly' ? 10 : st.m === 'swim' ? 3.8 : st.m === 'slide' ? 10 : st.m === 'hop' ? 5.5 : 5.4;
      b.dur = Math.max(0.35, st.m === 'slide' ? Math.abs(st.z - s.z) / sp : d / sp);
      s.yaw = Math.atan2(st.x - s.x, st.z - s.z);
      // на 2+ уровнях иногда зевают и падают/разбиваются, тогда назад на чекпоинт
      b.hold = 0; b.fall = false;
      if (b.idx > 12 && st.m !== 'slide' && st.m !== 'fly' && !st.pad) { // с 2 уровня могут ошибиться: люди же не идеальны
        b.fall = chance(st.lava ? 0.12 : st.z > 176 && st.z < 209 ? 0.1 : st.m === 'hop' ? 0.07 : 0.05);
        {
          let h;
          const nxt = ROUTE[b.idx + 1];
          if (st.m === 'hop' && nxt?.m === 'swim') {
            const r = planChain(st, nxt, b.from, b.dur);
            if (r) { h = r.h; b.chainDx = r.dx; } else h = 0;
          } else if (st.m === 'swim' && b.chainDx !== undefined) { // дорожку уже выбрали вместе с прыжком
            const alt = { ...st, x: st.x + b.chainDx }; b.dur = Math.hypot(alt.x - b.from[0], alt.z - b.from[2]) / 3.8; st = alt; b.chainDx = undefined; h = 0;
            s.yaw = Math.atan2(st.x - s.x, st.z - s.z);
          } else h = plan(st, b.from, b.dur);
          b.hold = Math.max(0, h);
        }
      } else if (b.idx <= 12 && st.m === 'hop') b.fall = chance(0.03);
      if (st.m === 'swim') b.chainDx = undefined;
      b.st = st; b.phase = 'step';
    };
    // ошибка: бот соскальзывает в сторону; выбираем сторону, где по пути нет красного
    const trySlip = () => {
      const first = chance(0.5) ? 1 : -1, t = Date.now() / 1000;
      for (const dir of [first, -first]) {
        let ok = true;
        for (let d = 0.4; d <= 4.5; d += 0.4) if (hazard(s.x + dir * d, Math.min(b.st.y, b.from[1]), s.z, t + d / 3.8)) { ok = false; break; }
        if (ok) { b.dx = dir * 3.8; return true; }
      }
      return false;
    };
    const respawn = (to) => { s.x = to[0] + (b.lane || 0) * 0.8 + rnd(-0.4, 0.4); s.y = to[1]; s.z = to[2]; s.vy = 0; s.ground = true; s.moving = false; };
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
        const st = b.st;
        if (b.hold > 0) { b.hold -= dt; s.moving = false; return; }
        b.u += dt / b.dur;
        const u = Math.min(1, b.u);
        s.x = b.from[0] + (st.x - b.from[0]) * u + (b.ox || 0); s.z = b.from[2] + (st.z - b.from[2]) * u + (b.oz || 0);
        const baseY = b.from[1] + (st.y - b.from[1]) * u;
        if (st.m === 'hop') { s.y = baseY + 1.6 * 4 * u * (1 - u); s.vy = 12.8 * (1 - 2 * u); s.ground = false; }
        else if (st.m === 'fly') { s.y = baseY; s.vy = 0; s.ground = false; }
        else if (st.m === 'swim') { s.y = st.y + Math.sin(b.u * 9) * 0.05; s.vy = 0; s.ground = false; }
        else { s.y = baseY; s.vy = 0; s.ground = true; }
        s.moving = true;
        // задел красное или рыбку — как у игрока: назад на чекпоинт
        if (b.idx > 12 && st.m !== 'fly' && !st.pad && hazard(s.x, s.y, s.z, Date.now() / 1000, true)) {
          respawn(b.cp); b.phase = 'pause'; b.wait = rnd(0.3, 0.8); s.moving = false;
          while (b.idx > 0 && !(ROUTE[b.idx - 1].cp)) b.idx--;
          if (b.cp === CP0) b.idx = 0;
          return;
        }
        if (b.fall && u > 0.5 && trySlip()) { b.phase = 'fall'; b.fv = 0; b.fallT = 0; }
        else if (b.fall && u > 0.5) b.fall = false; // сорваться негде (рядом красное) — ошибки не будет
        else if (u >= 1) {
          s.y = st.y; s.ground = st.m !== 'swim' && (st.m !== 'fly' || !!st.land); s.vy = 0; s.moving = false;
          if (st.cp) { b.cp = [st.x, st.y, st.z - 0.5]; }
          b.idx++; b.blkN = 0; b.noBlock = false;
          if (b.idx >= ROUTE.length) { b.phase = 'win'; b.wait = rnd(3, 6); s.moving = false; }
          else { b.phase = 'pause'; b.wait = st.nopause ? 0 : (st.wait ?? 0) + rnd(0.0, ROUTE[b.idx].m === 'hop' ? 0.3 : 0.1); if (chance(0.06)) look(); }
        }
      } else if (b.phase === 'fall') {
        s.x += (b.dx || 0) * dt; s.ground = false; s.moving = true; b.fallT = (b.fallT || 0) + dt;
        b.fv += 25 * dt;
        let ny = s.y - b.fv * dt;
        if (b.fallT < 4) { // не проваливаемся сквозь блок: соскальзываем с края
          let floor = -Infinity;
          for (const bx of Level.solids) {
            const top = bx.pos[1] + bx.size[1] / 2;
            if (top <= s.y + 0.05 && top > floor && Math.abs(s.x - bx.pos[0]) < bx.size[0] / 2 + 0.3 && Math.abs(s.z - bx.pos[2]) < bx.size[2] / 2 + 0.3) floor = top;
          }
          if (ny < floor) { ny = floor; b.fv = 0; }
        }
        s.y = ny; s.vy = -b.fv;
        if (s.y < b.cp[1] - 9) { // вернулся на последний чекпоинт
          respawn(b.cp); b.fallT = 0; b.phase = 'pause'; b.wait = rnd(0.2, 0.9);
          // шаг, с которого продолжить: ближайший после чекпоинта
          while (b.idx > 0 && !(ROUTE[b.idx - 1].cp)) b.idx--;
          if (b.cp === CP0) b.idx = 0;
        }
      } else if (b.phase === 'win') { // прошёл всё: радуется
        if (s.ground && chance(dt * 1.2)) { s.vy = 8; s.ground = false; }
        if (!s.ground) { s.vy -= 24 * dt; s.y += s.vy * dt; if (s.y <= -9) { s.y = -9; s.vy = 0; s.ground = true; } }
        if (b.wait <= 0) { if (chance(0.5)) b.leaveSoon = true; else { respawn(CP0); b.cp = CP0; b.idx = 0; b.phase = 'warm'; b.wait = rnd(1, 4); } }
      }
    };
  }

  /* ---------- Рыбалка: рыбки продаются, удочка прокачивается ---------- */
  const rodPrice = (lv) => 50 * 2 ** (lv - 1);
  function rollCatch(lv) {
    const t = Math.min(1, (lv - 1) / 9), u = Math.max(0, (lv - 10) / 5);
    const junk = lv <= 10 ? 55 - 35 * t : 20 - 12 * u, com = lv <= 10 ? 30 + 20 * t : 50 - 28 * u, r = Math.random() * 100;
    if (r < junk) return chance(0.22) ? 3 : 0; // ботинок и ручка — 0, пакет — 3 (реже)
    if (r < junk + com) { const q = Math.random(); return q < 0.5 ? 25 : q < 0.82 ? 60 : 120; }
    return chance(0.35) ? 300 : 230;
  }

  /* ---------- Вход и выход ---------- */
  const countIn = (room) => [...players.values()].filter((p) => p.room === room).length;
  function join(room) {
    const socket = { fake: true, destroyed: false, writableLength: 0, write() {}, end() { this.destroyed = true; }, destroy() { this.destroyed = true; } };
    const avatar = cleanAvatar(makeAvatar(), [...Object.keys(shopItems()), 'glasses', 'bear', ...(eventOn('bee') ? ['bee'] : []), ...(eventOn('santa') ? ['santa'] : [])]);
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

  // сколько ботов хотим в комнате сейчас: от 0 (редко) до 56
  const want = process.env.BOT_TEST ? { obby: 6, fish: 6 } : { obby: Math.floor(rnd(4, 18)), fish: Math.floor(rnd(4, 18)) };
  setInterval(() => {
    for (const r of ROOMS) want[r] = chance(0.05) ? 0 : Math.max(1, Math.min(56, want[r] + pick([-4, -2, -1, 0, 1, 2, 3, 5, 6])));
  }, 90_000).unref();

  const refillUntil = { obby: 0, fish: 0 };
  const nextJoin = { obby: Date.now() + rnd(2, 20) * 1000, fish: Date.now() + rnd(8, 40) * 1000 };
  setInterval(() => {
    const now = Date.now();
    for (const b of [...bots]) {
      if (!players.has(b.socket)) { bots.delete(b); usedNames.delete(b.nick); continue; } // выкинули (сброс сервера)
      if (b.leaveSoon || now > b.leaveAt || (b.avatar.shirt === 'bee' && !eventOn('bee')) || (b.avatar.santa && !eventOn('santa'))) leave(b); // распродажа кончилась — вещь у ботов пропадает
    }
    for (const r of ROOMS) {
      const mine = [...bots].filter((b) => b.room === r).length;
      if (now < sleepUntil[r] || now < nextJoin[r]) continue;
      if (mine < want[r] && countIn(r) < 52) join(r);
      nextJoin[r] = now + (now < refillUntil[r] ? rnd(1.2, 4) * 1000 : rnd(6, 40) * 1000 / (process.env.BOT_TEST ? 20 : 1)); // после сброса сервера боты быстро заходят заново; // заходят по одному, не толпой
    }
  }, 1000).unref();

  // стоящие на старте боты мягко расходятся, чтобы не стоять друг в друге
  // мягкая физика: боты не накладываются друг на друга и на игроков, при этом не ждут и не стоят в очереди
  const onFloor = (x, y, z) => Level.solids.some((bx) => Math.abs(bx.pos[1] + bx.size[1] / 2 - y) < 0.35 && Math.abs(x - bx.pos[0]) <= bx.size[0] / 2 - 0.15 && Math.abs(z - bx.pos[2]) <= bx.size[2] / 2 - 0.15);
  function separate(list, humans) {
    const D = 0.8;
    for (let i = 0; i < list.length; i++) {
      const A = list[i], a = A.state;
      if (!a.ground || A.phase === 'fall') continue;
      const push = (c, w) => {
        if (Math.abs(a.y - c.y) > 1.4) return;
        let dx = a.x - c.x, dz = a.z - c.z, d = Math.hypot(dx, dz);
        if (d >= D) return;
        if (d < 0.01) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz) || 1; }
        const m = (D - d) * w, nx = a.x + dx / d * m, nz = a.z + dz / d * m;
        if (!onFloor(nx, a.y, nz) || Math.hypot((A.ox || 0) + nx - a.x, (A.oz || 0) + nz - a.z) > 0.9) return;
        A.ox = (A.ox || 0) + nx - a.x; A.oz = (A.oz || 0) + nz - a.z; a.x = nx; a.z = nz;
      };
      for (let j = 0; j < list.length; j++) if (j !== i) push(list[j].state, 0.5);
      for (const h of humans) push(h, 1);
    }
  }
  let last = Date.now();
  setInterval(() => {
    const now = Date.now(), dt = Math.min(0.2, (now - last) / 1000); last = now;
    for (const b of bots) { if (players.has(b.socket)) { b.tick(dt); b.dirty = true; } }
    separate([...bots].filter((o) => o.room === 'obby'), [...players.values()].filter((p) => !p.bot && p.room === 'obby' && p.state).map((p) => p.state));
  }, 66).unref();

  return { makeAvatar, makeName, freeName: (n) => usedNames.delete(n), cooldown(room, ms) { for (const r of room ? [room] : ROOMS) { sleepUntil[r] = Date.now() + ms; refillUntil[r] = Date.now() + ms + 120_000; want[r] = Math.max(want[r], Math.floor(rnd(6, 16))); } } };
};
