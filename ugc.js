/* Игры игроков: общие правила (редактор, запуск и сервер используют один и тот же файл) */
const UGC = (() => {
  // 500 эмодзи для значка игры
  const EMOJIS = (() => {
    const out = [];
    for (const [a, b] of [[0x1F600, 0x1F64F], [0x1F680, 0x1F6C5], [0x1F330, 0x1F37F], [0x1F400, 0x1F43E], [0x1F440, 0x1F4FC], [0x1F980, 0x1F9AE], [0x1F3A0, 0x1F3CA], [0x1F300, 0x1F32C]])
      for (let c = a; c <= b; c++) { if (c === 0x1F441 || c === 0x1F408) continue; out.push(String.fromCodePoint(c)); }
    return out.slice(0, 500);
  })();
  const SOUNDS = {"coin": "Монетка", "jump": "Прыжок", "boom": "Взрыв", "win": "Победа", "lose": "Проигрыш", "pop": "Пуф", "magic": "Магия", "laser": "Лазер", "bell": "Звонок", "drum": "Барабан", "beep1": "Бип", "beep2": "Бип-бип", "beep3": "Бип высокий", "error": "Ошибка", "ok": "Готово", "click2": "Щелчок", "tick": "Тик", "tock": "Так", "alarm": "Тревога", "siren": "Сирена", "whoosh": "Вжух", "boing": "Боинг", "zap": "Зап", "power": "Заряд", "powerdown": "Разряд", "shoot": "Выстрел", "hit": "Удар", "punch": "Тумак", "crash": "Грохот", "explode2": "Бабах", "splash": "Всплеск", "drop": "Капля", "bubble": "Пузырь", "chime": "Колокольчик", "harp": "Арфа", "flute": "Флейта", "piano": "Пианино", "organ": "Орган", "fanfare": "Фанфары", "sad": "Грустно", "spooky": "Жуть", "ghost": "Привидение", "growl": "Рык", "step": "Шаг", "door": "Дверь", "ding": "Динь", "jingle": "Звяк", "levelup": "Новый уровень", "heal": "Лечение", "warp": "Портал"};
  const POS = { tl: 'Сверху слева', tc: 'Сверху по центру', tr: 'Сверху справа', ml: 'Слева', mc: 'По центру', mr: 'Справа', bl: 'Снизу слева', bc: 'Снизу по центру', br: 'Снизу справа' };
  const TYPES = {
    cube:   { name: 'Блок',   icon: '🟫', sx: 2, sy: 2, sz: 2, c: '#d98b3a', solid: true },
    plate:  { name: 'Плита',  icon: '⬜', sx: 4, sy: 0.4, sz: 4, c: '#9aa3ad', solid: true },
    wall:   { name: 'Стена',  icon: '🧱', sx: 4, sy: 3, sz: 0.5, c: '#b7694a', solid: true },
    flower: { name: 'Цветок', icon: '🌸', sx: 1, sy: 1.2, sz: 1, c: '#ff5fa2', c2: '#ffd23f', solid: false },
    tree:   { name: 'Дерево', icon: '🌳', sx: 1, sy: 4, sz: 1, c: '#3f9b4a', solid: true },
    lava:   { name: 'Лава',   icon: '🔥', sx: 4, sy: 0.4, sz: 4, c: '#ff5a1f', solid: true, touch: [{ t: 'kill' }] },
    bounce: { name: 'Батут',  icon: '🟢', sx: 2, sy: 0.5, sz: 2, c: '#2fd36b', solid: true, touch: [{ t: 'launch', v: 18 }, { t: 'sound', name: 'jump' }] },
    coin:   { name: 'Монета', icon: '🪙', sx: 0.8, sy: 0.8, sz: 0.8, c: '#ffd23f', solid: false, touch: [{ t: 'score', n: 1 }, { t: 'sound', name: 'coin' }, { t: 'hide' }] },
    ball:   { name: 'Шар',    icon: '⚪', sx: 2, sy: 2, sz: 2, c: '#3a7bd5', solid: true, sh: 'ball' },
    cyl:    { name: 'Цилиндр', icon: '🛢', sx: 2, sy: 2, sz: 2, c: '#9aa3ad', solid: true, sh: 'cyl' },
    ramp:   { name: 'Горка',  icon: '📐', sx: 2, sy: 2, sz: 4, c: '#d9c38a', solid: true, sh: 'ramp' },
    check:  { name: 'Чекпоинт', icon: '⛳', sx: 2, sy: 0.3, sz: 2, c: '#ffffff', solid: true },
    spawn:  { name: 'Старт',  icon: '🚩', sx: 2, sy: 0.2, sz: 2, c: '#3a7bd5', solid: false },
    goal:   { name: 'Финиш',  icon: '🏁', sx: 2, sy: 3, sz: 2, c: '#a259ff', solid: false, touch: [{ t: 'win', text: 'Ты прошёл игру!' }] }
  };
  // действия скриптов: поля [ключ, подпись, вид, предел]
  const ACTS = {
    say:      { name: '💬 Сказать',          f: [['text', 'Текст', 'text', 60]], def: { text: 'Привет!' } },
    sound:    { name: '🔊 Звук',             f: [['name', 'Какой звук', 'sound']], def: { name: 'pop' } },
    score:    { name: '➕ Добавить очки',    f: [['n', 'Сколько', 'num', 1000]], def: { n: 1 } },
    setscore: { name: '🔢 Поставить очки',   f: [['n', 'Сколько', 'num', 1000]], def: { n: 0 } },
    tp:       { name: '✨ Телепорт',         f: [['x', 'x', 'num', 200], ['y', 'y', 'num', 100], ['z', 'z', 'num', 200]], def: { x: 0, y: 1, z: 0 } },
    kill:     { name: '💀 Вернуть на старт', f: [], def: {} },
    launch:   { name: '🚀 Подбросить',       f: [['v', 'Сила', 'num', 40]], def: { v: 16 } },
    hide:     { name: '🙈 Спрятать блок',    f: [], def: {} },
    win:      { name: '🏆 Победа',           f: [['text', 'Надпись', 'text', 40]], def: { text: 'Победа!' } },
    wait:     { name: '⏱ Подождать',         f: [['s', 'Секунд', 'num', 30]], def: { s: 1 } },
    ui:       { name: '📝 Сменить текст UI', f: [['id', 'Номер UI', 'num', 30], ['text', 'Новый текст', 'text', 40]], def: { id: 1, text: 'Новый текст' } }
  };
  const MATS = { plastic: 'Пластик', neon: 'Неон', wood: 'Доски', brick: 'Кирпич', grass: 'Трава', metal: 'Металл', glass: 'Стекло', stone: 'Камень' };
  const MATN = Object.keys(MATS);
  const LIGHTS = { day: { name: '☀️ День', tint: [1, 1, 1], sky: '#86bfe9' }, evening: { name: '🌇 Вечер', tint: [1, 0.78, 0.66], sky: '#ffb86b' }, night: { name: '🌙 Ночь', tint: [0.36, 0.4, 0.6], sky: '#101a3a' } };
  // прозрачность блока от 0 до 1 (у стекла по умолчанию половина)
  const clearOf = (b) => b.a ?? (b.mat === 'glass' ? 0.5 : 0);
  const UIK = { text: { name: 'Надпись', icon: '🔤' }, button: { name: 'Кнопка', icon: '🔘' }, score: { name: 'Счётчик очков', icon: '🔢' } };

  const blank = () => ({ v: 1, sky: '#86bfe9', light: 'day', base: { c: '#8a8d93', size: 60 }, blocks: [], npcs: [], ui: [], scripts: [], hero: null });
  const newBlock = (type, x, y, z) => {
    const d = TYPES[type];
    const b = { t: type, x, y, z, sx: d.sx, sy: d.sy, sz: d.sz, c: d.c, solid: d.solid, touch: structuredClone(d.touch || []), press: [], code: '' };
    if (d.c2) b.c2 = d.c2;
    return b;
  };
  const newNpc = (x, z) => ({ x, z, name: 'Житель', say: '', skin: { head: '#9aa0a8', torso: '#ffffff', arms: '#ffffff', legs: '#ffffff' }, scale: 1, parts: [], walk: false, press: [], code: '' });
  // имена, которые видит Python-скрипт (кроме встроенных)
  const PYENV = ['player', 'players', ...Array.from({ length: 20 }, (_, i) => 'player' + (i + 1)), 'self', 'wait', 'say', 'play', 'add_score', 'set_score', 'win', 'kill', 'ui', 'get_block', 'get_npc', 'time', 'get_blocks', 'create_block', 'set_sky', 'set_light'];

  // твёрдые тела для физики (тот же вид, что и в «Тюряге»)
  function solidsOf(data) {
    const L = data.base?.size || 60;
    const out = [{ pos: [0, -0.5, 0], size: [L, 1, L], color: data.base?.c || '#8a8d93' }];
    data.blocks.forEach((b, i) => {
      if (b.solid === false || !TYPES[b.t]) return;
      if (b.t === 'ramp') { // горка для физики: лесенка из низких ступенек
        const dir = b.r || 0, along = dir % 2 ? b.sx : b.sz, n = Math.max(2, Math.min(32, Math.ceil(b.sy / 0.13)));
        for (let k = 0; k < n; k++) {
          const off = (-along / 2 + along * (k + 0.5) / n) * (dir < 2 ? 1 : -1), hh = b.sy * (k + 1) / n;
          out.push({ pos: [b.x + (dir % 2 ? off : 0), b.y + hh / 2, b.z + (dir % 2 ? 0 : off)], size: dir % 2 ? [along / n, hh, b.sz] : [b.sx, hh, along / n], color: b.c, i });
        }
      } else if (b.t === 'tree') out.push({ pos: [b.x, b.y + b.sy * 0.35, b.z], size: [Math.min(0.6, b.sx), b.sy * 0.7, Math.min(0.6, b.sz)], color: '#6b4a2b', i });
      else if (TYPES[b.t].solid) out.push({ pos: [b.x, b.y + b.sy / 2, b.z], size: [b.sx, b.sy, b.sz], color: b.c, i });
    });
    return out;
  }
  function spawnOf(data) {
    const s = data.blocks.find((b) => b.t === 'spawn');
    return s ? [s.x, s.y + s.sy, s.z] : [0, 0.05, 0];
  }
  // коробки для рисования (скрытые блоки пропускаем, монеты вертятся)
  function boxesOf(data, hidden, time = 0) {
    const out = [];
    const L = data.base?.size || 60;
    out.push({ pos: [0, -0.5, 0], size: [L, 1, L], color: data.base?.c || '#8a8d93' });
    data.blocks.forEach((b, i) => {
      if (hidden?.has(i) || !TYPES[b.t]) return;
      const cy = b.y + b.sy / 2, from = out.length, clear = clearOf(b);
      if (clear >= 0.98) return;
      if (b.t === 'flower') {
        const h = b.sy, r = Math.max(0.12, b.sx * 0.22);
        out.push({ pos: [b.x, b.y + h * 0.4, b.z], size: [0.08, h * 0.8, 0.08], color: '#3a8f3f' });
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) out.push({ pos: [b.x + dx * r * 1.1, b.y + h * 0.85, b.z + dz * r * 1.1], size: [r * 1.3, r * 1.3, r * 1.3], color: b.c });
        out.push({ pos: [b.x, b.y + h * 0.88, b.z], size: [r * 1.2, r * 1.2, r * 1.2], color: b.c2 || '#ffd23f' });
      } else if (b.t === 'tree') {
        out.push({ pos: [b.x, b.y + b.sy * 0.35, b.z], size: [Math.min(0.6, b.sx), b.sy * 0.7, Math.min(0.6, b.sz)], color: '#6b4a2b' });
        out.push({ pos: [b.x, b.y + b.sy * 0.78, b.z], size: [b.sx * 3, b.sy * 0.44, b.sz * 3], color: b.c });
      } else if (b.t === 'coin') {
        const k = 0.25 + 0.75 * Math.abs(Math.cos(time * 2.4 + b.x));
        out.push({ pos: [b.x, cy + Math.sin(time * 2 + b.z) * 0.1, b.z], size: [b.sx * k, b.sy, b.sz * 0.25], color: b.c });
      } else if (b.t === 'goal') {
        out.push({ pos: [b.x, cy, b.z], size: [0.15, b.sy, 0.15], color: '#ddd' });
        out.push({ pos: [b.x + b.sx * 0.3, b.y + b.sy * 0.85, b.z], size: [b.sx * 0.6, b.sy * 0.28, 0.1], color: b.c });
      } else if (b.t === 'spawn') {
        if (time >= 0 && data.__editor) out.push({ pos: [b.x, cy, b.z], size: [b.sx, b.sy, b.sz], color: b.c });
      } else if (b.t === 'ramp') {
        const dir = b.r || 0;
        out.push({ pos: [b.x, cy, b.z], size: dir % 2 ? [b.sz, b.sy, b.sx] : [b.sx, b.sy, b.sz], color: b.c, sh: 'ramp', yaw: dir * Math.PI / 2 });
      } else {
        out.push({ pos: [b.x, cy, b.z], size: [b.sx, b.sy, b.sz], color: b.c, sh: TYPES[b.t].sh });
        if (b.t === 'check') out.push({ pos: [b.x, b.y + b.sy + 0.6, b.z], size: [0.1, 1.2, 0.1], color: '#dddddd' }, { pos: [b.x + 0.3, b.y + b.sy + 1, b.z], size: [0.5, 0.35, 0.06], color: b.c });
      }
      const mat = Math.max(0, MATN.indexOf(b.mat));
      for (let k = from; k < out.length; k++) { if (mat) out[k].mat = mat; if (clear) out[k].alpha = 1 - clear; }
    });
    return out;
  }
  // команды помощника в редакторе. Номера (index) — как в редакторе, с 1; после удаления внутри одного ответа номера не сдвигаются
  function applyOps(data, ops) {
    const n = (v, lo, hi, def) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +(+v).toFixed(2))) : def);
    const col = (v, def) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def);
    const str = (v, max, def) => (typeof v === 'string' ? v.slice(0, max) : def);
    const acts = (v) => (Array.isArray(v) ? v.filter((a) => a && Object.hasOwn(ACTS, a.t)).slice(0, 12) : null);
    const refs = { block: [...data.blocks], npc: [...data.npcs], ui: [...data.ui], script: [...data.scripts] };
    const LIST = { block: 'blocks', npc: 'npcs', ui: 'ui', script: 'scripts' }, MAX = { block: 500, npc: 20, ui: 20, script: 20 };
    const block = (o, q) => {
      o.x = n(q.x, -100, 100, o.x); o.y = n(q.y, -5, 100, o.y); o.z = n(q.z, -100, 100, o.z);
      o.sx = n(q.sx, 0.2, 40, o.sx); o.sy = n(q.sy, 0.1, 40, o.sy); o.sz = n(q.sz, 0.2, 40, o.sz);
      o.c = col(q.color, o.c); if (o.c2) o.c2 = col(q.color2, o.c2);
      if (typeof q.group === 'string') o.g = q.group.slice(0, 30);
      if (q.solid === false) o.solid = false;
      o.code = str(q.code, 6000, o.code); o.touch = acts(q.touch) || o.touch; o.press = acts(q.press) || o.press;
    };
    const npc = (o, q) => {
      o.x = n(q.x, -100, 100, o.x); o.z = n(q.z, -100, 100, o.z); o.name = str(q.name, 16, o.name); o.say = str(q.say, 90, o.say);
      for (const k of ['head', 'torso', 'arms', 'legs']) o.skin[k] = col(q[k], o.skin[k]);
      o.scale = n(q.scale, 0.4, 3, o.scale || 1); if (typeof q.walk === 'boolean') o.walk = q.walk; o.code = str(q.code, 6000, o.code);
      if (Array.isArray(q.parts)) o.parts = q.parts.slice(0, 8).map((p) => ({ c: col(p?.c ?? p?.color, '#ffffff'), sx: n(p?.sx, 0.1, 6, 1), sy: n(p?.sy, 0.1, 6, 1), sz: n(p?.sz, 0.1, 6, 1), ox: n(p?.ox, -6, 6, 0), oy: n(p?.oy, -1, 10, 0), oz: n(p?.oz, -6, 6, 0) }));
    };
    const ui = (o, q) => {
      o.text = str(q.text, 40, o.text); if (q.x != null) o.x = n(q.x, 0, 100, o.x ?? 50); if (q.y != null) o.y = n(q.y, 0, 100, o.y ?? 50);
      if ((o.x == null) !== (o.y == null)) { o.x ??= 50; o.y ??= 50; }
      if (Object.hasOwn(POS, q.pos)) { o.pos = q.pos; o.x = o.y = null; }
      o.c = col(q.color, o.c); if (q.bg !== undefined) o.bg = q.bg === '' ? '' : col(q.bg, o.bg); o.fs = n(q.size, 10, 60, o.fs || 18);
      o.code = str(q.code, 6000, o.code);
    };
    const script = (o, q) => { o.code = str(q.code, 6000, o.code); };
    const fill = { block, npc, ui, script };
    let done = 0;
    for (const q of (Array.isArray(ops) ? ops : []).slice(0, 600)) {
      if (!q || typeof q.op !== 'string') continue;
      if (q.op === 'set_world') { data.sky = col(q.sky, data.sky); data.base.c = col(q.ground, data.base.c); data.base.size = n(q.size, 20, 120, data.base.size); done++; continue; }
      if (q.op === 'set_hero') { // персонаж игрока
        const h = data.hero || { name: '', skin: { head: '#f2b880', torso: '#3a7bd5', arms: '#f2b880', legs: '#2c6e3a' }, scale: 1, parts: [], view: 'third' };
        if (q.off) data.hero = null;
        else { npc(h, q); if (q.view === 'first' || q.view === 'third') h.view = q.view; data.hero = h; }
        done++; continue;
      }
      if (q.op === 'clear') {
        for (const k of Object.keys(LIST)) if (q.what === 'all' || q.what === LIST[k]) { data[LIST[k]].length = 0; done++; }
        continue;
      }
      const [verb, kind] = q.op.split('_');
      if (!Object.hasOwn(LIST, kind)) continue;
      const list = data[LIST[kind]];
      if (verb === 'add') {
        if (list.length >= MAX[kind]) continue;
        let o;
        if (kind === 'block') {
          if (!Object.hasOwn(TYPES, q.type)) continue;
          if (q.type === 'spawn') { const i = list.findIndex((b) => b.t === 'spawn'); if (i >= 0) list.splice(i, 1); }
          o = newBlock(q.type, 0, 0, 0);
        } else if (kind === 'npc') o = newNpc(0, 0);
        else if (kind === 'ui') { if (!Object.hasOwn(UIK, q.kind)) continue; o = { k: q.kind, text: q.kind === 'score' ? 'Очки:' : q.kind === 'button' ? 'Кнопка' : 'Надпись', pos: q.kind === 'button' ? 'mr' : 'tl', c: '#ffffff', fs: 18, bg: '', x: null, y: null, press: [], code: '' }; }
        else o = { on: 'py', every: 5, n: 10, acts: [], code: '' };
        fill[kind](o, q); list.push(o); refs[kind].push(o); done++;
      } else {
        const o = refs[kind][Math.round(+q.index) - 1], i = list.indexOf(o);
        if (i < 0) continue;
        if (verb === 'delete') { list.splice(i, 1); done++; } else if (verb === 'update') { fill[kind](o, q); done++; }
      }
    }
    return done;
  }
  return { MATS, LIGHTS, clearOf, applyOps, PYENV, EMOJIS, SOUNDS, POS, TYPES, ACTS, UIK, blank, newBlock, newNpc, solidsOf, spawnOf, boxesOf };
})();
