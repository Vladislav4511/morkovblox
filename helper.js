/* Помощник в редакторе игр: понимает просьбы по-русски. Работает прямо в телефоне, без ИИ-сервисов, ключей и лимитов.
   Что он умеет строить и добавлять — в library.js */
const Helper = (() => {
  const L = Library;
  const NUM = { один: 1, одну: 1, одна: 1, одно: 1, одного: 1, два: 2, две: 2, двух: 2, три: 3, трех: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, пятнадцать: 15, двадцать: 20, тридцать: 30, пятьдесят: 50 };
  const COLORS = [[/^красн/, '#e0453a'], [/^оранж/, '#f08a2c'], [/^желт(?!ок)/, '#ffd23f'], [/^зелен/, '#3fae4e'], [/^голуб(ой|ая|ое|ые|ого|ую|ым|ых|ыми)$/, '#6cc6f5'], [/^син(ий|яя|ее|ие|юю|им|ей|их|его|ими)$/, '#3a6fd8'], [/^фиолет/, '#8a55d6'], [/^розов/, '#ff6fb0'], [/^коричнев/, '#8b5a2b'], [/^бел(ый|ая|ое|ые|ого|ую|ым|ой|ых|ыми)$/, '#ffffff'], [/^черн(ый|ая|ое|ые|ого|ую|ым|ой|ых|ыми)$/, '#1d1f24'], [/^сер(ый|ая|ое|ые|ого|ую|ым|ой|ых|ыми)$/, '#9aa0a8'], [/^золот(ой|ая|ое|ые|ого|ую|ым|ых|ыми)$/, '#e8b923']];
  const colorOf = (w) => COLORS.find(([re]) => re.test(w))?.[1];
  const BLOCKS = [[/^(блок|блока|блоки|блоков|блоком|куб|куба|кубы|кубов|кубик|кубика|кубиков)$/, 'cube'], [/^плит(а|у|ы|)$/, 'plate'], [/^стен(а|у|ы|)$/, 'wall'], [/^(цветок|цветка|цветы|цветов|цветочки|цветочков)$/, 'flower'], [/^(дерево|дерева|деревья|деревьев)$/, 'tree'], [/^лав(а|у|ы)$/, 'lava'], [/^батут(а|ы|ов|)$/, 'bounce'], [/^монет(а|у|ы|ку|ки|ок|)$/, 'coin'], [/^(старт|спавн)$/, 'spawn'], [/^финиш$/, 'goal']];
  const NPCWORD = /^(персонаж|персонажа|персонажи|персонажей|персонажем|персонажу|нпс|npc|житель|жителя|жителей|жители)$/;
  const MAKE = 'построй|построить|поставь|поставить|добавь|добавить|создай|создать|сделай|сделать|нарисуй|посади|посадить|включи|дай|призови|заспавни|спавни|размести|хочу|нужен|нужна|нужно|надо';
  const DEL = 'удали|удалить|убери|убрать|сотри|снеси|очисти';
  const PAINT = 'покрась|покрасить|перекрась';
  const HERO = /(^| )(стань|стать|станет|превратись|преврати (меня|игрока)|сделай (меня|игрока|из меня)|хочу быть|буду|играть за|играю за|игрок (был|будет|стал|играл|в)|чтобы (игрок|я) |я (был|буду|стал)|мой персонаж|за кого играть|одень меня|оденься)/;

  /* ---------- слова и их основы ---------- */
  const END = 'иями ями ами ого его ому ему ыми ими ой ей ом ем ым им ый ий ая яя ое ее ую юю ых их ам ям ах ях ов ев ою ею а я о е ы и у ю ь й'.split(' ');
  const ALIAS = { льв: 'лев', замк: 'замок', орл: 'орел', цветк: 'цветок', щенк: 'щенок', зайц: 'заяц', ежа: 'еж', ежом: 'еж', ежик: 'еж', пса: 'собак', пес: 'собак', песик: 'собак', собачк: 'собак', котик: 'кот', котенок: 'кот', котенк: 'кот', киса: 'кошк', домик: 'дом', кораблик: 'корабл', тачк: 'машин', автомобил: 'машин', машинк: 'машин', самолетик: 'самолет', деревц: 'дерев', кост: 'костер', костр: 'костер', козл: 'козел', елочк: 'елк', ел: 'елк', муравь: 'мурав', динозаврик: 'динозавр', дракончик: 'дракон', робот: 'робот', роботик: 'робот', зайчик: 'заяц', мишк: 'медвед', лисичк: 'лис', волшебниц: 'волшебник', танчик: 'танк', паровоз: 'поезд', аэроплан: 'самолет', фотрес: 'замок', крепост: 'замок', многоэтажк: 'небоскреб', тарелк: 'тарелк', нло: 'тарелк', ёлк: 'елк' };
  const stem = (w) => {
    let s = w;
    if (ALIAS[s]) return ALIAS[s];
    for (const e of END) if (s.length - e.length >= 3 && s.endsWith(e)) { s = s.slice(0, -e.length); break; }
    if (s.length > 3 && s.endsWith('ь')) s = s.slice(0, -1);
    return ALIAS[s] || s;
  };
  const norm = (t) => String(t).toLowerCase().replace(/ё/g, 'е');
  const words = (t) => norm(t).split(/[^а-яa-z0-9#]+/).filter(Boolean);
  const index = (list) => list.map((item) => ({ item, s: words(item.name).map(stem), raw: words(item.name) }));
  // летающая тарелка отзывается и на «нло», и на «тарелку»
  const THINGS = [...index(L.THINGS), ...[['тарелка', 'летающая тарелка'], ['подлодка', 'подводная лодка'], ['колесо', 'колесо обозрения'], ['горки', 'горка']].map(([a, n]) => ({ item: L.THINGS.find((t) => t.name === n), s: [stem(a)], raw: [a] }))];
  const CHARS = index(L.CHARS), WORLDS = index(L.WORLDS), BUTTONS = index(L.BUTTONS), RULES = index(L.RULES);
  // ищем самое раннее и самое длинное название из списка; точное совпадение слов важнее совпадения основ
  function find(list, w) {
    const st = w.map(stem); let best = null;
    for (const e of list) for (let i = 0; i + e.s.length <= w.length; i++) {
      if (!e.s.every((x, k) => st[i + k] === x)) continue;
      const exact = e.raw.filter((x, k) => w[i + k] === x).length;
      const c = { item: e.item, at: i, len: e.s.length, exact, size: e.s.join('').length };
      if (!best || c.at < best.at || (c.at === best.at && (c.len - best.len || c.exact - best.exact || c.size - best.size) > 0)) best = c;
    }
    return best;
  }

  const has = (t, re) => new RegExp(`(^|[^а-яa-z])(${re})`).test(t);
  const countOf = (w, def) => { for (const x of w) { if (/^\d+$/.test(x)) return +x; if (Object.hasOwn(NUM, x)) return NUM[x]; } return def; };
  const sizeOf = (t) => (has(t, 'огромн|гигант') ? 2 : has(t, 'больш') ? 1.5 : has(t, 'маленьк|мини') ? 0.5 : 1);
  const clean = (t) => norm(t).replace(/[«»"“”]/g, ' ').replace(/\s+/g, ' ').trim();

  /* ---------- свободное место ---------- */
  function place(parts, data, view, added) {
    let size = data.base.size;
    for (const o of added) if (o.op === 'set_world' && o.size) size = o.size;
    const start = data.blocks.some((b) => b.t === 'spawn') ? [] : [{ x: 0, z: 0, sx: 3, sz: 3 }]; // место, где появляется игрок
    const busy = [...start, ...data.blocks, ...added.filter((o) => o.op === 'add_block')];
    const x0 = Math.min(...parts.map((p) => p.x - p.sx / 2)), x1 = Math.max(...parts.map((p) => p.x + p.sx / 2)), z0 = Math.min(...parts.map((p) => p.z - p.sz / 2)), z1 = Math.max(...parts.map((p) => p.z + p.sz / 2));
    const cx = Math.round((x0 + x1) / 2), cz = Math.round((z0 + z1) / 2), w = x1 - x0, d = z1 - z0;
    const hit = (ox, oz, lim) => x0 + ox < -lim || x1 + ox > lim || z0 + oz < -lim || z1 + oz > lim ||
      busy.some((b) => x0 + ox < b.x + b.sx / 2 - 0.01 && x1 + ox > b.x - b.sx / 2 + 0.01 && z0 + oz < b.z + b.sz / 2 - 0.01 && z1 + oz > b.z - b.sz / 2 + 0.01);
    const move = (ox, oz) => parts.map((p) => ({ ...p, x: +(p.x + ox).toFixed(2), z: +(p.z + oz).toFixed(2) }));
    const bx = Math.round(view.x) - cx, bz = Math.round(view.z) - cz;
    for (const lim of [size / 2, 60]) {
      for (let r = 0; r <= 80; r += 3) for (const [ax, az] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const ox = bx + ax * r, oz = bz + az * r;
        if (!hit(ox, oz, lim)) { if (lim > size / 2) added.push({ op: 'set_world', size: 120 }); return move(ox, oz); }
      }
    }
    if (Math.max(w, d) > size) added.push({ op: 'set_world', size: 120 });
    return move(bx, bz - d / 2 - 2);
  }
  const block = (U, type, x, y, z, extra = {}) => { const d = U.TYPES[type]; return { op: 'add_block', type, x, y, z, sx: d.sx, sy: d.sy, sz: d.sz, ...extra }; };
  function build(U, thing, n, k, color, material, data, view, ops) {
    const base = L.partsOf(thing, color);
    const parts = (material ? L.dress(base, material) : base).map((p) => { const d = U.TYPES[p.type]; return { op: 'add_block', type: p.type, x: p.x * k, y: p.y * k, z: p.z * k, sx: p.sx * k, sy: p.sy * k, sz: p.sz * k, group: thing.name, ...(p.solid === false ? { solid: false } : {}), ...(p.type === 'cube' || p.type === 'plate' || color || d ? { color: p.color } : {}) }; });
    let made = 0;
    for (let i = 0; i < n; i++) {
      if (data.blocks.length + ops.filter((o) => o.op === 'add_block').length + parts.length > 500) break;
      ops.push(...place(parts, data, view, ops)); made++;
    }
    return made;
  }

  // проём спереди у «дома»: центр дома — по крыше (плита 7×7), дверь на 3 блока вперёд
  function door(U, shut, data, view, ops) {
    const houses = () => [...data.blocks.map((b, i) => ({ ...b, i: i + 1 })), ...ops.filter((o) => o.op === 'add_block').map((o) => ({ ...o, g: o.group, t: o.type }))].filter((b) => b.g === 'дом');
    if (shut && !houses().length) build(U, L.THINGS.find((x) => x.name === 'дом'), 1, 1, null, null, data, view, ops);
    const all = houses(), roofs = all.filter((b) => b.t === 'plate');
    const doors = [];
    let changed = 0;
    for (const r of roofs) {
      const k = r.sx / 7, at = all.find((b) => b.t !== 'plate' && Math.abs(b.x - r.x) < 0.1 && Math.abs(b.z - (r.z + 3 * k)) < 0.1);
      if (shut && !at && data.blocks.length + ops.filter((o) => o.op === 'add_block').length < 500) { ops.push({ op: 'add_block', type: 'cube', x: r.x, y: r.y - 3 * k, z: r.z + 3 * k, sx: 2 * k, sy: 3 * k, sz: 0.5 * k, color: '#7a4a26', group: 'дом' }); changed++; }
      if (!shut && at?.i) doors.push(at.i);
    }
    doors.sort((a, b) => b - a).forEach((index) => { ops.push({ op: 'delete_block', index }); changed++; });
    if (!roofs.length) return 'Дома с крышей в игре нет. Напиши «построй дом».';
    if (shut) return changed ? `Закрыл дверь: ${changed}. Теперь в дом не зайти (запрыгнуть на крышу можно).` : 'Дверь уже закрыта.';
    return changed ? `Открыл дверь: ${changed}.` : 'Дверь уже открыта.';
  }

  function addNpc(data, view, ops, k, make) {
    const planned = ops.filter((o) => o.op === 'add_npc');
    k = Math.min(k, 20 - data.npcs.length - planned.length);
    if (k <= 0) return 0;
    const taken = [...data.blocks, ...[...data.npcs, ...planned].map((o) => ({ x: o.x, z: o.z, sx: 2, sz: 2 }))];
    for (let i = 0; i < k; i++) {
      const [p] = place([{ x: 0, z: 0, sx: 1.6, sz: 1.6 }], { ...data, blocks: [...taken, { x: 0, z: 0, sx: 4, sz: 4 }] }, { x: view.x, z: view.z - 4 }, ops.filter((o) => o.op === 'add_block'));
      taken.push({ x: p.x, z: p.z, sx: 2, sz: 2 });
      ops.push({ op: 'add_npc', x: p.x, z: p.z, ...make(i) });
    }
    return k;
  }

  function behavior(t) {
    const speed = has(t, 'быстр') ? 7 : has(t, 'медлен') ? 2 : 4;
    let found = L.BEHAVE.filter(([, re]) => re.test(t));
    // «за мной бегать» — это ходит за игроком, а не гуляет
    if (found.some(([name]) => name === 'ходит за игроком')) found = found.filter(([name]) => name !== 'гуляет');
    // в скрипте может быть только один обработчик касания и один бесконечный цикл — берём первые
    let loop = '', touch = '', first = '';
    for (const [, , code] of found) {
      const c = code.replace('%s', speed);
      if (c.startsWith('def on_touch')) { touch = touch ? touch + '\n' + c.split('\n').slice(1).join('\n') : c.split('\n\n')[0]; if (c.includes('\n\n')) first ||= c.split('\n\n')[1]; }
      else if (c.startsWith('while')) loop ||= c; else first ||= c;
    }
    return { code: [first, touch, loop].filter(Boolean).join('\n'), names: found.map(([n]) => n) };
  }

  /* ---------- подсказки ---------- */
  const uiTotal = (U) => L.BUTTONS.length + Object.keys(U.SOUNDS).length + L.PHRASES.length + L.WIDGETS.length + L.NPCBUTTONS.length + L.MENUS.length + L.STYLES.length;
  const total = (U) => L.THINGS.length * (1 + L.MATERIALS.length) + L.CHARS.length * 2 + L.WORLDS.length + L.RULES.length + L.BEHAVE.length + uiTotal(U) - 1; // «батутный парк» — и постройка, и материал
  const LISTS = [[/постро|здани|предмет|объект/, 'Постройки', L.THINGS], [/персонаж|геро|нпс|скин|костюм/, 'Персонажи', L.CHARS], [/мир|неб|погод/, 'Миры', L.WORLDS], [/материал/, 'Материалы', L.MATERIALS], [/меню/, 'Меню', L.MENUS], [/фраз/, 'Фразы для кнопок', L.PHRASES.map((name) => ({ name }))], [/виджет|экран/, 'Виджеты', L.WIDGETS], [/пульт/, 'Пульт персонажей', L.NPCBUTTONS], [/оформ|стил/, 'Оформление UI', L.STYLES.map((name) => ({ name }))], [/^.*(ui|уи|интерфейс)/, 'Для UI', ['кнопки', 'звуки', 'фразы', 'меню', 'виджеты', 'пульт', 'оформление'].map((x) => ({ name: 'список ' + (x === 'звуки' ? 'звуков' : x === 'фразы' ? 'фраз' : x === 'виджеты' ? 'виджетов' : x === 'пульт' ? 'пульта' : x === 'кнопки' ? 'кнопок' : x === 'оформление' ? 'оформления' : x) }))], [/звук/, 'Звуки для кнопок', null], [/кноп/, 'Кнопки', L.BUTTONS], [/правил|режим|скрипт/, 'Правила', L.RULES], [/поведен|действи/, 'Поведение', L.BEHAVE.map(([name]) => ({ name }))]];
  const HELP = (U) => `Я знаю ${total(U)} команд. Напиши, что нужно, например:\n• построй корабль и 3 пальмы, сделай море\n• стань «пиратом» (или: чтобы игрок был в персонаже кот)\n• добавь дракона, который ходит за мной и убивает\n• построй ледяной замок, лавовый мост\n• добавь кнопку суперпрыжок, меню скорости, таймер на экране\n• передвинь кнопку вверх, пульт персонажей\n• правило раунды\n• покрась замок в розовый, удали корабль, очисти всё\nСписки: «список построек», «список персонажей», «список миров», «список кнопок», «список правил», «список поведений», «список материалов», «список UI».`;
  const near = (w) => {
    const q = w.map(stem).filter((x) => x.length >= 4 && !/^(\d+|построй|добавь|сделай|постав|созда)/.test(x));
    const all = [...THINGS, ...CHARS, ...WORLDS];
    return [...new Set(all.filter((e) => q.some((x) => e.s.some((y) => y.startsWith(x.slice(0, 4))))).map((e) => e.item.name))].slice(0, 6);
  };
  const BRANDS = /марио|соник|пикач|покемон|человек паук|бэтмен|супермен|халк|эльза|микки|шрек|винни|чебурашк|смешарик|фредди|аниматрон|хагги|скибиди|симпсон|губка боб|спанч|гарри поттер|крипер|стив из/;

  // взрослое и кровавое помощник не делает
  const BANNED = /(^|[^а-яa-z])(18\s*\+|порн|секс|эротик|интим|голый|голая|голые|голую|голым|обнажен|раздет|стриптиз|проститут|сиськ|сосок|писю|пенис|член(?![а-я]*ы команд)|вагин|porn|sex|nude|naked|blood|gore|кровь|крови|кровью|кровав|кровищ|окровавл|расчлен|расчленен|кишки|кишок|трупы?($|[^а-я])|отрубленн|выпотрош)/;

  /* ---------- UI ---------- */
  const SLOTS = [82, 18, 61, 39].flatMap((x) => [13, 25, 37, 49, 61].map((y) => [x, y]));
  const uiCount = (data, ops) => data.ui.length + ops.filter((o) => o.op === 'add_ui').length;
  function addUi(data, ops, o) {
    if (uiCount(data, ops) >= 20) return 0;
    const taken = [...data.ui, ...ops.filter((x) => x.op === 'add_ui')];
    const free = SLOTS.find(([x, y]) => !taken.some((u) => u.x != null && Math.abs(u.x - x) < 18 && Math.abs(u.y - y) < 11)) || SLOTS[0];
    ops.push({ op: 'add_ui', x: free[0], y: free[1], ...o });
    return uiCount(data, ops);
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const POSWORDS = [[/лев\S* верхн|верхн\S* лев/, 'tl'], [/прав\S* верхн|верхн\S* прав/, 'tr'], [/лев\S* нижн|нижн\S* лев|внизу слева|снизу слева/, 'bl'], [/прав\S* нижн|нижн\S* прав|внизу справа|снизу справа/, 'br'], [/вверху слева|сверху слева/, 'tl'], [/вверху справа|сверху справа/, 'tr'], [/(вверх|наверх|сверху|вверху)/, 'tc'], [/(вниз|снизу|внизу)/, 'bc'], [/(влево|налево|слева)/, 'ml'], [/(вправо|направо|справа)/, 'mr'], [/(в центр|по центру|посередине|в середин)/, 'mc']];
  const posOf = (t) => POSWORDS.find(([re]) => re.test(t))?.[1];

  // всё про интерфейс: пульт, меню, виджеты, кнопки, надписи и их оформление. null — просьба не про UI
  function uiCommand(U, t, full, quote, w, data, ops) {
    const color = colorOf(w.find((x) => colorOf(x)) || '');
    const stems = w.map(stem);
    const exact = (list) => find(list, w);
    const about = /(^| )(кнопк|кнопок|надпис|текст|счетчик|меню|пульт|интерфейс|ui|уи|на экране)/.test(t);

    // оформление того, что уже есть
    const edit = has(t, 'передвинь|перемести|подвинь|переименуй|увеличь|уменьши|покрась|перекрась|фон') && /(^| )(кнопк|кнопок|надпис|текст|счетчик|интерфейс)/.test(t);
    if (edit) {
      const only = /(^| )(кнопк|кнопок)/.test(t) ? 'button' : /(^| )(надпис|текст)/.test(t) ? 'text' : /(^| )счетчик/.test(t) ? 'score' : null;
      let list = data.ui.map((u, i) => [u, i + 1]).filter(([u]) => !only || u.k === only);
      if (!list.length) return 'Такого на экране пока нет.';
      if (/(кнопку|надпись|счетчик)( |$)/.test(t) || has(t, 'последн')) list = list.slice(-1);
      let change = null, what = '';
      if (has(t, 'переименуй') && quote) { change = { text: quote }; what = 'Переименовал'; }
      else if (has(t, 'передвинь|перемести|подвинь') && posOf(t)) { change = { pos: posOf(t) }; what = 'Передвинул'; }
      else if (has(t, 'увеличь|уменьши')) { list.forEach(([u, i]) => ops.push({ op: 'update_ui', index: i, size: Math.max(10, Math.min(60, (u.fs || 18) + (has(t, 'увеличь') ? 8 : -6))) })); return 'Изменил размер.'; }
      else if (color) { change = has(t, 'фон') ? { bg: color } : { color }; what = 'Покрасил'; }
      if (!change) return 'Напиши, что изменить: «передвинь кнопку вверх», «фон кнопок синий», «увеличь кнопки».';
      list.forEach(([, index]) => ops.push({ op: 'update_ui', index, ...change }));
      return `${what}: ${list.length}.`;
    }

    const npcB = exact(NPCB) || (has(t, 'пульт') ? { all: true } : null);
    if (npcB && (about || !has(t, 'пусть'))) {
      const n = data.npcs.length + ops.filter((o) => o.op === 'add_npc').length;
      if (!n) return 'Сначала добавь персонажей, потом пульт.';
      const list = npcB.all ? L.NPCBUTTONS : [npcB.item];
      let made = 0;
      for (const b of list) if (addUi(data, ops, { kind: 'button', text: cap(b.name), code: b.code(n), ...(color ? { color } : {}) })) made++;
      return made ? `Добавил кнопки для персонажей: ${made}.` : 'Больше 20 элементов UI нельзя.';
    }
    const menu = exact(MENUS);
    if (menu) {
      let made = 0;
      for (const name of menu.item.buttons) { const b = L.BUTTONS.find((x) => x.name === name); if (addUi(data, ops, { kind: 'button', text: cap(b.name), code: b.code, ...(color ? { color } : {}) })) made++; }
      return made ? `Добавил «${menu.item.name}»: кнопок ${made}.` : 'Больше 20 элементов UI нельзя.';
    }
    const widget = exact(WIDGETS);
    if (widget) {
      if (data.scripts.length + ops.filter((o) => o.op === 'add_script').length >= 20) return 'Больше 20 скриптов нельзя.';
      const id = addUi(data, ops, { kind: 'text', text: cap(widget.item.name), ...(color ? { color } : {}) });
      if (!id) return 'Больше 20 элементов UI нельзя.';
      ops.push({ op: 'add_script', code: widget.item.code(id) });
      return `Добавил: ${widget.item.name}.`;
    }

    const ui = w.find((x) => /^(кнопк|надпис|текст|счетчик)/.test(x) && t.includes(x));
    if (!ui) return null;
    const pos = posOf(t);
    const put = (o) => addUi(data, ops, { ...o, ...(color ? { color } : {}), ...(pos ? { pos, x: null, y: null } : {}) });
    if (!/^кнопк/.test(ui)) {
      const kind = /^счетчик/.test(ui) ? 'score' : 'text';
      return put({ kind, ...(quote ? { text: quote } : {}) }) ? (kind === 'score' ? 'Добавил счётчик очков.' : 'Добавил надпись.') : 'Больше 20 элементов UI нельзя.';
    }
    const rest = words(full.replace(/кнопк[а-я]*/, ' ').replace(/[«"“][^»"”]*[»"”]/g, ' '));
    const done = (title) => `Добавил кнопку «${title}», она уже работает.`;
    const button = (title, code) => (put({ kind: 'button', text: title, code }) ? done(title) : 'Больше 20 элементов UI нельзя.');
    // кнопка со звуком
    if (rest.some((x) => /^звук/.test(x))) {
      const snd = find(SOUNDS(U), rest);
      if (snd) return button(quote || snd.item.title, `play("${snd.item.id}")`);
    }
    // кнопка с фразой: из списка или своя в кавычках
    if (has(t, 'говор|сказать|скажет|фраз|пишет|кричит')) {
      const p = find(PHRASES, rest);
      const said = quote || p?.item.name;
      if (said) return button(cap(said).slice(0, 40), `say(${JSON.stringify(cap(said))})`);
    }
    const m = find(BUTTONS, rest) || (quote && find(BUTTONS, words(quote)));
    if (m) return button(quote || cap(m.item.name), m.item.code);
    const p = find(PHRASES, rest);
    if (p) return button(quote || cap(p.item.name), `say(${JSON.stringify(cap(p.item.name))})`);
    return put({ kind: 'button', text: quote || 'Кнопка', code: '' }) ? 'Добавил кнопку. Что она делает, выбери из «список кнопок» или напиши в UI → Python.' : 'Больше 20 элементов UI нельзя.';
  }
  const NPCB = index(L.NPCBUTTONS), MENUS = index(L.MENUS), WIDGETS = index(L.WIDGETS), PHRASES = index(L.PHRASES.map((name) => ({ name })));
  let soundIndex = null;
  const SOUNDS = (U) => (soundIndex ||= index(Object.entries(U.SOUNDS).map(([id, title]) => ({ name: title, title, id }))));

  /* ---------- одна команда ---------- */
  function one(U, raw, data, view, selected, ops) {
    const quote = raw.match(/[«"“]([^»"”]{1,90})[»"”]/)?.[1];
    const full = clean(raw), t = clean(raw.replace(/[«"“][^»"”]*[»"”]/g, ' '));
    const w = words(full), bare = words(t);
    const without = (m) => (m ? w.filter((_, i) => i < m.at || i >= m.at + m.len).join(' ') : t);
    const colorAt = (m) => w.find((x, i) => colorOf(x) && !(m && i >= m.at && i < m.at + m.len));
    const colorFor = (m) => { const c = colorAt(m); return c ? colorOf(c) : null; };

    if (has(t, 'список|покажи (все )?(постро|персонаж|мир|кноп|правил|повед|материал|меню|фраз|виджет|звук)|какие (есть )?(постро|персонаж|мир|кноп|правил|материал|меню|фраз|виджет|звук)')) {
      const l = LISTS.find(([re]) => re.test(t));
      const items = l && (l[2] || Object.values(U.SOUNDS).map((name) => ({ name })));
      return l ? `${l[1]} (${items.length}): ${items.map((x) => x.name).join(', ')}.` : HELP(U);
    }
    if (has(t, 'сколько команд')) return `Команд: ${total(U)}. Построек ${L.THINGS.length} (каждую можно обычной или в ${L.MATERIALS.length} материалах), персонажей ${L.CHARS.length} (каждого можно добавить в игру или стать им), миров ${L.WORLDS.length}, команд для UI ${uiTotal(U)}, правил ${L.RULES.length}, видов поведения ${L.BEHAVE.length}. Цвета, размеры и количество не считаю.`;
    if (BANNED.test(full)) return 'Такое я не делаю: без 18+ и крови. Попроси что-нибудь другое.';
    if (BRANDS.test(full)) return 'Известных героев из игр и мультиков не делаю. Придумай своего или возьми из «список персонажей».';

    // вид камеры
    if (/от (1|первого) лица|вид из глаз/.test(t)) { ops.push({ op: 'set_hero', view: 'first' }); return 'Камера от первого лица.'; }
    if (/от (3|третьего) лица|камер[аую] (за спиной|сзади)|вид сзади/.test(t)) { ops.push({ op: 'set_hero', view: 'third' }); return 'Камера от третьего лица: видно своего персонажа.'; }

    // дверь в доме
    const shut = /нельзя (было )?(заходить|зайти|входить|войти)|не (мог[а-я]* |смог[а-я]* )(заходить|зайти|входить|войти)|(закрой|запри|заблокируй)[а-я]* (дверь|двери|вход|дом)|(дом|домик)[а-я]* без (входа|двери)/.test(t);
    const open = /(открой|отопри) (дверь|двери|вход|дом)|можно (было )?(заходить|зайти|входить|войти)/.test(t);
    if ((shut || open) && /(^| )(дом|двер|вход)/.test(t)) return door(U, shut, data, view, ops);

    // игрок в персонаже
    const unhero = /стань (собой|обычн)|(стать|быть) (собой|обычн)|(убери|удали|сними|отмени) (мой |с меня )?(костюм|скин|облик)|(убери|удали) персонажа (у )?игрока|игрок (стал |был )?обычн/.test(t);
    if (unhero) { ops.push({ op: 'set_hero', off: true }); return 'Игрок снова в своём обычном виде.'; }
    if (HERO.test(t) || HERO.test(full)) {
      const m = find(CHARS, w), npc = [...data.npcs, ...ops.filter((o) => o.op === 'add_npc')].find((n) => n.name && full.includes(norm(n.name)) && (!m || norm(n.name) !== m.item.name));
      const color = colorFor(m), scale = sizeOf(without(m));
      if (npc) { ops.push({ op: 'set_hero', name: npc.name, ...(npc.skin || { head: npc.head, torso: npc.torso, arms: npc.arms, legs: npc.legs }), scale: npc.scale || 1, parts: npc.parts || [] }); return `Теперь игрок — персонаж «${npc.name}». Нажми «▶ Тест».`; }
      if (m) { const h = L.heroOf(m.item, color, scale); ops.push({ op: 'set_hero', name: h.name, ...h.skin, scale: h.scale, parts: h.parts }); return `Теперь игрок — ${m.item.name}. Нажми «▶ Тест»: увидишь себя со спины.`; }
      if (color || scale !== 1) { ops.push({ op: 'set_hero', name: 'Герой', ...(color ? { torso: color, arms: color, legs: color } : {}), scale }); return 'Изменил персонажа игрока.'; }
      const asked = quote || w.slice(-1)[0];
      const s = near(words(asked));
      return `Персонажа «${asked}» я не знаю. ${s.length ? 'Похожие: ' + s.join(', ') + '.' : 'Напиши «список персонажей».'} Можно и своего: добавь его во вкладке «Персонажи», дай имя и напиши «стань <имя>».`;
    }

    const thing = find(THINGS, w), char = find(CHARS, w), world = find(WORLDS, w);
    const known = (x) => BLOCKS.find(([re]) => re.test(x))?.[1];

    // удалить
    if (has(t, DEL)) {
      const all = has(t, 'все|всю|всех') || has(t, 'очисти');
      const last = (name, list, n, ok = () => true) => { const idx = list.map((o, i) => (ok(o) ? i + 1 : 0)).filter(Boolean).slice(-n); idx.forEach((i) => ops.push({ op: 'delete_' + name, index: i })); return idx.length; };
      const word = w.find((x) => known(x) || NPCWORD.test(x) || /^(кнопк|надпис|текст|счетчик|скрипт|правил)/.test(x));
      const kind = word && known(word), count = countOf(w, 0);
      const n = count || (all || (word && /(и|ы|ья|ей|ов)$/.test(word)) ? 999 : 1);
      let done = null;
      if (word && /^кнопк/.test(word)) done = last('ui', data.ui, n, (u) => u.k === 'button');
      else if (word && /^(надпис|текст)/.test(word)) done = last('ui', data.ui, n, (u) => u.k === 'text');
      else if (word && /^счетчик/.test(word)) done = last('ui', data.ui, n, (u) => u.k === 'score');
      else if (word && /^(скрипт|правил)/.test(word)) done = last('script', data.scripts, n);
      else if (word && NPCWORD.test(word) && !char) done = last('npc', data.npcs, n);
      else if (thing && data.blocks.some((b) => b.g === thing.item.name)) done = last('block', data.blocks, 9999, (b) => b.g === thing.item.name);
      else if (kind) done = last('block', data.blocks, n, (b) => (kind === 'cube' && all) || b.t === kind);
      else if (char) done = last('npc', data.npcs, count || (all ? 999 : 1), (o) => norm(o.name) === char.item.name);
      else if (has(t, 'последн')) done = last('block', data.blocks, 1);
      else if (has(t, 'это|его|выбран') && selected) { ops.push({ op: 'delete_' + (selected.npc ? 'npc' : 'block'), index: selected.npc || selected.block }); return 'Удалил выбранное.'; }
      else if (all && !thing) { ops.push({ op: 'clear', what: 'all' }, { op: 'set_hero', off: true }); return 'Очистил игру.'; }
      else if (thing) done = 0;
      else return null;
      return done ? `Удалил: ${done}.` : 'Такого в игре нет.';
    }

    // интерфейс
    if (!has(t, DEL) && !/(^| )(правило|скрипт)( |$)/.test(t)) { const r = uiCommand(U, t, full, quote, w, data, ops); if (r) return r; }

    // правила
    const rule = find(RULES, words(full.replace(/(^| )(правило|скрипт)(?= |$)/g, ' '))) || find(RULES, words(full.replace(/(^| )(правило|режим|скрипт|игру)(?= |$)/g, ' ')));
    if (rule && (has(t, 'правил|режим|скрипт') || (!thing && !char))) { ops.push({ op: 'add_script', code: rule.item.code }); return `Добавил правило «${rule.item.name}». Проверь в «▶ Тест».`; }

    // покрасить
    if (has(t, PAINT)) {
      const color = colorFor(null);
      if (!color) return 'Напиши цвет, например: «покрась блоки в синий».';
      if (has(t, 'неб')) { ops.push({ op: 'set_world', sky: color }); return 'Покрасил небо.'; }
      if (has(t, 'земл|пол ')) { ops.push({ op: 'set_world', ground: color }); return 'Покрасил землю.'; }
      if (w.some((x) => NPCWORD.test(x)) || (char && !thing)) {
        let n = 0; data.npcs.forEach((o, i) => { if (!char || norm(o.name) === char.item.name) { ops.push({ op: 'update_npc', index: i + 1, torso: color, arms: color, legs: color }); n++; } });
        return n ? `Покрасил персонажей: ${n}.` : 'Таких персонажей пока нет.';
      }
      const kind = w.map(known).find(Boolean);
      let list = data.blocks.map((b, i) => [b, i + 1]).filter(([b]) => (thing ? b.g === thing.item.name : !kind || kind === 'cube' || b.t === kind));
      if (has(t, 'последн')) list = list.slice(-1);
      else if (!kind && !thing && has(t, 'это|его|выбран') && selected?.block) list = [[null, selected.block]];
      list.forEach(([, i]) => ops.push({ op: 'update_block', index: i, color }));
      return list.length ? `Покрасил: ${list.length}.` : 'Красить пока нечего.';
    }

    // небо и земля
    const named = world && world.len > 1; // «радужное небо», «лесная земля» — это названия миров
    const sky = !named && /(^| )(небо|неба|небу|небом)( |$)/.test(t), ground = !named && has(t, 'земл|пол ');
    if (sky || ground) {
      const c = colorFor(null) || (world && (sky ? world.item.sky : world.item.ground));
      if (!c) return 'Напиши цвет, например: «сделай небо красным».';
      ops.push(sky ? { op: 'set_world', sky: c } : { op: 'set_world', ground: c });
      return sky ? 'Покрасил небо.' : 'Покрасил землю.';
    }
    if (world && (named || has(t, 'мир|локаци|погод|время суток') || (!thing && !char && !w.some(known)))) { ops.push({ op: 'set_world', sky: world.item.sky, ground: world.item.ground }); return `Сделал мир «${world.item.name}».`; }

    const npcWord = w.findIndex((x) => NPCWORD.test(x));
    const block0 = w.findIndex((x) => known(x));
    const first = Math.min(...[thing?.at, char?.at, block0 < 0 ? undefined : block0, npcWord < 0 ? undefined : npcWord].filter((x) => x !== undefined));
    const isChar = char && (npcWord >= 0 || (char.at === first && !(thing && thing.at === char.at && (thing.len - char.len || thing.exact - char.exact) >= 0)));
    const act = behavior(t);
    const make = has(t, MAKE) || /^\d/.test(w[0] || '') || Object.hasOwn(NUM, w[0] || '') || (first === 0);

    // поменять поведение уже стоящего персонажа
    if (act.code && !has(t, 'построй|поставь|добавь|создай|спавни|заспавни|призови')) {
      const i = data.npcs.findIndex((n) => n.name && w.map(stem).includes(stem(norm(n.name))));
      if (i >= 0) { ops.push({ op: 'update_npc', index: i + 1, code: act.code }); return `«${data.npcs[i].name}» теперь ${act.names.join(', ')}.`; }
    }
    if (!make && !act.code) return null;

    if (isChar || npcWord >= 0 || (act.code && !thing && block0 < 0)) {
      const ch = char?.item;
      const n = Math.max(1, Math.min(20, countOf(w, 1))), color = colorFor(char);
      const named = raw.match(/(?:по имени|с именем|зовут|персонажа|человека|жителя|нпс|npc)\s+([А-ЯЁA-Z][а-яёa-z]{1,15})/)?.[1];
      const say = quote && has(t, 'говор|скажет|сказал|пишет') ? quote : '';
      const h = ch ? L.heroOf(ch, color, sizeOf(without(char))) : null;
      const own = !say && quote && (!ch || norm(quote) !== ch.name) ? quote : null;
      const name = (own || (named && (!ch || stem(norm(named)) !== stem(ch.name)) ? named : null) || h?.name || 'Житель').slice(0, 16);
      const made = addNpc(data, view, ops, n, () => ({ name, say, code: act.code, ...(h ? { ...h.skin, scale: h.scale, parts: h.parts, walk: !act.code } : { walk: false, ...(color ? { torso: color, arms: color } : {}), scale: sizeOf(t) }) }));
      if (!made) return 'Больше 20 персонажей нельзя.';
      const missed = !act.code && !say && /(^| )(котор[а-я]+|чтобы он[а-я]*|пусть) /.test(t) ? ' Но что он должен делать, я не понял: напиши, например, «ходит за мной» или выбери из «список поведения».' : '';
      return `Добавил: ${name}${made > 1 ? ' × ' + made : ''}${act.names.length ? ' (' + act.names.join(', ') + ')' : ''}.${missed}`;
    }

    if (thing && thing.at === first) {
      const n = Math.max(1, Math.min(10, countOf(w, 1)));
      const outside = w.filter((_, i) => i < thing.at || i >= thing.at + thing.len);
      const material = L.MATERIALS.find((m) => outside.some((x) => m.re.test(x)));
      const made = build(U, thing.item, n, sizeOf(without(thing)), material && /^золот/.test(material.name) ? null : colorFor(thing), material, data, view, ops);
      return made ? `Построил: ${thing.item.name}${material ? ' (' + material.name + ')' : ''}${made > 1 ? ' × ' + made : ''}.` : 'В игре уже слишком много блоков (не больше 500).';
    }

    const word = w[block0];
    const kind = block0 >= 0 ? known(word) : null;
    if (!kind) return null;
    const color = colorFor(null), n = kind === 'spawn' || kind === 'goal' ? 1 : Math.max(1, Math.min(50, countOf(w, /(и|ы|ья|ов)$/.test(word) ? 3 : 1)));
    const scale = has(t, 'огромн|гигант') ? 3 : has(t, 'больш') ? 2 : has(t, 'маленьк') ? 0.5 : 1;
    const d = U.TYPES[kind], step = d.sx * scale * (kind === 'tree' ? 3 : 1) + 1;
    const extra = { sx: d.sx * scale, sy: d.sy * (kind === 'plate' || kind === 'lava' ? 1 : scale), sz: d.sz * scale, ...(color ? { color } : {}) };
    if (kind === 'flower' && act.names.includes('ходит за игроком')) extra.code = 'def on_touch():\n' + (act.names.includes('убивает при касании') ? '    player.kill()' : '    say("Привет!")') + '\n\nwhile True:\n    self.move_to(player.x, player.y, player.z, 3)\n    wait(0.3)';
    const row = Math.ceil(Math.sqrt(n > 6 ? n : n * n));
    ops.push(...place(Array.from({ length: n }, (_, i) => block(U, kind, ((i % row) - (row - 1) / 2) * step, kind === 'coin' ? 0.6 : 0, Math.floor(i / row) * step, extra)), data, view, ops));
    return `Поставил «${d.name}»: ${n}.`;
  }

  /* ---------- длинная просьба: режем на части ---------- */
  const VERB = new RegExp(`^(?:а )?(?:еще )?(?:${MAKE}|${DEL}|${PAINT}|передвинь|перемести|переименуй|увеличь|уменьши|фон|меню|пульт|стань|стать|сделай|пусть|чтобы|правило|режим|список|покажи|играть|преврати|одень)(?![а-я])`);
  const SKIP = /^(а|еще|также|рядом|там|тут|возле|около|с|со|\d+|.*(ый|ий|ая|ое|ые|ой|ую|ых|им|ым))$/;
  function starts(seg) {
    if (VERB.test(seg)) return true;
    const w = words(seg); let i = 0;
    for (;;) {
      const rest = w.slice(i);
      if (!rest.length) return false;
      if (/^(кнопк|надпис|счетчик|небо|земл|мир$|меню|пульт)/.test(rest[0]) || find(WIDGETS, rest)?.at === 0 || NPCWORD.test(rest[0]) || BLOCKS.some(([re]) => re.test(rest[0]))) return true;
      if ([THINGS, CHARS, WORLDS, RULES].some((l) => find(l, rest)?.at === 0)) return true;
      if (!(SKIP.test(rest[0]) || Object.hasOwn(NUM, rest[0]))) return false;
      i++;
    }
  }
  function split(text) {
    // кавычки не режем
    const quotes = [];
    const t = String(text).replace(/[«"“][^»"”]*[»"”]/g, (q) => `\u0001${quotes.push(q) - 1}\u0001`);
    const out = [];
    let verb = '';
    const bits = t.split(/([,.;!\n]+|\s+(?:и|потом|затем|а ещё|а еще|а также)(?=\s))/i);
    for (let i = 0; i < bits.length; i += 2) {
      let seg = bits[i].trim();
      if (!seg) continue;
      const c = clean(seg);
      if (!out.length || starts(c)) {
        const v = c.match(VERB)?.[0];
        if (v) verb = v; else if (out.length && verb && !/^(кнопк|надпис)/.test(c) && new RegExp(`^(${MAKE}|${DEL}|${PAINT})$`).test(verb)) seg = verb + ' ' + seg;
        out.push(seg);
      } else out[out.length - 1] += (bits[i - 1] || ' ') + ' ' + seg;
    }
    return out.map((s) => s.replace(/\u0001(\d+)\u0001/g, (_, i) => quotes[+i]));
  }

  function run(U, text, data, view, selected) {
    const ops = [], replies = [];
    for (const p of split(text)) {
      let r = one(U, p, data, view, selected, ops);
      if (!r) {
        if (/помо|умеешь|команд|привет|что (ты )?можешь/i.test(p)) r = HELP(U);
        else { const s = near(words(p)); r = `Не понял: «${p.slice(0, 60)}».${s.length ? ' Может: ' + s.join(', ') + '?' : ' Напиши «помощь».'}`; }
      }
      replies.push(r);
    }
    return { reply: replies.join('\n') || HELP(U), ops };
  }
  return { run, total, split };
})();
