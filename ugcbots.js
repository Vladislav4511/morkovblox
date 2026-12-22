/* Боты в опубликованных играх игроков: бегают по платформе, прыгают на блоки, иногда уходят */
module.exports = ({ players, newId, viewOf, broadcast, drop, cleanAvatar, makeBotAvatar, makeBotName, freeBotName, approvedIds, loadData, UGC, JailMap }) => {
  const rnd = (a, b) => a + Math.random() * (b - a), chance = (p) => Math.random() < p;
  const cache = new Map();     // id -> { solids, L, spawn }
  const want = new Map();
  const bots = new Set();

  async function info(id) {
    if (cache.has(id)) return cache.get(id);
    cache.set(id, null);
    try {
      const data = await loadData(id);
      if (data) cache.set(id, { solids: UGC.solidsOf(data), L: data.base.size, spawn: UGC.spawnOf(data) }); else cache.delete(id);
    } catch { cache.delete(id); }
    return cache.get(id);
  }
  function add(id, g) {
    const socket = { fake: true, destroyed: false, writableLength: 0, write() {}, end() { this.destroyed = true; }, destroy() { this.destroyed = true; } };
    const nick = makeBotName();
    const p = { id: newId(), joined: Date.now(), key: 'bot:' + nick, room: 'g:' + id, nick, avatar: cleanAvatar(makeBotAvatar(), []), bot: true, dirty: true, socket, gameBot: true,
      state: { x: g.spawn[0], y: g.spawn[1], z: g.spawn[2], yaw: 0, vy: 0, moving: false, ground: true, lv: 1, rod: 0, bite: false, cx: 0, cz: 0 } };
    p.body = { x: g.spawn[0] + rnd(-2, 2), y: g.spawn[1], z: g.spawn[2] + rnd(-2, 2), vy: 0, ground: true };
    p.b = { goal: null, wait: rnd(0.5, 3), jumpAt: 0, last: { x: p.body.x, z: p.body.z, t: 0 }, leaveAt: Date.now() + rnd(60, 400) * 1000 };
    players.set(socket, p); bots.add(p);
    broadcast({ type: 'join', player: viewOf(p) }, socket, p.room);
  }
  function remove(p) { bots.delete(p); freeBotName?.(p.nick); drop(p.socket); }

  setInterval(() => {
    const dt = 0.066;
    for (const p of [...bots]) {
      if (!players.has(p.socket)) { bots.delete(p); freeBotName?.(p.nick); continue; }
      const g = cache.get(p.room.slice(2)); if (!g) continue;
      const b = p.body, st = p.state, k = p.b;
      let vx = 0, vz = 0, jump = false;
      k.wait -= dt;
      if (k.wait <= 0) {
        if (!k.goal || Math.hypot(k.goal.x - b.x, k.goal.z - b.z) < 0.8) { const R = Math.min(g.L / 2 - 3, 25); k.goal = { x: rnd(-R, R), z: rnd(-R, R) }; k.wait = chance(0.4) ? rnd(0.5, 3) : 0; }
        const dx = k.goal.x - b.x, dz = k.goal.z - b.z, d = Math.hypot(dx, dz) || 1;
        vx = dx / d * 4.6; vz = dz / d * 4.6;
        k.last.t += dt;
        if (k.last.t > 0.6) { if (Math.hypot(b.x - k.last.x, b.z - k.last.z) < 0.4) { jump = true; if (chance(0.3)) k.goal = null; } k.last.x = b.x; k.last.z = b.z; k.last.t = 0; }
        if (chance(0.01)) jump = true;
        st.yaw = Math.atan2(vx, vz);
      }
      for (let i = 0; i < 4; i++) JailMap.step(b, vx, vz, jump && i === 0, dt / 4, g.solids);
      if (b.y < -20) { b.x = g.spawn[0]; b.y = g.spawn[1] + 1; b.z = g.spawn[2]; b.vy = 0; }
      Object.assign(st, { x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), vy: +b.vy.toFixed(1), moving: vx !== 0 || vz !== 0, ground: b.ground });
      p.dirty = true;
    }
  }, 66).unref();

  setInterval(() => {
    const ids = approvedIds();
    for (const id of ids) {
      info(id);
      if (!want.has(id) || chance(0.1)) want.set(id, chance(0.2) ? 0 : Math.floor(rnd(1, 7)));
      const g = cache.get(id); if (!g) continue;
      const mine = [...bots].filter((p) => p.room === 'g:' + id), humans = [...players.values()].filter((p) => !p.bot && p.room === 'g:' + id).length;
      if (mine.length < want.get(id) && mine.length + humans < 50) add(id, g);
      else if (mine.length > want.get(id) || Date.now() > (mine[0]?.b.leaveAt || Infinity)) remove(mine[0]);
    }
    for (const p of [...bots]) if (!ids.includes(p.room.slice(2))) remove(p);   // игру убрали
    for (const id of [...cache.keys()]) if (!ids.includes(id)) cache.delete(id);
  }, 5000).unref();

  return { count: (id) => [...bots].filter((p) => p.room === 'g:' + id).length };
};
