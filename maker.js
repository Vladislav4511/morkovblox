/* Мастерская: своя футболка, штаны или аксессуар (кепка, ушанка, бандана, очки) из клеточек */
const Maker = (() => {
  const $ = (s) => document.querySelector(s);
  const COST = 50, PX = 320;
  const px = $('#mkPx'), ctx = px.getContext('2d');
  let kind = 'shirt', tool = 'draw', side = 'grid', faces = {}, view = null, onDone = null, busy = false, drawing = null;
  let N = 16, R = 16; // размер сетки текущей стороны
  const place = () => $('#mkPlace').value;
  const isAcc = () => kind === 'acc';
  // строк в рисунке: одежда 16, кепка и ушанка 8, очки 6
  const baseRows = () => !isAcc() ? 16 : place() === 'glasses' ? 6 : 8;
  const dims = () => side === 'star' ? [8, 8] : [16, baseRows()];
  const drawable = () => !(isAcc() && place() === 'bandana');       // у банданы меняется только цвет
  const hasSides = () => isAcc() ? ['cap', 'ushanka'].includes(place()) : true;
  const empty = () => Array(N * R).fill('');
  let grid = [];
  let photos = {};            // настоящие фото по сторонам (одежда): картинка вместо пикселей
  const photoImgs = {};

  // у вещи сетки: спереди (grid), сзади, слева, справа и «звезда» у ушанки
  const facesOut = () => {
    faces[side] = grid;
    const o = { grid: [...(faces.grid || Array(16 * baseRows()).fill(''))] };
    if (hasSides()) for (const k of ['back', 'left', 'right']) if (faces[k]?.some(Boolean)) o[k] = [...faces[k]];
    if (isAcc() && place() === 'ushanka' && faces.star?.some(Boolean)) o.star = [...faces.star];
    { const p = {}; for (const k of ['grid', 'back', 'left', 'right', 'star']) if (photos[k]) p[k] = photos[k]; if (Object.keys(p).length) o.photos = p; }
    return o;
  };
  const YAW = { grid: -0.4, back: Math.PI - 0.4, left: Math.PI / 2, right: -Math.PI / 2, star: -0.25 };
  const def = () => ({ id: 'c_preview', kind, name: '', price: 0, ...facesOut(), base: $('#mkBase').value, len: $('#mkLen').value, place: place() });

  function fitCanvas() {
    [N, R] = dims();
    px.width = PX; px.height = PX / N * R;
  }
  function drawGrid() {
    const cell = PX / N;
    for (let r = 0; r < R; r++) for (let c = 0; c < N; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#e6e1d8' : '#f6f2ea';
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }
    const im = photoImgs[side];
    if (photos[side] && im?.complete) ctx.drawImage(im, 0, 0, PX, PX / N * R);
    for (let r = 0; r < R; r++) for (let c = 0; c < N; c++) {
      const col = grid[r * N + c];
      if (col) { ctx.fillStyle = col; ctx.fillRect(c * cell, r * cell, cell, cell); }
    }
    ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) { ctx.moveTo(i * cell + .5, 0); ctx.lineTo(i * cell + .5, R * cell); }
    for (let i = 0; i <= R; i++) { ctx.moveTo(0, i * cell + .5); ctx.lineTo(N * cell, i * cell + .5); }
    ctx.stroke();
  }
  // манекен-заготовка: серый, чтобы было видно только то, что делаешь
  const MANNEQUIN = { head: '#d8d8d8', torso: '#d8d8d8', arms: '#d8d8d8', legs: '#d8d8d8' };
  let raf = 0;
  function refresh() {
    if (drawable()) drawGrid();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const d = def();
      view?.set({ skin: MANNEQUIN, colors: user.avatar.colors || {}, shirt: kind === 'shirt' ? d.id : null, pants: kind === 'pants' ? d.id : null,
        hat: false, glasses: false, acc: isAcc() ? d.id : null, designs: { [d.id]: d } });
    });
  }
  function layout() {
    const draw = drawable();
    $('#mkSides').hidden = !(draw && hasSides());
    $('#mkStarTab').hidden = !(isAcc() && place() === 'ushanka');
    px.hidden = !draw; document.querySelector('.mkTools').hidden = !draw;
    $('#mkHelp').hidden = false;
  }
  function selectSide(k, rotate = true) {
    faces[side] = grid; side = k;
    fitCanvas(); grid = faces[k] || (faces[k] = empty());
    document.querySelectorAll('#mkSides button').forEach((b) => b.classList.toggle('on', b.dataset.side === k));
    if (rotate) view?.face(YAW[k]);
    refresh();
  }
  function reset() { // новая вещь: все стороны чистые
    faces = {}; photos = {}; side = 'grid'; fitCanvas(); grid = empty();
    document.querySelectorAll('#mkSides button').forEach((b) => b.classList.toggle('on', b.dataset.side === 'grid'));
    layout();
  }
  const COLORS = { shirt: '#f4781f', pants: '#3f6fb5', cap: '#3b6fe0', ushanka: '#6b4f36', bandana: '#e0392f', glasses: '#ffffff' };
  function setKind(k) {
    kind = k;
    document.querySelectorAll('#mkKinds button').forEach((b) => b.classList.toggle('on', b.dataset.kind === k));
    $('#mkLenRow').hidden = k !== 'pants';
    $('#mkPlaceRow').hidden = k !== 'acc';
    setBaseColor();
    reset(); view?.face(YAW.grid); refresh();
  }
  function setBaseColor() {
    $('#mkBaseRow').hidden = isAcc() && place() === 'glasses';
    $('#mkBase').value = COLORS[isAcc() ? place() : kind];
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
  document.querySelectorAll('#mkSides button').forEach((b) => b.onclick = () => selectSide(b.dataset.side));
  document.querySelectorAll('.mkTools [data-tool]').forEach((b) => b.onclick = () => {
    tool = b.dataset.tool;
    document.querySelectorAll('.mkTools [data-tool]').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#mkFill').onclick = () => { grid.fill($('#mkColor').value); delete photos[side]; refresh(); };
  $('#mkClear').onclick = () => { grid.fill(''); delete photos[side]; refresh(); };
  for (const id of ['#mkBase', '#mkLen']) $(id).oninput = refresh;
  $('#mkPlace').oninput = () => { setBaseColor(); reset(); view?.face(YAW.grid); refresh(); };

  // фото превращается в узор, который можно дорисовать (у ушанки на вкладке «Звезда» — это звёздочка)
  $('#mkPhotoBtn').onclick = () => $('#mkPhoto').click();
  $('#mkPhoto').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      { // кладём настоящее фото (без пикселей), его можно дорисовывать поверх клеточками
        const S = 128, SH = Math.round(S * R / N), c = document.createElement('canvas'); c.width = S; c.height = SH;
        const g = c.getContext('2d');
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, SH);
        g.imageSmoothingQuality = 'high';
        const mw = Math.min(img.width, img.height * N / R), mh = mw * R / N;
        g.drawImage(img, (img.width - mw) / 2, (img.height - mh) / 2, mw, mh, 0, 0, S, SH);
        let url = '';
        for (const q of [0.85, 0.7, 0.55, 0.4]) { url = c.toDataURL('image/jpeg', q); if (url.length <= 28_000) break; }
        URL.revokeObjectURL(img.src);
        if (url.length > 28_000) return toast('Фото слишком сложное, попробуй другое');
        photos[side] = url; grid.fill(''); faces[side] = grid;
        const im = new Image(); im.onload = () => { drawGrid(); }; im.src = url; photoImgs[side] = im;
        refresh();
        return;
      }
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
      faces[side] = grid;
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
    if (isAcc() && place() === 'glasses' && !grid.some(Boolean) && !faces.grid?.some(Boolean)) return toast('Нарисуй очки');
    busy = true; updatePublish();
    try {
      const d = def();
      const res = await api('/api/create', { kind, name, price, grid: d.grid, back: d.back, left: d.left, right: d.right, star: d.star, photos: d.photos, base: d.base, len: d.len, place: d.place });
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
      $('#mkPlace').value = 'cap';
      setKind('shirt'); updatePublish();
    }
  };
})();
