/* Редактор игр «Create»: серая платформа, блоки, цветы, UI, персонажи, скрипты. Всё считается в браузере, на сервер уходит готовая игра */
const Studio = (() => {
  const U = UGC, SCALE = 0.34;
  const COLORS = ['#d98b3a', '#e8505b', '#ff5fa2', '#ffd23f', '#2fd36b', '#3f9b4a', '#3a7bd5', '#8e6cc9', '#ffffff', '#9aa3ad', '#4a4f58', '#6b4a2b'];
  const DEF_COLORS = { carrot: '#2fa36b', stripes: '#e8505b', jeans: '#3f6fb5', shorts: '#8a6a45', ushanka: '#7a5236', glasses: '#21f07a', bear: '#161616' };
  let root, canvas, r, opts, data, game, active = false, frame = 0, testing = false, dirty = false;
  let cam = { tx: 0, ty: 0, tz: 0, dist: 24, yaw: 0.6, pitch: 0.75 };
  let tool = 'select', placeType = 'cube', tab = 'blocks', sel = -1, selNpc = -1, selUi = -1, selScr = -1;
  const avatars = new Map();

  const h = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  const touch = () => { dirty = true; renderUI(); };
  const round = (v, s = 0.5) => Math.round(v / s) * s;
  const fix = (v) => +(+v).toFixed(2);

  /* ---------- сборка окна ---------- */
  function build() {
    root = h('section', { id: 'studio', hidden: true });
    canvas = h('canvas', { id: 'stCanvas' });
    root.append(canvas,
      h('div', { id: 'stTop' },
        h('button', { type: 'button', onclick: () => leave() }, '←'),
        h('button', { type: 'button', id: 'stHelpBtn', onclick: () => helpDialog() }, '❓ Подсказки'),
        h('b', { id: 'stName' }, ''),
        h('button', { type: 'button', onclick: () => test() }, '▶ Тест'),
        h('button', { type: 'button', onclick: () => save(true) }, '💾'),
        h('button', { type: 'button', class: 'pub', onclick: () => publishDialog() }, '🚀 Выложить')),
      h('div', { id: 'stJoyL', class: 'st-joy' }, h('i')), h('div', { id: 'stJoyR', class: 'st-joy' }, h('i')),
      h('div', { id: 'stPanel' }, h('div', { id: 'stTabs' }), h('div', { id: 'stBody' })),
      h('div', { id: 'stUI' }),
      h('div', { id: 'stModal', hidden: true }));
    document.body.append(root);
    bindCanvas(); bindJoy($('#stJoyL'), joyL); bindJoy($('#stJoyR'), joyR);
  }
  // два джойстика: левый ходит по месту, правый крутит камеру
  const joyL = { x: 0, y: 0 }, joyR = { x: 0, y: 0 };
  function bindJoy(el, v) {
    const knob = el.firstChild; let id = null;
    const set = (e) => {
      const r = el.getBoundingClientRect(), R = r.width / 2;
      let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R); const d = Math.hypot(dx, dy), m = R * 0.7;
      if (d > m) { dx = dx / d * m; dy = dy / d * m; }
      v.x = dx / m; v.y = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    const end = (e) => { if (e.pointerId !== id) return; id = null; v.x = v.y = 0; knob.style.transform = ''; };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; el.setPointerCapture(id); set(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  function panBy(dx, dz, s) {
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
    cam.tx = Math.max(-60, Math.min(60, cam.tx + (fx * dz - fz * dx) * s));
    cam.tz = Math.max(-60, Math.min(60, cam.tz + (fz * dz + fx * dx) * s));
  }
  let lastStamp = 0;
  function joyStep(stamp) {
    const dt = Math.min(0.05, Math.max(0, (stamp - lastStamp) / 1000)); lastStamp = stamp;
    if (joyL.x || joyL.y) panBy(joyL.x, -joyL.y, Math.max(5, cam.dist * 0.6) * dt);
    if (joyR.x || joyR.y) { cam.yaw -= joyR.x * 2.4 * dt; cam.pitch = Math.max(0.12, Math.min(1.5, cam.pitch + joyR.y * 1.6 * dt)); }
  }

  /* ---------- камера и выбор мышкой/пальцем ---------- */
  const eyeOf = () => { const cp = Math.cos(cam.pitch); return [cam.tx + cam.dist * Math.sin(cam.yaw) * cp, cam.ty + cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * Math.cos(cam.yaw) * cp]; };
  const ZOOM = 1.1;
  function rayAt(px, py) {
    const eye = eyeOf(), f = norm([cam.tx - eye[0], cam.ty - eye[1], cam.tz - eye[2]]);
    const rr = norm(cross(f, [0, 1, 0])), u = cross(rr, f);
    const w = canvas.clientWidth, hh = canvas.clientHeight, fy = ZOOM, fx = ZOOM / (w / hh);
    const nx = (px / w) * 2 - 1, ny = 1 - (py / hh) * 2;
    const d = norm([f[0] + rr[0] * nx / fx + u[0] * ny / fy, f[1] + rr[1] * nx / fx + u[1] * ny / fy, f[2] + rr[2] * nx / fx + u[2] * ny / fy]);
    return { o: eye, d };
  }
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // луч и коробка: возвращает расстояние и ось грани
  function hitBox(ray, c, hs) {
    let t0 = 0, t1 = 1e9, axis = -1, sign = 1;
    for (let i = 0; i < 3; i++) {
      const o = ray.o[i] - c[i], d = ray.d[i];
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > hs[i]) return null; continue; }
      let a = (-hs[i] - o) / d, b = (hs[i] - o) / d, s = -1;
      if (a > b) { [a, b] = [b, a]; s = 1; }
      if (a > t0) { t0 = a; axis = i; sign = s; }
      if (b < t1) t1 = b;
      if (t0 > t1) return null;
    }
    return axis < 0 ? null : { t: t0, axis, sign };
  }
  function pick(px, py) {
    const ray = rayAt(px, py);
    let best = null;
    const take = (h2) => { if (h2 && (!best || h2.t < best.t)) best = h2; };
    data.blocks.forEach((b, i) => { const h2 = hitBox(ray, [b.x, b.y + b.sy / 2, b.z], [b.sx / 2, b.sy / 2, b.sz / 2]); if (h2) take({ ...h2, kind: 'block', i }); });
    data.npcs.forEach((n, i) => { const h2 = hitBox(ray, [n.x, 0.8, n.z], [0.45, 0.8, 0.45]); if (h2) take({ ...h2, kind: 'npc', i }); });
    if (ray.d[1] < -1e-4) {
      const t = -ray.o[1] / ray.d[1], x = ray.o[0] + ray.d[0] * t, z = ray.o[2] + ray.d[2] * t, L = data.base.size / 2;
      if (Math.abs(x) <= L && Math.abs(z) <= L) take({ t, kind: 'ground', axis: 1, sign: -1 });
    }
    if (best) best.p = [ray.o[0] + ray.d[0] * best.t, ray.o[1] + ray.d[1] * best.t, ray.o[2] + ray.d[2] * best.t];
    return best;
  }
  function tap(px, py) {
    const hit = pick(px, py);
    if (tool === 'place' && tab === 'blocks') {
      if (!hit || hit.kind === 'npc') return;
      const d = U.TYPES[placeType]; let x, y, z;
      if (hit.kind === 'ground') { x = round(hit.p[0], 1); z = round(hit.p[2], 1); y = 0; }
      else {
        const b = data.blocks[hit.i];
        const dir = hit.sign < 0 ? -1 : 1;
        if (hit.axis === 1) { x = round(hit.p[0], 0.5); z = round(hit.p[2], 0.5); y = dir > 0 ? b.y + b.sy : b.y - d.sy; }
        else if (hit.axis === 0) { x = b.x + dir * (b.sx / 2 + d.sx / 2); z = round(hit.p[2], 0.5); y = b.y; }
        else { z = b.z + dir * (b.sz / 2 + d.sz / 2); x = round(hit.p[0], 0.5); y = b.y; }
      }
      if (data.blocks.length >= 500) return opts.notify('Больше 500 блоков нельзя');
      if (placeType === 'spawn') { const old = data.blocks.findIndex((b) => b.t === 'spawn'); if (old >= 0) data.blocks.splice(old, 1); }
      data.blocks.push(U.newBlock(placeType, fix(x), fix(y), fix(z)));
      sel = data.blocks.length - 1; touch(); panel();
      return;
    }
    if (hit?.kind === 'block') { tab = 'blocks'; sel = hit.i; tool = 'select'; }
    else if (hit?.kind === 'npc') { tab = 'npc'; selNpc = hit.i; }
    else if (tab === 'blocks') sel = -1;
    panel();
  }
  function bindCanvas() {
    const pts = new Map(); let moved = 0, startAt = null, pinch = 0, drag = null;
    const local = (e) => { const rc = canvas.getBoundingClientRect(); return [e.clientX - rc.left, e.clientY - rc.top]; };
    const grab = (e) => { // взяли блок или персонажа
      drag = null; if (tool !== 'select') return;
      const hit = pick(...local(e)); if (!hit || hit.kind === 'ground') return;
      const o = hit.kind === 'block' ? data.blocks[hit.i] : data.npcs[hit.i];
      drag = { o, kind: hit.kind, i: hit.i, h: hit.p[1], dx: o.x - hit.p[0], dz: o.z - hit.p[2], on: false };
    };
    const dragTo = (e) => { // тянем по горизонтали на высоте, за которую взяли
      const ray = rayAt(...local(e)); if (Math.abs(ray.d[1]) < 1e-3) return;
      const t = (drag.h - ray.o[1]) / ray.d[1]; if (t <= 0) return;
      const L = data.base.size / 2, lim = (v) => fix(Math.max(-L, Math.min(L, round(v, 0.5))));
      drag.o.x = lim(ray.o[0] + ray.d[0] * t + drag.dx); drag.o.z = lim(ray.o[2] + ray.d[2] * t + drag.dz); dirty = true;
    };
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) { moved = 0; startAt = { x: e.clientX, y: e.clientY }; grab(e); } else drag = null; pinch = 0; });
    canvas.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()]; const d0 = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        const d1 = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) cam.dist = Math.max(5, Math.min(90, cam.dist * pinch / d1)); pinch = d1; moved = 99; void d0; return;
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 10 && drag) {
        if (!drag.on) { drag.on = true; if (drag.kind === 'block') { tab = 'blocks'; sel = drag.i; } else { tab = 'npc'; selNpc = drag.i; } panel(); }
        dragTo(e); return;
      }
      if (moved > 10) { cam.yaw -= dx * 0.008; cam.pitch = Math.max(0.12, Math.min(1.5, cam.pitch + dy * 0.006)); }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const was = pts.size; pts.delete(e.pointerId);
      if (drag?.on) { drag = null; panel(); return; }
      drag = null;
      if (was === 1 && moved <= 10 && e.type === 'pointerup') { const rc = canvas.getBoundingClientRect(); tap(e.clientX - rc.left, e.clientY - rc.top); }
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = Math.max(5, Math.min(90, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });
  }

  /* ---------- рисование ---------- */
  function npcBoxes(n) {
    const key = JSON.stringify([n.skin, n.parts]);
    if (!avatars.has(key)) avatars.set(key, [...buildAvatar({ skin: n.skin, shirt: null, pants: null, acc: null, hat: false, glasses: false, colors: DEF_COLORS }), ...(n.parts || []).map((q) => ({ pos: [q.ox, q.oy, q.oz], size: [q.sx, q.sy, q.sz], color: q.c }))]);
    return avatars.get(key);
  }
  const frameBox = (b, c) => { // жёлтая рамка вокруг выбранного
    const [x0, x1, y0, y1, z0, z1] = [b.x - b.sx / 2 - 0.05, b.x + b.sx / 2 + 0.05, b.y - 0.05, b.y + b.sy + 0.05, b.z - b.sz / 2 - 0.05, b.z + b.sz / 2 + 0.05], t = 0.07;
    for (const y of [y0, y1]) for (const z of [z0, z1]) r.box({ pos: [(x0 + x1) / 2, y, z], size: [x1 - x0, t, t], color: c });
    for (const y of [y0, y1]) for (const x of [x0, x1]) r.box({ pos: [x, y, (z0 + z1) / 2], size: [t, t, z1 - z0], color: c });
    for (const x of [x0, x1]) for (const z of [z0, z1]) r.box({ pos: [x, (y0 + y1) / 2, z], size: [t, y1 - y0, t], color: c });
  };
  function draw(time) {
    const eye = eyeOf(), aspect = canvas.clientWidth / canvas.clientHeight;
    const project = r.begin(eye, [cam.tx, cam.ty, cam.tz], ZOOM, 0.5);
    if (!project) return;
    for (const b of U.boxesOf({ ...data, __editor: true }, null, time)) r.box(b);
    const L = data.base.size / 2;
    for (let g = -L; g <= L; g += 5) { r.box({ pos: [g, 0.02, 0], size: [0.04, 0.02, L * 2], color: '#7b7e84' }); r.box({ pos: [0, 0.02, g], size: [L * 2, 0.02, 0.04], color: '#7b7e84' }); }
    data.npcs.forEach((n, i) => { r.avatar(npcBoxes(n), n.x, 0, n.z, 0, SCALE * (n.scale || 1), null); if (tab === 'npc' && i === selNpc) r.box({ pos: [n.x, 2.4 * (n.scale || 1) + 0.3, n.z], size: [0.3, 0.3, 0.3], color: '#ffd23f' }); });
    if (tab === 'blocks' && data.blocks[sel]) frameBox(data.blocks[sel], '#ffd23f');
    void aspect;
  }
  /* ---------- UI игры прямо в редакторе ---------- */
  const UIPOS = { tl: 'left:2%;top:2%', tc: 'left:50%;top:2%;transform:translateX(-50%)', tr: 'right:2%;top:2%', ml: 'left:2%;top:45%', mc: 'left:50%;top:45%;transform:translate(-50%,-50%)', mr: 'right:2%;top:45%', bl: 'left:2%;bottom:2%', bc: 'left:50%;bottom:2%;transform:translateX(-50%)', br: 'right:2%;bottom:2%' };
  let uiDrag = null;
  function renderUI() {
    if (!root || !data || uiDrag) return;
    $('#stUI').replaceChildren(...data.ui.map((u, i) => {
      const e = h('div', { class: (u.k === 'button' ? 'ui-btn' : 'ui-label') + (tab === 'ui' && i === selUi ? ' on' : '') }, u.k === 'score' ? `${u.text} 0` : u.text || ' ');
      e.style.cssText = u.x != null && u.y != null ? `left:${u.x}%;top:${u.y}%;transform:translate(-50%,-50%)` : (UIPOS[u.pos] || UIPOS.tl);
      if (u.k === 'button') e.style.borderColor = u.c; else e.style.color = u.c;
      if (u.fs) e.style.fontSize = u.fs + 'px'; if (u.bg) e.style.background = u.bg;
      let start = null;
      e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); e.setPointerCapture(ev.pointerId); const b = e.getBoundingClientRect(); start = { x: ev.clientX, y: ev.clientY, dx: b.left + b.width / 2 - ev.clientX, dy: b.top + b.height / 2 - ev.clientY }; uiDrag = { moved: false }; });
      e.addEventListener('pointermove', (ev) => {
        if (!start || (!uiDrag.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6)) return;
        uiDrag.moved = true;
        const a = $('#stUI').getBoundingClientRect();
        u.x = Math.round(Math.max(0, Math.min(100, (ev.clientX + start.dx - a.left) / a.width * 100)));
        u.y = Math.round(Math.max(0, Math.min(100, (ev.clientY + start.dy - a.top) / a.height * 100)));
        e.style.left = u.x + '%'; e.style.top = u.y + '%'; e.style.right = e.style.bottom = 'auto'; e.style.transform = 'translate(-50%,-50%)';
      });
      const end = () => { if (!start) return; start = null; const moved = uiDrag.moved; uiDrag = null; if (moved) dirty = true; tab = 'ui'; selUi = i; $('#stPanel').classList.remove('min'); panel(); };
      e.addEventListener('pointerup', end); e.addEventListener('pointercancel', end);
      return e;
    }));
  }

  /* ---------- подсказки: чем и как пользоваться ---------- */
  const HELP = [
    ['👆 Как смотреть и двигать', ['Левый джойстик — ходить по месту, правый — крутить камеру.', 'Два пальца — приблизить или отдалить.', 'Тяни блок или персонажа пальцем, чтобы передвинуть.', '⇅ — свернуть или развернуть окно.']],
    ['🧱 Блоки', ['Выбери блок, цветок, лаву, батут, монету и нажми на платформу.', '«👆 Выбрать» и нажми на блок: меняй цвет, размер, высоту, копируй или удаляй.', 'Поставь «Старт», где появляется игрок, и «Финиш», где победа.']],
    ['🔤 UI', ['Надпись, кнопка и счётчик очков появятся на экране игрока.', 'Их можно тянуть пальцем прямо по экрану редактора.', 'Кнопке можно дать действия или код Python.']],
    ['🧍 Персонажи', ['«➕ Персонаж», потом имя, что говорит, цвета и размер.', '«Свои детали» — шапка, рога, хвост.', 'Чтобы ходил за игроком: «🐍 Python» и напиши self.follow(player, 4)']],
    ['📜 Скрипты', ['Простые действия: при старте, по таймеру или по очкам.', '🐍 Python — настоящий код. Кнопка «📖 Команды» покажет, что можно писать.']],
    ['⚙️ Игра', ['Название, цвет неба и платформы, размер, 50 звуков.']],
    ['▶ Проверить и выложить', ['«▶ Тест» — сыграть самому, «💾» — сохранить.', '«🚀 Выложить» стоит 100 🥕, игру сначала проверяет админ.']]
  ];
  function helpDialog() {
    const link = 'https://morkovblox.onrender.com/';
    modal([h('h3', {}, '❓ Подсказки'),
      ...HELP.map(([title, lines]) => h('details', { class: 'st-help' }, h('summary', {}, title), h('ul', {}, lines.map((l) => h('li', {}, l))))),
      h('div', { class: 'st-help st-helpai' }, h('b', {}, '🙋 Не умеешь пользоваться? Попроси Google Ассистент'),
        h('p', {}, 'На телефоне он теперь называется Gemini. Открой его и сделай так:'),
        h('ol', {},
          h('li', {}, 'Скинь ему ссылку на Морковьблокс: ', h('span', { class: 'st-link' }, link)),
          h('li', {}, 'Сделай скриншоты редактора и прикрепи их, чтобы он разобрался.'),
          h('li', {}, 'Напиши, что хочешь сделать. Например: «Как сделать, чтобы дракон ходил за игроком?»')),
        h('p', { class: 'note' }, 'Пароль и другие личные данные не отправляй.'),
        h('button', { type: 'button', onclick: (e) => { const b = e.target; navigator.clipboard?.writeText(link).then(() => { b.textContent = 'Ссылка скопирована ✓'; }, () => opts.notify('Скопируй ссылку вручную')); } }, '📋 Скопировать ссылку')),
      h('button', { type: 'button', class: 'big', onclick: closeModal }, 'Понятно')]);
    $('#stModal .st-card').scrollTop = 0;
  }

  function loop(stamp) {
    if (!active) return;
    joyStep(stamp);
    if (!testing) draw(stamp / 1000);
    frame = requestAnimationFrame(loop);
  }

  /* ---------- панель снизу ---------- */
  const TABS = [['blocks', '🧱 Блоки'], ['ui', '🔤 UI'], ['npc', '🧍 Персонажи'], ['scripts', '📜 Скрипты'], ['game', '⚙️ Игра']];
  function stepper(label, obj, key, step, lo, hi, after) {
    return h('div', { class: 'st-step' }, h('span', {}, label),
      h('button', { type: 'button', onclick: () => { obj[key] = fix(Math.max(lo, +obj[key] - step)); touch(); (after || panel)(); } }, '−'),
      h('output', {}, String(fix(obj[key]))),
      h('button', { type: 'button', onclick: () => { obj[key] = fix(Math.min(hi, +obj[key] + step)); touch(); (after || panel)(); } }, '+'));
  }
  const colorRow = (label, obj, key, list = COLORS) => h('div', { class: 'st-colors' }, h('span', {}, label),
    list.map((c) => h('button', { type: 'button', class: 'sw' + (obj[key] === c ? ' on' : ''), style: `background:${c}`, onclick: () => { obj[key] = c; touch(); panel(); } })),
    h('input', { type: 'color', value: obj[key], oninput: (e) => { obj[key] = e.target.value; touch(); } }));
  const textRow = (label, obj, key, max) => h('label', { class: 'st-text' }, label, h('input', { value: obj[key] || '', maxlength: max, oninput: (e) => { obj[key] = e.target.value; touch(); if (key === 'name') $('#stName').textContent = e.target.value; } }));
  const actBtn = (label, list, title) => h('button', { type: 'button', onclick: () => actsDialog(title, list) }, `${label} (${list.length})`);
  const $ = (s) => root.querySelector(s);

  /* ---------- редактор Python ---------- */
  const PYENV = () => [...Object.keys(Py.builtins()), ...U.PYENV];
  function checkCode(code) {
    if (!code.trim()) return null;
    try { Py.compile(code, PYENV()); return null; } catch (e) { return `Строка ${e.line || '?'}: ${e.message}`; }
  }
  const codeBtn = (label, obj, who) => h('button', { type: 'button', onclick: () => codeDialog(label, obj, who) }, `🐍 Python${obj.code?.trim() ? ` (${obj.code.split('\n').length} стр.)` : ''}`);
  const REF = {
    block: 'Настоящий Python. def on_touch(): — игрок коснулся; def on_press(): — нажал. self: x y z color visible width height length; hide() show() move_to(x,y,z,скорость) distance_to(o) touching(o)',
    npc: 'self: x y z name; follow(цель,скорость) flee(цель,скорость) wander(радиус) move_to(x,z,скорость) stop() look_at(цель) jump() say(текст) distance_to(o) touching(o). Функции on_touch() и on_press() вызывает игра',
    ui: 'Код кнопки выполняется при каждом нажатии',
    script: 'Код выполняется один раз, когда игра началась'
  };
  const COMMON = 'Везде: player — только тот, про кого скрипт (x y z name score speed; teleport(x,y,z) kill() launch(v) say(t) distance_to(o)). players — список ВСЕХ игроков, player1, player2, player3… — по порядку входа в игру (у них то же самое, кроме чтения score; speed и score можно задать). wait(сек), say(t), play("звук"), add_score(n), set_score(n), win(t), kill(), ui(номер,t), get_block(номер), get_npc("имя"), time(), print(...), math, random';
  function codeDialog(label, obj, who) {
    let tmr = 0;
    const msg = h('p', { class: 'note st-msg' }, '');
    const ta = h('textarea', { class: 'st-code', rows: 9, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', value: obj.code || '', oninput: (e) => { obj.code = e.target.value.slice(0, 6000); touch(); clearTimeout(tmr); tmr = setTimeout(show, 400); } });
    ta.value = obj.code || '';
    const show = async () => {
      const code = ta.value;
      if (!code.trim()) { msg.textContent = ''; return; }
      if (PyHost.status() === 'loading' || PyHost.status() === 'idle') { msg.textContent = '⏳ Python загружается…'; msg.className = 'note st-msg'; }
      const r = await PyHost.check(code);
      if (ta.value !== code) return;
      let er = null, note = '';
      if (r === undefined) { er = checkCode(code); note = ' (Python не загрузился, проверка упрощённая)'; } else if (r) er = `Строка ${r.line || '?'}: ${r.msg}`;
      msg.textContent = er ? '⚠️ ' + er : '✅ Ошибок нет' + note; msg.className = 'note st-msg' + (er ? ' bad' : '');
    };
    const ref = h('div', { class: 'st-ref', hidden: true }, h('p', {}, REF[who]), h('p', {}, COMMON), h('p', {}, 'Звуки: ' + Object.keys(U.SOUNDS).join(', ')));
    PyHost.ensure();
    modal([h('b', {}, `🐍 ${label}`), ta, msg, ref,
      h('div', { class: 'st-row' }, h('button', { type: 'button', onclick: () => { ref.hidden = !ref.hidden; } }, '📖 Команды'),
        h('button', { type: 'button', onclick: () => { ta.value = ''; obj.code = ''; touch(); show(); } }, 'Очистить'),
        h('button', { type: 'button', class: 'big', onclick: closeModal }, 'Готово'))]);
    show();
  }

  let lastTab = '';
  function panel() {
    const bodyEl = $('#stBody'), keep = lastTab === tab ? bodyEl.scrollTop : 0; lastTab = tab;
    // выбранные номера могли устареть после удаления
    selUi = Math.min(selUi, data.ui.length - 1); selNpc = Math.min(selNpc, data.npcs.length - 1); selScr = Math.min(selScr, data.scripts.length - 1); sel = Math.min(sel, data.blocks.length - 1);
    try { panelInner(); } catch (e) { console.error(e); bodyEl.replaceChildren(h('p', { class: 'note bad' }, 'Окно не открылось: ' + (e.message || e) + '. Нажми на другую вкладку.')); }
    bodyEl.scrollTop = keep;
    renderUI();
  }
  function panelInner() {
    $('#stName').textContent = game?.name || 'Моя игра';
    const tabs = $('#stTabs'); tabs.replaceChildren(h('button', { type: 'button', onclick: () => { $('#stPanel').classList.toggle('min'); } }, '⇅'), ...TABS.map(([k, n]) => h('button', { type: 'button', class: tab === k ? 'on' : '', onclick: () => { tab = k; $('#stPanel').classList.remove('min'); panel(); } }, n)));
    const body = $('#stBody'); body.replaceChildren();
    if (tab === 'blocks') {
      body.append(
        h('div', { class: 'st-row' },
          h('button', { type: 'button', class: tool === 'select' ? 'on' : '', onclick: () => { tool = 'select'; panel(); } }, '👆 Выбрать'),
          ...Object.entries(U.TYPES).map(([k, t]) => h('button', { type: 'button', class: tool === 'place' && placeType === k ? 'on' : '', onclick: () => { tool = 'place'; placeType = k; panel(); } }, `${t.icon} ${t.name}`))),
        h('p', { class: 'note' }, tool === 'place' ? `Нажми на платформу или блок, чтобы поставить: ${U.TYPES[placeType].name}` : 'Нажми на блок, чтобы выбрать. Тяни блок или персонажа, чтобы передвинуть. Пустое место — вращать, два пальца — приблизить.'));
      const b = data.blocks[sel];
      if (b) {
        const d = U.TYPES[b.t];
        body.append(h('div', { class: 'st-insp' },
          h('b', {}, `${d.icon} ${d.name} №${sel + 1}`),
          colorRow(b.t === 'flower' ? '🌸 Лепестки' : 'Цвет', b, 'c'),
          b.t === 'flower' ? colorRow('🟡 Серединка', b, 'c2') : null,
          stepper('Ширина', b, 'sx', 0.5, 0.2, 40), stepper('Высота', b, 'sy', 0.5, 0.1, 40), stepper('Длина', b, 'sz', 0.5, 0.2, 40),
          stepper('x', b, 'x', 0.5, -100, 100), stepper('Высота над полом', b, 'y', 0.5, -5, 100), stepper('z', b, 'z', 0.5, -100, 100),
          d.solid !== false ? h('label', { class: 'st-check' }, h('input', { type: 'checkbox', checked: b.solid !== false, onchange: (e) => { b.solid = e.target.checked; touch(); } }), 'Твёрдый (сквозь него не пройти)') : null,
          h('div', { class: 'st-row' },
            codeBtn(`Блок №${sel + 1}`, b, 'block'), actBtn('⚡ Касание', b.touch, 'Когда игрок коснулся'), actBtn('🖐 Нажатие', b.press, 'Когда игрок нажал «Нажать» рядом'),
            h('button', { type: 'button', onclick: () => { data.blocks.push({ ...structuredClone(b), x: b.x + b.sx, }); sel = data.blocks.length - 1; touch(); panel(); } }, '📋 Копия'),
            h('button', { type: 'button', class: 'danger', onclick: () => { data.blocks.splice(sel, 1); sel = -1; touch(); panel(); } }, '🗑 Удалить'))));
      }
    } else if (tab === 'ui') {
      body.append(h('div', { class: 'st-row' }, ...Object.entries(U.UIK).map(([k, d]) => h('button', { type: 'button', onclick: () => { if (data.ui.length >= 20) return; data.ui.push({ k, text: k === 'score' ? 'Очки:' : k === 'button' ? 'Кнопка' : 'Привет!', pos: k === 'button' ? 'mr' : 'tl', c: '#ffffff', fs: 18, bg: '', x: null, y: null, press: [], code: '' }); selUi = data.ui.length - 1; touch(); panel(); } }, `➕ ${d.icon} ${d.name}`))),
        h('div', { class: 'st-row' }, data.ui.map((u, i) => h('button', { type: 'button', class: i === selUi ? 'on' : '', onclick: () => { selUi = i; panel(); } }, `#${i + 1} ${U.UIK[u.k].icon}`))));
      const u = data.ui[selUi];
      if (u) body.append(h('div', { class: 'st-insp' }, h('b', {}, `#${selUi + 1} ${U.UIK[u.k].name}`), textRow('Текст', u, 'text', 40),
        h('label', { class: 'st-text' }, 'Где стоит', h('select', { onchange: (e) => { u.pos = e.target.value; touch(); } }, Object.entries(U.POS).map(([k, n]) => h('option', { value: k, selected: u.pos === k }, n)))),
        colorRow('Цвет текста', u, 'c', COLORS),
        stepper('Размер букв', u, 'fs', 2, 10, 60),
        h('div', { class: 'st-colors' }, h('span', {}, 'Фон'), ['', '#000000', '#ffffff', '#e8505b', '#3a7bd5', '#2fd36b'].map((c) => h('button', { type: 'button', class: 'sw' + ((u.bg || '') === c ? ' on' : ''), style: c ? `background:${c}` : 'background:repeating-linear-gradient(45deg,#fff 0 4px,#ccc 4px 8px)', onclick: () => { u.bg = c; touch(); panel(); } }))),
        h('label', { class: 'st-check' }, h('input', { type: 'checkbox', checked: u.x != null, onchange: (e) => { if (e.target.checked) { u.x = 50; u.y = 50; } else { u.x = u.y = null; } touch(); panel(); } }), 'Поставить точно (в процентах)'),
        u.x != null ? [stepper('Слева, %', u, 'x', 5, 0, 100), stepper('Сверху, %', u, 'y', 5, 0, 100)] : null,
        u.k === 'button' ? h('div', { class: 'st-row' }, codeBtn(`Кнопка №${selUi + 1}`, u, 'ui'), actBtn('⚡ Действия', u.press, 'Когда нажали кнопку')) : null,
        h('button', { type: 'button', class: 'danger', onclick: () => { data.ui.splice(selUi, 1); selUi = -1; touch(); panel(); } }, '🗑 Удалить')));
      else body.append(h('p', { class: 'note' }, 'Добавь надпись, кнопку или счётчик очков. Они появятся на экране игрока.'));
    } else if (tab === 'npc') {
      body.append(h('div', { class: 'st-row' },
        h('button', { type: 'button', onclick: () => { if (data.npcs.length >= 20) return; data.npcs.push(U.newNpc(fix(round(cam.tx, 1)), fix(round(cam.tz, 1)))); selNpc = data.npcs.length - 1; touch(); panel(); } }, '➕ Персонаж'),
        data.npcs.map((n, i) => h('button', { type: 'button', class: i === selNpc ? 'on' : '', onclick: () => { selNpc = i; cam.tx = n.x; cam.tz = n.z; panel(); } }, `🧍 ${n.name}`))));
      const n = data.npcs[selNpc];
      if (n) body.append(h('div', { class: 'st-insp' }, h('b', {}, `🧍 ${n.name}`), textRow('Имя', n, 'name', 16), textRow('Что говорит', n, 'say', 90),
        colorRow('Голова', n.skin, 'head', ['#9aa0a8', '#f2b880', '#ffd9b3', '#c68642', '#8d5524', '#e8505b', '#3a7bd5']), colorRow('Тело', n.skin, 'torso', ['#ffffff', ...COLORS]), colorRow('Руки', n.skin, 'arms', ['#ffffff', ...COLORS]), colorRow('Ноги', n.skin, 'legs', ['#ffffff', ...COLORS]),
        stepper('Размер', n, 'scale', 0.1, 0.4, 3),
        h('b', {}, `Свои детали (${(n.parts || []).length}/8)`),
        (n.parts ||= []).map((q, qi) => h('div', { class: 'st-act' }, h('b', {}, `Деталь ${qi + 1}`), colorRow('Цвет', q, 'c'),
          stepper('Ширина', q, 'sx', 0.2, 0.1, 6), stepper('Высота', q, 'sy', 0.2, 0.1, 6), stepper('Толщина', q, 'sz', 0.2, 0.1, 6),
          stepper('Влево/вправо', q, 'ox', 0.2, -6, 6), stepper('Вверх', q, 'oy', 0.2, -1, 10), stepper('Вперёд', q, 'oz', 0.2, -6, 6),
          h('button', { type: 'button', class: 'danger', onclick: () => { n.parts.splice(qi, 1); touch(); panel(); } }, '🗑 Убрать деталь'))),
        n.parts.length < 8 ? h('button', { type: 'button', onclick: () => { n.parts.push({ c: '#e8505b', sx: 1, sy: 1, sz: 1, ox: 0, oy: 5.9, oz: 0 }); touch(); panel(); } }, '➕ Деталь (шапка, рога, хвост…)') : null,
        stepper('x', n, 'x', 0.5, -100, 100), stepper('z', n, 'z', 0.5, -100, 100),
        h('label', { class: 'st-check' }, h('input', { type: 'checkbox', checked: n.walk, onchange: (e) => { n.walk = e.target.checked; touch(); } }), 'Ходит рядом'),
        h('div', { class: 'st-row' }, codeBtn(`Персонаж «${n.name}»`, n, 'npc'), actBtn('🖐 Действия', n.press, 'Когда нажали «Говорить»'), h('button', { type: 'button', class: 'danger', onclick: () => { data.npcs.splice(selNpc, 1); selNpc = -1; touch(); panel(); } }, '🗑 Удалить'))));
      else body.append(h('p', { class: 'note' }, 'Персонаж — серая голова и белое тело. Покрась, измени размер, добавь детали и напиши ему Python.'));
    } else if (tab === 'scripts') {
      const kinds = { py: '🐍 Python', start: 'Когда игра началась', timer: 'Каждые N секунд', score: 'Когда очков стало N' };
      body.append(h('div', { class: 'st-row' }, Object.entries(kinds).map(([k, n]) => h('button', { type: 'button', onclick: () => { if (data.scripts.length >= 20) return; data.scripts.push({ on: k, every: 5, n: 10, acts: [], code: '' }); selScr = data.scripts.length - 1; touch(); panel(); } }, `➕ ${n}`))),
        h('div', { class: 'st-row' }, data.scripts.map((s, i) => h('button', { type: 'button', class: i === selScr ? 'on' : '', onclick: () => { selScr = i; panel(); } }, `📜 ${i + 1}`))));
      const s = data.scripts[selScr];
      if (s) body.append(h('div', { class: 'st-insp' }, h('b', {}, `📜 Скрипт ${selScr + 1}: ${kinds[s.on]}`),
        s.on === 'timer' ? stepper('Секунд', s, 'every', 1, 1, 600) : null, s.on === 'score' ? stepper('Очков', s, 'n', 1, 0, 100000) : null,
        h('div', { class: 'st-row' }, s.on === 'py' ? codeBtn(`Скрипт ${selScr + 1}`, s, 'script') : actBtn('Действия', s.acts, 'Что делает скрипт'), h('button', { type: 'button', class: 'danger', onclick: () => { data.scripts.splice(selScr, 1); selScr = -1; touch(); panel(); } }, '🗑 Удалить'))));
      else body.append(h('p', { class: 'note' }, 'Главный Python-скрипт игры или простые действия. У блоков, персонажей и кнопок есть свой Python.'));
    } else {
      body.append(h('div', { class: 'st-insp' }, textRow('Название игры', game, 'name', 24),
        colorRow('Цвет неба', data, 'sky', ['#86bfe9', '#ffb86b', '#1d2b53', '#bfe6ff', '#c9a7f5', '#9ee37d']), colorRow('Цвет платформы', data.base, 'c', ['#8a8d93', '#5f9a4a', '#d9c38a', '#ffffff', '#4a4f58', '#3a7bd5']),
        h('label', { class: 'st-text' }, 'Размер платформы', h('select', { onchange: (e) => { data.base.size = +e.target.value; touch(); } }, [30, 60, 90, 120].map((n) => h('option', { value: n, selected: data.base.size === n }, `${n} × ${n}`)))),
        h('b', {}, '🔊 50 звуков (нажми — послушай)'),
        h('div', { class: 'st-row' }, Object.entries(U.SOUNDS).map(([k, n]) => h('button', { type: 'button', onclick: () => Sound.play(k) }, `${n} · ${k}`))),
        h('p', { class: 'note' }, 'В Python: play("id"). Id звука — слева от названия.')));
    }
  }

  /* ---------- окно «действия» ---------- */
  function modal(content) { const m = $('#stModal'); m.replaceChildren(h('div', { class: 'st-card' }, content)); m.hidden = false; }
  const closeModal = () => { $('#stModal').hidden = true; panel(); };
  function actsDialog(title, list) {
    const render = () => {
      modal([h('h3', {}, title),
        list.length ? null : h('p', { class: 'note' }, 'Пока пусто. Добавь действие ниже.'),
        list.map((a, i) => {
          const def = U.ACTS[a.t];
          return h('div', { class: 'st-act' }, h('b', {}, `${i + 1}. ${def.name}`),
            def.f.map(([k, label, kind, max]) => h('label', {}, label,
              kind === 'sound' ? h('select', { onchange: (e) => { a[k] = e.target.value; Sound.play(a[k]); touch(); } }, Object.entries(U.SOUNDS).map(([id, n]) => h('option', { value: id, selected: a[k] === id }, n)))
                : h('input', { type: kind === 'num' ? 'number' : 'text', value: a[k], maxlength: kind === 'text' ? max : null, step: 'any', oninput: (e) => { a[k] = kind === 'num' ? Math.max(-max, Math.min(max, +e.target.value || 0)) : e.target.value; touch(); } }))),
            h('span', {}, h('button', { type: 'button', onclick: () => { if (i) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; touch(); render(); } } }, '↑'),
              h('button', { type: 'button', onclick: () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; touch(); render(); } } }, '↓'),
              h('button', { type: 'button', class: 'danger', onclick: () => { list.splice(i, 1); touch(); render(); } }, '🗑')));
        }),
        h('label', {}, 'Добавить действие', h('select', { onchange: (e) => { if (!e.target.value || list.length >= 12) return; list.push({ t: e.target.value, ...structuredClone(U.ACTS[e.target.value].def) }); touch(); render(); } },
          h('option', { value: '' }, '— выбери —'), Object.entries(U.ACTS).map(([k, d]) => h('option', { value: k }, d.name)))),
        h('button', { type: 'button', class: 'big', onclick: closeModal }, 'Готово')]);
    };
    render();
  }

  /* ---------- сохранить, проверить, выложить ---------- */
  async function save(show) {
    try {
      const r2 = await opts.api('/api/game/save', { id: game?.id, name: game?.name, data });
      game = { ...game, ...r2.game }; dirty = false; if (show) opts.notify('Сохранено'); panel(); return true;
    } catch (e) { opts.notify(e.message || 'Не удалось сохранить'); return false; }
  }
  function test() {
    if (!data.blocks.length) return opts.notify('Поставь хотя бы один блок');
    testing = true; root.hidden = true;
    Play.start({ local: true, data: structuredClone(data), settings: opts.settings, nick: opts.nick, avatar: opts.avatar, notify: opts.notify, onSettings: opts.onSettings,
      onStop: () => { testing = false; root.hidden = false; } });
  }
  function publishDialog() {
    if (!data.blocks.length) return opts.notify('Поставь хотя бы один блок');
    let emoji = '', img = null;
    const f = { name: game?.name === 'Моя игра' ? '' : (game?.name || ''), desc: '' };
    const msg = h('p', { class: 'note' }, '');
    const imgBox = h('div', { class: 'st-img' }, 'Картинка игры не выбрана');
    const emojiBox = h('div', { class: 'st-emoji' }, U.EMOJIS.map((e) => h('button', { type: 'button', onclick: (ev) => { emoji = e; emojiBox.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); ev.currentTarget.classList.add('on'); } }, e)));
    const file = h('input', { type: 'file', accept: 'image/*', onchange: async (e) => {
      const fl = e.target.files[0]; if (!fl) return;
      try {
        const bmp = await createImageBitmap(fl), c = document.createElement('canvas'); c.width = 480; c.height = 270;
        const g = c.getContext('2d'); const k = Math.max(480 / bmp.width, 270 / bmp.height); g.drawImage(bmp, (480 - bmp.width * k) / 2, (270 - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
        for (const q of [0.8, 0.65, 0.5, 0.35]) { img = c.toDataURL('image/jpeg', q); if (img.length < 70_000) break; }
        imgBox.style.backgroundImage = `url(${img})`; imgBox.textContent = '';
      } catch { opts.notify('Эта картинка не подходит'); }
    } });
    modal([h('h3', {}, '🚀 Выложить игру'),
      h('label', {}, 'Название (без 18+ и мата)', h('input', { value: f.name, maxlength: 24, oninput: (e) => { f.name = e.target.value; } })),
      h('label', {}, 'Описание', h('textarea', { maxlength: 200, rows: 3, oninput: (e) => { f.desc = e.target.value; } })),
      h('label', {}, 'Картинка игры (можно пропустить)', file), imgBox,
      h('b', {}, 'Значок игры (любой из 500)'), emojiBox,
      h('p', { class: 'note' }, 'Публикация стоит 100 🥕. Игра сначала уходит на проверку админу. Если не понравится, её придётся переделать с нуля.'), msg,
      h('div', { class: 'st-row' }, h('button', { type: 'button', onclick: closeModal }, 'Отмена'),
        h('button', { type: 'button', class: 'big', onclick: async (ev) => {
          if (!emoji) return (msg.textContent = 'Выбери значок игры');
          if (f.name.trim().length < 2) return (msg.textContent = 'Впиши название');
          if (!confirm('Опубликовать игру за 100 морковок?')) return;
          ev.currentTarget.disabled = true; game.name = f.name.trim();
          if (!await save(false)) { ev.currentTarget.disabled = false; return; }
          try {
            const r2 = await opts.api('/api/game/publish', { id: game.id, name: f.name, desc: f.desc, emoji, img, data });
            opts.onUser?.(r2.user); opts.notify('Игра отправлена на проверку'); dirty = false; $('#stModal').hidden = true; close();
          } catch (e) { msg.textContent = e.message; ev.currentTarget.disabled = false; }
        } }, 'Отправить на проверку'))]);
  }

  /* ---------- вход и выход ---------- */
  function leave() {
    if (dirty && confirm('Сохранить игру перед выходом?')) return save(false).then((ok) => ok && close());
    close();
  }
  function close() {
    active = false; cancelAnimationFrame(frame); root.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    opts.onExit?.();
  }
  // options: { api, notify, nick, avatar, settings, onSettings, onUser, onExit, game (описание), data }
  function open(options) {
    opts = options;
    if (!root) build();
    r ||= createRenderer(canvas);
    if (!r) return opts.notify('Этот браузер не поддерживает 3D (WebGL)');
    game = options.game ? { ...options.game } : { name: 'Моя игра' };
    data = options.data || U.blank(); data.npcs ||= []; data.hero ||= null; data.ui ||= []; data.scripts ||= []; data.blocks.forEach((b) => { b.code ||= ''; });
    PyHost.ensure(); cam = { tx: 0, ty: 0, tz: 0, dist: 24, yaw: 0.6, pitch: 0.75 }; tool = 'select'; tab = 'blocks'; sel = selNpc = selUi = selScr = -1; dirty = false; testing = false;
    $('#stModal').hidden = true; root.hidden = false; active = true;
    uiDrag = null;
    panel(); frame = requestAnimationFrame(loop);
  }
  const stop = () => { active = false; cancelAnimationFrame(frame); if (root) root.hidden = true; };
  return { open, stop, debug: () => ({ data, cam, tap, pick, game, setTool: (t, ty) => { tool = t; if (ty) placeType = ty; panel(); }, setTab: (t) => { tab = t; panel(); }, select: (i) => { sel = i; panel(); }, actsDialog, publishDialog, rayAt }) };
})();
