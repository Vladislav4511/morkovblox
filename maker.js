/* Мастерская: своя футболка, штаны или аксессуар из клеточек 16x16 */
const Maker = (() => {
  const $ = (s) => document.querySelector(s);
  const N = 16, COST = 50, CELL = 20;
  // строк в рисунке: одежда 16, головной убор 8, очки 6
  const rowsFor = () => kind !== 'acc' ? 16 : $('#mkPlace').value === 'glasses' ? 6 : 8;
  let R = 16;
  const px = $('#mkPx'), ctx = px.getContext('2d');
  let kind = 'shirt', tool = 'draw', side = 'grid', faces = {}, grid = Array(N * R).fill(''), view = null, onDone = null, busy = false, drawing = null;

  // у вещи четыре стороны: спереди (grid), сзади, слева, справа
  const SIDES = ['grid', 'back', 'left', 'right'], YAW = { grid: -0.4, back: Math.PI - 0.4, left: Math.PI / 2, right: -Math.PI / 2 };
  const empty = () => Array(N * R).fill('');
  const facesOut = () => {
    faces[side] = grid;
    const o = { grid: [...(faces.grid || empty())] };
    for (const k of ['back', 'left', 'right']) if (faces[k]?.some(Boolean) && !(kind === 'acc' && $('#mkPlace').value === 'glasses')) o[k] = [...faces[k]];
    return o;
  };
  function setSide(k) {
    faces[side] = grid; side = k; grid = faces[k] || (faces[k] = empty());
    document.querySelectorAll('#mkSides button').forEach((b) => b.classList.toggle('on', b.dataset.side === k));
    view?.face(YAW[k]);
    refresh();
  }
  const def = () => ({
    id: 'c_preview', kind, name: '', price: 0, ...facesOut(),
    base: $('#mkBase').value, len: $('#mkLen').value, place: $('#mkPlace').value
  });
  function drawGrid() {
    for (let r = 0; r < R; r++) for (let c = 0; c < N; c++) {
      const col = grid[r * N + c];
      ctx.fillStyle = col || ((r + c) % 2 ? '#e6e1d8' : '#f6f2ea');
      ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
    }
    ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) { ctx.moveTo(i * CELL + .5, 0); ctx.lineTo(i * CELL + .5, R * CELL); }
    for (let i = 0; i <= R; i++) { ctx.moveTo(0, i * CELL + .5); ctx.lineTo(N * CELL, i * CELL + .5); }
    ctx.stroke();
  }
  let raf = 0;
  function refresh() {
    drawGrid();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const slot = kind === 'acc' ? 'acc' : kind;
      const d = def();
      view?.set({ ...user.avatar, shirt: kind === 'shirt' ? d.id : user.avatar.shirt, pants: kind === 'pants' ? d.id : user.avatar.pants,
        acc: kind === 'acc' ? d.id : null, designs: { [d.id]: d } });
    });
  }
  function resize() { // размер рисунка зависит от вещи
    const rows = rowsFor();
    if (rows === R && px.height === R * CELL) return;
    R = rows; px.width = N * CELL; px.height = R * CELL;
    faces = {}; side = 'grid'; grid = empty();
    document.querySelectorAll('#mkSides button').forEach((b) => b.classList.toggle('on', b.dataset.side === 'grid'));
  }
  const sidesVis = () => { $('#mkSides').hidden = kind === 'acc' && $('#mkPlace').value === 'glasses'; };
  function setKind(k) {
    kind = k;
    resize();
    document.querySelectorAll('#mkKinds button').forEach((b) => b.classList.toggle('on', b.dataset.kind === k));
    $('#mkBaseRow').hidden = k === 'acc';
    $('#mkLenRow').hidden = k !== 'pants';
    $('#mkPlaceRow').hidden = k !== 'acc';
    sidesVis();
    $('#mkBase').value = k === 'pants' ? '#3f6fb5' : '#f4781f';
    refresh();
  }
  function cellAt(e) {
    const r = px.getBoundingClientRect();
    const c = Math.floor((e.clientX - r.left) / r.width * N), row = Math.floor((e.clientY - r.top) / r.height * R);
    return c >= 0 && c < N && row >= 0 && row < R ? row * N + c : -1;
  }
  function paint(e) {
    const i = cellAt(e);
    if (i < 0) return;
    const v = tool === 'erase' ? '' : $('#mkColor').value;
    if (grid[i] !== v) { grid[i] = v; refresh(); }
  }
  px.onpointerdown = (e) => { drawing = e.pointerId; px.setPointerCapture(e.pointerId); paint(e); };
  px.onpointermove = (e) => { if (drawing === e.pointerId) paint(e); };
  px.onpointerup = px.onpointercancel = () => { drawing = null; };

  document.querySelectorAll('#mkKinds button').forEach((b) => b.onclick = () => setKind(b.dataset.kind));
  document.querySelectorAll('.mkTools [data-tool]').forEach((b) => b.onclick = () => {
    tool = b.dataset.tool;
    document.querySelectorAll('.mkTools [data-tool]').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#mkFill').onclick = () => { grid = Array(N * R).fill($('#mkColor').value); refresh(); };
  $('#mkClear').onclick = () => { grid = Array(N * R).fill(''); refresh(); };
  for (const id of ['#mkBase', '#mkLen']) $(id).oninput = refresh;
  $('#mkPlace').oninput = () => { resize(); sidesVis(); refresh(); };
  document.querySelectorAll('#mkSides button').forEach((b) => b.onclick = () => setSide(b.dataset.side));

  // фото превращается в узор 16x16, который можно дорисовать
  $('#mkPhotoBtn').onclick = () => $('#mkPhoto').click();
  $('#mkPhoto').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = N; c.height = R;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      const cw = Math.min(img.width, img.height * N / R), ch = cw * R / N;
      g.drawImage(img, (img.width - cw) / 2, (img.height - ch) / 2, cw, ch, 0, 0, N, R);
      const data = g.getImageData(0, 0, N, R).data;
      grid = Array.from({ length: N * R }, (_, i) => {
        const [r, gr, b, a] = data.slice(i * 4, i * 4 + 4);
        return a < 128 ? '' : '#' + [r, gr, b].map((v) => v.toString(16).padStart(2, '0')).join('');
      });
      URL.revokeObjectURL(img.src);
      refresh();
    };
    img.onerror = () => toast('Не получилось открыть фото');
    img.src = URL.createObjectURL(file);
  };

  function updatePublish() {
    $('#mkPublish').disabled = busy;
    $('#mkPublish').textContent = busy ? 'Публикуем…' : `Опубликовать за ${COST} 🥕`;
  }
  $('#mkPublish').onclick = async () => {
    if (busy) return;
    const name = $('#mkName').value.trim(), price = Math.round(Number($('#mkPrice').value));
    if (name.length < 2) return toast('Придумай название');
    if (!Number.isFinite(price) || price < 0 || price > 3000) return toast('Цена: от 0 до 3000 морковок');
    if (user.carrots < COST) return toast(`Не хватает морковок: нужно ${COST}, у тебя ${user.carrots}`);
    busy = true; updatePublish();
    try {
      const d = def();
      const res = await api('/api/create', { kind, name, price, grid: d.grid, back: d.back, left: d.left, right: d.right, base: d.base, len: d.len, place: d.place });
      $('#maker').hidden = true;
      onDone?.(res);
    } catch (e) { toast(e.message); }
    busy = false; updatePublish();
  };

  return {
    open(done) {
      onDone = done;
      $('#mkName').value = ''; $('#mkPrice').value = 0;
      $('#maker').hidden = false;
      view ||= createAvatarView($('#mkView'));
      $('#mkPlace').value = 'hat'; R = 0; px.height = 0;
      setKind('shirt'); updatePublish();
    }
  };
})();
