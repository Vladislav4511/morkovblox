const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const storage = {
  get() { try { return localStorage.getItem('mb_token'); } catch { return null; } },
  set(v) { try { v ? localStorage.setItem('mb_token', v) : localStorage.removeItem('mb_token'); } catch {} }
};
let token = storage.get(), user = null, view = null, shopView = null, mode = 'register';

async function api(url, body) {
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({ error: 'Сервер не отвечает' }));
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}

let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2500);
}

const setTheme = (t) => {
  document.documentElement.dataset.theme = t;
  $$('[data-theme-set]').forEach((b) => b.classList.toggle('on', b.dataset.themeSet === t));
};

/* ---------- Вход и регистрация ---------- */
$$('[data-mode]').forEach((b) => b.onclick = () => {
  mode = b.dataset.mode;
  $$('[data-mode]').forEach((x) => x.classList.toggle('on', x === b));
  $('#repeatRow').hidden = mode === 'login';
  $('#authBtn').textContent = mode === 'login' ? 'Войти' : 'Зарегистрироваться';
  $('#authError').textContent = '';
});

$('#authForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  f.nick = f.nick.trim();
  $('#authError').textContent = '';
  $('#authBtn').disabled = true;
  try {
    const res = await api('/api/' + mode, f);
    token = res.token; storage.set(token);
    e.target.reset();
    enter(res.user);
  } catch (err) {
    $('#authError').textContent = err.status ? err.message : 'Нет связи с сервером';
  }
  $('#authBtn').disabled = false;
};

function showAuth() {
  Obby.stop(); Fishing.stop(); Jail.stop();
  token = null; user = null; storage.set(null);
  setTheme('light');
  $('#game').hidden = true;
  $('#gamepage').hidden = $('#fishpage').hidden = $('#shop').hidden = true;
  $('#auth').hidden = false;
}

function enter(u) {
  user = u;
  $('#auth').hidden = true;
  $('#game').hidden = false;
  $('#logoNick').textContent = user.nick;
  $('#myId').textContent = user.id ?? '…';
  $('#adminOpen').hidden = !user.admin;
  showCarrots(user.carrots);
  setTheme(user.settings.theme);
  $('#sens').value = user.settings.sensitivity;
  $('#sensOut').textContent = (+user.settings.sensitivity).toFixed(1);
  renderCatalog();
  openPage('home');
}

function openPage(name) {
  $$('.page').forEach((p) => p.hidden = p.id !== name);
  $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.page === name));
  showOnline();
  if (name === 'catalog') {
    view ||= createAvatarView($('#view'));
    if (view) view.set(av());
    else toast('Этот браузер не поддерживает 3D (WebGL)');
  }
}
$$('nav button').forEach((b) => b.onclick = () => openPage(b.dataset.page));

/* ---------- Сохранение ---------- */
let saveTimer, pending = {};
function save(part) {
  Object.assign(pending, part);
  $('#saved').textContent = 'Сохраняю…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 500);
}
async function flush() {
  clearTimeout(saveTimer);
  const body = pending; pending = {};
  if (!token || !Object.keys(body).length) return;
  try { await api('/api/save', body); $('#saved').textContent = 'Сохранено ✓'; }
  catch (e) {
    if (e.status === 401) return showAuth();
    $('#saved').textContent = '';
    toast('Не удалось сохранить');
  }
}

/* ---------- Каталог ---------- */
const ITEMS = [
  { slot: 'shirt', id: 'carrot', name: '👕 Футболка с морковкой' },
  { slot: 'shirt', id: 'stripes', name: '👕 Полосатая футболка' },
  { slot: 'pants', id: 'jeans', name: '👖 Джинсы' },
  { slot: 'pants', id: 'shorts', name: '🩳 Шорты' },
  { slot: 'hat', id: 'ushanka', name: '🧢 Шапка-ушанка' },
  { slot: 'glasses', id: 'glasses', name: '😎 Читерские очки', shop: true },
  { slot: 'shirt', id: 'bear', name: '🐻 Чёрная футболка с мишкой', shop: true },
  { slot: 'suit', id: 'bee', name: '🐝 Костюм пчелки', shop: true }
];
const PARTS = { head: 'Голова', torso: 'Туловище', arms: 'Руки', legs: 'Ноги' };

function colorInput(value, label, onInput) {
  const i = document.createElement('input');
  i.type = 'color'; i.value = value; i.setAttribute('aria-label', label);
  i.oninput = () => { onInput(i.value); changed(); };
  return i;
}
function changed() {
  view?.set(av());
  save({ avatar: user.avatar });
}
// аватар вместе с рисунками надетых вещей, сделанных игроками
function av(extra = {}, extraDesigns = {}) {
  const a = { ...user.avatar, ...extra };
  const designs = { ...extraDesigns };
  for (const id of [a.shirt, a.pants, a.acc]) if (id && user.ownedItems?.[id]) designs[id] ??= user.ownedItems[id];
  return { ...a, designs };
}
const MADE_ICON = { shirt: '👕', pants: '👖', acc: '🎩' };
const catalogItems = () => [...ITEMS, ...Object.values(user.ownedItems || {}).map((d) => ({
  slot: d.kind, id: d.id, name: `${MADE_ICON[d.kind]} ${d.name}`, shop: true, custom: true }))];
const toggle = (slot) => slot === 'hat' || slot === 'glasses';
const worn = (it) => it.slot === 'suit' ? user.avatar.shirt === it.id && user.avatar.pants === it.id : toggle(it.slot) ? user.avatar[it.slot] : user.avatar[it.slot] === it.id;

function renderCatalog() {
  const a = user.avatar;
  $('#saved').textContent = '';
  $('#items').replaceChildren(...catalogItems().filter((it) => !it.shop || user.owned.includes(it.id)).map((it) => {
    const row = document.createElement('div'); row.className = 'row';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = it.name; btn.dataset.item = it.id;
    btn.className = 'chip' + (worn(it) ? ' on' : '');
    btn.setAttribute('aria-pressed', worn(it));
    btn.onclick = () => {
      if ((it.slot === 'shirt' || it.slot === 'pants') && (a.shirt === 'bee' || a.pants === 'bee')) { a.shirt = null; a.pants = null; } // костюм пчелки снимается целиком
      if (it.slot === 'suit') { const on = worn(it); a.shirt = on ? null : it.id; a.pants = on ? null : it.id; }
      else if (toggle(it.slot)) a[it.slot] = !a[it.slot];
      else a[it.slot] = worn(it) ? null : it.id;
      renderCatalog(); changed();
    };
    if (it.id === 'bee') { row.append(btn); return row; }
    if (it.id === 'bear') { a.colors.bear = '#161616'; row.append(btn); return row; } // мишку перекрасить нельзя
    if (it.custom) { row.append(btn); return row; } // вещи игроков не перекрашиваются
    const picker = colorInput(a.colors[it.id], 'Цвет: ' + it.name, (v) => a.colors[it.id] = v);
    picker.dataset.color = it.id;
    row.append(btn, picker);
    return row;
  }));
  $('#skin').replaceChildren(...Object.entries(PARTS).map(([key, name]) => {
    const row = document.createElement('div'); row.className = 'row';
    const s = document.createElement('span'); s.textContent = name;
    row.append(s, colorInput(a.skin[key], 'Цвет: ' + name, (v) => {
      a.skin[key] = v;
    }));
    return row;
  }));
}

let lastX = null;
const canvas = $('#view');
canvas.onpointerdown = (e) => { lastX = e.clientX; canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = (e) => {
  if (lastX === null) return;
  view?.rotate((e.clientX - lastX) * 0.01 * user.settings.sensitivity);
  lastX = e.clientX;
};
canvas.onpointerup = canvas.onpointercancel = () => lastX = null;

/* ---------- Морковки и магазин ---------- */
const SHOP_ITEMS = [
  { id: 'glasses', name: '😎 Крутые читерские очки', price: 15, preview: { glasses: true }, bought: '😎', by: 'Морковьблокс' },
  { id: 'bear', name: '🐻 Чёрная футболка с мишкой', price: 4, preview: { shirt: 'bear' }, bought: '🐻', by: 'Морковьблокс' }
];
function showCarrots(n) {
  user.carrots = n;
  $('#carrots').textContent = $('#shopCarrots').textContent = n;
}
const MADE_SLOT = { shirt: 'shirt', pants: 'pants', acc: 'acc' };
let community = [];
const asShopItem = (d) => ({
  id: d.id, name: `${MADE_ICON[d.kind]} ${d.name}`, price: d.price, bought: MADE_ICON[d.kind], by: d.owner,
  preview: { [MADE_SLOT[d.kind]]: d.id }, designs: { [d.id]: d }
});
const preview = (item) => shopView?.set(av(item.preview, item.designs));
function showShop() {
  showCarrots(user.carrots);
  const all = [...(eventItem() ? [eventItem()] : []), ...SHOP_ITEMS, ...community.map(asShopItem)];
  $('#shopItems').replaceChildren(...all.map((item) => {
    const row = document.createElement('div'); row.className = 'row';
    const name = document.createElement('button');
    name.type = 'button'; name.textContent = item.name; name.onclick = () => preview(item);
    if (item.by) { const by = document.createElement('small'); by.textContent = ` от ${item.by}`; name.append(by); }
    const owned = user.owned.includes(item.id);
    const buy = document.createElement('button');
    buy.type = 'button'; buy.className = 'big'; buy.dataset.buy = item.id;
    buy.textContent = owned ? 'Куплено ✓' : item.price === 0 ? 'Бесплатно' : `${item.price} 🥕`;
    buy.disabled = owned;
    buy.onclick = () => buyItem(item);
    row.append(name, buy);
    if (item.timer) { const w = document.createElement('div'); const t = document.createElement('small'); t.className = 'evtimer'; w.className = 'evwrap'; w.append(row, t); tickTimer(); return w; }
    if (user.admin && item.by) { // админ может убрать неподходящую вещь из магазина
      const ban = document.createElement('button');
      ban.type = 'button'; ban.textContent = '🚫'; ban.title = 'Забанить вещь';
      ban.onclick = async () => {
        if (!confirm(`Убрать «${item.name}» из магазина навсегда?`)) return;
        try { await api('/api/admin/hide-item', { id: item.id }); toast('Вещь забанена'); const me = await api('/api/me'); Object.assign(user, me.user); await loadCommunity(); renderCatalog(); view?.set(av()); } catch (e) { toast(e.message); }
      };
      row.append(ban);
    }
    return row;
  }));
}
let eventInfo = null;
const eventItem = () => eventInfo?.active && Date.now() + eventInfo.offset < eventInfo.end
  ? { id: 'bee', name: '🐝 Костюм пчелки (футболка и штаны)', price: eventInfo.price, preview: { shirt: 'bee', pants: 'bee' }, bought: '🐝', by: 'Морковьблокс', timer: true } : null;
function tickTimer() {
  const el = $('#shopItems .evtimer');
  if (!el || !eventInfo?.active) return;
  let s = Math.floor((eventInfo.end - Date.now() - eventInfo.offset) / 1000);
  if (s <= 0) { eventInfo = null; showShop(); return; }
  const d = Math.floor(s / 86400); s %= 86400;
  const p = (n) => String(n).padStart(2, '0');
  el.textContent = `Осталось: ${p(d)}:${p(Math.floor(s / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
}
setInterval(tickTimer, 1000);
async function loadEvent() {
  try { const e = await api('/api/event'); eventInfo = e.active ? { ...e, offset: e.now - Date.now() } : null; showShop(); if (eventItem()) preview(eventItem()); } catch { /* без связи */ }
}
async function loadCommunity() {
  try { community = (await api('/api/shop')).items; showShop(); } catch { /* магазин игроков не загрузился */ }
}
async function buyItem(item) {
  if (user.carrots < item.price) return toast(`Не хватает морковок: нужно ещё ${item.price - user.carrots}. Проходи Обби!`);
  try {
    await flush();
    const res = await api('/api/buy', { item: item.id });
    user.owned = res.user.owned; user.carrots = res.user.carrots; user.avatar = res.user.avatar; user.ownedItems = res.user.ownedItems;
    renderCatalog(); view?.set(av());
    toast(`Куплено и надето! ${item.bought}`);
  } catch (e) { toast(e.message); }
  showShop(); preview(item);
}
$('#openShop').onclick = () => {
  $('#shop').hidden = false;
  showShop();
  shopView ||= createAvatarView($('#shopView'));
  preview(SHOP_ITEMS[0]);
  loadCommunity(); loadEvent();
};
$('#openMaker').onclick = () => Maker.open((res) => {
  user.owned = res.user.owned; user.carrots = res.user.carrots; user.avatar = res.user.avatar; user.ownedItems = res.user.ownedItems;
  showCarrots(user.carrots); renderCatalog(); view?.set(av());
  toast('Опубликовано! Вещь уже в магазине и надета на тебя ✨');
  showShop(); preview(SHOP_ITEMS[0]); loadCommunity();
});
$$('[data-close]').forEach((b) => b.onclick = () => $('#' + b.dataset.close).hidden = true);

/* ---------- Игры ---------- */
const plural = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'игрок' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'игрока' : 'игроков');
async function showOnline() {
  if (!user || $('#home').hidden || document.hidden) return;
  try {
    const counts = await api('/api/online');
    for (const el of $$('.online')) {
      const n = counts[el.dataset.game] ?? 0;
      el.textContent = `${n} ${plural(n)} на сервере`;
    }
  } catch { $$('.online').forEach((el) => el.textContent = 'Нет связи с сервером'); }
}
setInterval(showOnline, 3000);

$('#openObby').onclick = () => { $('#gamepage').hidden = false; showOnline(); };
$('#playObby').onclick = () => {
  flush(); // чтобы другие увидели свежий скин
  $('#gamepage').hidden = true;
  Obby.start({
    token, nick: user.nick, avatar: av(), settings: user.settings, notify: toast,
    onCarrots: showCarrots,
    onStop: () => setTimeout(showOnline, 500),
    onSettings() {
      $('#sens').value = user.settings.sensitivity;
      $('#sensOut').textContent = (+user.settings.sensitivity).toFixed(1);
      save({ settings: user.settings });
    }
  });
};

$('#openFish').onclick = () => { $('#fishpage').hidden = false; showOnline(); };
$('#playFish').onclick = () => {
  flush();
  $('#fishpage').hidden = true;
  Fishing.start({
    token, nick: user.nick, avatar: av(), settings: user.settings, notify: toast,
    onStop: () => setTimeout(showOnline, 500),
    onSettings() {
      $('#sens').value = user.settings.sensitivity;
      $('#sensOut').textContent = (+user.settings.sensitivity).toFixed(1);
      save({ settings: user.settings });
    }
  });
};

$('#openJail').onclick = () => { $('#jailpage').hidden = false; showOnline(); };
$('#playJail').onclick = () => {
  flush();
  $('#jailpage').hidden = true;
  Jail.start({
    token, nick: user.nick, avatar: av(), settings: user.settings, notify: toast,
    onStop: () => setTimeout(showOnline, 500),
    onSettings() {
      $('#sens').value = user.settings.sensitivity;
      $('#sensOut').textContent = (+user.settings.sensitivity).toFixed(1);
      save({ settings: user.settings });
    }
  });
};

/* ---------- Настройки ---------- */
$('#sens').oninput = (e) => {
  user.settings.sensitivity = +e.target.value;
  $('#sensOut').textContent = (+e.target.value).toFixed(1);
  save({ settings: user.settings });
};
const showSound = () => $('#soundToggle').textContent = Sound.enabled() ? '🔊 Звуки: вкл' : '🔇 Звуки: выкл';
$('#soundToggle').onclick = () => { Sound.setEnabled(!Sound.enabled()); showSound(); Sound.play('click'); };
showSound();
$$('[data-theme-set]').forEach((b) => b.onclick = () => {
  user.settings.theme = b.dataset.themeSet;
  setTheme(user.settings.theme);
  save({ settings: user.settings });
});
$('#logout').onclick = async () => {
  await flush();
  try { await api('/api/logout', {}); } catch {}
  showAuth();
};

/* ---------- Старт ---------- */
(async () => {
  if (!token) return showAuth();
  try { enter((await api('/api/me')).user); }
  catch (e) {
    if (e.status === 401) return showAuth();
    $('#auth').hidden = false;
    $('#authError').textContent = 'Нет связи с сервером, обнови страницу';
  }
})();

// каждое нажатие на экран включает полноэкранный режим (в играх этим занимаются сами игры)
document.addEventListener('pointerup', () => {
  if (document.fullscreenElement) return;
  if (document.querySelector('#obby:not([hidden]), #fishing:not([hidden])')) return;
  document.documentElement.requestFullscreen?.().catch(() => {});
});

/* ---------- Админ-панель ---------- */
$('#adminOpen').onclick = () => { $('#admMsg').textContent = ''; $('#admin').hidden = false; };
async function admin(path, body, okText) {
  try { const r = await api('/api/admin/' + path, body); $('#admMsg').textContent = okText(r); }
  catch (e) { $('#admMsg').textContent = e.message; }
}
$('#admBan').onclick = () => {
  const t = $('#admTarget').value.trim();
  if (t && confirm(`Забанить игрока ${t}? Ему придётся делать новый аккаунт.`))
    admin('ban', { target: t }, (r) => `Забанен: ${r.nick}${r.id ? ' (ID ' + r.id + ')' : ''}`);
};
$('#admUnban').onclick = () => { const t = $('#admTarget').value.trim(); if (t) admin('unban', { target: t }, (r) => `Разбанен: ${r.nick}`); };
$$('[data-reset]').forEach((b) => b.onclick = () => {
  const room = b.dataset.reset, name = { obby: 'Обби', fish: 'Рыбалки', jail: 'Тюряги', all: 'всех плейсов' }[room];
  if (confirm(`Выкинуть всех игроков из ${name}?`)) admin('reset', { room }, (r) => `Выкинуто игроков: ${r.kicked}`);
});
$('#admGive').onclick = () => {
  const t = $('#admTarget').value.trim(), n = Math.floor(Number($('#admAmount').value));
  if (!t) return ($('#admMsg').textContent = 'Впиши ID или ник игрока');
  if (!(n >= 1)) return ($('#admMsg').textContent = 'Впиши, сколько морковок');
  admin('give', { target: t, amount: n }, (r) => {
    if (r.nick === user.nick) { user.carrots = r.total; showCarrots(user.carrots); }
    return `${r.nick}${r.id ? ' (ID ' + r.id + ')' : ''}: +${r.given} 🥕, теперь ${r.total}. Игрок увидит их после перезахода`;
  });
};
