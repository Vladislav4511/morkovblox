/* Тюряга и Бандиты: от первого лица. Меню — серая комната, раунд — тюрьма */
const Jail = (() => {
  const $ = (s) => document.querySelector(s);
  const root = $('#jail'), canvas = $('#jworld'), tags = $('#jtags'), loader = $('#jloader');
  const SCALE = 0.34, STEP = 1 / 120, LOADING = 3000, NAME_DISTANCE = 9;
  const M = JailMap;

  let r = null, active = false, busy = false, frame = 0, last = 0, acc = 0;
  let me, camYaw = 0, camPitch = 0.1, myId = 0, joinedAt = Date.now(), ws = null, sendTimer, retryTimer, loadTimer, timeShift = 0, opts;
  let J = null, scene = 'menu', open = M.doors.map(() => false), scareUntil = 0, bannerT = 0, tenseOn = false;
  const others = new Map(), keys = new Set(), joy = { id: null, x: 0, y: 0 };
  let jumpHeld = false;
  const now = () => Date.now() + timeShift;
  const role = () => J?.roles?.[myId] || 'wait';
  const inRound = () => J?.phase === 'round' && (role() === 'cop' || role() === 'bandit');

  /* ---------- форма: полицейская и бандитская только в раунде ---------- */
  const blank = (n) => Array(n).fill('');
  const stripes = (rows, h) => { const g = []; for (let y = 0; y < rows; y++) for (let x = 0; x < 16; x++) g.push(Math.floor(y / 2) % 2 ? '#f2f2f2' : '#141414'); return g; };
  const copShirt = (() => { const g = blank(256); for (const [x, y] of [[10, 5], [11, 5], [10, 6], [11, 6]]) g[y * 16 + x] = '#f2c12e'; for (let y = 2; y < 9; y++) g[y * 16 + 7] = '#10131a'; return g; })();
  const copCap = (() => { const g = blank(16 * 8); for (const [x, y] of [[7, 3], [8, 3], [7, 4], [8, 4]]) g[y * 16 + x] = '#f2c12e'; return g; })();
  const DESIGNS = {
    c_cop_s: { id: 'c_cop_s', kind: 'shirt', base: '#1f48a8', grid: copShirt },
    c_cop_p: { id: 'c_cop_p', kind: 'pants', base: '#16285c', len: 'long', grid: blank(256) },
    c_cop_h: { id: 'c_cop_h', kind: 'acc', place: 'cap', base: '#16285c', grid: copCap },
    c_ban_s: { id: 'c_ban_s', kind: 'shirt', base: '#f2f2f2', grid: stripes(16), back: stripes(16), left: stripes(16), right: stripes(16) },
    c_ban_p: { id: 'c_ban_p', kind: 'pants', base: '#f2f2f2', len: 'long', grid: stripes(16), back: stripes(16), left: stripes(16), right: stripes(16) }
  };
  function uniform(avatar, rl) {
    if (rl !== 'cop' && rl !== 'bandit') return buildAvatar(avatar);
    const cop = rl === 'cop';
    return buildAvatar({ ...avatar, shirt: cop ? 'c_cop_s' : 'c_ban_s', pants: cop ? 'c_cop_p' : 'c_ban_p', acc: cop ? 'c_cop_h' : null, hat: false, glasses: false, designs: DESIGNS });
  }

  /* ---------- состояние сервера ---------- */
  function onJail(m) {
    const was = J, wasRound = inRound();
    J = m; timeShift = m.now - Date.now(); open = m.doors.slice();
    for (const [id, p] of others) rebuild(id, p);
    if (!wasRound && inRound()) enterRound();
    else if (wasRound && !inRound()) leaveRound();
    if (was?.phase !== m.phase) {
      if (m.phase === 'roulette') showRoulette();
      if (m.phase === 'mapsel') showMapSel();
      if (m.phase === 'end') showEnd();
    }
    $('#jcode').textContent = m.code;
    tense(!!(m.tense && inRound()));
    hud();
  }
  function rebuild(id, p) { p.boxes = uniform(p.avatar, J?.phase === 'round' ? J.roles[id] : 'wait'); p.role = J?.roles?.[id]; }
  function enterRound() {
    const sp = J.spawns[myId] || M.CELL_SPAWN[0];
    me = { x: sp[0], y: sp[1], z: sp[2], vy: 0, ground: true, moving: false, yaw: 0 };
    root.style.background = J.map === 'street' ? '#86bfe9' : '';
    scene = 'jail'; camYaw = role() === 'cop' ? Math.PI / 2 : Math.PI; camPitch = 0.05;
    $('#jbanner').textContent = role() === 'cop' ? 'Ты — Полицейский' : 'Ты — Бандит';
    $('#jbanner').hidden = false; bannerT = 3.2;
    $('#jhot').hidden = role() !== 'cop';
    $('#jroul').hidden = true;
  }
  function leaveRound() {
    root.style.background = '';
    scene = 'menu'; $('#jhot').hidden = true;
    const mm = M.MENU;
    me = { x: mm.x0 + Math.random() * (mm.x1 - mm.x0), y: 0, z: mm.z0 + Math.random() * (mm.z1 - mm.z0), vy: 0, ground: true, moving: false, yaw: 0 };
    camYaw = Math.atan2(70 - me.x, -me.z); camPitch = 0.1;
  }
  function tense(on) { if (on !== tenseOn) { tenseOn = on; Sound.tense(on); } }

  /* ---------- рулетка ---------- */
  let roulT = 0;
  function showRoulette() {
    const names = J.names.length ? J.names : [{ id: J.pick, nick: '?' }];
    const idx = Math.max(0, names.findIndex((n) => n.id === J.pick));
    const N = 26 + names.length, start = ((idx - N) % names.length + names.length * 40) % names.length;
    $('#jroul').hidden = false; $('#jbanner').hidden = true;
    $('#jroul small').textContent = 'Полицейский:';
    const el = $('#jrname'), t0 = now(), dur = Math.max(1500, J.until - t0 - 600);
    clearInterval(roulT);
    let lastI = -1;
    roulT = setInterval(() => {
      const u = Math.min(1, (now() - t0) / dur), e = 1 - (1 - u) ** 3, i = Math.floor(N * e);
      if (i !== lastI) { lastI = i; el.textContent = names[(start + i) % names.length].nick; Sound.play('click'); }
      el.classList.toggle('win', u >= 1);
      if (u >= 1 || !active) clearInterval(roulT);
    }, 60);
  }
  const MAPN = { prison: 'Полицейский участок', street: 'Полицейская улица' };
  function showMapSel() {
    clearInterval(roulT);
    const names = ['prison', 'street'], target = names.indexOf(J.map);
    $('#jroul').hidden = false; $('#jbanner').hidden = true; $('#jroul small').textContent = 'Карта:';
    const el = $('#jrname'), t0 = now(), dur = Math.max(1200, J.until - t0 - 500), N = 8 + target;
    let lastI = -1; el.classList.remove('win');
    roulT = setInterval(() => {
      const u = Math.min(1, (now() - t0) / dur), e = 1 - (1 - u) ** 3, i = Math.floor(N * e);
      if (i !== lastI) { lastI = i; el.textContent = MAPN[names[i % 2]]; Sound.play('click'); }
      el.classList.toggle('win', u >= 1);
      if (u >= 1 || !active) clearInterval(roulT);
    }, 90);
  }
  function showEnd() {
    clearInterval(roulT); $('#jroul').hidden = true;
    const win = J.result === 'police';
    const mine = role();
    $('#jend').textContent = win ? 'Полицейский поймал всех!' : 'Бандиты ускользнули!';
    $('#jend').hidden = false;
    setTimeout(() => $('#jend').hidden = true, 4800);
  }

  /* ---------- интерфейс ---------- */
  const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function hud() {
    const el = $('#jtimer');
    if (!J) return;
    let txt = '';
    if (J.phase === 'lobby') txt = `Ждём игроков: ${J.total}/${J.need}`;
    else if (J.phase === 'countdown') txt = `Начало через ${fmt(J.until - now())}`;
    else if (J.phase === 'roulette') txt = 'Выбираем полицейского…';
    else if (J.phase === 'mapsel') txt = 'Выбираем карту…';
    else if (J.phase === 'round' && inRound()) txt = fmt(J.until - now());
    else if (J.phase === 'round') txt = 'Идёт раунд, ждём…';
    else if (J.phase === 'end') txt = 'Раунд окончен';
    el.textContent = txt;
    el.classList.toggle('tense', !!(J.tense && inRound()));
  }
  setInterval(() => { if (active) hud(); }, 250);

  /* ---------- физика ---------- */
  const curReg = () => (scene === 'menu' ? 'm' : J?.map === 'street' ? 's' : 'p');
  const solidsNow = () => M.allSolids(open, curReg());
  function step(dt) {
    let ix = joy.x, iy = joy.y;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    const jumping = jumpHeld || keys.has('Space') || keys.has('Enter') || keys.has('NumpadEnter');
    const speed = role() === 'cop' && scene === 'jail' ? M.COP_SPEED : M.SPEED;
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    const vx = (-c * ix - s * iy) * speed, vz = (s * ix - c * iy) * speed;
    me.moving = len > 0.1; me.yaw = camYaw;
    M.step(me, vx, vz, jumping, dt, solidsNow());
    // сквозь других не пройти
    for (const o of others.values()) {
      if (!visible(o) || Math.abs(me.y - o.y) >= M.HEIGHT * 0.9) continue;
      let dx = me.x - o.x, dz = me.z - o.z, d = Math.hypot(dx, dz);
      const min = M.HALF * 2;
      if (d >= min) continue;
      if (d < 0.001) { dx = 1; dz = 0; d = 1; }
      const k = Math.min(min - d, 0.3) / d;
      me.x += dx * k; me.z += dz * k;
    }
    if (me.y < -9) { // провалился мимо пола: вернём на место
      const sp = scene === 'jail' ? (J.spawns[myId] || M.CELL_SPAWN[0]) : [M.MENU.x0, 0, 0];
      Object.assign(me, { x: sp[0], y: sp[1], z: sp[2], vy: 0 });
    }
  }
  // кого видим сейчас: в тюрьме только участников раунда, в меню — тех, кто в меню
  function visible(o) {
    if (scene === 'jail') return o.x < 40 && (o.role === 'cop' || o.role === 'bandit');
    return o.x > 40;
  }

  /* ---------- кнопка действия ---------- */
  let actKind = null, actTarget = null, lastCatch = null;
  function updateAct() {
    const btn = $('#jact');
    actKind = null; actTarget = null;
    if (scene === 'jail' && inRound()) {
      if (role() === 'cop') {
        let best = lastCatch && now() - lastCatch.t < 600 ? 2.5 : 1.7, tg = null;
        for (const [id, o] of others) if (o.role === 'bandit' && Math.abs(o.y - me.y) < 1.8) { const d = Math.hypot(o.x - me.x, o.z - me.z); if (d < best) { best = d; tg = id; } }
        if (tg !== null) { actKind = 'catch'; actTarget = tg; lastCatch = { id: tg, t: now() }; }
      }
      if (!actKind) {
        let best = 2.6, ti = -1;
        M.doors.forEach((d, i) => { if (M.doorReg[i] !== curReg()) return; const dd = Math.hypot(d.x - me.x, d.z - me.z); if (dd < best && Math.abs(me.y) < 1.5) { best = dd; ti = i; } });
        if (ti >= 0) { actKind = 'door'; actTarget = ti; }
      }
    }
    btn.hidden = !actKind;
    if (actKind) btn.textContent = actKind === 'catch' ? 'Поймать' : open[actTarget] ? 'Закрыть' : 'Открыть';
  }
  $('#jact').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (!actKind) return;
    if (actKind === 'catch') sendWs({ type: 'catch', id: actTarget });
    else sendWs({ type: 'door', i: actTarget });
    Sound.play('click');
  });

  /* ---------- рисование ---------- */
  function drawDoors() {
    const reg = curReg();
    M.doors.forEach((d, i) => {
      if (M.doorReg[i] !== reg) return;
      const b = M.doorBoxes[i];
      if (!open[i]) return r.box(b);
      const sh = d.axis === 'x' ? { pos: [d.x + d.w * 0.95, b.pos[1], d.z + 0.3], size: [d.w, b.size[1], 0.12], color: b.color } : { pos: [d.x + 0.3, b.pos[1], d.z + d.w * 0.95], size: [0.12, b.size[1], d.w], color: b.color };
      r.box(sh);
    });
  }
  function draw(dt) {
    const eye = [me.x, me.y + 1.6, me.z], cosP = Math.cos(camPitch);
    const target = [eye[0] + Math.sin(camYaw) * cosP, eye[1] - Math.sin(camPitch), eye[2] + Math.cos(camYaw) * cosP];
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const project = r.begin(eye, target, Math.min(1.25, Math.max(0.75, aspect * 1.6)), 0.1);
    if (!project) return;
    const inMenu = scene === 'menu';
    const reg = curReg();
    for (const b of M.regSol[reg]) if (!b.hidden) r.box(b);
    for (const b of M.decor) if (M.region(b) === reg) r.box(b);
    if (!inMenu) drawDoors();
    const k = Math.min(1, dt * 14);
    for (const p of others.values()) {
      const to = p.to;
      if (Math.hypot(to.x - p.x, to.y - p.y, to.z - p.z) > 8) Object.assign(p, { x: to.x, y: to.y, z: to.z });
      p.x += (to.x - p.x) * k; p.y += (to.y - p.y) * k; p.z += (to.z - p.z) * k;
      p.yaw += Math.atan2(Math.sin(to.yaw - p.yaw), Math.cos(to.yaw - p.yaw)) * k;
      animate(p.pose, dt, to);
      const vis = visible(p);
      p.tag.hidden = true;
      if (!vis) continue;
      r.avatar(p.boxes, p.x, p.y + p.pose.bob, p.z, p.yaw, SCALE, p.pose);
      if (inMenu && Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) < NAME_DISTANCE) { // ники только в меню: в раунде они бы выдавали, кто за стеной
        const at = project([p.x, p.y + 2.35, p.z]);
        if (at) { p.tag.hidden = false; p.tag.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`; }
      }
    }
  }
  function loop(stamp) {
    if (!active) return;
    const dt = Math.max(0, Math.min(0.1, (stamp - last) / 1000));
    last = stamp; acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    if (bannerT > 0 && (bannerT -= dt) <= 0) $('#jbanner').hidden = true;
    updateAct();
    draw(dt);
    frame = requestAnimationFrame(loop);
  }

  /* ---------- сеть ---------- */
  const state = () => ({ x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), vy: +me.vy.toFixed(1), moving: me.moving, ground: me.ground });
  const sendWs = (data) => { if (ws?.readyState === 1) ws.send(JSON.stringify(data)); };
  function removePlayer(id) { others.get(id)?.tag.remove(); others.delete(id); }
  function addPlayer(p) {
    removePlayer(p.id);
    const tag = document.createElement('span'); tag.textContent = p.nick; tag.hidden = true; tags.append(tag);
    const o = { ...p.state, to: p.state, pose: createPose(), tag, nick: p.nick, avatar: p.avatar, since: Date.now() - (p.ago || 0), role: 'wait' };
    others.set(p.id, o); rebuild(p.id, o);
  }
  function connect() {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws');
    ws.onopen = () => sendWs({ type: 'join', room: 'jail', token: opts.token, state: state() });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'welcome') { timeShift = m.now - Date.now(); myId = m.id; m.players.forEach(addPlayer); if (m.jail) onJail(m.jail); }
      else if (m.type === 'join') addPlayer(m.player);
      else if (m.type === 'leave') removePlayer(m.id);
      else if (m.type === 'states') for (const [id, s] of m.list) { const p = others.get(id); if (p) p.to = s; }
      else if (m.type === 'jail') onJail(m);
      else if (m.type === 'door') { open[m.i] = m.open; if (J) J.doors[m.i] = m.open; }
      else if (m.type === 'caught') scare(m.by);
    };
    ws.onclose = (e) => {
      [...others.keys()].forEach(removePlayer);
      if (!active) return;
      if (e.code === 4010) { leave(); return; }
      if (e.code === 4001) return opts.notify('Ты зашёл в игру с другого устройства');
      retryTimer = setTimeout(connect, 2000);
    };
  }
  function scare() {
    $('#jscare').hidden = false; Sound.play('scare');
    scareUntil = Date.now() + 2300;
    setTimeout(() => { $('#jscare').hidden = true; }, 2300);
  }

  /* ---------- управление ---------- */
  const GAME_KEYS = /^(Key[WASD]|Arrow|Space|Enter|NumpadEnter|KeyE)/;
  addEventListener('keydown', (e) => {
    if (root.hidden || !GAME_KEYS.test(e.code)) return;
    e.preventDefault();
    if (e.code === 'KeyE' && actKind) { sendWs(actKind === 'catch' ? { type: 'catch', id: actTarget } : { type: 'door', i: actTarget }); return; }
    if (active) keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const stick = $('#jstick'), knob = $('#jknob');
  function moveStick(e) {
    const rect = stick.getBoundingClientRect(), R = rect.width / 2;
    let x = (e.clientX - rect.left - R) / (R * 0.7), y = (e.clientY - rect.top - R) / (R * 0.7);
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    joy.x = x; joy.y = y; knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
  }
  function dropStick() { joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; }
  const pts = new Map();
  function releaseAll() { pts.clear(); dropStick(); jumpHeld = false; }
  root.addEventListener('pointerdown', (e) => {
    if (!active) return;
    const kind = e.target.closest('#jstick') ? 'stick' : e.target.closest('#jjump') ? 'jump'
      : e.target.closest('button, .card, input, label, a, .gmenu, .gm-edit') ? null : 'look';
    if (!kind) return;
    pts.set(e.pointerId, { kind, x: e.clientX, y: e.clientY });
    if (kind === 'stick') { joy.id = e.pointerId; moveStick(e); } else if (kind === 'jump') jumpHeld = true;
  });
  addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p || !active) return;
    if (p.kind === 'stick') moveStick(e);
    else if (p.kind === 'look') {
      const k = 0.006 * opts.settings.sensitivity;
      camYaw -= (e.clientX - p.x) * k; camPitch = Math.min(1.35, Math.max(-1.35, camPitch + (e.clientY - p.y) * k));
      p.x = e.clientX; p.y = e.clientY;
    }
  });
  const release = (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    pts.delete(e.pointerId);
    if (p.kind === 'stick') dropStick(); else if (p.kind === 'jump') jumpHeld = [...pts.values()].some((q) => q.kind === 'jump');
  };
  addEventListener('pointerup', release); addEventListener('pointercancel', release); addEventListener('blur', releaseAll);
  root.oncontextmenu = (e) => e.preventDefault();

  function fullscreen() { if (!document.fullscreenElement) root.requestFullscreen?.().catch(() => {}); }
  root.addEventListener('pointerup', () => { if (active) fullscreen(); });
  addEventListener('popstate', () => { if (!root.hidden) history.pushState({ jail: true }, ''); });
  function showLoader(text, done) {
    $('#jloaderText').textContent = text; loader.hidden = false;
    const bar = $('#jbar'); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    loadTimer = setTimeout(() => { loader.hidden = true; done(); }, LOADING);
  }

  const menu = GameMenu.mount({
    root, gear: $('#jgear'), name: 'jail', code: () => J?.code || '',
    controls: [{ sel: '#jstick', label: 'Джойстик' }, { sel: '#jjump', label: 'Прыжок' }, { sel: '#jact', label: 'Действие' }],
    settings: () => opts.settings, onSettings: () => opts.onSettings(), onQuit: () => leave(),
    players: () => [{ nick: opts.nick, avatar: opts.avatar, since: joinedAt }, ...[...others.values()].map((p) => ({ nick: p.nick, avatar: p.avatar, since: p.since }))]
  });

  function start(options) {
    if (busy || active) return;
    r ||= createRenderer(canvas);
    if (!r) return options.notify('Этот браузер не поддерживает 3D (WebGL)');
    opts = options; busy = true;
    root.hidden = false; menu.hide(); joinedAt = Date.now();
    for (const id of ['#jbanner', '#jroul', '#jend', '#jscare', '#jhot', '#jact']) $(id).hidden = true;
    document.activeElement?.blur();
    history.pushState({ jail: true }, '');
    fullscreen();
    showLoader('Загрузка…', () => {
      busy = false; active = true; J = null; scene = 'menu';
      const mm = M.MENU;
      me = { x: mm.x0 + Math.random() * (mm.x1 - mm.x0), y: 0, z: mm.z0 + Math.random() * (mm.z1 - mm.z0), vy: 0, ground: true, moving: false, yaw: 0 };
      camYaw = Math.atan2(70 - me.x, -me.z); camPitch = 0.1; dropStick(); keys.clear(); jumpHeld = false;
      connect();
      sendTimer = setInterval(() => sendWs({ type: 'state', state: state() }), 66);
      last = performance.now(); acc = 0;
      frame = requestAnimationFrame(loop);
    });
  }
  function disconnect() {
    active = false; cancelAnimationFrame(frame); clearInterval(sendTimer); clearTimeout(retryTimer); clearInterval(roulT);
    tense(false);
    ws?.close(); ws = null; [...others.keys()].forEach(removePlayer);
  }
  function close() {
    busy = false; loader.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    root.style.background = ''; root.hidden = true; opts.onStop?.();
  }
  function leave() {
    if (!active) return;
    disconnect(); busy = true; menu.hide();
    showLoader('Выходим из игры…', () => { close(); history.back(); });
  }
  function stop() { if (root.hidden) return; clearTimeout(loadTimer); disconnect(); close(); }

  return { start, stop, debug: () => ({ scare, me, others, J, scene, open, role: role(), myId, camYaw, setCam: (y, p) => { camYaw = y; camPitch = p; }, teleport: (x, y, z) => { Object.assign(me, { x, y, z, vy: 0 }); } }) };
})();
