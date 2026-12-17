/* Рыбалка: причал и длинный мост над озером, стойка с удочками и ларёк рыбака. Играют все вместе */
const Fishing = (() => {
  const $ = (s) => document.querySelector(s);
  const root = $('#fishing'), canvas = $('#fworld'), tags = $('#ftags'), loader = $('#floader');
  const SCALE = 0.34, HALF = 0.4, SPEED = 5.2, LOADING = 3000, NAME_DISTANCE = 9, CAST = 5;
  const NPC = { x: 0, z: -2.3 };
  const NAMES = { karas: 'Карась', okun: 'Окунь', shchuka: 'Щука', yellow: 'Жёлтая рыба', boot: 'Ботинок', pack: 'Пакет' };
  const RARE = { yellow: true }; // остальное — обычной редкости
  const ICONS = { karas: '🐟', okun: '🐡', shchuka: '🦈', yellow: '🐠', boot: '👢', pack: '🛍️' };
  const PRICES = { karas: 25, okun: 60, shchuka: 120, yellow: 230, boot: 0, pack: 3 };

  /* ---------- Мир ---------- */
  const world = [];
  const add = (x, y, z, w, h, d, color) => world.push({ pos: [x, y, z], size: [w, h, d], color });
  const rects = []; // непроходимые места: [x0, x1, z0, z1]
  const block = (x0, x1, z0, z1) => rects.push([x0, x1, z0, z1]);

  add(0, -1.5, 0, 400, 2, 400, '#2f8fe0');            // озеро вокруг острова, поверхность на -0.5
  add(0, -0.2, 28, 4.4, 0.4, 64, '#b98b5a');         // длинный мост, верх на 0
  for (let z = -3.5; z < 59.5; z += 1.5) add(0, 0.01, z, 4.4, 0.04, 0.08, '#8a5a30');
  for (let z = -3; z < 59.5; z += 4) for (const s of [-2, 2]) add(s, -0.85, z, 0.25, 1.6, 0.25, '#7a5a38');

  // перила: с моста не упасть в воду
  for (const sx of [-1, 1]) {
    add(sx * 2.15, 0.95, 28, 0.1, 0.1, 64, '#7a5a38'); add(sx * 2.15, 0.5, 28, 0.08, 0.08, 64, '#7a5a38');
    for (let z = -3; z <= 60; z += 4) add(sx * 2.15, 0.55, z, 0.16, 1.1, 0.16, '#5e432a');
  }
  add(0, 0.95, 60.1, 4.4, 0.1, 0.1, '#7a5a38'); add(0, 0.5, 60.1, 4.4, 0.08, 0.08, '#7a5a38');
  for (const x of [-2.15, 0, 2.15]) add(x, 0.55, 60.1, 0.16, 1.1, 0.16, '#5e432a');

  // ларёк рыбака в конце моста
  add(0, 1.5, -4.2, 4.8, 3, 0.4, '#c9894a');
  for (const s of [-1, 1]) add(s * 2.2, 1.5, -2.3, 0.4, 3, 3.6, '#c9894a');
  add(0, 0.55, -0.7, 4.0, 1.1, 0.8, '#8a5a30');
  for (let i = 0; i < 6; i++) add(-2.4 + 0.8 * i + 0.4, 3.15, -2.3, 0.8, 0.3, 4.2, i % 2 ? '#ffffff' : '#e8505b');
  add(0, 3.9, -0.15, 2.6, 0.9, 0.15, '#2b2118');
  add(-0.3, 3.9, -0.05, 0.8, 0.35, 0.05, '#ff8a2b'); add(0.2, 3.95, -0.05, 0.3, 0.25, 0.05, '#ff8a2b');
  add(1.5, 1.25, -0.7, 0.5, 0.3, 0.5, '#ffd23f'); add(-1.4, 1.25, -0.7, 0.6, 0.3, 0.4, '#a0a8b8');

  // холмы вдали, облака
  for (const [x, y, z] of [[-16, 20, 30], [18, 24, 50], [-30, 22, -30], [30, 21, -20], [0, 26, 70]])
    add(x, y, z, 7, 1.5, 3.5, '#f4f8ff'), add(x + 1, y + 1.1, z, 3.5, 1, 2.4, '#f4f8ff');

  const lands = (x, z) => Math.abs(x) < 2.4 && z > -4.5 && z < 62;
  const walkable = (x, z) =>
    (Math.abs(x) < 1.9 && z > 0.2 && z < 59.2) &&
    !rects.some(([x0, x1, z0, z1]) => x > x0 - HALF && x < x1 + HALF && z > z0 - HALF && z < z1 + HALF);
  const inWater = (x, z) => !lands(x, z) && Math.abs(x) < 80 && Math.abs(z) < 80;

  const shadows = Array.from({ length: 9 }, (_, i) => ({ r: 6 + i * 2.2, speed: 0.25 + (i % 3) * 0.12, phase: i * 1.9, cx: (i % 2 ? 1 : -1) * (6 + i), cz: 18 + i * 3 }));

  const colors = { carrot: '#2fa36b', stripes: '#2f6fb0', jeans: '#3b4f7a', shorts: '#8a6a45', ushanka: '#6b4f36', glasses: '#21f07a', bear: '#161616' };
  const npcBoxes = buildAvatar({ skin: { head: '#e0a77a', torso: '#2f6fb0', arms: '#e0a77a', legs: '#3b4252' }, shirt: 'stripes', pants: 'jeans', hat: true, glasses: false, colors });
  const npcPose = createPose();
  let npcYaw = 0;
  // цвет удочки зависит от уровня: 1 коричневая, 2 зелёная, 3 жёлтая, 4 оранжевая, 5 красная...
  const PAL = ['#8a5a30', '#3fbf4f', '#f2cc2a', '#f28a1e', '#e0392f', '#ec5fa8', '#9250d6', '#3b6fe0', '#27c3d6', '#c8d0dc', '#ffd84a', '#1fd6a0', '#ff4fd8', '#5b3ff2', '#ffffff'];
  const tier = (l) => PAL[Math.max(1, Math.min(15, l || 1)) - 1];
  const rodSvg = (c) => `<svg viewBox="0 0 60 60" width="100%" height="100%"><path d="M10 54 L46 8" stroke="${c}" stroke-width="5" stroke-linecap="round"/><circle cx="20" cy="40" r="5" fill="#2b2118" stroke="#fff" stroke-width="1.5"/><path d="M46 8 Q54 20 50 36" stroke="#fff" stroke-width="1.5" fill="none"/><circle cx="50" cy="40" r="3" fill="none" stroke="#fff" stroke-width="2"/></svg>`;
  const rodCache = new Map();
  const rodFor = (l) => {
    l = Math.max(1, Math.min(15, l || 1));
    if (!rodCache.has(l)) rodCache.set(l, [
      { pos: [1.52, 2.1, 1.9], size: [0.2, 0.2, 3.8], color: tier(l), limb: 'ra', side: 1, pivot: [1.3, 3.7] },
      { pos: [1.52, 2.1, 0.5], size: [0.28, 0.28, 0.7], color: '#2b2118', limb: 'ra', side: 1, pivot: [1.3, 3.7] }
    ]);
    return rodCache.get(l);
  };

  /* ---------- Состояние ---------- */
  let r = null, active = false, busy = false, frame = 0, last = 0, me, camYaw, camPitch, panelOpen = false, ctx = null;
  let ws = null, sendTimer, retryTimer, loadTimer, noteTimer, catchTimer, opts;
  let inv = { rub: 0, bag: {}, rod: 1, price: 50 };
  const others = new Map(), keys = new Set(), joy = { id: null, x: 0, y: 0 };
  let look = null, jumpHeld = false;
  const npcTag = document.createElement('span');
  npcTag.textContent = 'Рыбак'; tags.append(npcTag);

  const bagCount = () => Object.values(inv.bag).reduce((a, b) => a + b, 0);
  const bagValue = () => Object.entries(inv.bag).reduce((a, [k, n]) => a + (PRICES[k] || 0) * n, 0);
  function hud() {
    $('#frubpill').textContent = `₽ ${inv.rub}`;
    $('#frodlv').textContent = `${inv.rod} LVL`;
    $('#frodslot').style.setProperty('--tier', tier(inv.rod));
    $('#frodslot i').innerHTML = rodSvg(tier(inv.rod));
    $('#fheld').innerHTML = rodSvg(tier(inv.rod));
    if (!$('#finv').hidden) renderInv();
  }
  function note(text, ms = 2200) {
    $('#fnote').textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => $('#fnote').textContent = '', ms);
  }
  function showCatch(item) {
    const el = $('#fcatch');
    el.innerHTML = '<b></b><small></small>';
    el.children[0].textContent = `${ICONS[item]} ${NAMES[item]}`;
    el.children[1].textContent = RARE[item] ? 'Редкая' : (item === 'boot' || item === 'pack') ? 'Мусор' : 'Обычная';
    el.classList.toggle('rare', !!RARE[item]);
    el.hidden = false;
    clearTimeout(catchTimer);
    catchTimer = setTimeout(() => el.hidden = true, 2400);
  }
  function reset() {
    me = { x: 0, y: 0, z: 6, vy: 0, yaw: 0, ground: true, moving: false, rod: 1, bite: false, cx: 0, cz: 0 };
    camYaw = 0; camPitch = 0.12; panelOpen = false; root.classList.remove('inv-open');
    $('#fpanel').hidden = true; $('#finv').hidden = true; $('#fcatch').hidden = true;
  }

  /* ---------- Действия ---------- */
  const sendWs = (data) => { if (ws?.readyState === 1) ws.send(JSON.stringify(data)); };
  const dist = (p) => Math.hypot(me.x - p.x, me.z - p.z);
  const target = () => ({ x: me.x + Math.sin(camYaw) * CAST, z: me.z + Math.cos(camYaw) * CAST });
  const canCast = () => { const t = target(); return inWater(t.x, t.z); };

  const actions = {
    cast() {
      const t = target();
      if (!inWater(t.x, t.z)) return;
      me.rod = 2; me.bite = false; me.cx = t.x; me.cz = t.z;
      sendWs({ type: 'cast', cx: t.x, cz: t.z });
    },
    reel() { sendWs({ type: 'reel' }); },
    talk() { openPanel(); }
  };

  function updateContext() {
    ctx = null;
    if (panelOpen) ctx = null;
    else if (me.rod === 2) ctx = me.bite ? { label: 'Тянуть!', act: 'reel', hot: true } : { label: 'Смотать', act: 'reel' };
    else if (dist(NPC) < 4) ctx = { label: '💬 Рыбак', act: 'talk' };
    else if (canCast()) ctx = { label: '🎣 Закинуть', act: 'cast' };
    const b = $('#fact');
    b.hidden = !ctx; b.textContent = ctx?.label || '';
    b.classList.toggle('hot', !!ctx?.hot);
  }
  function doAction() { if (active && ctx) actions[ctx.act](); }

  /* ---------- Рыбак: продажа и прокачка ---------- */
  function renderPanel(message) {
    const list = $('#fbag');
    list.replaceChildren();
    const entries = Object.entries(inv.bag).filter(([, n]) => n > 0);
    if (!entries.length) { const p = document.createElement('p'); p.textContent = 'В сумке пусто'; list.append(p); }
    for (const [item, n] of entries) {
      const row = document.createElement('div'); row.className = 'frow';
      row.textContent = `${ICONS[item]} ${NAMES[item]} × ${n}`;
      const price = document.createElement('b'); price.textContent = `${PRICES[item] * n} ₽`; row.append(price);
      list.append(row);
    }
    $('#fsell').textContent = `Продать всё (+${bagValue()} ₽)`;
    $('#fsell').disabled = !entries.length;
    $('#frub').textContent = inv.rub;
    $('#frod').textContent = inv.rod;
    const max = inv.price === null;
    $('#fupgrade').textContent = max ? 'Удочка самая лучшая' : `Прокачать за ${inv.price} ₽`;
    $('#fupgrade').disabled = max || inv.rub < inv.price;
    $('#fmsg').textContent = message || '';
  }
  function openPanel() { panelOpen = true; keys.clear(); root.classList.add('inv-open'); renderPanel(); $('#fpanel').hidden = false; }
  $('#fclose').onclick = () => { panelOpen = false; root.classList.remove('inv-open'); $('#fpanel').hidden = true; };
  $('#fsell').onclick = () => sendWs({ type: 'sell' });
  $('#fupgrade').onclick = () => sendWs({ type: 'upgrade' });

  /* ---------- Рисование ---------- */
  function tagFor(el, wx, wy, wz, project, show) {
    const at = show && project([wx, wy, wz]);
    el.hidden = !at;
    if (at) el.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`;
  }

  function bobber(x, z, bite, t) {
    const y = -0.5 + (bite ? -0.07 + Math.sin(t * 22) * 0.05 : Math.sin(t * 2.4) * 0.03);
    r.box({ pos: [x, -0.49, z], size: [bite ? 1.3 : 0.9, 0.03, bite ? 1.3 : 0.9], color: '#bfe6ff' });
    r.box({ pos: [x, y + 0.04, z], size: [0.2, 0.2, 0.2], color: '#e8505b' });
    r.box({ pos: [x, y + 0.2, z], size: [0.2, 0.18, 0.2], color: '#ffffff' });
    r.box({ pos: [x, y + 0.36, z], size: [0.04, 0.2, 0.04], color: '#2b2118' });
  }

  function draw(dt) {
    const t = performance.now() / 1000;
    const eye = [me.x, me.y + 1.6, me.z], cosP = Math.cos(camPitch);
    const aim = [eye[0] + Math.sin(camYaw) * cosP, eye[1] - Math.sin(camPitch), eye[2] + Math.cos(camYaw) * cosP];
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const project = r.begin(eye, aim, Math.min(1.25, Math.max(0.75, aspect * 1.6)), 0.1);
    if (!project) return;
    for (const b of world) r.box(b);
    for (const s of shadows) {
      const a = t * s.speed + s.phase;
      r.box({ pos: [s.cx + Math.cos(a) * s.r * 0.5, -0.46, s.cz + Math.sin(a) * s.r * 0.35], size: [1.1, 0.04, 0.5], color: '#1c6db8' });
    }

    // рыбак смотрит на того, кто подошёл
    const wantYaw = dist(NPC) < 10 ? Math.atan2(me.x - NPC.x, me.z - NPC.z) : 0;
    npcYaw += Math.atan2(Math.sin(wantYaw - npcYaw), Math.cos(wantYaw - npcYaw)) * Math.min(1, dt * 6);
    animate(npcPose, dt, { moving: false, ground: true, vy: 0 });
    r.avatar(npcBoxes, NPC.x, 0, NPC.z, npcYaw, SCALE, npcPose);
    tagFor(npcTag, NPC.x, 2.35, NPC.z, project, dist(NPC) < 14);

    if (me.rod === 2) bobber(me.cx, me.cz, me.bite, t);
    const k = Math.min(1, dt * 14);
    for (const p of others.values()) {
      const to = p.to;
      if (Math.hypot(to.x - p.x, to.z - p.z) > 8) { p.x = to.x; p.z = to.z; }
      p.x += (to.x - p.x) * k; p.z += (to.z - p.z) * k; p.y = (p.y ?? 0) + ((to.y || 0) - (p.y ?? 0)) * k;
      p.yaw += Math.atan2(Math.sin(to.yaw - p.yaw), Math.cos(to.yaw - p.yaw)) * k;
      animate(p.pose, dt, to);
      if (to.rod > 0) p.pose.ra = -0.9;
      if (to.rod === 2) bobber(to.cx, to.cz, to.bite, t);
      if (Math.hypot(p.x - me.x, p.z - me.z) < 0.8) { p.tag.hidden = true; continue; }
      r.avatar(p.boxes, p.x, p.y, p.z, p.yaw, SCALE, p.pose);
      if (to.rod > 0) r.avatar(rodFor(to.lv), p.x, p.y, p.z, p.yaw, SCALE, p.pose);
      tagFor(p.tag, p.x, 2.35, p.z, project, dist(p) < NAME_DISTANCE);
    }
  }

  function step(dt) {
    let ix = joy.x, iy = joy.y;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
    if (panelOpen) ix = iy = 0;
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    const vx = (-c * ix - s * iy) * SPEED, vz = (s * ix - c * iy) * SPEED;
    me.moving = len > 0.1;
    me.yaw = camYaw;
    // прыжок
    if (me.ground && !panelOpen && (jumpHeld || keys.has('Space'))) { me.vy = 7.5; me.ground = false; }
    me.vy -= 22 * dt; me.y += me.vy * dt;
    if (me.y <= 0) { me.y = 0; me.vy = 0; me.ground = true; }
    // с удочкой в воде не побегаешь: поплавок остался бы далеко
    if (me.rod === 2 && me.moving) { me.moving = false; return updateContext(); }
    if (walkable(me.x + vx * dt, me.z)) me.x += vx * dt;
    if (walkable(me.x, me.z + vz * dt)) me.z += vz * dt;
    updateContext();
  }

  function loop(stamp) {
    if (!active) return;
    const dt = Math.max(0, Math.min(0.05, (stamp - last) / 1000));
    last = stamp;
    step(dt); draw(dt);
    frame = requestAnimationFrame(loop);
  }

  /* ---------- Мультиплеер ---------- */
  const state = () => ({ x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), vy: +me.vy.toFixed(2), moving: me.moving,
    ground: me.ground, lv: inv.rod, rod: me.rod, bite: me.bite, cx: +me.cx.toFixed(1), cz: +me.cz.toFixed(1) });

  function removePlayer(id) { others.get(id)?.tag.remove(); others.delete(id); }
  function addPlayer(p) {
    removePlayer(p.id);
    const tag = document.createElement('span');
    tag.textContent = p.nick; tags.append(tag);
    others.set(p.id, { ...p.state, to: p.state, pose: createPose(), tag, boxes: buildAvatar(p.avatar) });
  }
  function connect() {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws');
    ws.onopen = () => sendWs({ type: 'join', room: 'fish', token: opts.token, state: state() });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'welcome') { inv = m.fishing; hud(); m.players.forEach(addPlayer); }
      else if (m.type === 'join') addPlayer(m.player);
      else if (m.type === 'leave') removePlayer(m.id);
      else if (m.type === 'states') for (const [id, s] of m.list) { const p = others.get(id); if (p) p.to = s; }
      else if (m.type === 'bite') { me.bite = true; navigator.vibrate?.(200); note('Клюёт! Тяни!', 2500); }
      else if (m.type === 'escaped') { me.rod = 1; me.bite = false; note('Рыба ушла…'); }
      else if (m.type === 'cancel') { me.rod = 1; me.bite = false; }
      else if (m.type === 'nocast') { me.rod = 1; note('Сюда не закинуть'); }
      else if (m.type === 'caught') { me.rod = 1; me.bite = false; $('#fnote').textContent = ''; inv = m.fishing; hud(); showCatch(m.item); }
      else if (m.type === 'inv') {
        inv = m.fishing; hud();
        renderPanel(m.sold ? `Продано на ${m.sold} ₽` : '');
      }
    };
    ws.onclose = (e) => {
      [...others.keys()].forEach(removePlayer);
      if (!active) return;
      if (e.code === 4001) return opts.notify('Ты зашёл в игру с другого устройства');
      retryTimer = setTimeout(connect, 2000);
    };
  }

  /* ---------- Управление ---------- */
  const MOVE_KEYS = /^(Key[WASD]|Arrow)/;
  addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (MOVE_KEYS.test(e.code) || ['Space', 'Enter', 'NumpadEnter', 'KeyE'].includes(e.code)) e.preventDefault();
    if (!active) return;
    if (MOVE_KEYS.test(e.code)) keys.add(e.code);
    else if (e.code === 'Space') keys.add('Space');
    else if (!e.repeat && ['Enter', 'NumpadEnter', 'KeyE'].includes(e.code)) doAction();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const stick = $('#fstick'), knob = $('#fknob'), jumpBtn = $('#fjump');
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
    const kind = e.target.closest('#fstick') ? 'stick' : e.target.closest('#fjump') ? 'jump'
      : e.target.closest('button, .card, input, label, a') ? null : 'look';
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
      camPitch = Math.min(1.2, Math.max(-1.2, camPitch + (e.clientY - p.y) * k));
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
  $('#fact').onclick = () => doAction();
  root.oncontextmenu = (e) => e.preventDefault();

  /* ---------- Полный экран, горизонтальный вид, загрузка, выход ---------- */
  function fullscreen() {
    const lock = () => screen.orientation?.lock?.('landscape').catch(() => {});
    if (document.fullscreenElement) return lock();
    root.requestFullscreen?.().then(lock).catch(() => {});
  }
  // если полный экран свернулся сам (кнопка «назад», Esc), вернём его при следующем касании
  root.addEventListener('pointerup', () => { if (active) fullscreen(); });
  addEventListener('popstate', () => { if (!root.hidden) history.pushState({ fish: true }, ''); });

  function showLoader(text, done) {
    $('#floaderText').textContent = text;
    loader.hidden = false;
    const bar = $('#fbar');
    bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    loadTimer = setTimeout(() => { loader.hidden = true; done(); }, LOADING);
  }

  function renderInv() {
    $('#finvtotal').textContent = `Всего: ${bagCount() + 1}`;
    const list = $('#finvlist'); list.replaceChildren();
    const entries = Object.entries(inv.bag).filter(([, n]) => n > 0);
    const rod = document.createElement('div'); rod.className = 'fslot'; rod.style.setProperty('--tier', tier(inv.rod));
    rod.innerHTML = `<i>${rodSvg(tier(inv.rod))}</i><b>Удочка</b><span></span>`; rod.children[2].textContent = `${inv.rod} LVL`;
    list.append(rod);
    for (const [item, n] of entries) {
      const d = document.createElement('div'); d.className = 'fslot';
      d.innerHTML = '<i></i><b></b><span></span>';
      d.children[0].textContent = ICONS[item]; d.children[1].textContent = `${NAMES[item]} × ${n}`;
      d.children[2].textContent = `${PRICES[item] * n} ₽`;
      list.append(d);
    }
  }
  $('#fbagbtn').onclick = () => { if (!$('#finv').hidden) { $('#finv').hidden = true; panelOpen = false; root.classList.remove('inv-open'); return; } panelOpen = true; keys.clear(); root.classList.add('inv-open'); renderInv(); $('#finv').hidden = false; };
  $('#finvclose').onclick = () => { $('#finv').hidden = true; panelOpen = false; root.classList.remove('inv-open'); };
  $('#fgear').onclick = () => $('#fmenu').hidden = !$('#fmenu').hidden;
  $('#fresume').onclick = () => $('#fmenu').hidden = true;
  $('#fsens').oninput = (e) => {
    opts.settings.sensitivity = +e.target.value;
    $('#fsensOut').textContent = (+e.target.value).toFixed(1);
    opts.onSettings();
  };
  $('#fquit').onclick = () => leave();

  function start(options) {
    if (busy || active) return;
    r ||= createRenderer(canvas);
    if (!r) return options.notify('Этот браузер не поддерживает 3D (WebGL)');
    opts = options; busy = true;
    root.hidden = false; $('#fmenu').hidden = true; $('#fnote').textContent = '';
    $('#fsens').value = opts.settings.sensitivity;
    $('#fsensOut').textContent = (+opts.settings.sensitivity).toFixed(1);
    document.activeElement?.blur();
    history.pushState({ fish: true }, '');
    fullscreen(); // только сразу после нажатия браузер разрешает полный экран
    showLoader('Загрузка…', () => {
      busy = false; active = true;
      reset(); hud(); dropStick(); keys.clear();
      connect();
      sendTimer = setInterval(() => sendWs({ type: 'state', state: state() }), 66);
      last = performance.now();
      frame = requestAnimationFrame(loop);
    });
  }
  function disconnect() {
    active = false;
    cancelAnimationFrame(frame); clearInterval(sendTimer); clearTimeout(retryTimer);
    ws?.close(); ws = null;
    [...others.keys()].forEach(removePlayer);
    npcTag.hidden = true;
  }
  function close() {
    busy = false; loader.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    screen.orientation?.unlock?.();
    root.hidden = true;
    opts.onStop?.();
  }
  // выход по кнопке: 3 секунды загрузки
  function leave() {
    if (!active) return;
    disconnect(); busy = true;
    $('#fmenu').hidden = true; $('#fpanel').hidden = true; $('#finv').hidden = true;
    showLoader('Выходим из игры…', () => { close(); history.back(); });
  }
  function stop() {
    if (root.hidden) return;
    clearTimeout(loadTimer); disconnect(); close();
  }

  return { start, stop, debug: () => ({ me, others, inv, ctx, keys, hud, turn: (y) => { camYaw = y; } }) };
})();
