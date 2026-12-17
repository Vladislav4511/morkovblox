/* Боты: иногда заходят в плейсы по одному, гуляют и играют как люди, потом сами уходят.
   Видны в онлайне и в списке игроков (шестерёнка). Не заходят толпой: не чаще одного за раз. */
module.exports = function startBots({ players, newId, viewOf, broadcast, drop, cleanAvatar, shopItems }) {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const chance = (p) => Math.random() < p;
  const ROOMS = ['obby', 'fish'];
  const sleepUntil = { obby: 0, fish: 0 };

  const FIRST = ['Кот', 'Лиса', 'Макс', 'Дима', 'Соня', 'Ника', 'Артём', 'Тигр', 'Зайка', 'Рыбак', 'Ёж', 'Саша', 'Влад', 'Лёва', 'Ксюша', 'Пиксель', 'Блок', 'Крош', 'Пират', 'Миша', 'Настя', 'Гоша', 'Рома', 'Алиса', 'Ваня', 'Кирилл', 'Лео', 'Тима', 'Даня', 'Яна', 'Fox', 'Nik', 'Max', 'Bobik', 'Alex', 'Cool', 'Mr'];
  const TAIL = ['', '', '', '_pro', '2012', '_x', '07', '123', '_1', '2011', '_play', '99', 'YT', '_gg', '2010', '777'];
  const usedNames = new Set();
  const makeName = () => {
    for (let i = 0; i < 30; i++) {
      const n = (pick(FIRST) + pick(TAIL)).slice(0, 16);
      if (n.length >= 3 && !usedNames.has(n)) { usedNames.add(n); return n; }
    }
    return 'Игрок' + Math.floor(rnd(100, 9999));
  };
  const SKIN = ['#f2b880', '#e0a77a', '#c98f62', '#f5cfa0', '#8d5a3b', '#f7d6b8'];
  const TOP = ['#8e6cc9', '#2f6fb0', '#e8505b', '#2fa36b', '#f4781f', '#4a4a55', '#f2c01e', '#d9549f'];
  const LEG = ['#5b6475', '#3b4f7a', '#2b2b33', '#6b4f36'];
  function makeAvatar() {
    const skin = pick(SKIN);
    const a = {
      skin: { head: skin, torso: pick(TOP), arms: skin, legs: pick(LEG) },
      shirt: pick([null, null, 'carrot', 'stripes', 'bear']), pants: pick([null, 'jeans', 'shorts']),
      hat: chance(0.12), glasses: chance(0.1)
    };
    // иногда боты носят настоящие вещи из магазина
    const items = Object.values(shopItems());
    if (items.length && chance(0.35)) {
      const it = pick(items);
      if (it.kind === 'shirt') a.shirt = it.id; else if (it.kind === 'pants') a.pants = it.id; else a.acc = it.id;
    }
    return a;
  }

  /* ---------- Рыбалка ---------- */
  function fishBrain(b) {
    const s = b.state;
    b.t = 0; b.casts = 0; b.limit = Math.floor(rnd(2, 6)); b.side = chance(0.5) ? 1 : -1; b.tx = b.side * 1.5; b.tz = rnd(4, 30); b.phase = 'walk'; b.wait = 0;
    s.x = rnd(-1, 1); s.z = 6; s.lv = Math.floor(rnd(1, 9)); s.rod = chance(0.1) ? 0 : 1;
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
      } else if (b.phase === 'shop' && b.wait <= 0) { b.phase = 'idle'; b.casts = 99; b.wait = 0.2;
      } else if (b.phase === 'face' && b.wait <= 0) {
        if (s.rod === 0) s.rod = 1;
        s.rod = 2; s.bite = false; s.cx = s.x + Math.sin(s.yaw) * rnd(3, 5); s.cz = s.z + Math.cos(s.yaw) * rnd(3, 5) ;
        b.phase = 'wait'; b.wait = rnd(3, 9); b.casts++;
      } else if (b.phase === 'wait' && b.wait <= 0) {
        if (chance(0.15)) { s.rod = 1; b.phase = 'idle'; b.wait = rnd(1, 3); } // рыба не клюнула, смотал
        else { s.bite = true; b.phase = 'bite'; b.wait = rnd(0.5, 1.4); }
      } else if (b.phase === 'bite' && b.wait <= 0) {
        s.bite = false; s.rod = 1; b.phase = 'idle'; b.wait = rnd(1.5, 4);
      } else if (b.phase === 'idle' && b.wait <= 0) {
        if (b.casts >= b.limit) {
          b.casts = 0; b.limit = Math.floor(rnd(2, 6)); b.phase = 'walk'; b.side = chance(0.5) ? 1 : -1;
          if (chance(0.25)) { b.tx = rnd(-0.8, 0.8); b.tz = 1.4; b.side = 0; } // к рыбаку в ларёк
          else { b.tx = b.side * 1.5; b.tz = rnd(3, 55); }
        } else { b.phase = 'face'; b.wait = rnd(0.3, 1); s.yaw = b.side * Math.PI / 2 + rnd(-0.4, 0.4); }
      }
    };
  }

  /* ---------- Обби ---------- */
  // те же блоки, что в level.js (x, высота верха, z)
  const HOPS = [[0, 0, 8], [1.4, .3, 12], [0, .6, 16.2], [-1.6, .6, 20.4], [-1.6, 1.2, 24.4], [0, 1.5, 28.4], [1.8, 1.5, 32.6], [1.8, 2.1, 36.6], [.4, 2.4, 40.6], [-1.4, 2.1, 44.8], [-1.4, 2.7, 48.8], [0, 3, 52.8], [0, 3, 58.7]];
  function obbyBrain(b) {
    const s = b.state;
    s.x = rnd(-1.5, 1.5); s.y = 0; s.z = rnd(-2, 2);
    b.phase = 'warm'; b.wait = rnd(3, 14); b.idx = -1; b.from = [s.x, 0, s.z]; b.timeGoal = 0;
    const look = () => { s.yaw = rnd(-3, 3); };
    return (dt) => {
      b.wait -= dt;
      if (b.phase === 'warm') { // гуляет по стартовой площадке и прыгает
        if (!s.ground) { s.vy -= 22 * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; s.ground = true; } }
        if (b.wander) {
          const dx = b.wander[0] - s.x, dz = b.wander[1] - s.z, d = Math.hypot(dx, dz), st = 5 * dt;
          if (d <= st) { b.wander = null; s.moving = false; } else { s.x += dx / d * st; s.z += dz / d * st; s.moving = true; s.yaw = Math.atan2(dx, dz); }
        }
        if (b.wait <= 0) {
          if (chance(0.55)) { b.phase = 'hop'; b.idx = 0; startHop(); }
          else { b.wander = [rnd(-3.5, 3.5), rnd(-3.5, 3.5)]; b.wait = rnd(1.5, 5); if (chance(0.5) && s.ground) { s.vy = 7.5; s.ground = false; } if (chance(.3)) look(); }
        }
      } else if (b.phase === 'pause') {
        s.moving = false;
        if (b.wait <= 0) { b.phase = 'hop'; startHop(); }
      } else if (b.phase === 'hop') {
        b.u += dt / b.dur;
        const u = Math.min(1, b.u);
        s.x = b.from[0] + (b.to[0] - b.from[0]) * u; s.z = b.from[2] + (b.to[2] - b.from[2]) * u;
        s.y = b.from[1] + (b.to[1] - b.from[1]) * u + 1.3 * 4 * u * (1 - u);
        s.vy = 4 * 1.3 * (1 - 2 * u) * 2; s.moving = true; s.ground = false;
        if (b.fall && u > 0.55) { b.phase = 'fall'; b.fv = 0; }
        else if (u >= 1) {
          s.y = b.to[1]; s.vy = 0; s.ground = true; s.moving = false; b.from = b.to;
          if (b.idx >= HOPS.length - 1) { b.phase = 'top'; b.wait = rnd(4, 12); }
          else { b.idx++; b.phase = 'pause'; b.wait = rnd(0.2, 1.4); if (chance(0.15)) look(); }
        }
      } else if (b.phase === 'fall') {
        b.fv += 25 * dt; s.y -= b.fv * dt; s.vy = -b.fv; s.ground = false;
        if (s.y < -9) { // упал: снова на старт
          s.x = rnd(-1, 1); s.z = -1; s.y = 0; s.vy = 0; s.ground = true; s.moving = false;
          b.phase = 'warm'; b.wait = rnd(2, 6); b.idx = -1; b.from = [s.x, 0, s.z]; b.wander = null;
        }
      } else if (b.phase === 'top') { // добрался до жёлтой площадки
        s.moving = false; if (chance(dt * 0.4)) look();
        if (b.wait <= 0) b.leaveSoon = true;
      }
    };
    function startHop() {
      b.to = HOPS[b.idx]; b.u = 0;
      const d = Math.hypot(b.to[0] - s.x, b.to[2] - s.z);
      b.dur = Math.max(0.5, d / 5.5); b.from = [s.x, s.y, s.z];
      s.yaw = Math.atan2(b.to[0] - s.x, b.to[2] - s.z);
      b.fall = chance(0.07); // иногда промахивается и падает
    }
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
      leaveAt: Date.now() + rnd(2, 11) * 60_000 };
    b.tick = room === 'fish' ? fishBrain(b) : obbyBrain(b);
    players.set(socket, b); bots.add(b);
    broadcast({ type: 'join', player: viewOf(b) }, socket, room);
  }
  function leave(b) {
    bots.delete(b); usedNames.delete(b.nick);
    if (players.get(b.socket) === b) drop(b.socket);
  }

  // сколько ботов хотим в комнате сейчас: от 1 до 15, медленно меняется
  const want = { obby: 1 + Math.floor(rnd(0, 5)), fish: 1 + Math.floor(rnd(0, 5)) };
  setInterval(() => {
    for (const r of ROOMS) want[r] = Math.max(1, Math.min(15, want[r] + pick([-2, -1, -1, 0, 1, 1, 2, 3])));
  }, 4 * 60_000).unref();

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
      if (mine < want[r] && countIn(r) < 36) join(r);
      nextJoin[r] = now + rnd(12, 70) * 1000; // заходят по одному, не толпой
    }
  }, 1000).unref();

  let last = Date.now();
  setInterval(() => {
    const now = Date.now(), dt = Math.min(0.2, (now - last) / 1000); last = now;
    for (const b of bots) { if (players.has(b.socket)) { b.tick(dt); b.dirty = true; } }
  }, 66).unref();

  return { cooldown(room, ms) { for (const r of room ? [room] : ROOMS) sleepUntil[r] = Date.now() + ms; } };
};
