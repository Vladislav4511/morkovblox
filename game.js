/* Обби от первого лица. Все, кто зашёл в игру, видят друг друга */
const Obby = (() => {
  const $ = (s) => document.querySelector(s);
  const root = $('#obby'), canvas = $('#world'), tags = $('#tags'), loader = $('#loader');
  const SCALE = 0.34, HALF = 0.36, HEIGHT = 1.8, SPEED = 6, JUMP = 8.5, GRAVITY = 24, STEP = 1 / 120;
  const LOADING = 3000, NAME_DISTANCE = 9; // ник виден только вблизи

  let r = null, active = false, busy = false, frame = 0, last = 0, acc = 0, me, camYaw, camPitch, won, cp;
  let joinedAt = Date.now(), ws = null, sendTimer, retryTimer, loadTimer, noteTimer, timeShift = 0, opts;
  const others = new Map(), keys = new Set(), joy = { id: null, x: 0, y: 0 };
  let jumpHeld = false, look = null;
  const now = () => (Date.now() + timeShift) / 1000; // общее время, чтобы препятствия совпадали у всех

  // полоска пути: зелёная часть растёт с каждым пройденным участком
  const LEVEL_Z = [0, 55, 92, 121, 157, 172, 206.5, 243, 310.4];
  let fly = null; // полёт с зелёного блока
  function progress() {
    let i = LEVEL_Z.findIndex((z, k) => k > 0 && me.z < z); if (i < 0) i = LEVEL_Z.length - 1;
    const lo = LEVEL_Z[i - 1], hi = LEVEL_Z[i];
    const v = (i - 1 + Math.max(0, Math.min(1, (me.z - lo) / (hi - lo)))) / (LEVEL_Z.length - 1);
    return won ? 1 : v;
  }
  let lastPct = -1, lastLvl = 0;
  function hud() {
    const pct = Math.round(progress() * 100);
    if (pct !== lastPct) { lastPct = pct; $('#lvfill').style.width = pct + '%'; }
    const lvl = Level.checkpoints[cp]?.level ?? 1;
    if (lvl !== lastLvl) { lastLvl = lvl; $('#lvtext').textContent = 'Уровень ' + lvl; }
  }
  function note(text) {
    $('#note').textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => $('#note').textContent = '', 1600);
  }
  function respawn() {
    const c = Level.checkpoints[cp];
    const spread = cp === 0 ? 6 : 2;
    fly = null;
    me = { x: c.x + (Math.random() - 0.5) * spread, y: c.y, z: c.z, vy: 0, yaw: 0, ground: true, moving: false, slide: 0 };
    camYaw = 0; camPitch = 0.22;
    hud();
  }
  function restart() { cp = 0; won = false; $('#win').hidden = true; respawn(); }
  function die(text) { note(text); respawn(); }

  /* ---------- Физика ---------- */
  const hit = (b) =>
    Math.abs(me.x - b.pos[0]) < HALF + b.size[0]/2 &&
    Math.abs(me.z - b.pos[2]) < HALF + b.size[2]/2 &&
    me.y < b.pos[1] + b.size[1]/2 - 1e-4 && me.y + HEIGHT > b.pos[1] - b.size[1]/2 + 1e-4;

  function spinnerHit(t) {
    const s = Level.spinner, a = Level.spinnerAngle(t), dx = me.x - s.x, dz = me.z - s.z;
    const along = dx * Math.cos(a) - dz * Math.sin(a), side = dx * Math.sin(a) + dz * Math.cos(a);
    return Math.abs(along) < s.length/2 && Math.abs(side) < 0.25 + HALF * 0.8 && me.y < s.y + 0.75 && me.y + HEIGHT > s.y + 0.25;
  }

  function step(dt, t) {
    let ix = joy.x, iy = joy.y;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    const jumping = jumpHeld || keys.has('Space') || keys.has('Enter') || keys.has('NumpadEnter');

    if (fly) { // летим: вперёд несёт само, ты только рулишь вбок
      const F = Level.fly, sn = Math.sin(camYaw), cs = Math.cos(camYaw);
      me.x = Math.max(-F.xmax, Math.min(F.xmax, me.x + (-cs * ix - sn * iy) * F.steer * dt));
      me.z += F.speed * dt;
      const u = Math.max(0, Math.min(1, (me.z - F.z0) / 6)), e = u * u * (3 - 2 * u);
      me.y = Level.pad.top + (F.alt - Level.pad.top) * e;
      me.vy = 0; me.ground = false; me.moving = true; me.yaw = camYaw; me.slide = 0;
      if (Level.air.some(hit)) return die('Врезался в чёрный блок!');
      if (me.z >= F.z1) { fly = null; me.vy = 0; }
      hud();
      return;
    }
    const w = Level.water, ramp = Level.ramp;
    const swimming = Math.abs(me.x) < w.x && me.z > w.z0 && me.z < w.z1 && me.y < w.surface - 0.2;
    const speed = swimming ? 3.8 : SPEED;
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    let vx = (-c * ix - s * iy) * speed, vz = (s * ix - c * iy) * speed;
    if (me.slide) vz = me.slide; // на горке несёт вперёд, можно только рулить
    me.moving = len > 0.1;
    me.yaw = camYaw;

    me.jumpT = Math.max(0, (me.jumpT || 0) - dt);
    if (swimming) {
      // плывёшь у поверхности; прыжок из воды сильный, чтобы запрыгнуть на берег
      const float = w.surface - 0.6;
      if (jumping && me.jumpT === 0 && me.y > float - 0.5) { me.vy = 9.2; me.jumpT = 0.45; }
      if (me.jumpT > 0) me.vy -= GRAVITY * dt;
      else me.vy += ((float - me.y) * 30 - me.vy * 6) * dt;
    } else {
      if (me.ground && jumping && !me.slide) me.vy = JUMP;
      me.vy -= GRAVITY * dt;
    }

    for (const [axis, i, delta] of [['x', 0, vx * dt], ['z', 2, vz * dt]]) {
      me[axis] += delta;
      for (const b of Level.solids) if (hit(b) && !(b.pos[1] + b.size[1]/2 - me.y <= 0.15 && me.vy <= 0.5)) me[axis] = b.pos[i] - Math.sign(delta) * (b.size[i]/2 + HALF); // низкий порожек просто переступаем
    }
    // сквозь других игроков и ботов пройти нельзя: выталкиваем в сторону
    for (const o of others.values()) {
      if (Math.abs(me.y - o.y) >= HEIGHT * 0.9) continue;
      let dx = me.x - o.x, dz = me.z - o.z, d = Math.hypot(dx, dz);
      const min = HALF * 2;
      if (d >= min) continue;
      if (d < 0.001) { dx = 1; dz = 0; d = 1; }
      const k = Math.min(min - d, 0.3) / d;
      me.x += dx * k; me.z += dz * k;
    }
    const prevY = me.y;
    me.y += me.vy * dt;
    me.ground = false;
    for (const b of Level.solids) {
      if (!hit(b)) continue;
      const top = b.pos[1] + b.size[1]/2, bottom = b.pos[1] - b.size[1]/2;
      if (me.vy <= 0 && prevY >= top - 0.35) { me.y = top; me.ground = true; me.vy = 0; }       // встал на верх блока
      else if (me.vy > 0 && prevY + HEIGHT <= bottom + 0.35) { me.y = bottom - HEIGHT; me.vy = 0; } // стукнулся головой
      else {
        // зацепил блок сбоку (например, при прыжке из воды): выталкиваем в сторону, а не под блок
        const px = b.size[0]/2 + HALF - Math.abs(me.x - b.pos[0]), pz = b.size[2]/2 + HALF - Math.abs(me.z - b.pos[2]);
        if (px < pz) me.x = b.pos[0] + (me.x >= b.pos[0] ? 1 : -1) * (b.size[0]/2 + HALF + 0.001);
        else me.z = b.pos[2] + (me.z >= b.pos[2] ? 1 : -1) * (b.size[2]/2 + HALF + 0.001);
      }
    }

    // горка
    // скат начинается, когда игрок целиком сошёл с площадки, иначе он врезается в её край
    const top = ramp.z0 + HALF;
    const onRampArea = me.z > top && me.z < ramp.z1 && Math.abs(me.x - ramp.x) < ramp.w/2 + 0.6;
    const rampY = ramp.y0 + (ramp.y1 - ramp.y0) * (me.z - top) / (ramp.z1 - top);
    if (onRampArea && me.vy <= 0 && me.y <= rampY + (me.slide ? 0.4 : 0.05) && me.y > rampY - 1.5) {
      me.y = rampY; me.vy = 0; me.ground = true;
      me.x = Math.max(ramp.x - ramp.w/2 + HALF, Math.min(ramp.x + ramp.w/2 - HALF, me.x));
      me.slide = Math.min(16, (me.slide || 6) + 10 * dt);
    } else me.slide = 0;

    // опасности
    if (Level.still.some(hit) || Level.moverBoxes(t).some(hit)) return die('Задел препятствие!');
    if (Level.fishBoxes(t).some(hit)) return die('Тебя задела рыбка!');
    if (spinnerHit(t)) return die('Сбила палка!');
    { const lv = Level.lava; if (Math.abs(me.x) < lv.x && me.z > lv.z0 && me.z < lv.z1 && me.y < lv.y) return die('Лава!'); }
    if (me.y < Math.min(Level.checkpoints[cp].y, Level.checkpoints[cp + 1]?.y ?? 0) - 9) return die('Упал!');

    { const p = Level.pad; // прыгнул на зелёный блок: взлёт
      if (cp === Level.checkpoints.length - 1 && me.ground && Math.abs(me.x - p.x) < p.r && Math.abs(me.z - p.z) < p.r && Math.abs(me.y - p.top) < 0.2) {
        fly = {}; me.ground = false; Sound.play('level');
      } }
    // чекпоинты открываются по порядку
    const next = Level.checkpoints[cp + 1];
    if (next && me.ground && !me.slide && me.z >= next.z - 2 && me.y > next.y - 0.2) {
      const newLevel = next.level !== Level.checkpoints[cp].level;
      cp++; hud();
      Sound.play(newLevel ? 'level' : 'checkpoint');
    }
    hud();
    if (!won && cp === Level.checkpoints.length - 1 && me.ground && me.z >= Level.finishZ) win();
  }

  function win() {
    won = true; hud();
    $('#reward').textContent = 'Начисляю морковку…';
    $('#win').hidden = false;
    sendWs({ type: 'win', state: state() });
  }

  /* ---------- Рисование ---------- */
  function tagFor(p, project) {
    const near = Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) < NAME_DISTANCE;
    const at = near && project([p.x, p.y + 2.35, p.z]);
    p.tag.hidden = !at;
    if (at) p.tag.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`;
  }

  function drawFish(f) {
    r.box(f);
    const [x, y, z] = f.pos;
    r.box({ pos: [x - f.dir * 0.75, y + 0.05, z], size: [0.35, 0.75, 0.25], color: f.color });
    r.box({ pos: [x + f.dir * 0.42, y + 0.16, z - 0.31], size: [0.14, 0.14, 0.04], color: '#1b1b1b' });
    r.box({ pos: [x, y + 0.42, z], size: [0.45, 0.28, 0.14], color: f.color });
  }

  function drawRamp() {
    const { x, w, z0, z1, y0, y1 } = Level.ramp;
    const length = Math.hypot(z1 - z0, y0 - y1), angle = Math.atan2(y0 - y1, z1 - z0);
    const piece = (dx, width, height, color, lift) =>
      r.box({ pos: [0, 0, 0], size: [width, height, length], color }, x + dx, (y0 + y1) / 2 + lift, (z0 + z1) / 2, 0, 1, angle);
    piece(0, w, 0.5, '#35c0e8', -0.27);
    for (const side of [-1, 1]) piece(side * (w/2 + 0.2), 0.4, 1, '#8e6cc9', 0.2);
    for (const dx of [-1.2, 1.2]) piece(dx, 0.3, 0.04, '#bdeeff', 0);
  }

  function draw(dt, t) {
    const eye = [me.x, me.y + 1.6, me.z];
    const cosP = Math.cos(camPitch);
    const target = [eye[0] + Math.sin(camYaw) * cosP, eye[1] - Math.sin(camPitch), eye[2] + Math.cos(camYaw) * cosP];
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const project = r.begin(eye, target, Math.min(1.25, Math.max(0.75, aspect * 1.6)), 0.1);
    if (!project) return;
    for (const b of Level.solids) r.box(b);
    for (const b of Level.decor) r.box(b);
    for (const b of Level.still) r.box(b);
    for (const b of Level.air) r.box(b);
    for (const b of Level.moverBoxes(t)) r.box(b);
    for (const f of Level.fishBoxes(t)) drawFish(f);
    drawRamp();
    const s = Level.spinner;
    r.box({ pos: [0, 0, 0], size: [s.length, 0.5, 0.5], color: '#e02b2b' }, s.x, s.y + 0.5, s.z, Level.spinnerAngle(t));

    const k = Math.min(1, dt * 14);
    for (const p of others.values()) {
      const to = p.to;
      if (Math.hypot(to.x - p.x, to.y - p.y, to.z - p.z) > 8) Object.assign(p, { x: to.x, y: to.y, z: to.z });
      p.x += (to.x - p.x) * k; p.y += (to.y - p.y) * k; p.z += (to.z - p.z) * k;
      p.yaw += Math.atan2(Math.sin(to.yaw - p.yaw), Math.cos(to.yaw - p.yaw)) * k;
      animate(p.pose, dt, to);
      // того, кто стоит прямо в тебе, не рисуем, чтобы не закрывал весь экран
      r.avatar(p.boxes, p.x, p.y + p.pose.bob, p.z, p.yaw, SCALE, p.pose);
      tagFor(p, project);
    }
  }

  function loop(stamp) {
    if (!active) return;
    const dt = Math.max(0, Math.min(0.1, (stamp - last) / 1000));
    last = stamp;
    acc += dt;
    const t = now();
    while (acc >= STEP) { step(STEP, t - acc); acc -= STEP; }
    draw(dt, t);
    frame = requestAnimationFrame(loop);
  }

  /* ---------- Мультиплеер ---------- */
  const state = () => ({ x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2),
    yaw: +me.yaw.toFixed(2), vy: +me.vy.toFixed(1), moving: me.moving, ground: me.ground });
  const sendWs = (data) => { if (ws?.readyState === 1) ws.send(JSON.stringify(data)); };

  function removePlayer(id) {
    others.get(id)?.tag.remove();
    others.delete(id);
  }
  function addPlayer(p) {
    removePlayer(p.id);
    const tag = document.createElement('span');
    tag.textContent = p.nick; tags.append(tag);
    others.set(p.id, { ...p.state, to: p.state, pose: createPose(), tag, boxes: buildAvatar(p.avatar), nick: p.nick, avatar: p.avatar, since: Date.now() - (p.ago || 0) });
  }
  function connect() {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws');
    ws.onopen = () => sendWs({ type: 'join', token: opts.token, state: state() });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'welcome') { timeShift = m.now - Date.now(); m.players.forEach(addPlayer); }
      else if (m.type === 'join') addPlayer(m.player);
      else if (m.type === 'leave') removePlayer(m.id);
      else if (m.type === 'states') for (const [id, s] of m.list) { const p = others.get(id); if (p) p.to = s; }
      else if (m.type === 'reward') { $('#reward').textContent = '+1 🥕 морковка!'; opts.onCarrots(m.carrots); }
      else if (m.type === 'noreward') $('#reward').textContent = 'Морковка не начислена, пройди все уровни заново';
    };
    ws.onclose = (e) => {
      [...others.keys()].forEach(removePlayer);
      if (!active) return;
      if (e.code === 4010) { leave(); return; } // сброс сервера: загрузка и все в меню
      if (e.code === 4001) return opts.notify('Ты зашёл в игру с другого устройства');
      retryTimer = setTimeout(connect, 2000);
    };
  }

  /* ---------- Управление ---------- */
  const GAME_KEYS = /^(Key[WASD]|Arrow|Space|Enter|NumpadEnter)/;
  addEventListener('keydown', (e) => {
    if (root.hidden || !GAME_KEYS.test(e.code)) return;
    e.preventDefault();
    if (active) keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); jumpHeld = false; });

  const stick = $('#stick'), knob = $('#knob'), jumpBtn = $('#jump');
  function moveStick(e) {
    const rect = stick.getBoundingClientRect(), R = rect.width / 2;
    let x = (e.clientX - rect.left - R) / (R * 0.7), y = (e.clientY - rect.top - R) / (R * 0.7);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    joy.x = x; joy.y = y;
    knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
  }
  function dropStick() { joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; }
  // каждый палец отслеживается сам по себе: можно одновременно идти, крутить камеру и прыгать
  const pts = new Map();
  function releaseAll() { pts.clear(); dropStick(); jumpHeld = false; look = null; }
  root.addEventListener('pointerdown', (e) => {
    if (!active) return;
    const kind = e.target.closest('#stick') ? 'stick' : e.target.closest('#jump') ? 'jump'
      : e.target.closest('button, .card, input, label, a, .gmenu, .gm-edit') ? null : 'look';
    if (!kind) return;
    pts.set(e.pointerId, { kind, x: e.clientX, y: e.clientY });
    if (kind === 'stick') { joy.id = e.pointerId; moveStick(e); }
    else if (kind === 'jump') jumpHeld = true;
  });
  addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p || !active) return;
    if (p.kind === 'stick') moveStick(e);
    else if (p.kind === 'look') {
      const k = 0.006 * opts.settings.sensitivity;
      camYaw -= (e.clientX - p.x) * k;
      camPitch = Math.min(1.35, Math.max(-1.35, camPitch + (e.clientY - p.y) * k));
      p.x = e.clientX; p.y = e.clientY;
    }
  });
  const release = (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    pts.delete(e.pointerId);
    if (p.kind === 'stick') dropStick();
    else if (p.kind === 'jump') jumpHeld = [...pts.values()].some((q) => q.kind === 'jump');
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  addEventListener('blur', releaseAll);
  root.oncontextmenu = (e) => e.preventDefault();

  /* ---------- Полный экран, загрузка, выход ---------- */
  function fullscreen() {
    if (!document.fullscreenElement) root.requestFullscreen?.().catch(() => {});
  }
  // если полный экран свернулся сам (кнопка «назад», Esc), вернём его при следующем касании
  root.addEventListener('pointerup', () => { if (active) fullscreen(); });
  addEventListener('popstate', () => { if (!root.hidden) history.pushState({ obby: true }, ''); });

  function showLoader(text, done) {
    $('#loaderText').textContent = text;
    loader.hidden = false;
    const bar = $('#bar');
    bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    loadTimer = setTimeout(() => { loader.hidden = true; done(); }, LOADING);
  }

  const menu = GameMenu.mount({
    root, gear: $('#gear'), name: 'obby',
    controls: [{ sel: '#stick', label: 'Джойстик' }, { sel: '#jump', label: 'Прыжок' }],
    settings: () => opts.settings, onSettings: () => opts.onSettings(), onQuit: () => leave(),
    players: () => [{ nick: opts.nick, avatar: opts.avatar, since: joinedAt }, ...[...others.values()].map((p) => ({ nick: p.nick, avatar: p.avatar, since: p.since }))]
  });
  $('#again').onclick = () => { $('#again').blur(); restart(); };

  function start(options) {
    if (busy || active) return;
    r ||= createRenderer(canvas);
    if (!r) return options.notify('Этот браузер не поддерживает 3D (WebGL)');
    opts = options; busy = true;
    root.hidden = false; menu.hide(); joinedAt = Date.now(); $('#win').hidden = true; $('#note').textContent = '';
    document.activeElement?.blur();
    history.pushState({ obby: true }, '');
    fullscreen(); // только сразу после нажатия браузер разрешает полный экран
    showLoader('Загрузка…', () => {
      busy = false; active = true;
      restart(); dropStick(); keys.clear(); jumpHeld = false;
      connect();
      sendTimer = setInterval(() => sendWs({ type: 'state', state: state() }), 66);
      last = performance.now(); acc = 0;
      frame = requestAnimationFrame(loop);
    });
  }

  function disconnect() {
    active = false;
    cancelAnimationFrame(frame); clearInterval(sendTimer); clearTimeout(retryTimer);
    ws?.close(); ws = null;
    [...others.keys()].forEach(removePlayer);
  }
  function close() {
    busy = false;
    loader.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    root.hidden = true;
    opts.onStop?.();
  }
  // выход по кнопке: 3 секунды загрузки
  function leave() {
    if (!active) return;
    disconnect(); busy = true;
    menu.hide();
    showLoader('Выходим из игры…', () => { close(); history.back(); });
  }
  // мгновенная остановка (например, если нужно войти заново)
  function stop() {
    if (root.hidden) return;
    clearTimeout(loadTimer); disconnect(); close();
  }

  return { start, stop, debug: () => ({ me, keys, others, won, cp, camYaw, now: now(), setCp: (n) => { cp = n; } }) };
})();
