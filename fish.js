/* Рыбалка: причал и длинный мост над озером, стойка с удочками и ларёк рыбака. Играют все вместе */
const Fishing = (() => {
  const $ = (s) => document.querySelector(s);
  const root = $('#fishing'), canvas = $('#fworld'), tags = $('#ftags'), loader = $('#floader');
  const SCALE = 0.34, HALF = 0.4, SPEED = 5.2, LOADING = 3000, NAME_DISTANCE = 9, CAST = 5;
  const STALL = { x: -8, z: -3 }, RACK = { x: 6, z: -1 }, NPC = { x: -8, z: -4.5 };
  const NAMES = { karas: 'Карась', okun: 'Окунь', shchuka: 'Щука', boot: 'Ботинок', pack: 'Пакет' };
  const ICONS = { karas: '🐟', okun: '🐠', shchuka: '🦈', boot: '👢', pack: '🛍️' };
  const PRICES = { karas: 25, okun: 60, shchuka: 120, boot: 0, pack: 3 };

  /* ---------- Мир ---------- */
  const world = [];
  const add = (x, y, z, w, h, d, color) => world.push({ pos: [x, y, z], size: [w, h, d], color });
  const rects = []; // непроходимые места: [x0, x1, z0, z1]
  const block = (x0, x1, z0, z1) => rects.push([x0, x1, z0, z1]);

  add(0, -1.5, 0, 400, 2, 400, '#2f8fe0');            // озеро вокруг острова, поверхность на -0.5
  add(0, -0.2, -4.5, 25, 0.4, 15, '#b98b5a');       // деревянный причал, верх на 0
  add(0, -0.2, 31.5, 3.2, 0.4, 57, '#b98b5a');       // длинный мост
  for (let z = -11.5; z < 59.5; z += 1.5) add(0, 0.01, z, z < 3 ? 25 : 3.2, 0.04, 0.08, '#8a5a30');
  for (let z = -11; z < 59.5; z += 4) for (const s of (z < 3 ? [-11.5, -4, 4, 11.5] : [-1.5, 1.5])) add(s, -0.85, z, 0.25, 1.6, 0.25, '#7a5a38');

  // ларёк рыбака
  add(-8, 1.5, -6.2, 5, 3, 0.4, '#c9894a');
  add(-10.4, 1.5, -4.6, 0.4, 3, 3.2, '#c9894a');
  add(-5.6, 1.5, -4.6, 0.4, 3, 3.2, '#c9894a');
  add(-8, 0.55, -2.9, 4.6, 1.1, 0.8, '#8a5a30');
  for (let i = 0; i < 6; i++) add(-10.4 + 0.97 * i + 0.485, 3.15, -4.6, 0.97, 0.3, 3.8, i % 2 ? '#ffffff' : '#e8505b');
  add(-8, 3.9, -2.7, 2.6, 0.9, 0.15, '#2b2118');
  add(-8.3, 3.9, -2.6, 0.8, 0.35, 0.05, '#ff8a2b'); add(-7.8, 3.95, -2.6, 0.3, 0.25, 0.05, '#ff8a2b');
  add(-6.4, 1.25, -2.9, 0.5, 0.3, 0.5, '#ffd23f'); add(-9.5, 1.25, -2.9, 0.6, 0.3, 0.4, '#a0a8b8');
  block(-10.6, -5.4, -6.4, -6.0); block(-10.6, -10.2, -6.2, -3.0); block(-5.8, -5.4, -6.2, -3.0); block(-10.3, -5.7, -3.3, -2.5);

  // стойка с удочками
  add(5.3, 0.9, -1, 0.2, 1.8, 0.2, '#7a5a38'); add(6.7, 0.9, -1, 0.2, 1.8, 0.2, '#7a5a38');
  add(6, 1.7, -1, 1.5, 0.15, 0.15, '#7a5a38');
  for (const x of [5.65, 6, 6.35]) { add(x, 0.95, -0.95, 0.07, 1.8, 0.07, '#8a5a30'); add(x, 0.1, -0.95, 0.12, 0.2, 0.12, '#e8505b'); }
  add(6, 2.1, -1, 1.4, 0.4, 0.1, '#2b2118');
  block(5.2, 6.8, -1.2, -0.8);

  // холмы вдали, облака
  for (const [x, z, h] of [[-50, -80, 9], [-10, -95, 14], [40, -85, 11], [75, -60, 8], [-85, -40, 10]]) add(x, h / 2 - 0.5, z, 46, h, 30, '#5fae6a');
  for (const [x, y, z] of [[-16, 20, 30], [18, 24, 50], [-30, 22, -30], [30, 21, -20], [0, 26, 70]])
    add(x, y, z, 7, 1.5, 3.5, '#f4f8ff'), add(x + 1, y + 1.1, z, 3.5, 1, 2.4, '#f4f8ff');

  const lands = (x, z) => (Math.abs(x) < 12.5 && z > -12.5 && z < 3.5) || (Math.abs(x) < 2 && z >= 3 && z < 62);
  const walkable = (x, z) =>
    ((Math.abs(x) < 11.7 && z > -11.7 && z < 3) || (Math.abs(x) < 1.3 && z >= 2.9 && z < 59.2)) &&
    !rects.some(([x0, x1, z0, z1]) => x > x0 - HALF && x < x1 + HALF && z > z0 - HALF && z < z1 + HALF);
  const inWater = (x, z) => !lands(x, z) && Math.abs(x) < 80 && Math.abs(z) < 80;

  const shadows = Array.from({ length: 9 }, (_, i) => ({ r: 6 + i * 2.2, speed: 0.25 + (i % 3) * 0.12, phase: i * 1.9, cx: (i % 2 ? 1 : -1) * (6 + i), cz: 18 + i * 3 }));

  const colors = { carrot: '#2fa36b', stripes: '#2f6fb0', jeans: '#3b4f7a', shorts: '#8a6a45', ushanka: '#6b4f36', glasses: '#21f07a', bear: '#161616' };
  const npcBoxes = buildAvatar({ skin: { head: '#e0a77a', torso: '#2f6fb0', arms: '#e0a77a', legs: '#3b4252' }, shirt: 'stripes', pants: 'jeans', hat: true, glasses: false, colors });
  const npcPose = createPose();
  let npcYaw = 0;
  const rodBoxes = [
    { pos: [1.52, 2.1, 1.9], size: [0.12, 0.12, 3.8], color: '#8a5a30', limb: 'ra', side: 1, pivot: [1.3, 3.7] },
    { pos: [1.52, 2.1, 0.5], size: [0.17, 0.17, 0.7], color: '#2b2118', limb: 'ra', side: 1, pivot: [1.3, 3.7] }
  ];

  /* ---------- Состояние ---------- */
  let r = null, active = false, busy = false, frame = 0, last = 0, me, camYaw, camPitch, panelOpen = false, ctx = null;
  let ws = null, sendTimer, retryTimer, loadTimer, noteTimer, catchTimer, opts;
  let inv = { rub: 0, bag: {}, rod: 1, price: 50 };
  const others = new Map(), keys = new Set(), joy = { id: null, x: 0, y: 0 };
  let look = null;
  const npcTag = document.createElement('span');
  npcTag.textContent = 'Рыбак'; tags.append(npcTag);

  const bagCount = () => Object.values(inv.bag).reduce((a, b) => a + b, 0);
  const bagValue = () => Object.entries(inv.bag).reduce((a, [k, n]) => a + (PRICES[k] || 0) * n, 0);
  function hud() { $('#fhud').textContent = `₽ ${inv.rub}  ·  🎣 ур. ${inv.rod}  ·  🎒 ${bagCount()}`; if (!$('#finv').hidden) renderInv(); }
  function note(text, ms = 2200) {
    $('#fnote').textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => $('#fnote').textContent = '', ms);
  }
  function showCatch(item) {
    const el = $('#fcatch');
    el.textContent = `${ICONS[item]} ${NAMES[item]}  ${PRICES[item] ? '+' + PRICES[item] + ' ₽ в цене' : 'мусор'}`;
    el.hidden = false;
    clearTimeout(catchTimer);
    catchTimer = setTimeout(() => el.hidden = true, 2400);
  }
  function reset() {
    me = { x: 0, y: 0, z: 1, vy: 0, yaw: 0, ground: true, moving: false, rod: 0, bite: false, cx: 0, cz: 0 };
    camYaw = 0; camPitch = 0.12; panelOpen = false;
    $('#fpanel').hidden = true; $('#finv').hidden = true; $('#fcatch').hidden = true;
  }

  /* ---------- Действия ---------- */
  const sendWs = (data) => { if (ws?.readyState === 1) ws.send(JSON.stringify(data)); };
  const dist = (p) => Math.hypot(me.x - p.x, me.z - p.z);
  const target = () => ({ x: me.x + Math.sin(camYaw) * CAST, z: me.z + Math.cos(camYaw) * CAST });
  const canCast = () => { const t = target(); return inWater(t.x, t.z); };

  const actions = {
    take() { me.rod = 1; note('Удочка в руках! Иди к воде'); },
    put() { me.rod = 0; },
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
    ctx = null; let hint = '';
    if (panelOpen) ctx = null;
    else if (me.rod === 2) { ctx = me.bite ? { label: 'Тянуть!', act: 'reel', hot: true } : { label: 'Смотать', act: 'reel' }; hint = me.bite ? '' : 'Ждём поклёвку…'; }
    else if (dist(NPC) < 5) ctx = { label: '💬 Рыбак', act: 'talk' };
    else if (me.rod === 0) { if (dist(RACK) < 3.2) ctx = { label: '🎣 Взять удочку', act: 'take' }; else hint = 'Возьми удочку у стойки'; }
    else if (dist(RACK) < 3.2) ctx = { label: 'Положить удочку', act: 'put' };
    else if (canCast()) ctx = { label: '🎣 Закинуть', act: 'cast' };
    else hint = 'Подойди к воде и повернись к ней';
    const b = $('#fact');
    b.hidden = !ctx; b.textContent = ctx?.label || '';
    b.classList.toggle('hot', !!ctx?.hot);
    $('#fhint').textContent = hint;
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
  function openPanel() { panelOpen = true; keys.clear(); renderPanel(); $('#fpanel').hidden = false; }
  $('#fclose').onclick = () => { panelOpen = false; $('#fpanel').hidden = true; };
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
    const eye = [me.x, 1.6, me.z], cosP = Math.cos(camPitch);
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
      p.x += (to.x - p.x) * k; p.z += (to.z - p.z) * k;
      p.yaw += Math.atan2(Math.sin(to.yaw - p.yaw), Math.cos(to.yaw - p.yaw)) * k;
      animate(p.pose, dt, to);
      if (to.rod > 0) p.pose.ra = -0.9;
      if (to.rod === 2) bobber(to.cx, to.cz, to.bite, t);
      if (Math.hypot(p.x - me.x, p.z - me.z) < 0.8) { p.tag.hidden = true; continue; }
      r.avatar(p.boxes, p.x, 0, p.z, p.yaw, SCALE, p.pose);
      if (to.rod > 0) r.avatar(rodBoxes, p.x, 0, p.z, p.yaw, SCALE, p.pose);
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
  const state = () => ({ x: +me.x.toFixed(2), y: 0, z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), vy: 0, moving: me.moving,
    ground: true, rod: me.rod, bite: me.bite, cx: +me.cx.toFixed(1), cz: +me.cz.toFixed(1) });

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
      else if (m.type === 'caught') { me.rod = 1; me.bite = false; inv = m.fishing; hud(); showCatch(m.item); }
      else if (m.type === 'inv') {
        inv = m.fishing; hud();
        renderPanel(m.error || (m.sold ? `Продано на ${m.sold} ₽` : ''));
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
    else if (!e.repeat && ['Space', 'Enter', 'NumpadEnter', 'KeyE'].includes(e.code)) doAction();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const stick = $('#fstick'), knob = $('#fknob');
  function moveStick(e) {
    const rect = stick.getBoundingClientRect(), R = rect.width / 2;
    let x = (e.clientX - rect.left - R) / (R * 0.7), y = (e.clientY - rect.top - R) / (R * 0.7);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    joy.x = x; joy.y = y;
    knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
  }
  function dropStick() { joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; }
  stick.onpointerdown = (e) => { joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); moveStick(e); };
  stick.onpointermove = (e) => { if (e.pointerId === joy.id) moveStick(e); };
  stick.onpointerup = stick.onpointercancel = dropStick;
  $('#fact').onclick = () => doAction();

  canvas.onpointerdown = (e) => { look = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => {
    if (!look || e.pointerId !== look.id || !active) return;
    const k = 0.006 * opts.settings.sensitivity;
    camYaw -= (e.clientX - look.x) * k;
    camPitch = Math.min(1.2, Math.max(-1.2, camPitch + (e.clientY - look.y) * k));
    look.x = e.clientX; look.y = e.clientY;
  };
  canvas.onpointerup = canvas.onpointercancel = () => look = null;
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
    $('#finvtotal').textContent = `Всего: ${bagCount()}`;
    const list = $('#finvlist'); list.replaceChildren();
    const entries = Object.entries(inv.bag).filter(([, n]) => n > 0);
    if (!entries.length) { const p = document.createElement('p'); p.textContent = 'Пока пусто. Поймай что-нибудь!'; list.append(p); }
    for (const [item, n] of entries) {
      const d = document.createElement('div'); d.className = 'fslot';
      d.innerHTML = '<i></i><b></b><span></span>';
      d.children[0].textContent = ICONS[item]; d.children[1].textContent = `${NAMES[item]} × ${n}`;
      d.children[2].textContent = `${PRICES[item] * n} ₽`;
      list.append(d);
    }
  }
  $('#fbagbtn').onclick = () => { if (!$('#finv').hidden) { $('#finv').hidden = true; panelOpen = false; return; } panelOpen = true; keys.clear(); renderInv(); $('#finv').hidden = false; };
  $('#finvclose').onclick = () => { $('#finv').hidden = true; panelOpen = false; };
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

  return { start, stop, debug: () => ({ me, others, inv, ctx, keys }) };
})();
