/* Запуск игры игрока: от первого лица, блоки, UI, персонажи, скрипты. Работает и «в тесте» (одному), и в сети */
const Play = (() => {
  const U = UGC, M = JailMap, SCALE = 0.34, STEP = 1 / 120, SPEED = 6, NAME_DISTANCE = 12;
  const DEF_COLORS = { carrot: '#2fa36b', stripes: '#e8505b', jeans: '#3f6fb5', shorts: '#8a6a45', ushanka: '#7a5236', glasses: '#21f07a', bear: '#161616' };
  const h = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  let root, canvas, tags, uiBox, stick, knob, jumpBtn, actBtn, gear, sayEl, winEl, loader, loaderText, bar, menu, hpEl;
  let r = null, active = false, busy = false, frame = 0, last = 0, acc = 0, opts, data, solids = [], statics = [], staticAt = 0;
  let me, camYaw = 0, camPitch = 0.1, ws = null, sendTimer, retryTimer, loadTimer, myId = 0, joinedAt = Date.now(), timers = [], runId = 0;
  let checkAt = -1, score = 0, hidden = new Set(), inside = new Set(), spawn = [0, 1, 0], jumpHeld = false, actKind = null, actTarget = null, sayTimer = 0, winTimer = 0, started = 0;
  const others = new Map(), keys = new Set(), joy = { id: null, x: 0, y: 0 }, npcState = [], uiEls = [];
  const avatarCache = new Map();
  let real = false, realTimer = 0, uiReal = [], bdirty = new Set(), refreshPlayers = () => {}, mySpeed = SPEED, remoteApis = new Map(), playersList = [], slotApis = [], gtime = 0, waiters = [], npcApis = [], blockApis = [], blockH = [], npcH = [], uiCode = [], baseEnv = null, errShown = new Set(), worldDirty = false, blockMoves = [];

  function build() {
    root = h('section', { id: 'ugplay', hidden: true });
    canvas = h('canvas', { id: 'ugworld' }); tags = h('div', { id: 'ugtags' }); uiBox = h('div', { id: 'ugui' });
    knob = h('i', { id: 'ugknob' }); stick = h('div', { id: 'ugstick' }, knob);
    jumpBtn = h('button', { type: 'button', id: 'ugjump' }, 'Прыжок'); actBtn = h('button', { type: 'button', id: 'ugact', hidden: true }, '');
    gear = h('button', { type: 'button', id: 'uggear', 'aria-label': 'Настройки игры' }, '⚙️');
    sayEl = h('div', { id: 'ugsay', hidden: true }); winEl = h('div', { id: 'ugwin', hidden: true });
    hpEl = h('div', { id: 'ughp', hidden: true }, h('i'), h('span', {}));
    bar = h('span', { id: 'ugbar' }); loaderText = h('p', {});
    loader = h('div', { id: 'ugloader', hidden: true }, h('span', { class: 'logo' }, h('i'), 'Морковь', h('b', {}, 'блокс')), loaderText, h('span', { class: 'track' }, bar));
    root.append(canvas, tags, uiBox, gear, stick, jumpBtn, actBtn, sayEl, winEl, hpEl, loader);
    document.body.append(root);
    menu = GameMenu.mount({
      root, gear, name: 'ugc',
      controls: [{ sel: '#ugstick', label: 'Джойстик' }, { sel: '#ugjump', label: 'Прыжок' }, { sel: '#ugact', label: 'Действие' }],
      settings: () => opts.settings, onSettings: () => opts.onSettings?.(), onQuit: () => leave(),
      players: () => [{ nick: opts.nick, avatar: opts.avatar, since: joinedAt }, ...[...others.values()].map((p) => ({ nick: p.nick, avatar: p.avatar, since: p.since }))]
    });
    bindInput();
    addEventListener('popstate', () => { if (!root.hidden) history.pushState({ ugc: true }, ''); });
  }

  /* ---------- ввод ---------- */
  const pts = new Map();
  function moveStick(e) {
    const rect = stick.getBoundingClientRect(), R = rect.width / 2;
    let x = (e.clientX - rect.left - R) / (R * 0.7), y = (e.clientY - rect.top - R) / (R * 0.7);
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    joy.x = x; joy.y = y; knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
  }
  const dropStick = () => { joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  function bindInput() {
    root.addEventListener('pointerdown', (e) => {
      if (!active) return;
      const kind = e.target.closest('#ugstick') ? 'stick' : e.target.closest('#ugjump') ? 'jump' : e.target.closest('button, .gmenu, .gm-edit, input, select') ? null : 'look';
      if (!kind) return;
      pts.set(e.pointerId, { kind, x: e.clientX, y: e.clientY });
      if (kind === 'stick') { joy.id = e.pointerId; moveStick(e); } else if (kind === 'jump') jumpHeld = true;
    });
    addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p || !active) return;
      if (p.kind === 'stick') moveStick(e);
      else if (p.kind === 'look') { const k = 0.006 * (opts.settings?.sensitivity || 1); camYaw -= (e.clientX - p.x) * k; camPitch = Math.min(1.35, Math.max(-1.35, camPitch + (e.clientY - p.y) * k)); p.x = e.clientX; p.y = e.clientY; }
    });
    const release = (e) => { const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); if (p.kind === 'stick') dropStick(); else if (p.kind === 'jump') jumpHeld = [...pts.values()].some((q) => q.kind === 'jump'); };
    addEventListener('pointerup', release); addEventListener('pointercancel', release); addEventListener('blur', () => { pts.clear(); dropStick(); jumpHeld = false; });
    addEventListener('keydown', (e) => { if (!active) return; keys.add(e.code); if (e.code === 'KeyE') press(); });
    addEventListener('keyup', (e) => keys.delete(e.code));
    actBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); press(); Sound.play('click'); });
    root.oncontextmenu = (e) => e.preventDefault();
    root.addEventListener('pointerup', () => { if (active && !document.fullscreenElement) root.requestFullscreen?.().catch(() => {}); });
  }

  /* ---------- скрипты ---------- */
  const sleep = (s) => new Promise((ok) => timers.push(setTimeout(ok, s * 1000)));
  function showSay(text) {
    sayEl.textContent = text; sayEl.hidden = false; clearTimeout(sayTimer); sayTimer = setTimeout(() => (sayEl.hidden = true), 3200);
  }
  function respawn() { me.x = spawn[0]; me.y = spawn[1] + 0.2; me.z = spawn[2]; me.vy = 0; health = 100; showHp(); }
  // здоровье, прыжок, гравитация
  let health = 100;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function showHp() { if (!hpEl) return; hpEl.hidden = health >= 100; hpEl.firstChild.style.width = health + '%'; hpEl.lastChild.textContent = `❤️ ${Math.ceil(health)}`; }
  function hurt(n) { health = clamp(health - n, 0, 100); if (health <= 0) { respawn(); Sound.play('lose'); } showHp(); }
  const setJump = (v) => { me.jumpV = clamp(v, 0, 40); };
  const setGrav = (v) => { me.grav = clamp(v, 2, 100); };
  function setSky(c) { data.sky = c; root.style.background = c; }
  function setLight(k) { const l = U.LIGHTS[k]; if (!l) return false; data.light = k; r.tint = l.tint; setSky(l.sky); return true; }
  // незакреплённые блоки падают, пока не лягут на что-нибудь
  function fallBlocks(dt) {
    let below = null;
    data.blocks.forEach((b, i) => {
      if (!b.free || hidden.has(i)) { b.vy = 0; return; }
      below ||= U.solidsOf(data).filter((s) => s.i === undefined || !hidden.has(s.i));
      let floor = -Infinity;
      for (const s of below) if (s.i !== i && Math.abs(b.x - s.pos[0]) < (b.sx + s.size[0]) / 2 - 0.02 && Math.abs(b.z - s.pos[2]) < (b.sz + s.size[2]) / 2 - 0.02) { const top = s.pos[1] + s.size[1] / 2; if (top <= b.y + 0.05 && top > floor) floor = top; }
      if (b.y - floor < 0.001) { b.vy = 0; return; }
      b.vy = (b.vy || 0) + 24 * dt;
      const oy = b.y; b.y = Math.max(floor, b.y - b.vy * dt); if (b.y === floor) b.vy = 0;
      if (Math.abs(me.x - b.x) < b.sx / 2 && Math.abs(me.z - b.z) < b.sz / 2 && Math.abs(me.y - (oy + b.sy)) < 0.25) me.y += b.y - oy;
      if (b.y < -30) { hidden.add(i); b.gone = true; }
      worldDirty = true; bdirty.add(i);
    });
  }
  const MAX_BLOCKS = 600;
  function createBlock(type, x, y, z, color) {
    if (data.blocks.length >= MAX_BLOCKS || !Object.hasOwn(U.TYPES, type)) return -1;
    const b = U.newBlock(type, clamp(x, -100, 100), clamp(y, -5, 100), clamp(z, -100, 100));
    if (color) b.c = color;
    data.blocks.push(b); worldDirty = true;
    return data.blocks.length - 1;
  }
  async function runActs(list, ctx = {}) {
    const id = runId;
    for (const a of list || []) {
      if (!active || id !== runId) return;
      switch (a.t) {
        case 'say': showSay(a.text); break;
        case 'sound': Sound.play(a.name); break;
        case 'score': score += +a.n || 0; refreshUi(); scoreScripts(); break;
        case 'setscore': score = +a.n || 0; refreshUi(); scoreScripts(); break;
        case 'tp': Object.assign(me, { x: a.x, y: a.y, z: a.z, vy: 0 }); break;
        case 'kill': respawn(); Sound.play('lose'); break;
        case 'launch': me.vy = +a.v || 14; me.ground = false; break;
        case 'hide': if (ctx.block != null) { hidden.add(ctx.block); rebuild(); } break;
        case 'win': winEl.textContent = '🏆 ' + (a.text || 'Победа!'); winEl.hidden = false; Sound.play('win'); clearTimeout(winTimer); winTimer = setTimeout(() => (winEl.hidden = true), 4500); break;
        case 'wait': await sleep(Math.min(30, +a.s || 1)); break;
        case 'ui': { const u = data.ui[(+a.id || 1) - 1]; if (u) { u.text = a.text; refreshUi(); } break; }
      }
    }
  }
  const firedScore = new Set();
  function scoreScripts() { data.scripts.forEach((s, i) => { if (s.on === 'score' && score >= s.n && !firedScore.has(i)) { firedScore.add(i); runActs(s.acts); } }); }
  function startScripts() {
    data.scripts.forEach((s, i) => {
      if (s.on === 'start') runActs(s.acts);
      else if (s.on === 'timer') timers.push(setInterval(() => runActs(s.acts), Math.max(1, s.every) * 1000));
    });
    void started;
  }


  /* ---------- Python-скрипты ---------- */
  const PE = (m) => new Py.PyError(m);
  const numA = (v, what = 'число') => { if (typeof v !== 'number' || !Number.isFinite(v)) throw PE(`Нужно ${what}`); return v; };
  const xzOf = (o) => {
    if (o && o.$api && o.$props?.x && o.$props?.z) return [o.$props.x.get(), o.$props.z.get(), o.$props.y ? o.$props.y.get() : 0];
    throw PE('Нужен объект с позицией: player, self, get_npc(...) или get_block(...)');
  };
  const dist2 = (a, b) => { const p1 = xzOf(a), p2 = xzOf(b); return Math.hypot(p1[0] - p2[0], p1[2] - p2[2]); };
  const frameWait = () => new Promise((ok) => waiters.push({ t: 0, res: ok }));
  const pyErr = (label, e) => {
    if (e instanceof Py.Stop) return;
    const x = Py.explain(e, e.$rt);
    const k = label + x.line + x.msg; if (errShown.has(k)) return; errShown.add(k);
    opts.notify(`🐍 ${label}, строка ${x.line}: ${x.msg}`);
  };
  function compileCode(label, code) {
    if (!code || !code.trim()) return null;
    try { return Py.compile(code, [...Object.keys(baseEnv), 'self']); } catch (e) { pyErr(label, e); return null; }
  }
  // запускает программу; возвращает обработчики on_touch / on_press
  function execCode(label, fn, self) {
    const id = runId, hd = {};
    const rt = Py.makeRuntime({ tick: frameWait, alive: () => active && id === runId });
    const env = { ...baseEnv, self: self || null };
    fn(env, hd, rt).catch((e) => { e.$rt = rt; pyErr(label, e); });
    hd.$rt = rt; hd.label = label;
    return hd;
  }
  function callH(hd, name) {
    const f = hd?.[name]; if (!f) return;
    if (hd.real) { PyHost.send({ t: 'ev', kind: hd.kind, idx: hd.idx, name }); return; }
    const id = runId;
    if (!active || id !== runId) return;
    f().catch((e) => { e.$rt = hd.$rt; pyErr(hd.label, e); });
  }
  function hexOk(v) { if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw PE('Цвет должен быть вида "#ff0000"'); return v.toLowerCase(); }
  function matOk(v) { if (!Object.hasOwn(U.MATS, v)) throw PE('Материалы: ' + Object.keys(U.MATS).join(', ')); return v; }
  const blockIdx = (k) => (typeof k === 'string' ? data.blocks.findIndex((b) => b.name === k) : numA(k) - 1);
  function makeApis() {
    const B = Py.builtins({ print: (s) => showSay('🐍 ' + s) }), mk = B.mkApi;
    const player = mk('player', {
      teleport: (x, y, z) => { Object.assign(me, { x: numA(x), y: numA(y), z: numA(z), vy: 0 }); return null; },
      kill: () => { respawn(); Sound.play('lose'); return null; },
      launch: (v = 14) => { me.vy = numA(v); me.ground = false; return null; },
      say: (t) => { showSay(Py.str(t)); return null; },
      damage: (n = 10) => { hurt(numA(n)); return null; }, heal: (n = 100) => { hurt(-numA(n)); return null; },
      distance_to: (o) => dist2(player, o),
      touching: (o) => dist2(player, o) < 1.2 && Math.abs(xzOf(player)[2] - xzOf(o)[2]) < 2
    }, {
      x: { get: () => me.x, set: (v) => { me.x = numA(v); } }, y: { get: () => me.y, set: (v) => { me.y = numA(v); me.vy = 0; } }, z: { get: () => me.z, set: (v) => { me.z = numA(v); } },
      name: { get: () => opts.nick || 'Игрок' }, score: { get: () => score, set: (v) => setScore(numA(v)) },
      speed: { get: () => mySpeed, set: (v) => { mySpeed = Math.min(20, Math.max(0, numA(v))); } },
      health: { get: () => health, set: (v) => { hurt(health - numA(v)); } },
      jump_power: { get: () => me.jumpV ?? 8.5, set: (v) => setJump(numA(v)) },
      gravity: { get: () => me.grav ?? 24, set: (v) => setGrav(numA(v)) }
    });
    npcApis = data.npcs.map((n, i) => {
      const s = npcState[i];
      const stopMode = () => { if (s.mode?.res) s.mode.res(); s.mode = null; };
      const api = mk('персонаж ' + n.name, {
        follow: (t, sp = 3) => { xzOf(t); stopMode(); s.mode = { k: 'follow', t, sp: numA(sp) }; return null; },
        flee: (t, sp = 3) => { xzOf(t); stopMode(); s.mode = { k: 'flee', t, sp: numA(sp) }; return null; },
        wander: (r = 6, sp = 1.6) => { stopMode(); s.mode = { k: 'wander', r: numA(r), sp: numA(sp), cx: s.x, cz: s.z, wait: 0, goal: null }; return null; },
        stop: () => { stopMode(); return null; },
        move_to: (x, z, sp = 3) => new Promise((ok) => { stopMode(); s.mode = { k: 'goto', x: numA(x), z: numA(z), sp: numA(sp), left: 25, res: ok }; }),
        look_at: (t) => { const q = xzOf(t); s.yaw = Math.atan2(q[0] - s.x, q[1] - s.z); return null; },
        jump: () => { s.jumpReq = true; return null; },
        say: (t) => { showSay(`${n.name}: ${Py.str(t)}`); return null; },
        distance_to: (o) => dist2(api, o),
        touching: (o) => dist2(api, o) < 1.2 && Math.abs(xzOf(api)[2] - xzOf(o)[2]) < 2
      }, {
        x: { get: () => s.x, set: (v) => { s.x = numA(v); } }, y: { get: () => s.y, set: (v) => { s.y = numA(v); s.vy = 0; } }, z: { get: () => s.z, set: (v) => { s.z = numA(v); } },
        name: { get: () => n.name, set: (v) => { n.name = Py.str(v).slice(0, 16); s.tag.textContent = n.name; } }
      });
      return api;
    });
    const makeBlock = (b, i) => {
      const dirty = () => { worldDirty = true; };
      const api = mk('блок ' + (i + 1), {
        hide: () => { hidden.add(i); dirty(); return null; }, show: () => { hidden.delete(i); dirty(); return null; },
        destroy: () => { hidden.add(i); b.gone = true; dirty(); return null; },
        distance_to: (o) => dist2(api, o),
        touching: (o) => { const q = xzOf(o); return Math.abs(q[0] - b.x) < b.sx / 2 + 0.7 && Math.abs(q[1] - b.z) < b.sz / 2 + 0.7 && q[2] < b.y + b.sy + 0.5 && q[2] + 1.8 > b.y - 0.3; },
        move_to: (x, y, z, sp = 3) => new Promise((ok) => { const old = blockMoves.findIndex((m) => m.i === i); if (old >= 0) { blockMoves[old].res(); blockMoves.splice(old, 1); } blockMoves.push({ i, x: numA(x), y: numA(y), z: numA(z), sp: Math.max(0.1, numA(sp)), res: ok }); })
      }, {
        x: { get: () => b.x, set: (v) => { b.x = numA(v); dirty(); } }, y: { get: () => b.y, set: (v) => { b.y = numA(v); dirty(); } }, z: { get: () => b.z, set: (v) => { b.z = numA(v); dirty(); } },
        color: { get: () => b.c, set: (v) => { b.c = hexOk(v); dirty(); } },
        name: { get: () => b.name || '', set: (v) => { b.name = Py.str(v).slice(0, 24); } },
        material: { get: () => b.mat || 'plastic', set: (v) => { b.mat = matOk(v); dirty(); } },
        transparency: { get: () => U.clearOf(b), set: (v) => { b.a = clamp(numA(v), 0, 1); dirty(); } },
        anchored: { get: () => !b.free, set: (v) => { b.free = !v; dirty(); } },
        solid: { get: () => b.solid !== false, set: (v) => { b.solid = !!v; dirty(); } }, visible: { get: () => !hidden.has(i), set: (v) => { if (v) hidden.delete(i); else hidden.add(i); dirty(); } },
        width: { get: () => b.sx, set: (v) => { b.sx = Math.min(40, Math.max(0.2, numA(v))); dirty(); } }, height: { get: () => b.sy, set: (v) => { b.sy = Math.min(40, Math.max(0.1, numA(v))); dirty(); } }, length: { get: () => b.sz, set: (v) => { b.sz = Math.min(40, Math.max(0.2, numA(v))); dirty(); } }
      });
      return api;
    };
    blockApis = data.blocks.map(makeBlock);
    // другие игроки: команды уходят им через сервер
    const send = (id, c, a) => sendWs({ type: 'cmd', to: id, c, a });
    const remoteOf = (id) => {
      if (remoteApis.has(id)) return remoteApis.get(id);
      const o = () => others.get(id);
      const need = () => { const q = o(); if (!q) throw PE('Этот игрок уже вышел из игры'); return q; };
      const api = mk('игрок', {
        teleport: (x, y, z) => { need(); send(id, 'teleport', [numA(x), numA(y), numA(z)]); return null; },
        kill: () => { need(); send(id, 'kill', []); return null; },
        launch: (v = 14) => { need(); send(id, 'launch', [numA(v)]); return null; },
        say: (t) => { need(); send(id, 'say', [Py.str(t)]); return null; },
        damage: (n = 10) => { need(); send(id, 'damage', [numA(n)]); return null; }, heal: (n = 100) => { need(); send(id, 'heal', [numA(n)]); return null; },
        distance_to: (t) => dist2(api, t),
        touching: (t) => dist2(api, t) < 1.2 && Math.abs(xzOf(api)[2] - xzOf(t)[2]) < 2
      }, {
        x: { get: () => need().x }, y: { get: () => need().y }, z: { get: () => need().z }, name: { get: () => need().nick },
        score: { get: () => 0, set: (v) => { need(); send(id, 'score', [numA(v)]); } }, speed: { get: () => 6, set: (v) => { need(); send(id, 'speed', [numA(v)]); } },
        health: { get: () => 100 }, jump_power: { get: () => 8.5, set: (v) => { need(); send(id, 'jump', [numA(v)]); } }, gravity: { get: () => 24, set: (v) => { need(); send(id, 'gravity', [numA(v)]); } }
      });
      remoteApis.set(id, api); return api;
    };
    refreshPlayers = () => {
      const ids = [...others].filter(([, q]) => !q.bot).map(([id]) => id).sort((x, y) => x - y);
      const all = [{ id: myId, api: player }, ...ids.map((id) => ({ id, api: remoteOf(id) }))].sort((x, y) => x.id - y.id);
      playersList.length = 0; playersList.push(...all.map((q) => q.api));
    };
    refreshPlayers();
    // player2, player3…: N-й по порядку входа в игру, выбирается в момент обращения
    const slotNames = ['x', 'y', 'z', 'name', 'score', 'speed', 'health', 'jump_power', 'gravity'], slotMethods = ['teleport', 'kill', 'launch', 'say', 'damage', 'heal', 'distance_to', 'touching'];
    slotApis = Array.from({ length: 20 }, (_, i) => {
      const t = () => { const a = playersList[i]; if (!a) throw PE(`Игрока №${i + 1} сейчас нет в игре`); return a; };
      return mk('игрок ' + (i + 1), Object.fromEntries(slotMethods.map((k) => [k, (...a) => t().$methods[k](...a)])),
        Object.fromEntries(slotNames.map((k) => [k, { get: () => t().$props[k].get(), set: (v) => { const pr = t().$props[k]; if (!pr.set) throw PE(`«${k}» нельзя поменять`); pr.set(v); } }])));
    });
    const sleepFor = (s) => new Promise((ok) => waiters.push({ t: gtime + Math.min(3600, Math.max(0, numA(s))), res: ok }));
    baseEnv = {
      ...B, player, players: playersList, ...Object.fromEntries(slotApis.map((a, i) => ['player' + (i + 1), a])),
      wait: (s) => (s === undefined ? frameWait() : sleepFor(s)),
      say: (t) => { showSay(Py.str(t)); return null; },
      play: (id) => { if (!Object.hasOwn(U.SOUNDS, id)) throw PE(`Нет звука «${Py.str(id)}». Список звуков смотри во вкладке «Игра»`); Sound.play(id); return null; },
      add_score: (n = 1) => { setScore(score + numA(n)); return null; }, set_score: (n) => { setScore(numA(n)); return null; },
      win: (t = 'Победа!') => { winEl.textContent = '🏆 ' + Py.str(t); winEl.hidden = false; Sound.play('win'); clearTimeout(winTimer); winTimer = setTimeout(() => (winEl.hidden = true), 4500); return null; },
      kill: () => player.$methods.kill(),
      ui: (id, text) => { const u = data.ui[numA(id) - 1]; if (!u) throw PE(`Нет UI с номером ${id}`); u.text = Py.str(text).slice(0, 60); refreshUi(); return null; },
      get_block: (n) => { const a = blockApis[blockIdx(n)]; if (!a) throw PE(`Нет блока «${Py.str(n)}»`); return a; },
      get_blocks: (name) => data.blocks.flatMap((b, i) => (b.name === name || b.g === name ? [blockApis[i]] : [])),
      create_block: (type, x, y, z, color) => { const i = createBlock(type, numA(x), numA(y), numA(z), color == null ? null : hexOk(color)); if (i < 0) throw PE('Нельзя создать такой блок (или блоков уже слишком много)'); blockApis[i] = makeBlock(data.blocks[i], i); return blockApis[i]; },
      set_sky: (c) => { setSky(hexOk(c)); return null; },
      set_light: (k) => { if (!setLight(k)) throw PE('Свет бывает: day, evening, night'); return null; },
      get_npc: (k) => { const i = typeof k === 'number' ? k - 1 : data.npcs.findIndex((n) => n.name === k); const a = npcApis[i]; if (!a) throw PE(`Нет персонажа «${Py.str(k)}»`); return a; },
      time: () => gtime
    };
  }

  /* ---------- настоящий Python (Pyodide в воркере) ---------- */
  const hasCode = () => data.blocks.some((b) => b.code?.trim()) || data.npcs.some((n) => n.code?.trim()) || data.ui.some((u) => u.code?.trim()) || data.scripts.some((s) => s.on === 'py' && s.code?.trim());
  function startPy() {
    makeApis(); blockH = []; npcH = []; uiCode = []; uiReal = []; errShown = new Set();
    if (!hasCode()) return;
    const id = runId;
    PyHost.ensure();
    const go = () => { if (id !== runId || !active) return; if (PyHost.status() === 'ready') startReal(); else { opts.notify('Python не загрузился, включён упрощённый режим'); startOld(); } };
    if (PyHost.status() === 'ready' || PyHost.status() === 'failed') return go();
    opts.notify('🐍 Python загружается… игра уже идёт');
    const off = PyHost.onStatus((s) => { if (s === 'loading') return; off(); go(); });
  }
  const r2 = (v) => +(+v).toFixed(2);
  function startReal() {
    const id = runId; real = true; blockMoves = [];
    PyHost.bind((m) => onPy(m, id));
    PyHost.guard(true, () => { if (id !== runId) return; real = false; opts.notify('🐍 Python завис: в цикле while нужен wait()'); });
    const scripts = [];
    data.blocks.forEach((b, i) => { if (b.code?.trim()) { blockH[i] = { real: true, kind: 'block', idx: i }; scripts.push({ kind: 'block', idx: i, label: `Блок №${i + 1}`, code: b.code }); } });
    data.npcs.forEach((n, i) => { if (n.code?.trim()) { npcH[i] = { real: true, kind: 'npc', idx: i }; scripts.push({ kind: 'npc', idx: i, label: `Персонаж «${n.name}»`, code: n.code }); } });
    data.ui.forEach((u, i) => { if (u.k === 'button' && u.code?.trim()) { uiReal[i] = true; scripts.push({ kind: 'ui', idx: i, label: `Кнопка №${i + 1}`, code: u.code }); } });
    data.scripts.forEach((s, i) => { if (s.on === 'py' && s.code?.trim()) scripts.push({ kind: 'script', idx: i, label: `Скрипт ${i + 1}`, code: s.code }); });
    PyHost.send({ t: 'load', sounds: Object.keys(U.SOUNDS), sizes: Object.fromEntries(Object.entries(U.TYPES).map(([k, t]) => [k, [t.sx, t.sy, t.sz, t.c, t.solid]])), scripts,
      me: { id: myId, x: r2(me.x), y: r2(me.y), z: r2(me.z), name: opts.nick || 'Игрок', speed: mySpeed },
      npcs: data.npcs.map((n, i) => ({ x: r2(npcState[i].x), y: r2(npcState[i].y), z: r2(npcState[i].z), name: n.name })),
      blocks: data.blocks.map((b, i) => [b.x, b.y, b.z, b.sx, b.sy, b.sz, b.c, !hidden.has(i), b.solid !== false, b.name || '', b.g || '', b.mat || 'plastic', U.clearOf(b), !b.free]) });
    realTimer = setInterval(() => {
      if (id !== runId || !active) return;
      const bl = [...bdirty].map((i) => [i, r2(data.blocks[i].x), r2(data.blocks[i].y), r2(data.blocks[i].z)]); bdirty.clear();
      PyHost.send({ t: 'state', time: gtime, bl,
        me: { id: myId, x: r2(me.x), y: r2(me.y), z: r2(me.z), score, speed: mySpeed, health, jump_power: me.jumpV ?? 8.5, gravity: me.grav ?? 24 },
        players: [...others].filter(([, q]) => !q.bot).map(([pid, q]) => ({ id: pid, x: r2(q.x), y: r2(q.y), z: r2(q.z), name: q.nick })),
        npcs: npcState.map((s) => [r2(s.x), r2(s.y), r2(s.z)]) });
    }, 50);
  }
  function stopReal() {
    clearInterval(realTimer); realTimer = 0;
    if (real || PyHost.status() === 'ready') { PyHost.send({ t: 'stop' }); }
    PyHost.guard(false); PyHost.bind(null); real = false; bdirty.clear();
  }
  const tgt = (sp) => {
    const mkT = (f) => ({ $api: true, $props: { x: { get: () => f().x }, y: { get: () => f().y }, z: { get: () => f().z } } });
    if (sp?.k === 'p') return mkT(() => me);
    if (sp?.k === 'r') { const k = sp.id; return mkT(() => others.get(k) || { x: NaN, y: 0, z: NaN }); }
    if (sp?.k === 'n') { const s = npcState[sp.i]; if (s) return mkT(() => s); }
    if (sp?.k === 'b') { const b = data.blocks[sp.i]; if (b) return mkT(() => b); }
    throw new Error('цель');
  };
  const NUM = (v, lim = 10000) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('число'); return Math.max(-lim, Math.min(lim, v)); };
  const STR = (v, n) => { if (typeof v !== 'string') throw new Error('строка'); return v.slice(0, n); };
  function onPy(m, id) {
    if (id !== runId || !active || !m) return;
    if (m.t === 'err') { const k = `${m.label}${m.line}${m.msg}`; if (errShown.has(k)) return; errShown.add(k); opts.notify(`🐍 ${String(m.label).slice(0, 40)}, строка ${+m.line || 0}: ${String(m.msg).slice(0, 160)}`); return; }
    if (m.t === 'handlers' && Array.isArray(m.a)) {
      for (const q of m.a) { const hd = (q[0] === 'block' ? blockH : npcH)[q[1]]; if (hd && Array.isArray(q[2])) { hd.on_touch = q[2].includes('on_touch'); hd.on_press = q[2].includes('on_press'); } }
      return;
    }
    if (m.t !== 'cmd' || !Array.isArray(m.a)) return;
    const a = m.a, fid = Number.isInteger(m.fid) ? m.fid : 0;
    const done = () => { if (fid) PyHost.send({ t: 'done', id: fid }); };
    try { runCmd(m.c, a, done, fid); } catch { /* неправильные данные от скрипта просто игнорируем */ }
  }
  function runCmd(c, a, done, fid) {
    const npc = () => { const i = NUM(a[0]); const s = npcState[i]; if (!s) throw new Error('нет'); return [i, s, data.npcs[i]]; };
    const stopM = (s) => { if (s.mode?.res) s.mode.res(); s.mode = null; };
    switch (c) {
      case 'say': showSay(STR(a[0], 120)); break;
      case 'print': showSay('🐍 ' + STR(a[0], 200)); break;
      case 'play': if (typeof a[0] === 'string' && Object.hasOwn(U.SOUNDS, a[0])) Sound.play(a[0]); break;
      case 'add_score': setScore(score + NUM(a[0], 1e9)); break;
      case 'set_score': setScore(NUM(a[0], 1e9)); break;
      case 'win': winEl.textContent = '🏆 ' + STR(a[0], 60); winEl.hidden = false; Sound.play('win'); clearTimeout(winTimer); winTimer = setTimeout(() => (winEl.hidden = true), 4500); break;
      case 'kill': respawn(); Sound.play('lose'); break;
      case 'teleport': Object.assign(me, { x: NUM(a[0]), y: NUM(a[1]), z: NUM(a[2]), vy: 0 }); break;
      case 'launch': me.vy = NUM(a[0], 60); me.ground = false; break;
      case 'speed': mySpeed = Math.min(20, Math.max(0, NUM(a[0]))); break;
      case 'ui': { const u = data.ui[NUM(a[0]) - 1]; if (u) { u.text = STR(a[1], 60); refreshUi(); } break; }
      case 'wait': if (fid) waiters.push({ t: a[0] > 0 ? gtime + Math.min(3600, NUM(a[0])) : 0, res: done }); break;
      case 'remote': {
        const rid = a[0], q = others.get(rid), k = a[1]; if (!q || q.bot) break;
        const spec = { teleport: 3, kill: 0, launch: 1, say: 1, speed: 1, score: 1, damage: 1, heal: 1, jump: 1, gravity: 1 }[k]; if (spec === undefined) break;
        const args = a.slice(2); if (args.length !== spec) break;
        sendWs({ type: 'cmd', to: rid, c: k, a: k === 'say' ? [STR(args[0], 80)] : args.map((v) => NUM(v)) }); break;
      }
      case 'npc_set': { const [, s, n] = npc(); const k = a[1]; if (k === 'name') { n.name = STR(a[2], 16); s.tag.textContent = n.name; } else if (k === 'x' || k === 'y' || k === 'z') { s[k] = NUM(a[2]); if (k === 'y') s.vy = 0; } break; }
      case 'npc_mode': {
        const [, s] = npc(), k = a[1], sp = Math.max(0, NUM(a[3], 40)); stopM(s);
        if (k === 'follow' || k === 'flee') s.mode = { k, t: tgt(a[2]), sp };
        else if (k === 'wander') s.mode = { k: 'wander', r: Math.max(0.5, NUM(a[2]?.r, 200)), sp, cx: s.x, cz: s.z, wait: 0, goal: null };
        break;
      }
      case 'npc_goto': { const [, s] = npc(); stopM(s); s.mode = { k: 'goto', x: NUM(a[1]), z: NUM(a[2]), sp: Math.max(0, NUM(a[3], 40)), left: 25, res: done }; break; }
      case 'npc_look': { const [, s] = npc(), t = tgt(a[1]); s.yaw = Math.atan2(t.$props.x.get() - s.x, t.$props.z.get() - s.z); break; }
      case 'npc_jump': { const [, s] = npc(); s.jumpReq = true; break; }
      case 'npc_say': { const [, , n] = npc(); showSay(`${n.name}: ${STR(a[1], 100)}`); break; }
      case 'block_set': {
        const i = NUM(a[0]), b = data.blocks[i]; if (!b) break; const k = a[1], v = a[2];
        if (k === 'x' || k === 'y' || k === 'z') b[k] = NUM(v); else if (k === 'color') { if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) b.c = v.toLowerCase(); }
        else if (k === 'visible') { if (v) hidden.delete(i); else hidden.add(i); }
        else if (k === 'material') { if (Object.hasOwn(U.MATS, v)) b.mat = v; }
        else if (k === 'transparency') b.a = clamp(NUM(v), 0, 1); else if (k === 'anchored') b.free = !v;
        else if (k === 'solid') b.solid = !!v; else if (k === 'name') b.name = STR(v, 24);
        else if (k === 'width') b.sx = Math.min(40, Math.max(0.2, NUM(v))); else if (k === 'height') b.sy = Math.min(40, Math.max(0.1, NUM(v))); else if (k === 'length') b.sz = Math.min(40, Math.max(0.2, NUM(v)));
        worldDirty = true; break;
      }
      case 'damage': hurt(NUM(a[0])); break;
      case 'jump_power': setJump(NUM(a[0])); break;
      case 'gravity': setGrav(NUM(a[0])); break;
      case 'sky': if (typeof a[0] === 'string' && /^#[0-9a-f]{6}$/i.test(a[0])) setSky(a[0]); break;
      case 'light': setLight(STR(a[0], 10)); break;
      case 'block_new': createBlock(STR(a[0], 12), NUM(a[1]), NUM(a[2]), NUM(a[3]), typeof a[4] === 'string' && /^#[0-9a-f]{6}$/i.test(a[4]) ? a[4] : null); break;
      case 'block_destroy': { const i = NUM(a[0]); if (data.blocks[i]) { hidden.add(i); data.blocks[i].gone = true; worldDirty = true; } break; }
      case 'block_move': {
        const i = NUM(a[0]); if (!data.blocks[i]) break;
        const old = blockMoves.findIndex((q) => q.i === i); if (old >= 0) { blockMoves[old].res(); blockMoves.splice(old, 1); }
        blockMoves.push({ i, x: NUM(a[1]), y: NUM(a[2]), z: NUM(a[3]), sp: Math.max(0.1, NUM(a[4], 40)), res: done }); break;
      }
    }
  }
  function setScore(v) { score = v; refreshUi(); scoreScripts(); }
  function startOld() {
    makeApis(); blockH = []; npcH = []; uiCode = []; errShown = new Set();
    data.blocks.forEach((b, i) => { const f = compileCode(`Блок №${i + 1}`, b.code); if (f) blockH[i] = execCode(`Блок №${i + 1}`, f, blockApis[i]); });
    data.npcs.forEach((n, i) => { const f = compileCode(`Персонаж «${n.name}»`, n.code); if (f) npcH[i] = execCode(`Персонаж «${n.name}»`, f, npcApis[i]); });
    data.ui.forEach((u, i) => { if (u.k === 'button') { const f = compileCode(`Кнопка №${i + 1}`, u.code); if (f) uiCode[i] = f; } });
    data.scripts.forEach((s, i) => { if (s.on === 'py') { const f = compileCode(`Скрипт ${i + 1}`, s.code); if (f) execCode(`Скрипт ${i + 1}`, f, null); } });
  }
  function frameWaiters(dt) {
    gtime += dt;
    if (!waiters.length) return;
    const due = waiters.filter((w) => w.t <= gtime); waiters = waiters.filter((w) => w.t > gtime);
    for (const w of due) w.res();
  }
  function moveBlocks(dt) {
    for (let k = blockMoves.length - 1; k >= 0; k--) {
      const m = blockMoves[k], b = data.blocks[m.i], dx = m.x - b.x, dy = m.y - b.y, dz = m.z - b.z, d = Math.hypot(dx, dy, dz), st = m.sp * dt;
      const ox = b.x, oy = b.y, oz = b.z;
      if (d <= st) { b.x = m.x; b.y = m.y; b.z = m.z; blockMoves.splice(k, 1); m.res(); } else { b.x += dx / d * st; b.y += dy / d * st; b.z += dz / d * st; }
      // игрок, стоящий сверху, едет вместе с блоком
      if (Math.abs(me.x - ox) < b.sx / 2 && Math.abs(me.z - oz) < b.sz / 2 && Math.abs(me.y - (oy + b.sy)) < 0.25) { me.x += b.x - ox; me.y += b.y - oy; me.z += b.z - oz; }
      worldDirty = true; bdirty.add(m.i);
    }
  }
  function npcStep(dt) {
    data.npcs.forEach((n, i) => {
      const s = npcState[i], m = s.mode; let vx = 0, vz = 0, sp = 0;
      if (m) {
        let tx, tz;
        if (m.k === 'follow' || m.k === 'flee') { const q = xzOf(m.t); tx = q[0]; tz = q[1]; }
        else if (m.k === 'goto') { tx = m.x; tz = m.z; m.left -= dt; if (m.left <= 0) { s.mode = null; m.res(); } }
        else if (m.k === 'wander') {
          m.wait -= dt;
          if (m.wait > 0) { tx = s.x; tz = s.z; }
          else { if (!m.goal || Math.hypot(m.goal.x - s.x, m.goal.z - s.z) < 0.3) { m.goal = { x: m.cx + (Math.random() - 0.5) * 2 * m.r, z: m.cz + (Math.random() - 0.5) * 2 * m.r }; m.wait = 0.5 + Math.random() * 2; } tx = m.goal.x; tz = m.goal.z; }
        }
        if (tx !== undefined) {
          const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
          if (m.k === 'flee') { if (d < 20 && d > 0.01) { vx = -dx / d; vz = -dz / d; sp = m.sp; } }
          else if (d > (m.k === 'follow' ? 1.1 : 0.25)) { vx = dx / d; vz = dz / d; sp = m.sp; }
          else if (m.k === 'goto') { s.mode = null; m.res(); }
        }
      }
      s.moving = sp > 0;
      if (s.moving) s.yaw = Math.atan2(vx, vz);
      const bx = s.x, bz = s.z;
      M.step(s, vx * sp, vz * sp, !!s.jumpReq, dt, solids); s.jumpReq = false;
      // уткнулся в стену — перепрыгнуть
      if (sp > 0 && s.ground && Math.hypot(s.x - bx, s.z - bz) < sp * dt * 0.25) s.jumpReq = true;
      if (s.y < -30) { s.x = n.x; s.z = n.z; s.y = 0.05; s.vy = 0; }
    });
  }

  /* ---------- UI на экране ---------- */
  const POSCSS = { tl: 'left:12px;top:70px', tc: 'left:50%;top:70px;transform:translateX(-50%)', tr: 'right:12px;top:14px', ml: 'left:12px;top:50%;transform:translateY(-50%)', mc: 'left:50%;top:50%;transform:translate(-50%,-50%)', mr: 'right:12px;top:50%;transform:translateY(-50%)', bl: 'left:160px;bottom:22px', bc: 'left:50%;bottom:90px;transform:translateX(-50%)', br: 'right:150px;bottom:150px' };
  function buildUi() {
    uiBox.replaceChildren(); uiEls.length = 0;
    data.ui.forEach((u, i) => {
      const e = u.k === 'button' ? h('button', { type: 'button', class: 'ug-btn', onclick: () => { Sound.play('click'); runActs(u.press); if (uiReal[i]) PyHost.send({ t: 'ui', idx: i }); else if (uiCode[i]) callH(execCode(`Кнопка №${i + 1}`, uiCode[i], null), 'on_press'); } }) : h('div', { class: 'ug-text' });
      e.style.cssText = u.x != null && u.y != null ? `left:${u.x}%;top:${u.y}%;transform:translate(-50%,-50%)` : (POSCSS[u.pos] || POSCSS.tl);
      e.style.color = u.k === 'button' ? '' : u.c; if (u.k === 'button') e.style.borderColor = u.c;
      if (u.fs) e.style.fontSize = u.fs + 'px'; if (u.bg) { e.style.background = u.bg; if (u.k !== 'button') e.style.padding = '4px 10px'; e.style.borderRadius = '10px'; }
      uiBox.append(e); uiEls[i] = e;
    });
    refreshUi();
  }
  function refreshUi() { data.ui.forEach((u, i) => { if (uiEls[i]) uiEls[i].textContent = u.k === 'score' ? `${u.text} ${score}` : u.text; }); }

  /* ---------- мир ---------- */
  function rebuild() {
    solids = U.solidsOf(data).filter((s) => s.i === undefined || !hidden.has(s.i));
    statics = U.boxesOf(data, hidden, performance.now() / 1000);
  }
  function npcBoxes(n) {
    const key = JSON.stringify([n.skin, n.parts]);
    if (!avatarCache.has(key)) avatarCache.set(key, [...buildAvatar({ skin: n.skin, shirt: null, pants: null, acc: null, hat: false, glasses: false, colors: DEF_COLORS }), ...(n.parts || []).map((q) => ({ pos: [q.ox, q.oy, q.oz], size: [q.sx, q.sy, q.sz], color: q.c }))]);
    return avatarCache.get(key);
  }
  const near = (b, d) => Math.abs(me.x - b.x) < b.sx / 2 + d && Math.abs(me.z - b.z) < b.sz / 2 + d && me.y < b.y + b.sy + d && me.y + 1.8 > b.y - d;
  function interact(dt) {
    // касания блоков
    data.blocks.forEach((b, i) => {
      if ((!b.touch?.length && !blockH[i]?.on_touch && b.t !== 'check') || hidden.has(i)) return;
      const on = near(b, 0.45);
      if (on && b.t === 'check' && checkAt !== i) { checkAt = i; spawn = [b.x, b.y + b.sy, b.z]; b.c = '#2fd36b'; worldDirty = true; showSay('⛳ Чекпоинт!'); Sound.play('ok'); }
      if (on && !inside.has(i)) { inside.add(i); runActs(b.touch, { block: i }); callH(blockH[i], 'on_touch'); } else if (!on) inside.delete(i);
    });
    // что можно нажать рядом
    actKind = null; actTarget = null; let best = 99;
    data.blocks.forEach((b, i) => { if ((b.press?.length || blockH[i]?.on_press) && !hidden.has(i) && near(b, 1.6)) { const d = Math.hypot(b.x - me.x, b.z - me.z); if (d < best) { best = d; actKind = 'block'; actTarget = i; } } });
    data.npcs.forEach((n, i) => {
      const s = npcState[i], d = Math.hypot(s.x - me.x, s.z - me.z);
      const t = d < 1.1 && Math.abs(me.y - s.y) < 1.8; if (t && !s.touched) callH(npcH[i], 'on_touch'); s.touched = t;
      if ((n.say || n.press?.length || npcH[i]?.on_press) && d < 2.8 && d < best && Math.abs(me.y - s.y) < 2) { best = d; actKind = 'npc'; actTarget = i; }
    });
    actBtn.hidden = !actKind;
    if (actKind) actBtn.textContent = actKind === 'npc' ? `💬 ${data.npcs[actTarget].name}` : 'Нажать';
  }
  function press() {
    if (!actKind) return;
    if (actKind === 'npc') { const n = data.npcs[actTarget]; if (n.say) showSay(`${n.name}: ${n.say}`); runActs(n.press); callH(npcH[actTarget], 'on_press'); }
    else { runActs(data.blocks[actTarget].press, { block: actTarget }); callH(blockH[actTarget], 'on_press'); }
  }

  /* ---------- шаг и рисование ---------- */
  function step(dt) {
    let ix = joy.x, iy = joy.y;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1; if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1; if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    const len = Math.hypot(ix, iy); if (len > 1) { ix /= len; iy /= len; }
    const jumping = jumpHeld || keys.has('Space') || keys.has('Enter');
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    me.moving = len > 0.1; me.yaw = camYaw;
    M.step(me, (-c * ix - s * iy) * mySpeed, (s * ix - c * iy) * mySpeed, jumping, dt, solids);
    if (me.y < -30) respawn();
    npcStep(dt);
  }
  // камера позади своего персонажа; перед стеной подъезжает ближе
  function behind(head, dir, far) {
    let ok = 0.3;
    for (let d = 0.6; d <= far; d += 0.3) {
      const p = [head[0] - dir[0] * d, head[1] - dir[1] * d, head[2] - dir[2] * d];
      if (p[1] < 0.2 || solids.some((s) => Math.abs(p[0] - s.pos[0]) < s.size[0] / 2 + 0.15 && Math.abs(p[1] - s.pos[1]) < s.size[1] / 2 + 0.15 && Math.abs(p[2] - s.pos[2]) < s.size[2] / 2 + 0.15)) break;
      ok = d;
    }
    return ok;
  }
  function draw(dt) {
    const cp = Math.cos(camPitch), dir = [Math.sin(camYaw) * cp, -Math.sin(camPitch), Math.cos(camYaw) * cp];
    const hero = data.hero, third = hero && hero.view !== 'first', sc0 = hero?.scale || 1;
    let eye = [me.x, me.y + 1.6 * sc0, me.z];
    if (third) { const d = behind(eye, dir, 4 + 2 * sc0); eye = [eye[0] - dir[0] * d, eye[1] - dir[1] * d + 0.3, eye[2] - dir[2] * d]; }
    const project = r.begin(eye, [eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2]], Math.min(1.25, Math.max(0.75, canvas.clientWidth / canvas.clientHeight * 1.6)), 0.1);
    if (!project) return;
    const near90 = (b) => Math.abs(b.pos[0] - me.x) < 90 && Math.abs(b.pos[2] - me.z) < 90;
    for (const b of statics) if (b.alpha == null && near90(b)) r.box(b);
    if (third) { animate(me.pose ||= createPose(), dt, { moving: me.moving, ground: me.ground, vy: me.vy || 0 }); r.avatar(npcBoxes(hero), me.x, me.y + me.pose.bob * sc0, me.z, me.yaw, SCALE * sc0, me.pose); }
    data.npcs.forEach((n, i) => {
      const s = npcState[i], sc = n.scale || 1; animate(s.pose, dt, { moving: s.moving, ground: s.ground, vy: s.vy || 0 });
      r.avatar(npcBoxes(n), s.x, s.y + s.pose.bob * sc, s.z, s.yaw, SCALE * sc, s.pose);
      const at = project([s.x, s.y + 2.35 * sc, s.z]); const t = s.tag;
      if (at && Math.hypot(s.x - me.x, s.z - me.z) < NAME_DISTANCE) { t.hidden = false; t.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`; } else t.hidden = true;
    });
    const k = Math.min(1, dt * 14);
    for (const p of others.values()) {
      const to = p.to;
      if (Math.hypot(to.x - p.x, to.y - p.y, to.z - p.z) > 8) Object.assign(p, { x: to.x, y: to.y, z: to.z });
      p.x += (to.x - p.x) * k; p.y += (to.y - p.y) * k; p.z += (to.z - p.z) * k;
      p.yaw += Math.atan2(Math.sin(to.yaw - p.yaw), Math.cos(to.yaw - p.yaw)) * k;
      animate(p.pose, dt, to);
      r.avatar(hero ? npcBoxes(hero) : p.boxes, p.x, p.y + p.pose.bob * sc0, p.z, p.yaw, SCALE * sc0, p.pose);
      const at = project([p.x, p.y + 2.35, p.z]);
      if (at && Math.hypot(p.x - me.x, p.z - me.z) < NAME_DISTANCE) { p.tag.hidden = false; p.tag.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`; } else p.tag.hidden = true;
    }
    for (const b of statics) if (b.alpha != null && near90(b)) r.box(b);
  }
  function loop(stamp) {
    if (!active) return;
    const dt = Math.max(0, Math.min(0.1, (stamp - last) / 1000)); last = stamp; acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    if (stamp - staticAt > 66) { staticAt = stamp; statics = U.boxesOf(data, hidden, stamp / 1000); }
    refreshPlayers(); frameWaiters(dt); moveBlocks(dt); fallBlocks(dt);
    if (worldDirty) { worldDirty = false; rebuild(); }
    interact(dt); draw(dt);
    frame = requestAnimationFrame(loop);
  }

  /* ---------- сеть ---------- */
  const state = () => ({ x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), vy: +me.vy.toFixed(1), moving: me.moving, ground: me.ground });
  const sendWs = (d) => { if (ws?.readyState === 1) ws.send(JSON.stringify(d)); };
  function removePlayer(id) { others.get(id)?.tag.remove(); others.delete(id); }
  function addPlayer(p) {
    removePlayer(p.id);
    const tag = h('span', {}, p.nick); tag.hidden = true; tags.append(tag);
    others.set(p.id, { ...p.state, to: p.state, pose: createPose(), tag, nick: p.nick, bot: !!p.b, avatar: p.avatar, since: Date.now() - (p.ago || 0), boxes: buildAvatar(p.avatar) });
  }
  function applyCmd(c, a) {
    const n = (i) => (Number.isFinite(+a?.[i]) ? Math.max(-1000, Math.min(1000, +a[i])) : 0);
    if (c === 'teleport') Object.assign(me, { x: n(0), y: n(1), z: n(2), vy: 0 });
    else if (c === 'kill') { respawn(); Sound.play('lose'); }
    else if (c === 'launch') { me.vy = n(0); me.ground = false; }
    else if (c === 'say') showSay(String(a?.[0] ?? '').slice(0, 80));
    else if (c === 'speed') mySpeed = Math.min(20, Math.max(0, n(0)));
    else if (c === 'score') setScore(n(0));
    else if (c === 'damage') hurt(n(0));
    else if (c === 'heal') hurt(-n(0));
    else if (c === 'jump') setJump(n(0));
    else if (c === 'gravity') setGrav(n(0));
  }
  function connect() {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws');
    ws.onopen = () => sendWs({ type: 'join', room: 'game', gid: opts.game.id, token: opts.token, state: state() });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'welcome') { myId = m.id; m.players.forEach(addPlayer); }
      else if (m.type === 'join') addPlayer(m.player);
      else if (m.type === 'leave') removePlayer(m.id);
      else if (m.type === 'cmd') applyCmd(m.c, m.a);
      else if (m.type === 'states') for (const [id, st] of m.list) { const o = others.get(id); if (o) o.to = st; }
    };
    ws.onclose = (e) => {
      if (!active) return;
      if (e.code === 4010 || e.code === 4003) { opts.notify(e.code === 4010 ? 'Игру убрали или админ закрыл тебе доступ' : 'Сервер игры переполнен'); leave(true); return; }
      retryTimer = setTimeout(connect, 2000);
    };
  }

  /* ---------- запуск и выход ---------- */
  function showLoader(text, ms, done) {
    loaderText.textContent = text; loader.hidden = false; bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = `load ${ms / 1000}s linear forwards`;
    loadTimer = setTimeout(() => { loader.hidden = true; done(); }, ms);
  }
  // options: { local, data, game, token, nick, avatar, settings, notify, onSettings, onStop }
  function start(options) {
    if (busy || active) return;
    if (!root) build();
    r ||= createRenderer(canvas);
    if (!r) return options.notify('Этот браузер не поддерживает 3D (WebGL)');
    opts = options; data = structuredClone(options.data); data.npcs ||= []; data.ui ||= []; data.scripts ||= []; data.blocks.forEach((b) => { b.code ||= ''; });
    busy = true; root.hidden = false; menu.hide(); joinedAt = Date.now();
    document.activeElement?.blur(); history.pushState({ ugc: true }, '');
    if (!document.fullscreenElement) root.requestFullscreen?.().catch(() => {});
    root.style.background = data.sky; r.tint = U.LIGHTS[data.light]?.tint;
    showLoader('Загрузка…', options.local ? 1200 : 3000, () => {
      busy = false; active = true; score = 0; health = 100; showHp(); hidden = new Set(data.blocks.flatMap((b, i) => (b.vis === false ? [i] : []))); inside = new Set(); firedScore.clear(); runId++;
      spawn = U.spawnOf(data); me = { x: spawn[0], y: spawn[1] + 0.2, z: spawn[2], vy: 0, ground: true, moving: false, yaw: 0 };
      camYaw = 0; camPitch = 0.1; dropStick(); keys.clear(); jumpHeld = false; sayEl.hidden = winEl.hidden = actBtn.hidden = true;
      tags.replaceChildren(); npcState.length = 0;
      data.npcs.forEach((n) => { const tag = h('span', {}, n.name); tag.hidden = true; tags.append(tag); npcState.push({ x: n.x, y: 0.05, z: n.z, vy: 0, ground: true, yaw: 0, pose: createPose(), moving: false, mode: n.walk ? { k: 'wander', r: 4, sp: 1.4, cx: n.x, cz: n.z, wait: 0, goal: null } : null, tag }); });
      checkAt = -1; mySpeed = SPEED; remoteApis = new Map(); gtime = 0; waiters = []; blockMoves = []; worldDirty = false; rebuild(); buildUi(); startScripts(); startPy();
      if (!options.local) { connect(); sendTimer = setInterval(() => sendWs({ type: 'state', state: state() }), 66); }
      last = performance.now(); acc = 0; frame = requestAnimationFrame(loop);
    });
  }
  function disconnect() {
    active = false; cancelAnimationFrame(frame); clearInterval(sendTimer); clearTimeout(retryTimer); runId++; waiters = []; blockMoves = []; stopReal();
    for (const t of timers) { clearTimeout(t); clearInterval(t); } timers = [];
    ws?.close(); ws = null; [...others.keys()].forEach(removePlayer);
  }
  function close() {
    busy = false; loader.hidden = true; root.style.background = ''; root.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    opts.onStop?.();
  }
  function leave(quick) {
    if (!active) return;
    disconnect(); busy = true; menu.hide();
    showLoader('Выходим из игры…', quick || opts.local ? 600 : 3000, () => { close(); history.back(); });
  }
  function stop() { if (!root || root.hidden) return; clearTimeout(loadTimer); disconnect(); close(); }
  return { start, stop, debug: () => ({ me, others, data, score, hidden, health, npcState, actKind, teleport: (x, y, z) => Object.assign(me, { x, y, z, vy: 0 }), setCam: (y, p) => { camYaw = y; camPitch = p; }, runActs, press }) };
})();
