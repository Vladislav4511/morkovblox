/* «Тюряга и Бандиты»: сервера с кодами, раунды, полицейский и боты.
   Все, кто в одном сервере, лежат в players с room = 'jail:КОД'. */
const fs = require('fs'), path = require('path');
const Map_ = new Function(fs.readFileSync(path.join(__dirname, 'jailmap.js'), 'utf8') + '\n;return JailMap;')();

module.exports = function createJail({ players, newId, sendWs, broadcast, drop, cleanAvatar, makeBotAvatar, makeBotName, freeBotName }) {
  const FAST = !!process.env.JAIL_FAST;
  const T = FAST ? { count: 3000, roulette: 3500, mapsel: 2500, round: 50_000, tense: 20_000, end: 3500, botJoin: 1200 }
    : { count: 30_000, roulette: 6000, mapsel: 4000, round: 240_000, tense: 80_000, end: 6000, botJoin: 9000 };
  const NEED = 3, MAXP = 7;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const chance = (p) => Math.random() < p;
  const servers = new Map();

  /* ---------- коды серверов вроде f55%4 или ccx11 ---------- */
  function newCode() {
    const L = 'abcdefghkmnpqrstuvwxyz', Dg = '23456789', Sy = '%#@&$!';
    for (;;) {
      const c = chance(0.5) ? pick([...L]) + pick([...Dg]) + pick([...Dg]) + pick([...Sy]) + pick([...Dg])
        : pick([...L]) + pick([...L]) + pick([...L]) + pick([...Dg]) + pick([...Dg]);
      if (![...servers.keys()].includes(c)) return c;
    }
  }
  const membersOf = (S) => [...players.values()].filter((p) => p.room === S.room);
  const humansOf = (S) => membersOf(S).filter((p) => !p.bot);
  const inRound = (S, p) => S.phase === 'round' && (p.jrole === 'cop' || p.jrole === 'bandit');

  function create() {
    const S = { code: newCode(), phase: 'lobby', until: 0, doors: Map_.doors.map(() => false), tense: false, result: null, cop: null, map: 'prison', spawns: {}, want: Math.floor(rnd(3, 7)), nextBot: Date.now() + 2000, emptySince: 0, names: [], pick: null };
    S.room = 'jail:' + S.code;
    servers.set(S.code, S);
    return S;
  }
  // куда посадить нового игрока: сервер, где ещё есть место (до 7 живых игроков)
  function assign() {
    const open = [...servers.values()].filter((S) => humansOf(S).length < MAXP);
    open.sort((a, b) => (b.phase !== 'round') - (a.phase !== 'round') || humansOf(b).length - humansOf(a).length);
    const S = open[0] || create();
    return S;
  }

  function snapshot(S) {
    const roles = {};
    for (const p of membersOf(S)) roles[p.id] = p.jrole || 'wait';
    return { type: 'jail', code: S.code, phase: S.phase, until: S.until, now: Date.now(), cop: S.cop, map: S.map, tense: S.tense, doors: S.doors, need: NEED, roles,
      spawns: S.phase === 'round' ? S.spawns : {}, names: S.names, pick: S.pick, result: S.result, total: membersOf(S).length };
  }
  const push = (S) => broadcast(snapshot(S), null, S.room);

  /* ---------- раунд ---------- */
  function menuPos() { const m = Map_.MENU; return [rnd(m.x0, m.x1), 0, rnd(m.z0, m.z1)]; }
  function setPos(p, pos, yaw = 0) {
    Object.assign(p.state, { x: pos[0], y: pos[1], z: pos[2], yaw, vy: 0, ground: true, moving: false }); p.dirty = true;
    if (p.body) Object.assign(p.body, { x: pos[0], y: pos[1], z: pos[2], vy: 0, ground: true });
  }
  function toMenu(p) { setPos(p, menuPos(), rnd(-3, 3)); if (p.brain) p.brain.reset?.(); }

  function startRoulette(S) {
    const list = membersOf(S);
    S.cop = pick(list).id; S.pick = S.cop;
    S.names = list.map((p) => ({ id: p.id, nick: p.nick }));
    S.phase = 'roulette'; S.until = Date.now() + T.roulette; S.result = null; S.tense = false;
    push(S);
  }
  function startMapSel(S) {
    S.map = process.env.JAIL_MAP || (chance(0.5) ? 'street' : 'prison');
    S.phase = 'mapsel'; S.until = Date.now() + T.mapsel;
    push(S);
  }
  function startRound(S) {
    const list = membersOf(S);
    if (list.length < 2 || !list.some((p) => p.id === S.cop)) { S.phase = 'lobby'; S.until = 0; return push(S); }
    S.doors = Map_.doors.map(() => false);
    S.spawns = {};
    const cells = [...Map_.CELL_SPAWN].sort(() => Math.random() - 0.5), sol = Map_.allSolids(null, 's');
    const streetSpot = () => {
      const B = Map_.STREET.bandits;
      for (let k = 0; k < 40; k++) { const x = rnd(B.x0, B.x1), z = rnd(B.z0, B.z1); if (!sol.some((b) => Map_.hit({ x, y: 0, z }, b))) return [x, 0, z]; }
      return [B.x0, 0, B.z0];
    };
    let i = 0;
    for (const p of list) {
      if (p.id === S.cop) { p.jrole = 'cop'; const c = S.map === 'street' ? Map_.STREET.cop : Map_.COP_SPAWN; S.spawns[p.id] = [c[0] + rnd(-1.5, 1.5), 0, c[2] + rnd(-1, 1)]; }
      else { p.jrole = 'bandit'; S.spawns[p.id] = S.map === 'street' ? streetSpot() : cells[i++ % cells.length]; }
      if (p.bot) { setPos(p, S.spawns[p.id], p.jrole === 'cop' ? Math.PI / 2 : Math.PI); p.brain.start(p.jrole); }
    }
    S.phase = 'round'; S.until = Date.now() + T.round; S.tense = false;
    push(S);
  }
  function endRound(S, result) {
    if (S.phase !== 'round') return;
    S.phase = 'end'; S.result = result; S.until = Date.now() + T.end;
    for (const p of membersOf(S)) if (p.bot) toMenu(p);
    push(S);
  }
  function checkEnd(S) {
    if (S.phase !== 'round') return;
    const list = membersOf(S);
    const cop = list.find((p) => p.jrole === 'cop'), alive = list.filter((p) => p.jrole === 'bandit');
    if (!cop) return endRound(S, 'bandits');
    if (!alive.length) return endRound(S, 'police');
    if (alive.length === 1 && !S.tense) { S.tense = true; S.until = Math.min(S.until, Date.now() + T.tense); push(S); }
  }
  function caught(S, victim, cop) {
    if (S.phase !== 'round' || victim.jrole !== 'bandit' || cop.jrole !== 'cop') return;
    victim.jrole = 'out';
    if (victim.bot) toMenu(victim); else sendWs(victim.socket, { type: 'caught', by: cop.nick });
    push(S); checkEnd(S);
  }

  /* ---------- сообщения от игроков ---------- */
  function onMessage(socket, p, m) {
    const S = servers.get(p.room.slice(5));
    if (!S) return;
    if (m.type === 'catch' && S.phase === 'round' && p.jrole === 'cop') {
      const near = (q) => Math.hypot(q.state.x - p.state.x, q.state.z - p.state.z) <= 4 && Math.abs(q.state.y - p.state.y) <= 2;
      let v = [...players.values()].find((q) => q.id === m.id);
      if (!v || v.room !== S.room || v.jrole !== 'bandit' || !near(v)) {
        // запас на задержку сети: берём ближайшего бандита рядом
        v = membersOf(S).filter((q) => q.jrole === 'bandit' && near(q))
          .sort((x, y) => Math.hypot(x.state.x - p.state.x, x.state.z - p.state.z) - Math.hypot(y.state.x - p.state.x, y.state.z - p.state.z))[0];
        if (!v) return;
      }
      caught(S, v, p);
    } else if (m.type === 'door' && inRound(S, p)) {
      const i = m.i | 0, d = Map_.doors[i];
      if (!d || Math.hypot(d.x - p.state.x, d.z - p.state.z) > 3.5) return;
      setDoor(S, i, !S.doors[i]);
    }
  }
  function setDoor(S, i, open) {
    if (S.doors[i] === open) return;
    S.doors[i] = open;
    broadcast({ type: 'door', i, open }, null, S.room);
  }
  function onLeave(p) {
    const S = servers.get(String(p.room).slice(5));
    if (!S) return;
    if (S.phase === 'round' && (p.jrole === 'cop' || p.jrole === 'bandit')) setTimeout(() => checkEnd(S), 0);
    if ((S.phase === 'roulette' || S.phase === 'mapsel') && p.id === S.cop) { S.phase = 'lobby'; S.until = 0; setTimeout(() => push(S), 0); }
    if (S.phase !== 'round') setTimeout(() => push(S), 0);
  }

  /* ---------- боты ---------- */
  function addBot(S) {
    const socket = { fake: true, destroyed: false, writableLength: 0, write() {}, end() { this.destroyed = true; }, destroy() { this.destroyed = true; } };
    const avatar = cleanAvatar(makeBotAvatar(), []);
    const nick = makeBotName();
    const p = { id: newId(), joined: Date.now(), key: 'bot:' + nick, room: S.room, nick, avatar, bot: true, dirty: true, socket, jrole: 'wait',
      state: { x: 0, y: 0, z: 0, yaw: 0, vy: 0, moving: false, ground: true, lv: 1, rod: 0, bite: false, cx: 0, cz: 0 } };
    p.body = { x: 0, y: 0, z: 0, vy: 0, ground: true };
    p.brain = makeBrain(S, p);
    players.set(socket, p);
    toMenu(p);
    broadcast({ type: 'join', player: { id: p.id, nick: p.nick, avatar: p.avatar, state: p.state, ago: 0 } }, socket, S.room);
    push(S);
    return p;
  }
  function removeBot(p) { freeBotName?.(p.nick); drop(p.socket); }

  function makeBrain(S, p) {
    const b = p.body, st = p.state;
    let mode = 'menu', path = [], goal = null, wait = 0, seen = null, sinceSeen = 99, circle = Math.random() * 6.28, lastMove = { x: 0, z: 0, t: 0 };
    let target = null, stuck = 0, toiletCheck = null, flee = 0, jumpIn = rnd(1, 4), nextThink = 0, hold = 0;
    const brain = {
      reset() { mode = 'menu'; path = []; goal = null; target = null; wait = rnd(0.5, 3); seen = null; toiletCheck = null; },
      start(role) { mode = role; path = []; goal = null; target = null; wait = role === 'cop' ? rnd(1.5, 3.5) : rnd(1, 4); seen = null; toiletCheck = null; stuck = 0; }
    };
    const reg = () => (S.map === 'street' ? 's' : 'p');
    const list = () => Map_.allSolids(S.doors, reg());
    const nodeIds = () => Map_.mapNodes[S.map === 'street' ? 'street' : 'prison'];
    const nodeNear = (pos) => {
      let best = null, bd = 1e9;
      for (const id of nodeIds()) {
        const n = Map_.N[id];
        if (Math.abs(n.y - pos.y) > 2.5) continue;
        const d0 = Math.hypot(n.x - pos.x, n.z - pos.z); if (d0 >= bd) continue;
        const d = d0 + (Map_.sees({ x: pos.x, y: pos.y, z: pos.z }, n, list()) ? 0 : 6);
        if (d < bd) { bd = d; best = id; }
      }
      return best;
    };
    // кратчайший путь по узлам (закрытые двери чуть дороже)
    function route(from, to) {
      const dist = { [from]: 0 }, prev = {}, open = new Set([from]);
      while (open.size) {
        let a = null; for (const id of open) if (a === null || dist[id] < dist[a]) a = id;
        open.delete(a);
        if (a === to) break;
        for (const e of Map_.adj[a]) {
          const A = Map_.N[a], B = Map_.N[e.to], w = Math.hypot(A.x - B.x, A.z - B.z) + (e.door !== undefined && !S.doors[e.door] ? 3 : 0) + (e.free ? 4 : 0);
          if (dist[e.to] === undefined || dist[a] + w < dist[e.to]) { dist[e.to] = dist[a] + w; prev[e.to] = a; open.add(e.to); }
        }
      }
      if (dist[to] === undefined) return [];
      const out = []; for (let c = to; c !== from; c = prev[c]) out.unshift(c);
      return out;
    }
    const edgeBetween = (a, c) => Map_.adj[a].find((e) => e.to === c);
    function go(dx, dz, speed, dt, face = true) {
      const d = Math.hypot(dx, dz) || 1, vx = dx / d * speed, vz = dz / d * speed;
      let jump = false;
      if (b.ground) { // впереди ступенька или ящик: прыгаем
        const probe = { x: b.x + vx / speed * 0.55, y: b.y + 0.1, z: b.z + vz / speed * 0.55 };
        jump = list().some((s) => Map_.hit(probe, s) && s.pos[1] + s.size[1] / 2 - b.y > 0.15 && s.pos[1] + s.size[1] / 2 - b.y < 1.45);
      }
      const n = Math.max(1, Math.ceil(dt / (1 / 90))), h = dt / n, lst = list();
      for (let i = 0; i < n; i++) Map_.step(b, vx, vz, jump, h, lst);
      if (face) st.yaw = Math.atan2(vx, vz);
      st.moving = true;
    }
    function sync() {
      if (b.y < -5.5 || !isFinite(b.x)) { const n = S.map === 'street' ? Map_.N[nodeNear({ x: b.x || -150, y: 0, z: b.z || 0 })] || Map_.N.dO : Map_.N[nodeNear({ x: Math.max(-14, Math.min(14, b.x || 0)), y: -4, z: -8 })] || Map_.N.w3; b.x = n.x; b.y = n.y; b.z = n.z; b.vy = 0; b.ground = true; path = []; }
      st.x = +b.x.toFixed(2); st.y = +b.y.toFixed(2); st.z = +b.z.toFixed(2); st.vy = +b.vy.toFixed(1); st.ground = b.ground; p.dirty = true; }
    const dist = (o) => Math.hypot(o.x - b.x, o.z - b.z);
    const cone = (o, range, deg = 75) => {
      const d = dist(o); if (d > range) return false;
      if (d < 2.5) return Map_.sees(b, o, list());
      const a = Math.atan2(o.x - b.x, o.z - b.z), diff = Math.abs(Math.atan2(Math.sin(a - st.yaw), Math.cos(a - st.yaw)));
      return diff < deg * Math.PI / 180 && Map_.sees(b, o, list());
    };
    const others = (role) => membersOf(S).filter((o) => o !== p && o.jrole === role && o.state);
    function openDoorsOnPath(dt) {
      // перед дверью на пути открываем её
      const nxt = path[0]; if (!nxt) return false;
      const from = goalFrom || nodeNear(b), e = from ? edgeBetween(from, nxt) : null;
      if (e && e.door !== undefined && !S.doors[e.door]) {
        const d = Map_.doors[e.door];
        if (Math.hypot(d.x - b.x, d.z - b.z) < 2.2) { hold = 0.25; setDoor(S, e.door, true); return true; }
      }
      return false;
    }
    let goalFrom = null;
    function follow(dt, speed) {
      if (hold > 0) { hold -= dt; st.moving = false; return false; }
      if (!path.length) return true;
      const nxt = Map_.N[path[0]];
      const e = goalFrom ? edgeBetween(goalFrom, path[0]) : null;
      if (e && e.door !== undefined && !S.doors[e.door]) {
        const d = Map_.doors[e.door];
        if (Math.hypot(d.x - b.x, d.z - b.z) < 2.2) { setDoor(S, e.door, true); hold = 0.3; return false; }
      }
      const dx = nxt.x - b.x, dz = nxt.z - b.z;
      if (Math.hypot(dx, dz) < 0.55 && Math.abs(nxt.y - b.y) < 1.3) { goalFrom = path.shift(); stuck = 0; return !path.length; }
      go(dx, dz, speed, dt);
      return false;
    }
    function checkStuck(dt) {
      lastMove.t += dt;
      if (lastMove.t > 1.5) {
        if (Math.hypot(b.x - lastMove.x, b.z - lastMove.z) < 0.4 && st.moving) { stuck++; if (stuck >= 3) { // совсем застрял: ставим на ближайший узел
          const n = Map_.N[nodeNear(b)]; if (n) { b.x = n.x; b.y = n.y; b.z = n.z; b.vy = 0; } path = []; stuck = 0; target = null; } else b.vy = b.ground ? 8.5 : b.vy; }
        else stuck = 0;
        lastMove = { x: b.x, z: b.z, t: 0 };
      }
    }
    // случайное место для прятанья или обхода
    const HIDE_P = ['s1', 's2', 's3', 'w3', 'w6', 'w7', 'w2', 'w4', 'C9', 'C6', 'C7', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'tH', 'tD', 'P5', 'P8', 'P3', 'x1', 'x2'];
    const hideIds = () => (S.map === 'street' ? Map_.streetHide : HIDE_P), allIds = () => nodeIds();
    function newGoal(ids) {
      const from = nodeNear(b), to = pick(ids);
      if (!from || to === from) return false;
      path = route(from, to); goalFrom = from; target = to; return path.length > 0;
    }

    brain.tick = (dt) => {
      st.moving = false;
      if (S.phase !== 'round' || (p.jrole !== 'cop' && p.jrole !== 'bandit')) { // меню: бегают и прыгают, иногда стоят в углу
        const m = Map_.MENU;
        wait -= dt; jumpIn -= dt;
        if (!b.ground) Map_.step(b, 0, 0, false, dt, Map_.regSol.m);
        if (wait <= 0 || !target || typeof target !== 'object') {
          if (chance(0.07)) { target = { x: pick([m.x0, m.x1]), z: pick([m.z0, m.z1]), corner: true }; wait = rnd(5, 11); }
          else { target = { x: rnd(m.x0, m.x1), z: rnd(m.z0, m.z1) }; wait = rnd(2, 6); }
        }
        const dx = target.x - b.x, dz = target.z - b.z;
        if (Math.hypot(dx, dz) > 0.6) { go(dx, dz, 4.6, dt); } else if (!target.corner || chance(dt)) st.moving = false;
        if (jumpIn <= 0 && b.ground) { b.vy = 8.5; b.ground = false; jumpIn = rnd(1.2, 5); }
        if (!b.ground) Map_.step(b, 0, 0, false, dt, Map_.regSol.m);
        sync(); return;
      }
      if (p.jrole === 'bandit') banditTick(dt); else copTick(dt);
      checkStuck(dt);
      sync();
    };

    function banditTick(dt) {
      wait -= dt; flee -= dt;
      const cops = others('cop');
      const cop = cops[0];
      if (cop && cone(cop.state, 17)) { seen = { x: cop.state.x, z: cop.state.z, y: cop.state.y }; sinceSeen = 0; } else sinceSeen += dt;
      const danger = cop && sinceSeen < 0.6;
      if (danger) {
        const d = Math.hypot(cop.state.x - b.x, cop.state.z - b.z);
        // выбираем узел, откуда подальше от полицейского и куда идти не навстречу ему
        if (flee <= 0 || !path.length) {
          flee = 0.5;
          const here = nodeNear(b), cp = cop.state;
          let best = null, bs = -1e9;
          const cand = allIds().filter((id) => Math.hypot(Map_.N[id].x - b.x, Map_.N[id].z - b.z) < 30);
          for (let ci = 0; ci < 28 && cand.length; ci++) {
            const id = cand.length > 28 ? pick(cand) : cand[ci]; if (!id) break;
            const n = Map_.N[id];
            const r = route(here, id); if (!r.length || r.length > 5) continue;
            const first = Map_.N[r[0]], toward = (first.x - b.x) * (cp.x - b.x) + (first.z - b.z) * (cp.z - b.z);
            if (toward > 0 && d < 9) continue;
            const score = Math.hypot(n.x - cp.x, n.z - cp.z) - r.length * 0.6 - (chance(0.1) ? 3 : 0);
            if (score > bs) { bs = score; best = r; }
          }
          if (best && bs > d - 1) { path = best; goalFrom = here; mode = 'bandit'; }
          else path = [];
        }
        if (path.length) { follow(dt, Map_.SPEED * 0.93); return; }
        // бежать некуда: поворачиваемся к полицейскому и бегаем вокруг него, отвлекая
        circle += dt * 2.4;
        const cx = cop.state.x + Math.cos(circle) * 2.3, cz = cop.state.z + Math.sin(circle) * 2.3;
        go(cx - b.x, cz - b.z, Map_.SPEED * 0.93, dt, false);
        st.yaw = Math.atan2(cop.state.x - b.x, cop.state.z - b.z);
        if (b.ground && chance(dt * 0.8)) b.vy = 8.5;
        return;
      }
      if (hold > 0 || path.length) { if (follow(dt, Map_.SPEED * 0.8) && !path.length) wait = rnd(2, 9); return; }
      if (wait > 0) return;                                   // прячется
      newGoal(chance(0.7) ? hideIds() : allIds()); wait = rnd(0.2, 1);
    }

    function copTick(dt) {
      wait -= dt;
      const banditsAll = others('bandit');
      let vis = null, vd = 1e9;
      for (const o of banditsAll) { if (cone(o.state, 15, 70)) { const d = dist(o.state); if (d < vd) { vd = d; vis = o; } } }
      if (vis) {
        seen = { x: vis.state.x, z: vis.state.z, y: vis.state.y }; sinceSeen = 0; toiletCheck = Map_.inToilet(vis.state) ? 'in' : null;
        if (vd < 1.5 && Math.abs(vis.state.y - b.y) < 1.6) { caught(S, vis, p); return; }
        // видим: бежим прямо на него (по физике), прыгаем через препятствия
        hold = 0;
        if (Math.abs(vis.state.y - b.y) > 1.2) { // он на другом уровне (канализация): идём по дорожкам
          if (!path.length) { const from = nodeNear(b), to = nodeNear(vis.state); if (from && to && from !== to) { path = route(from, to); goalFrom = from; } }
          if (path.length) { follow(dt, Map_.COP_SPEED); return; }
        }
        path = []; go(vis.state.x - b.x, vis.state.z - b.z, Map_.COP_SPEED, dt);
        return;
      }
      sinceSeen += dt;
      if (seen && sinceSeen < 4 && !path.length && !toiletCheck) { // только что потерял из виду: идём в то место
        const from = nodeNear(b), to = nodeNear(seen);
        if (from && to && from !== to) { path = route(from, to); goalFrom = from; }
        seen = null;
      }
      if (toiletCheck === 'in' && !path.length) {   // он зашёл в туалет: идём туда, редко разворачиваемся
        if (chance(0.12)) { toiletCheck = null; seen = null; return; }
        const from = nodeNear(b); toiletCheck = 'go';
        path = route(from, 'e2'); goalFrom = from; target = ['s1', 's2', 's3'].sort(() => Math.random() - 0.5);
      }
      if (hold > 0 || path.length) {
        if (follow(dt, Map_.COP_SPEED * 0.85) && !path.length) {
          if (toiletCheck === 'go' && Array.isArray(target) && target.length) { // проверяем кабинки по очереди
            const next = target.shift(), from = nodeNear(b);
            const e = pick([next === 's1' ? 'e1' : next === 's2' ? 'e2' : 'e3']);
            path = [...route(from, e), next]; goalFrom = from;
          } else { toiletCheck = null; wait = rnd(0.6, 2); st.yaw += rnd(-1.2, 1.2); }
        }
        return;
      }
      if (wait > 0) { st.yaw += dt * rnd(-0.8, 0.8); return; }  // осматривается
      newGoal(allIds().filter((id) => Map_.N[id].y > -1 || chance(0.15) )); wait = rnd(0.3, 1.2);
    }
    return brain;
  }

  /* ---------- тики серверов ---------- */
  let last = Date.now();
  setInterval(() => {
    const now = Date.now(), dt = Math.min(0.2, (now - last) / 1000); last = now;
    for (const p of players.values()) if (p.bot && p.brain && p.room.startsWith('jail:')) { try { p.brain.tick(dt); } catch (e) { console.error('jail bot', e.message); } }
  }, 66).unref();

  setInterval(() => {
    const now = Date.now();
    if (!servers.size) create();
    for (const S of [...servers.values()]) {
      const list = membersOf(S), humans = list.filter((p) => !p.bot);
      if (!humans.length) {
        // пустой сервер живёт с ботами (как в обби); лишние пустые убираем
        const keep = [...servers.values()].find((x) => !humansOf(x).length);
        if (keep !== S) { for (const p of list) removeBot(p); servers.delete(S.code); continue; }
      }
      S.emptySince = 0;
      // боты: заходят по одному и уходят, пока игроков мало
      const total = list.length;
      if (total > MAXP) { const extra = list.filter((p) => p.bot && p.jrole !== 'cop').sort((a, b) => (a.jrole === 'bandit') - (b.jrole === 'bandit'))[0]; if (extra) { removeBot(extra); checkEnd(S); } }
      else if (total < Math.min(MAXP, S.want) && now > S.nextBot && S.phase !== 'round') { addBot(S); S.nextBot = now + rnd(0.6, 1.6) * T.botJoin; }
      else if (S.phase !== 'round' && total > S.want && chance(0.04)) { const b = list.find((p) => p.bot); if (b) removeBot(b); }
      const n = membersOf(S).length;
      if (S.phase === 'lobby') { if (n >= NEED) { S.phase = 'countdown'; S.until = now + T.count; push(S); } }
      else if (S.phase === 'countdown') {
        if (n < NEED) { S.phase = 'lobby'; S.until = 0; push(S); }
        else if (now >= S.until) startRoulette(S);
      } else if (S.phase === 'roulette') { if (now >= S.until) startMapSel(S); }
      else if (S.phase === 'mapsel') { if (now >= S.until) startRound(S); }
      else if (S.phase === 'round') {
        if (now >= S.until) endRound(S, 'bandits');
        else checkEnd(S);
      } else if (S.phase === 'end' && now >= S.until) {
        for (const p of membersOf(S)) p.jrole = 'wait';
        S.phase = 'lobby'; S.until = 0; S.cop = null; S.result = null; S.tense = false; S.want = Math.floor(rnd(3, 7));
        push(S);
      }
    }
  }, 250).unref();

  return {
    // свободное место на сервере: возвращает комнату
    assign() { return assign(); },
    assignByRoom: (room) => servers.get(String(room).slice(5)),
    snapshot, onMessage, onLeave,
    count: () => [...players.values()].filter((p) => String(p.room).startsWith('jail:')).length,
    reset() { for (const [s, p] of [...players]) if (String(p.room).startsWith('jail:')) drop(s, 4010); servers.clear(); },
    active: (p) => String(p.room).startsWith('jail:')
  };
};
