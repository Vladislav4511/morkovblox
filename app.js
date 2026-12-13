const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const storage = {
  get() { try { return localStorage.getItem('mb_token'); } catch { return null; } },
  set(v) { try { v ? localStorage.setItem('mb_token', v) : localStorage.removeItem('mb_token'); } catch {} }
};
let token = storage.get(), user = null, view = null, mode = 'register';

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
  Obby.stop();
  token = null; user = null; storage.set(null);
  setTheme('light');
  $('#game').hidden = true;
  $('#auth').hidden = false;
}

function enter(u) {
  user = u;
  $('#auth').hidden = true;
  $('#game').hidden = false;
  $('#who').textContent = user.nick;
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
    if (view) view.set(user.avatar);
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
  { slot: 'hat', id: 'ushanka', name: '🧢 Шапка-ушанка' }
];
const PARTS = { head: 'Голова', torso: 'Туловище', arms: 'Руки', legs: 'Ноги' };

function colorInput(value, label, onInput) {
  const i = document.createElement('input');
  i.type = 'color'; i.value = value; i.setAttribute('aria-label', label);
  i.oninput = () => { onInput(i.value); changed(); };
  return i;
}
function changed() {
  view?.set(user.avatar);
  save({ avatar: user.avatar });
}
const worn = (it) => it.slot === 'hat' ? user.avatar.hat : user.avatar[it.slot] === it.id;

function renderCatalog() {
  const a = user.avatar;
  $('#saved').textContent = '';
  $('#items').replaceChildren(...ITEMS.map((it) => {
    const row = document.createElement('div'); row.className = 'row';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = it.name; btn.dataset.item = it.id;
    btn.className = 'chip' + (worn(it) ? ' on' : '');
    btn.setAttribute('aria-pressed', worn(it));
    btn.onclick = () => {
      if (it.slot === 'hat') a.hat = !a.hat;
      else a[it.slot] = worn(it) ? null : it.id;
      if (it.slot !== 'hat' && worn(it)) a.colors[it.id] = a.skin.head;
      renderCatalog(); changed();
    };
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
      if (key === 'head') for (const id of [a.shirt, a.pants]) if (id) {
        a.colors[id] = v;
        $(`[data-color="${id}"]`).value = v;
      }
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

/* ---------- Игры ---------- */
const plural = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'игрок' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'игрока' : 'игроков');
async function showOnline() {
  if (!user || $('#home').hidden || document.hidden) return;
  try {
    const { obby } = await api('/api/online');
    $('#online').textContent = `${obby} ${plural(obby)} на сервере`;
  } catch { $('#online').textContent = 'Нет связи с сервером'; }
}
setInterval(showOnline, 3000);
$('#playObby').onclick = () => {
  flush(); // чтобы другие увидели свежий скин
  Obby.start({
    token, avatar: user.avatar, settings: user.settings, notify: toast,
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
