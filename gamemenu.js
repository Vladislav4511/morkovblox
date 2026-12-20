/* Окно шестерёнки в играх: на весь экран, две вкладки.
   «Главное» — продолжить, выйти, игроки на сервере (скин, ник, время в игре).
   «Управление» — чувствительность и редактор кнопок (двигать и менять размер). */
const GameMenu = (() => {
  const KEY = (name) => `mb_layout_${name}`;
  const loadLayout = (name) => { try { return JSON.parse(localStorage.getItem(KEY(name))) || {}; } catch { return {}; } };
  const saveLayout = (name, l) => { try { localStorage.setItem(KEY(name), JSON.stringify(l)); } catch {} };

  // 00:00 → 00:00:00 → 00:00:00:00
  const fmt = (ms) => {
    let s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60); s %= 60;
    const p = (n) => String(n).padStart(2, '0');
    return d ? `${p(d)}:${p(h)}:${p(m)}:${p(s)}` : h ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
  };

  // скин игрока: рисуем персонажа в скрытый холст и запоминаем картинкой
  let snap = null; const snaps = new Map();
  function skinImage(avatar) {
    const key = JSON.stringify(avatar);
    if (snaps.has(key)) return snaps.get(key);
    if (!snap) {
      const c = document.createElement('canvas');
      c.width = 150; c.height = 190;
      c.style.cssText = 'position:fixed;left:-999px;top:0;width:150px;height:190px;pointer-events:none';
      document.body.append(c);
      snap = { c, view: createAvatarView(c) };
    }
    let url = '';
    if (snap.view) { snap.view.face(-0.3); snap.view.set(avatar); try { url = snap.c.toDataURL(); } catch {} }
    if (!snap.view || !snap.view.loading) snaps.set(key, url); // фото ещё грузятся — не запоминаем пустой снимок
    if (snaps.size > 60) snaps.delete(snaps.keys().next().value);
    return url;
  }

  /* cfg: { root, gear, name, controls: [{sel, label}], players(): [{nick, avatar, since}], settings(), onSettings(), onQuit(), canOpen() } */
  function mount(cfg) {
    const { root, name } = cfg;
    const el = document.createElement('div');
    el.className = 'gmenu'; el.hidden = true;
    el.innerHTML = `
      <div class="gm-top">
        <div class="tabs"><button type="button" data-t="main" class="on">Главное</button><button type="button" data-t="ctl">Управление</button></div>
      </div>
      <div class="gm-body" data-p="main">
        <div class="gm-buttons">
          <button type="button" class="big" data-a="resume">▶ Продолжить игру</button>
          <button type="button" class="big ghost" data-a="quit">Выйти из игры</button>
          <span class="gm-code" hidden></span>
        </div>
        <h3>Игроки на сервере</h3>
        <div class="gm-players"></div>
      </div>
      <div class="gm-body" data-p="ctl" hidden>
        <label>Чувствительность камеры: <output></output><input type="range" min="0.2" max="3" step="0.1"></label>
        <label>Громкость звука: <output class="vol-out"></output><input type="range" class="vol" min="0" max="100" step="10"></label>
        <h3>Расположение кнопок</h3>
        <p class="note">Нажми «Изменить», потом перетаскивай кнопки пальцем и меняй их размер ползунком.</p>
        <button type="button" class="big" data-a="edit">Изменить кнопки</button>
        <button type="button" class="big ghost" data-a="reset">Вернуть как было</button>
      </div>`;
    const bar = document.createElement('div');
    bar.className = 'gm-edit'; bar.hidden = true;
    bar.innerHTML = '<b>Кнопки</b><label>Размер <input type="range" min="0.5" max="1.8" step="0.05" value="1"></label><button type="button" data-a="editreset">Сбросить</button><button type="button" class="big" data-a="done">Готово</button>';
    root.append(el, bar);
    const $ = (s, p = el) => p.querySelector(s);
    const list = $('.gm-players'), sens = $('input[type=range]', $('[data-p=ctl]')), sensOut = $('output'), vol = $('.vol'), volOut = $('.vol-out');
    let volTimer = 0;
    let layout = loadLayout(name), tick = 0, picked = null;

    const apply = () => {
      for (const c of cfg.controls) {
        const n = root.querySelector(c.sel), l = layout[c.sel];
        if (!n) continue;
        n.style.translate = l ? `${l.x}px ${l.y}px` : '';
        n.style.scale = l && l.s !== 1 ? String(l.s) : '';
      }
    };
    apply();

    function renderPlayers() {
      const now = Date.now(), rows = cfg.players();
      if (list.children.length !== rows.length || list.dataset.k !== rows.map((r) => r.nick + r.since).join()) {
        list.dataset.k = rows.map((r) => r.nick + r.since).join();
        list.replaceChildren(...rows.map((r) => {
          const d = document.createElement('div'); d.className = 'gm-player';
          const img = new Image(); img.alt = ''; img.src = skinImage(r.avatar);
          // если фото одежды ещё грузились, обновим картинку, когда догрузятся
          let n = 0; const iv = setInterval(() => { if (!img.isConnected && n > 0) return clearInterval(iv); img.src = skinImage(r.avatar); if ((!snap.view.loading && n > 0) || ++n > 20) clearInterval(iv); }, 300);
          const b = document.createElement('b'); b.textContent = r.nick;
          const t = document.createElement('span');
          d.append(img, b, t); return d;
        }));
      }
      [...list.children].forEach((d, i) => { d.lastChild.textContent = fmt(now - rows[i].since); });
    }
    function show(tab) {
      el.querySelectorAll('[data-t]').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
      el.querySelectorAll('[data-p]').forEach((p) => p.hidden = p.dataset.p !== tab);
    }
    function open() {
      sens.value = cfg.settings().sensitivity; sensOut.textContent = (+sens.value).toFixed(1);
      vol.value = Sound.volume(); volOut.textContent = vol.value + '%';
      clearTimeout(closing); closing = 0; el.classList.remove('gm-out');
      { const cb = $('.gm-code'); const code = cfg.code?.(); cb.hidden = !code; cb.textContent = code || ''; }
      show('main'); el.hidden = false; renderPlayers();
      clearInterval(tick); tick = setInterval(renderPlayers, 1000);
    }
    let closing = 0;
    function close() { // плавно гаснет
      if (el.hidden || closing) return;
      clearInterval(tick); el.classList.add('gm-out');
      closing = setTimeout(() => { el.hidden = true; el.classList.remove('gm-out'); closing = 0; }, 260);
    }
    const hardClose = () => { clearTimeout(closing); closing = 0; el.classList.remove('gm-out'); el.hidden = true; clearInterval(tick); };
    el.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => show(b.dataset.t));
    vol.oninput = () => { // выбрал громкость — сразу слышно, как звучит
      Sound.setVolume(+vol.value); volOut.textContent = vol.value + '%';
      clearTimeout(volTimer); volTimer = setTimeout(() => Sound.play('common'), 120);
    };
    sens.oninput = () => { cfg.settings().sensitivity = +sens.value; sensOut.textContent = (+sens.value).toFixed(1); cfg.onSettings(); };

    /* --- редактор кнопок --- */
    const size = $('input', bar);
    const cur = (sel) => layout[sel] || (layout[sel] = { x: 0, y: 0, s: 1 });
    function pick(sel) {
      picked = sel;
      root.querySelectorAll('.gm-pick').forEach((n) => n.classList.remove('gm-pick'));
      if (sel) { root.querySelector(sel)?.classList.add('gm-pick'); size.value = cur(sel).s; }
    }
    function startEdit() {
      close(); root.classList.add('gm-editing'); bar.hidden = false;
      for (const c of cfg.controls) root.querySelector(c.sel)?.classList.add('gm-ed');
      pick(cfg.controls[0].sel);
    }
    function endEdit() {
      root.classList.remove('gm-editing'); bar.hidden = true; pick(null);
      root.querySelectorAll('.gm-ed').forEach((n) => n.classList.remove('gm-ed'));
      saveLayout(name, layout); open(); show('ctl');
    }
    size.oninput = () => { if (picked) { cur(picked).s = +size.value; apply(); } };
    for (const c of cfg.controls) {
      const n = root.querySelector(c.sel);
      if (!n) continue;
      n.addEventListener('pointerdown', (e) => {
        if (!root.classList.contains('gm-editing')) return;
        e.stopPropagation(); e.preventDefault();
        pick(c.sel);
        const l = cur(c.sel), sx = e.clientX - l.x, sy = e.clientY - l.y;
        const move = (ev) => { l.x = Math.round(ev.clientX - sx); l.y = Math.round(ev.clientY - sy); apply(); };
        const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
        addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      }, true);
      n.addEventListener('click', (e) => { if (root.classList.contains('gm-editing')) { e.stopPropagation(); e.preventDefault(); } }, true);
    }
    const actions = {
      resume: close, quit() { close(); cfg.onQuit(); }, edit: startEdit, done: endEdit,
      reset() { layout = {}; saveLayout(name, layout); apply(); },
      editreset() { layout = {}; apply(); pick(cfg.controls[0].sel); }
    };
    root.addEventListener('click', (e) => { const a = e.target.closest('[data-a]')?.dataset.a; if (a && actions[a] && (el.contains(e.target) || bar.contains(e.target))) actions[a](); });
    cfg.gear.onclick = () => { (el.hidden || el.classList.contains('gm-out')) ? open() : close(); };
    return { open, close, isOpen: () => !el.hidden && !closing, hide() { hardClose(); if (!bar.hidden) { root.classList.remove('gm-editing'); bar.hidden = true; } } };
  }
  return { mount, fmt };
})();
