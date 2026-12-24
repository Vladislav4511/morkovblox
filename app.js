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
  Obby.stop(); Fishing.stop(); Jail.stop(); Play.stop(); Studio.stop();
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
  $('#stAdminTab').hidden = !user.admin; setSettingsTab('main');
  loadGames(); if (user.admin) pollAdminGames();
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
  if (name === 'home' || (name === 'settings' && !$('[data-sp=create]').hidden)) loadGames();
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
  { slot: 'santa', id: 'santa', name: '🎅 Шапка Деда Мороза', shop: true },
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
const toggle = (slot) => slot === 'hat' || slot === 'glasses' || slot === 'santa';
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
      else if (toggle(it.slot)) { a[it.slot] = !a[it.slot]; if (a[it.slot] && it.slot === 'hat') a.santa = false; if (a[it.slot] && it.slot === 'santa') a.hat = false; }
      else a[it.slot] = worn(it) ? null : it.id;
      renderCatalog(); changed();
    };
    if (it.id === 'bee' || it.id === 'santa') { row.append(btn); return row; }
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

let shopX = null;
const shopCanvas = $('#shopView');
shopCanvas.onpointerdown = (e) => { shopX = e.clientX; shopCanvas.setPointerCapture(e.pointerId); };
shopCanvas.onpointermove = (e) => {
  if (shopX === null) return;
  shopView?.rotate((e.clientX - shopX) * 0.012 * user.settings.sensitivity);
  shopX = e.clientX;
};
shopCanvas.onpointerup = shopCanvas.onpointercancel = () => shopX = null;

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
  const all = [...eventItems(), ...SHOP_ITEMS, ...community.map(asShopItem)];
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
    if (item.timer) { const w = document.createElement('div'); const t = document.createElement('small'); t.className = 'evtimer'; t.dataset.end = item.end; w.className = 'evwrap'; w.append(row, t); tickTimer(); return w; }
    if (user.admin && String(item.id).startsWith('c_')) { // админ может убрать неподходящую вещь из магазина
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
let eventInfo = null; // { offset, events: [{id, price, end}] } — только те, что сейчас продаются
const EVENT_LOOK = {
  bee: { name: '🐝 Костюм пчелки (футболка и штаны)', preview: { shirt: 'bee', pants: 'bee' }, bought: '🐝' },
  santa: { name: '🎅 Шапка Деда Мороза', preview: { santa: true }, bought: '🎅' }
};
const eventItems = () => (eventInfo?.events || []).filter((e) => EVENT_LOOK[e.id] && Date.now() + eventInfo.offset < e.end)
  .map((e) => ({ id: e.id, price: e.price, end: e.end, by: 'Морковьблокс', timer: true, ...EVENT_LOOK[e.id] }));
function tickTimer() {
  if (!eventInfo) return;
  const els = $$('#shopItems .evtimer'); let over = false;
  for (const el of els) {
    let s = Math.floor((+el.dataset.end - Date.now() - eventInfo.offset) / 1000);
    if (s <= 0) { over = true; continue; }
    const d = Math.floor(s / 86400); s %= 86400;
    const p = (n) => String(n).padStart(2, '0');
    el.textContent = `Осталось: ${p(d)}:${p(Math.floor(s / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
  }
  if (over) showShop();
}
setInterval(tickTimer, 1000);
async function loadEvent() {
  try { const e = await api('/api/event'); eventInfo = { events: e.events || [], offset: e.now - Date.now() }; showShop(); if (eventItems()[0]) preview(eventItems()[0]); } catch { /* без связи */ }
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
$('#openMaker').onclick = async () => { if (await blocked('catalog')) return; Maker.open((res) => {
  user.owned = res.user.owned; user.carrots = res.user.carrots; user.avatar = res.user.avatar; user.ownedItems = res.user.ownedItems;
  showCarrots(user.carrots); renderCatalog(); view?.set(av());
  toast('Опубликовано! Вещь уже в магазине и надета на тебя ✨');
  showShop(); preview(SHOP_ITEMS[0]); loadCommunity();
}); };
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

/* ---------- Запреты от админа ---------- */
const BAN_TEXT = { obby: 'играть в Обби', fish: 'играть в Рыбалку', jail: 'играть в Тюрягу', games: 'играть в игры игроков', catalog: 'создавать вещи', create: 'создавать игры' };
const untilText = (t) => (t === -1 ? 'навсегда' : 'до ' + new Date(t).toLocaleString('ru', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
// морковки и запреты берём с сервера: админ мог их поменять
async function refreshMe() {
  try { const me = await api('/api/me'); user.bans = me.user.bans; showCarrots(me.user.carrots); } catch { /* без связи */ }
}
async function blocked(kind) {
  await refreshMe();
  const t = user.bans?.[kind];
  if (!t) return false;
  toast(`Админ запретил тебе ${BAN_TEXT[kind]} ${untilText(t)}`);
  return true;
}
setInterval(() => { if (user && !document.hidden && !$('#home').hidden) refreshMe(); }, 10_000);

$('#openObby').onclick = () => { $('#gamepage').hidden = false; showOnline(); };
$('#playObby').onclick = async () => {
  if (await blocked('obby')) return;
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
$('#playFish').onclick = async () => {
  if (await blocked('fish')) return;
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
$('#playJail').onclick = async () => {
  if (await blocked('jail')) return;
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
async function admin(path, body, okText) {
  try { const r = await api('/api/admin/' + path, body); $('#admMsg').textContent = okText(r); toast($('#admMsg').textContent); if (path !== 'hide-item') loadAdminPlayers(); }
  catch (e) { $('#admMsg').textContent = e.message; }
}
$('#admBan').onclick = () => {
  const t = $('#admTarget').value.trim();
  if (t && confirm(`Забанить игрока ${t}? Ему придётся делать новый аккаунт.`))
    admin('ban', { target: t }, (r) => `Забанен: ${r.nick}${r.id ? ' (ID ' + r.id + ')' : ''}`);
};
$('#admUnban').onclick = () => { const t = $('#admTarget').value.trim(); if (t) admin('unban', { target: t }, (r) => `Разбанен: ${r.nick}`); };
const needTarget = () => { const t = $('#admTarget').value.trim(); if (!t) $('#admMsg').textContent = 'Впиши ник или выбери игрока из списка'; return t; };
$('#admZero').onclick = () => {
  const t = needTarget();
  if (t && confirm(`Обнулить морковки игрока ${t}?`)) admin('zero', { target: t }, (r) => { if (r.nick === user.nick) showCarrots(0); return `${r.nick}: морковки обнулены`; });
};
$('#admRestrict').onclick = () => {
  const t = needTarget(); if (!t) return;
  const kinds = [...$$('#admKinds input:checked')].map((c) => c.value);
  if (!kinds.length) return ($('#admMsg').textContent = 'Отметь, что запретить');
  const raw = $('#admTime').value.trim().replace(',', '.');
  const minutes = raw === '' ? null : Number(raw) * Number($('#admUnit').value);
  if (minutes !== null && !(minutes >= 0)) return ($('#admMsg').textContent = 'Время: число, например 30');
  admin('restrict', { target: t, kinds, minutes }, (r) => {
    const what = r.kinds.map((k) => BAN_TEXT[k]).join(', ');
    return r.until ? `${r.nick}: запрещено ${what} ${untilText(r.until)}` : `${r.nick}: запрет снят (${what})`;
  });
};
$('#admItemBan').onclick = () => {
  const name = $('#admItemName').value.trim();
  if (!name) return ($('#admMsg').textContent = 'Впиши название одежды');
  if (confirm(`Забанить «${name}» навсегда?`)) banItem({ name });
};
async function banItem(body) {
  await admin('hide-item', body, (r) => `Забанено: «${r.name}»${r.count > 1 ? ' × ' + r.count : ''}`);
  await loadCommunity(); loadAdminItems(); await refreshMe();
}
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const emptyNote = (box, text) => box.replaceChildren(el('p', text, 'note'));
async function loadAdminItems() {
  const box = $('#admItems');
  try { community = (await api('/api/shop')).items; } catch { return emptyNote(box, 'Список не загрузился'); }
  const q = $('#admItemName').value.trim().toLowerCase();
  const list = community.filter((i) => i.name.toLowerCase().includes(q));
  if (!list.length) return emptyNote(box, 'Одежды нет');
  box.replaceChildren(...list.map((i) => {
    const row = el('div', null, 'my-game'), t = el('div'), b = el('button', '🚫 Забанить');
    t.append(el('b', `${MADE_ICON[i.kind]} ${i.name}`), el('small', 'от ' + i.owner));
    b.type = 'button'; b.onclick = () => { if (confirm(`Забанить «${i.name}» навсегда?`)) banItem({ id: i.id }); };
    row.append(t, b); return row;
  }));
}
let admPlayers = [];
function showAdminPlayers() {
  const box = $('#admPlayers'), q = $('#admTarget').value.trim().toLowerCase();
  const exact = admPlayers.some((p) => p.nick.toLowerCase() === q || String(p.id) === q);
  const list = admPlayers.filter((p) => !q || exact || p.nick.toLowerCase().includes(q) || String(p.id).startsWith(q));
  if (!list.length) return emptyNote(box, 'Никого не нашлось');
  box.replaceChildren(...list.map((p) => {
    const row = el('div', null, 'my-game'), t = el('div'), b = el('button', 'Выбрать');
    const bans = Object.entries(p.bans).map(([k, v]) => `${BAN_TEXT[k]} ${untilText(v)}`);
    t.append(el('b', `${p.nick}${p.admin ? ' 🛠' : ''}${p.banned ? ' ⛔' : ''}`), el('small', `ID ${p.id} · ${p.carrots} 🥕${p.banned ? ' · забанен' : ''}${bans.length ? ' · запрет: ' + bans.join(', ') : ''}`));
    b.type = 'button'; b.onclick = () => { $('#admTarget').value = p.nick; $('#admMsg').textContent = `Выбран игрок ${p.nick}`; showAdminPlayers(); $('#admTarget').scrollIntoView({ block: 'center' }); };
    row.append(t, b); return row;
  }));
}
async function loadAdminPlayers() {
  try { admPlayers = (await api('/api/admin/players')).players; showAdminPlayers(); } catch { emptyNote($('#admPlayers'), 'Список не загрузился'); }
}
$('#admTarget').oninput = showAdminPlayers;
$('#admItemName').oninput = loadAdminItems;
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


/* ---------- Вкладки настроек ---------- */
function setSettingsTab(t) {
  $$('#setTabs [data-st]').forEach((b) => b.classList.toggle('on', b.dataset.st === t));
  $$('[data-sp]').forEach((p) => p.hidden = p.dataset.sp !== t);
  if (t === 'create') loadGames();
  if (t === 'admin') { pollAdminGames(); loadAdminPlayers(); loadAdminItems(); }
}
$$('#setTabs [data-st]').forEach((b) => b.onclick = () => setSettingsTab(b.dataset.st));

/* ---------- Игры игроков: плитки, страница, запуск ---------- */
let games = [], mine = [];
const STATUS = { draft: '✏️ Черновик', pending: '⏳ На проверке', approved: '✅ Опубликована', rejected: '❌ Не прошла проверку: переделай игру' };
function pictureOf(g) { return g.img ? `url(/gimg/${g.id}?v=${g.at})` : 'linear-gradient(135deg,#86bfe9,#ffd23f)'; }
async function loadGames() {
  if (!user) return;
  try {
    const r = await api('/api/games'); games = r.games; mine = r.mine;
  } catch { return; }
  const box = $('.tiles');
  box.querySelectorAll('.ugc-tile').forEach((t) => t.remove());
  for (const g of games) {
    const t = document.createElement('button'); t.type = 'button'; t.className = 'tile ugc-tile';
    const art = document.createElement('span'); art.className = 'art pic'; art.style.backgroundImage = pictureOf(g);
    const b = document.createElement('b'); b.textContent = `${g.emoji} ${g.name}`;
    const o = document.createElement('small'); o.className = 'online'; o.dataset.game = g.id; o.textContent = `${g.online} ${plural(g.online)} на сервере`;
    t.append(art, b, o); t.onclick = () => openGame(g); box.append(t);
  }
  renderMine();
}
function openGame(g) {
  $('#ugcArt').style.backgroundImage = pictureOf(g); $('#ugcIcon').textContent = g.emoji; $('#ugcTitle').textContent = g.name;
  $('#ugcDesc').textContent = g.desc || 'Игра без описания'; $('#ugcBy').textContent = 'Автор: ' + g.owner;
  $('#ugcOnline').dataset.game = g.id; $('#ugcOnline').textContent = `${g.online ?? 0} ${plural(g.online ?? 0)} на сервере`;
  $('#ugcPlay').onclick = () => { $('#ugcpage').hidden = true; playGame(g); };
  $('#ugcpage').hidden = false; showOnline();
}
async function playGame(g) {
  if (await blocked('games')) return;
  try {
    const r = await api('/api/game/get', { id: g.id });
    await flush();
    Play.start({ data: r.data, game: r.game, token, nick: user.nick, avatar: av(), settings: user.settings, notify: toast, onStop: () => setTimeout(() => { showOnline(); loadGames(); }, 500),
      onSettings() { $('#sens').value = user.settings.sensitivity; $('#sensOut').textContent = (+user.settings.sensitivity).toFixed(1); save({ settings: user.settings }); } });
  } catch (e) { toast(e.message || 'Игра не открывается'); loadGames(); }
}
function renderMine() {
  const box = $('#myGames'); box.replaceChildren();
  if (!mine.length) { const p = document.createElement('p'); p.className = 'note'; p.textContent = 'У тебя пока нет игр'; box.append(p); return; }
  for (const g of mine) {
    const row = document.createElement('div'); row.className = 'my-game';
    const t = document.createElement('div'); const n = document.createElement('b'); n.textContent = `${g.emoji} ${g.name}`; const st = document.createElement('small'); st.textContent = STATUS[g.status] || g.status; t.append(n, st);
    row.append(t);
    if (g.status === 'draft') { const e = document.createElement('button'); e.type = 'button'; e.textContent = '✏️ Править'; e.onclick = () => editGame(g); row.append(e); }
    if (g.status !== 'rejected') { const p = document.createElement('button'); p.type = 'button'; p.textContent = '▶'; p.onclick = () => playGame(g); row.append(p); }
    if (g.status === 'draft' || g.status === 'rejected') { const d = document.createElement('button'); d.type = 'button'; d.textContent = '🗑'; d.onclick = async () => { if (!confirm(`Удалить «${g.name}»?`)) return; try { await api('/api/game/delete', { id: g.id }); loadGames(); } catch (e) { toast(e.message); } }; row.append(d); }
    box.append(row);
  }
}
let loadTimerUg = 0;
function ugLoading(text, ms, done) {
  $('#ugloadText').textContent = text; $('#ugload').hidden = false;
  const bar = $('#ugloadBar'); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = `load ${ms / 1000}s linear forwards`;
  clearTimeout(loadTimerUg); loadTimerUg = setTimeout(() => { $('#ugload').hidden = true; done(); }, ms);
}
function openStudio(game, data) {
  Studio.open({ api, notify: toast, nick: user.nick, avatar: av(), settings: user.settings, game, data,
    onSettings() { save({ settings: user.settings }); },
    onUser(u) { if (u) { Object.assign(user, u); showCarrots(user.carrots); } },
    onExit: () => { openPage('settings'); setSettingsTab('create'); loadGames(); } });
}
$('#createGame').onclick = async () => {
  if (await blocked('create')) return;
  if (mine.length >= 5) return toast('Можно хранить не больше 5 игр. Удали ненужную');
  ugLoading('Создаём игру…', 10_000, () => openStudio(null, null));
};
async function editGame(g) {
  if (await blocked('create')) return;
  try {
    const r = await api('/api/game/get', { id: g.id });
    ugLoading('Открываем игру…', 3000, () => openStudio(r.game, r.data));
  } catch (e) { toast(e.message); }
}
setInterval(() => { if (user && !document.hidden && !$('#home').hidden) loadGames(); }, 15_000);

/* ---------- Админ: игры на проверке ---------- */
let seenPending = null;
async function pollAdminGames() {
  if (!user?.admin) return;
  try {
    const r = await api('/api/admin/games');
    $('#stAdminTab').textContent = '🛠 Админ-панель' + (r.pending.length ? ` (${r.pending.length})` : '');
    if (seenPending) for (const g of r.pending) if (!seenPending.has(g.id)) toast(`${g.owner} хочет выложить игру «${g.name}»`);
    seenPending = new Set(r.pending.map((g) => g.id));
    const box = $('#admGames'); box.replaceChildren();
    if (!r.pending.length) { const p = document.createElement('p'); p.className = 'note'; p.textContent = 'Пока нет'; box.append(p); }
    for (const g of r.pending) {
      const row = document.createElement('div'); row.className = 'my-game';
      const t = document.createElement('div'); const n = document.createElement('b'); n.textContent = `${g.emoji} ${g.name}`; const s = document.createElement('small'); s.textContent = `Игрок ${g.owner} хочет сделать игру${g.desc ? ': ' + g.desc : ''}`; t.append(n, s); row.append(t);
      const mk = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = fn; row.append(b); };
      mk('▶ Тест', () => playGame(g));
      mk('✅', async () => { try { await api('/api/admin/game-review', { id: g.id, action: 'approve' }); toast(`«${g.name}» опубликована`); pollAdminGames(); loadGames(); } catch (e) { toast(e.message); } });
      mk('❌', async () => { if (!confirm(`Отклонить «${g.name}»? Игроку придётся делать игру заново.`)) return; try { await api('/api/admin/game-review', { id: g.id, action: 'reject' }); toast('Отклонена'); pollAdminGames(); } catch (e) { toast(e.message); } });
      box.append(row);
    }
  } catch {}
}
setInterval(pollAdminGames, 15_000);
$('#admGameDel').onclick = async () => {
  const name = $('#admGameName').value.trim();
  if (!name) return ($('#admMsg').textContent = 'Впиши название игры');
  if (!confirm(`Удалить игру «${name}» у всех игроков?`)) return;
  try { const r = await api('/api/admin/game-delete', { name }); $('#admMsg').textContent = `Игра «${r.name}» удалена`; $('#admGameName').value = ''; loadGames(); }
  catch (e) { $('#admMsg').textContent = e.message; }
};
