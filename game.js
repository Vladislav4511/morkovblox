/* Обби: бег и прыжки по 12 блокам. Все, кто зашёл в игру, видят друг друга */
const Obby = (() => {
  const $ = (s) => document.querySelector(s);
  const root = $('#obby'), canvas = $('#world'), tags = $('#tags');
  const SCALE = 0.34, HALF = 0.36, HEIGHT = 1.8, SPEED = 6, JUMP = 8.5, GRAVITY = 24, STEP = 1 / 120;

  /* ---------- Уровень ---------- */
  const solids = [], decor = [];
  const solid = (x, top, z, w, h, d, color, extra) =>
    solids.push({ pos: [x, top - h/2, z], size: [w, h, d], color, ...extra });
  solid(0, 0, 0, 10, 1, 10, '#54b866');
  const path = [[0,0,8],[1.4,.3,12],[0,.6,16.2],[-1.6,.6,20.4],[-1.6,1.2,24.4],[0,1.5,28.4],
                [1.8,1.5,32.6],[1.8,2.1,36.6],[.4,2.4,40.6],[-1.4,2.1,44.8],[-1.4,2.7,48.8],[0,3,52.8]];
  const palette = ['#f4781f', '#e8505b', '#8e6cc9', '#3f8fd6'];
  path.forEach(([x, y, z], i) => solid(x, y, z, 2.2, 0.6, 2.2, palette[i % 4]));
  solid(0, 3, 58.7, 6, 1, 6, '#f5c542', { finish: true });
  for (const s of [-1, 1]) decor.push({ pos: [s*2.6, 5, 60.6], size: [0.4, 4, 0.4], color: '#ffffff' });
  decor.push({ pos: [0, 6.6, 60.6], size: [5.6, 1, 0.3], color: '#e8505b' });
  for (const [x, y, z] of [[-14,9,12],[16,12,28],[-18,14,46],[13,8,62],[-8,13,74]])
    decor.push({ pos: [x, y, z], size: [6, 1.4, 3], color: '#f4f8ff' }, { pos: [x+1, y+1.1, z], size: [3, 1, 2.2], color: '#f4f8ff' });

  let r = null, active = false, frame = 0, last = 0, acc = 0, me, camYaw, camPitch, won, startTime;
  let myPose, ws = null, myId = null, sendTimer, retryTimer, opts;
  const others = new Map(), keys = new Set(), joy = { id: null, x: 0, y: 0 };
  let jumpHeld = false, look = null;

  function respawn() {
    me = { x: (Math.random() - 0.5) * 6, y: 0, z: -2.5 + Math.random() * 2, vy: 0, yaw: 0, ground: true, moving: false };
    myPose = createPose();
    camYaw = 0; camPitch = 0.22; won = false; startTime = performance.now();
    $('#win').hidden = true;
  }

  /* ---------- Физика ---------- */
  const hit = (b) =>
    Math.abs(me.x - b.pos[0]) < HALF + b.size[0]/2 &&
    Math.abs(me.z - b.pos[2]) < HALF + b.size[2]/2 &&
    me.y < b.pos[1] + b.size[1]/2 - 1e-4 && me.y + HEIGHT > b.pos[1] - b.size[1]/2 + 1e-4;

  function step(dt) {
    let ix = joy.x, iy = joy.y;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    const vx = (-c * ix - s * iy) * SPEED, vz = (s * ix - c * iy) * SPEED;
    me.moving = len > 0.1;
    me.yaw = camYaw; // тело всегда смотрит туда же, куда камера

    if (me.ground && (jumpHeld || keys.has('Space') || keys.has('Enter') || keys.has('NumpadEnter'))) me.vy = JUMP;
    me.vy -= GRAVITY * dt;

    for (const [axis, i, delta] of [['x', 0, vx * dt], ['z', 2, vz * dt]]) {
      me[axis] += delta;
      for (const b of solids) if (hit(b)) me[axis] = b.pos[i] - Math.sign(delta) * (b.size[i]/2 + HALF);
    }
    me.y += me.vy * dt;
    me.ground = false;
    for (const b of solids) {
      if (!hit(b)) continue;
      if (me.vy <= 0) {
        me.y = b.pos[1] + b.size[1]/2; me.ground = true;
        if (b.finish && !won) win();
      } else me.y = b.pos[1] - b.size[1]/2 - HEIGHT;
      me.vy = 0;
    }
    if (me.y < -9) { const w = won, t = startTime; respawn(); if (!w) startTime = t; }
  }

  function win() {
    won = true;
    $('#winTime').textContent = ((performance.now() - startTime) / 1000).toFixed(1);
    $('#win').hidden = false;
  }

  /* ---------- Рисование ---------- */
  function tagFor(p, project) {
    const at = project && project([p.x, p.y + 2.35, p.z]);
    p.tag.hidden = !at;
    if (at) p.tag.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`;
  }

  function draw(dt) {
    animate(myPose, dt, me);
    const eye = [me.x, me.y + 1.6 + myPose.bob, me.z];
    const cp = Math.cos(camPitch);
    const target = [eye[0] + Math.sin(camYaw) * cp, eye[1] - Math.sin(camPitch), eye[2] + Math.cos(camYaw) * cp];
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const zoom = Math.min(1.25, Math.max(0.75, aspect * 1.6));
    const project = r.begin(eye, target, zoom, 0.1);
    if (!project) return;
    for (const b of solids) r.box(b);
    for (const b of decor) r.box(b);
    const k = Math.min(1, dt * 14);
    for (const p of others.values()) {
      const t = p.to;
      if (Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) > 8) Object.assign(p, { x: t.x, y: t.y, z: t.z });
      p.x += (t.x - p.x) * k; p.y += (t.y - p.y) * k; p.z += (t.z - p.z) * k;
      p.yaw += Math.atan2(Math.sin(t.yaw - p.yaw), Math.cos(t.yaw - p.yaw)) * k;
      animate(p.pose, dt, t);
      // того, кто стоит прямо в тебе, не рисуем, чтобы не закрывал весь экран
      if (Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) < 0.8) { p.tag.hidden = true; continue; }
      r.avatar(p.boxes, p.x, p.y + p.pose.bob, p.z, p.yaw, SCALE, p.pose);
      tagFor(p, project);
    }
  }

  function loop(now) {
    if (!active) return;
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    draw(dt);
    frame = requestAnimationFrame(loop);
  }

  /* ---------- Мультиплеер ---------- */
  const state = () => ({ x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2),
    yaw: +me.yaw.toFixed(2), vy: +me.vy.toFixed(1), moving: me.moving, ground: me.ground });

  function removePlayer(id) {
    others.get(id)?.tag.remove();
    others.delete(id);
  }
  function addPlayer(p) {
    removePlayer(p.id);
    const tag = document.createElement('span');
    tag.textContent = p.nick; tags.append(tag);
    others.set(p.id, { ...p.state, to: p.state, pose: createPose(), tag, boxes: buildAvatar(p.avatar) });
  }
  function connect() {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws');
    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', token: opts.token, state: state() }));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'welcome') { myId = m.id; m.players.forEach(addPlayer); }
      else if (m.type === 'join') addPlayer(m.player);
      else if (m.type === 'leave') removePlayer(m.id);
      else if (m.type === 'states') for (const [id, s] of m.list) { const p = others.get(id); if (p) p.to = s; }
    };
    ws.onclose = (e) => {
      [...others.keys()].forEach(removePlayer);
      if (!active) return;
      if (e.code === 4001) return opts.notify('Ты зашёл в игру с другого устройства');
      retryTimer = setTimeout(connect, 2000);
    };
  }

  /* ---------- Управление ---------- */
  const GAME_KEYS = /^(Key[WASD]|Arrow|Space|Enter|NumpadEnter)/;
  addEventListener('keydown', (e) => {
    if (!active || !GAME_KEYS.test(e.code)) return;
    e.preventDefault(); keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); jumpHeld = false; });

  const stick = $('#stick'), knob = $('#knob');
  function moveStick(e) {
    const box = stick.getBoundingClientRect(), R = box.width / 2;
    let x = (e.clientX - box.left - R) / (R * 0.7), y = (e.clientY - box.top - R) / (R * 0.7);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    joy.x = x; joy.y = y;
    knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
  }
  function dropStick() { joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; }
  stick.onpointerdown = (e) => { joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); moveStick(e); };
  stick.onpointermove = (e) => { if (e.pointerId === joy.id) moveStick(e); };
  stick.onpointerup = stick.onpointercancel = dropStick;

  const jumpBtn = $('#jump');
  jumpBtn.onpointerdown = (e) => { jumpBtn.setPointerCapture(e.pointerId); jumpHeld = true; };
  jumpBtn.onpointerup = jumpBtn.onpointercancel = () => jumpHeld = false;

  canvas.onpointerdown = (e) => { look = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => {
    if (!look || e.pointerId !== look.id) return;
    const k = 0.006 * opts.settings.sensitivity;
    camYaw -= (e.clientX - look.x) * k;
    camPitch = Math.min(1.35, Math.max(-1.35, camPitch + (e.clientY - look.y) * k));
    look.x = e.clientX; look.y = e.clientY;
  };
  canvas.onpointerup = canvas.onpointercancel = () => look = null;
  root.oncontextmenu = (e) => e.preventDefault();

  /* ---------- Полный экран, шестерёнка, выход ---------- */
  function fullscreen() {
    if (!document.fullscreenElement) root.requestFullscreen?.().catch(() => {});
  }
  // если полный экран свернулся сам (кнопка «назад», Esc), вернём его при следующем касании
  root.addEventListener('pointerup', () => { if (active) fullscreen(); });
  addEventListener('popstate', () => { if (active) history.pushState({ obby: true }, ''); });

  $('#gear').onclick = () => $('#menu').hidden = !$('#menu').hidden;
  $('#resume').onclick = () => $('#menu').hidden = true;
  $('#gameSens').oninput = (e) => {
    opts.settings.sensitivity = +e.target.value;
    $('#gameSensOut').textContent = (+e.target.value).toFixed(1);
    opts.onSettings();
  };
  $('#again').onclick = () => { $('#again').blur(); respawn(); };
  $('#quit').onclick = () => { stop(); history.back(); };

  function start(options) {
    if (active) return;
    r ||= createRenderer(canvas);
    if (!r) return options.notify('Этот браузер не поддерживает 3D (WebGL)');
    opts = options; active = true;
    root.hidden = false; $('#menu').hidden = true;
    $('#gameSens').value = opts.settings.sensitivity;
    $('#gameSensOut').textContent = (+opts.settings.sensitivity).toFixed(1);
    respawn(); dropStick(); keys.clear(); jumpHeld = false;
    document.activeElement?.blur();
    history.pushState({ obby: true }, '');
    fullscreen();
    connect();
    sendTimer = setInterval(() => {
      if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'state', state: state() }));
    }, 66);
    last = performance.now(); acc = 0;
    frame = requestAnimationFrame(loop);
  }

  function stop() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(frame); clearInterval(sendTimer); clearTimeout(retryTimer);
    ws?.close(); ws = null;
    [...others.keys()].forEach(removePlayer);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    root.hidden = true;
    opts.onStop?.();
  }

  return { start, stop, debug: () => ({ me, keys, others, won, solids }) };
})();
