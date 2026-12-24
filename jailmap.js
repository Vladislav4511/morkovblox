/* Карта «Тюряги»: тюрьма (клетки, коридор, столовая, комната полиции, туалет, канализация) и серое меню.
   Один и тот же файл работает и в браузере, и на сервере (боты). */
const JailMap = (() => {
  const H = 4.4, DH = 3.0, T = 0.2;                 // высота стен, высота дверного проёма, полтолщины стены
  const HALF = 0.36, HEIGHT = 1.8, GRAVITY = 24, JUMP = 8.5;
  const solids = [], decor = [];
  const WALL = '#8b9098', BRICK = '#9b5f3f', FLOOR = '#676b72', DARK = '#3d4046', METAL = '#5d636d';
  const B = (list, x0, x1, y0, y1, z0, z1, color) => list.push({ pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], size: [x1 - x0, y1 - y0, z1 - z0], color });
  const S = (x0, x1, y0, y1, z0, z1, c) => B(solids, x0, x1, y0, y1, z0, z1, c);
  const D = (x0, x1, y0, y1, z0, z1, c) => B(decor, x0, x1, y0, y1, z0, z1, c);
  // стена вдоль x на z=z0 (проёмы gaps: [[a,b],...])
  function wallZ(z0, xa, xb, gaps = [], color = WALL) {
    let x = xa;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (a > x) S(x, a, 0, H, z0 - T, z0 + T, color);
      S(a, b, DH, H, z0 - T, z0 + T, color); x = b;
    }
    if (xb > x) S(x, xb, 0, H, z0 - T, z0 + T, color);
  }
  function wallX(x0, za, zb, gaps = [], color = WALL) {
    let z = za;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (a > z) S(x0 - T, x0 + T, 0, H, z, a, color);
      S(x0 - T, x0 + T, DH, H, a, b, color); z = b;
    }
    if (zb > z) S(x0 - T, x0 + T, 0, H, z, zb, color);
  }
  function slab(x0, x1, z0, z1, hole, y0 = -0.4, y1 = 0, color = FLOOR) {
    if (!hole) return S(x0, x1, y0, y1, z0, z1, color);
    const [a, b, c, d] = hole;
    S(x0, a, y0, y1, z0, z1, color); S(b, x1, y0, y1, z0, z1, color);
    S(a, b, y0, y1, z0, c, color); S(a, b, y1 > 0 ? y0 : y0, y1, d, z1, color);
  }

  /* ---------- полы и потолок ---------- */
  const HOLE1 = [-14, -10, -10, -6], HOLE2 = [10, 14, -10, -6], HOLE3 = [2, 6, -3, 1];
  slab(-30, -2, -14, 4, HOLE1);        // столовая
  slab(-2, 6, -14, 4, HOLE3);          // коридор к туалету
  slab(-30, 6, 4, 20);                 // холл и клетки
  slab(6, 26, -14, -2, HOLE2);         // туалет
  slab(6, 26, -2, 20);                 // комната полиции
  S(-30.2, 26.2, H, H + 0.3, -14.2, 20.2, '#4c5057'); // потолок

  /* ---------- наружные стены ---------- */
  wallZ(-14, -30, 26); wallZ(20, -30, 26); wallX(-30, -14, 20); wallX(26, -14, 20);

  /* ---------- клетки ---------- */
  const CELLS = [-28, -24, -20, -16, -12, -8];
  const doors = [];
  const addDoor = (x, z, axis, w, y1 = DH) => doors.push({ x, z, axis, w, h: y1 });
  wallZ(12, -30, 6, CELLS.map((c) => [c - 0.8, c + 0.8]), BRICK);
  CELLS.forEach((c) => addDoor(c, 12, 'x', 1.6));
  for (const x of [-26, -22, -18, -14, -10, -6]) wallX(x, 12, 20, [], BRICK);
  for (const c of CELLS) {
    S(c - 1.9, c + 0.2, 0, 0.9, 18.3, 19.8, '#6b5a4a');    // нары
    D(c - 1.9, c + 0.2, 0.9, 1.05, 18.3, 19.8, '#c9c3b5');
    S(c + 1.2, c + 1.8, 0, 0.7, 19.2, 19.8, '#d8dadf');     // унитаз
  }

  /* ---------- холл, столовая, коридор ---------- */
  wallZ(4, -30, 6, [[-20, -16], [-2, 2]]);
  wallX(-2, -14, 4, [[-8, -4]]);
  wallX(6, -14, 20, [[-10, -6], [7, 9]]);
  addDoor(6, 8, 'z', 2);     // 6: комната полиции
  addDoor(6, -8, 'z', 4);    // 7: туалет
  for (const x of [-26, -14, -2]) D(x - 0.5, x + 0.5, 0, 2.2, 4.1, 4.4, '#3b6aa8');      // шкафчики в холле (без столкновений)
  S(-27, -23, 0, 0.9, 5, 6.2, '#7a5b3a');                                                  // скамья в холле у стены
  // столовая: столы и стойка
  for (const [x, z] of [[-22, -4], [-22, -9], [-12, -3]]) {
    S(x - 1.75, x + 1.75, 0, 1.0, z - 0.7, z + 0.7, '#a07b4c');
    D(x - 1.75, x + 1.75, 0.35, 0.5, z - 1.3, z - 0.95, '#7a5b3a'); D(x - 1.75, x + 1.75, 0.35, 0.5, z + 0.95, z + 1.3, '#7a5b3a');
  }
  S(-26, -18, 0, 1.2, -13.9, -12.9, '#b9bcc4');
  S(-29.7, -29, 0, 2.4, -3, -1, METAL); S(-29.7, -29, 0, 2.4, 1, 3, METAL);
  // комната полиции: столы и шкафы
  for (const [x, z] of [[11, 17.5], [17, 18], [23, 17.5]]) S(x - 1.5, x + 1.5, 0, 1.0, z - 0.7, z + 0.7, '#8a6a43');
  S(24.6, 25.8, 0, 2.2, -1.5, 0.5, METAL); S(24.6, 25.8, 0, 2.2, 1, 3, METAL); S(6.6, 7.8, 0, 2.2, 12, 14, METAL);
  S(18, 20.4, 0, 0.9, 4.2, 5.4, '#8a6a43');
  D(12, 20, 1.4, 3.2, 19.8, 19.9, '#e9e6d9');                                              // доска на стене
  // туалет: кабинки с дверями и раковины
  for (const x of [16, 18.5, 21, 23.5]) S(x - 0.1, x + 0.1, 0, 2.6, -14, -11, '#9aa4b2');
  S(15.9, 23.6, 2.4, 2.6, -11.1, -10.9, '#9aa4b2');
  [17.25, 19.75, 22.25].forEach((x) => { addDoor(x, -11, 'x', 2.1, 2.4); S(x - 0.4, x + 0.4, 0, 0.7, -13.9, -13.2, '#e8eaee'); });
  for (const x of [8.6, 11, 13.4, 15.8]) S(x - 0.5, x + 0.5, 0, 1.0, -3.4, -2.2, '#cfd5de');
  D(8, 17, 1.6, 2.6, -2.25, -2.2, '#a9c7e8');

  /* ---------- канализация ---------- */
  const SY0 = -4.4, SY1 = -4, ST = -0.4;
  S(-14.4, 14.4, SY0, SY1, -10.4, -5.6, '#2e3b34'); S(1.6, 6.4, SY0, SY1, -5.6, 1.4, '#2e3b34');
  S(-14.4, 14.4, SY1, ST, -10.4, -10, DARK); S(-14.4, 2, SY1, ST, -6, -5.6, DARK); S(6, 14.4, SY1, ST, -6, -5.6, DARK);
  S(-14.4, -14, SY1, ST, -10, -6, DARK); S(14, 14.4, SY1, ST, -10, -6, DARK);
  S(1.6, 2, SY1, ST, -5.6, 1.4, DARK); S(6, 6.4, SY1, ST, -5.6, 1.4, DARK); S(2, 6, SY1, ST, 1, 1.4, DARK);
  D(-13, 13, SY1, SY1 + 0.04, -9.2, -8.6, '#3f6b4f'); D(3, 5, SY1, SY1 + 0.04, -5, 0, '#3f6b4f');
  for (const x of [-8, 0, 8]) D(x - 0.3, x + 0.3, -1.2, -0.9, -10, -9.6, '#566');  // трубы
  // лестницы: ступени по 1 м, у самого пола выход
  [[-14, 3], [-13, 2], [-12, 1]].forEach(([x, k]) => S(x, x + 1, SY0, SY1 + k, -10, -6, '#7d838d'));        // дыра 1, выход на запад
  [[11, 1], [12, 2], [13, 3]].forEach(([x, k]) => S(x, x + 1, SY0, SY1 + k, -10, -6, '#7d838d'));           // дыра 2, выход на восток
  [[0, 3], [-1, 2], [-2, 1]].forEach(([z, k]) => S(2, 6, SY0, SY1 + k, z, z + 1, '#7d838d'));              // дыра 3, выход на север

  /* ---------- меню: серая бетонная коробка ---------- */
  const MX0 = 58, MX1 = 82, MZ0 = -10, MZ1 = 10, MH = 6;
  S(MX0, MX1, -0.4, 0, MZ0, MZ1, '#74777d'); S(MX0 - 0.2, MX1 + 0.2, MH, MH + 0.3, MZ0 - 0.2, MZ1 + 0.2, '#5a5d63');
  S(MX0 - 0.4, MX0, 0, MH, MZ0, MZ1, '#9a9da3'); S(MX1, MX1 + 0.4, 0, MH, MZ0, MZ1, '#9a9da3');
  S(MX0 - 0.4, MX1 + 0.4, 0, MH, MZ0 - 0.4, MZ0, '#9a9da3'); S(MX0 - 0.4, MX1 + 0.4, 0, MH, MZ1, MZ1 + 0.4, '#9a9da3');
  S(63, 66, 0, 1, -8, -5, '#b4b7bd'); S(66.4, 69.4, 0, 2, -8, -5, '#a6a9b0'); S(69.8, 72.8, 0, 3, -8, -5, '#989ba2');
  S(74, 77, 0, 1.2, 4, 7, '#b4b7bd'); S(60, 62, 0, 0.6, 5, 9, '#a6a9b0');
  for (const x of [64, 70, 76]) D(x - 0.8, x + 0.8, MH - 0.1, MH, -1, 1, '#f3efd6');


  /* ---------- вторая карта: большая полицейская улица (x от -200 до -120) ---------- */
  const SX0 = -200, SX1 = -120, SZ0 = -35, SZ1 = 35, FH = 3.6;
  const ASPH = '#6d7177', CONC = '#a7aab0', GRASS = '#4f8a4a', RUST = '#b0523a', BLUE = '#3a6fb0', GREEN = '#5f9a4a', YEL = '#c8a13a';
  S(SX0, SX1, -0.4, 0, SZ0, SZ1, ASPH);
  // дорожная разметка и площадка
  for (let x = -166; x < -122; x += 6) D(x, x + 3, 0, 0.03, -0.1, 0.1, '#e8c63a');
  D(-198, -166, 0, 0.03, -33, -7, GRASS);
  for (const [a, b, c, d] of [[-198, -166, -33, -32.8], [-198, -166, -7.2, -7], [-198, -197.8, -33, -7], [-166.2, -166, -33, -7], [-182.1, -181.9, -33, -7]]) D(a, b, 0.03, 0.06, c, d, '#f2f2f2');
  for (const x of [-198, -166.4]) { // ворота: перекладина и штанги
    S(x, x + 0.2, 0, 2.4, -22.1, -21.9, '#eee'); S(x, x + 0.2, 0, 2.4, -17.9, -17.7, '#eee'); S(x, x + 0.2, 2.3, 2.5, -22.1, -17.7, '#eee');
  }
  // трибуна из ступеней
  S(-196, -170, 0, 0.5, -5.5, -4.5, '#9a9ea6'); S(-196, -170, 0, 1.0, -4.5, -3.5, '#8f939b'); S(-196, -170, 0, 1.5, -3.5, -2.5, '#848890');
  // забор по периметру: невидимая стенка (непрозрачность для взгляда не мешает) + решётка и провода
  const F = (x0, x1, z0, z1) => { const b = { pos: [(x0 + x1) / 2, FH / 2, (z0 + z1) / 2], size: [x1 - x0, FH, z1 - z0], color: METAL, hidden: true, thin: true }; solids.push(b); };
  F(SX0 - 0.3, SX1 + 0.3, SZ0 - 0.3, SZ0); F(SX0 - 0.3, SX1 + 0.3, SZ1, SZ1 + 0.3); F(SX0 - 0.3, SX0, SZ0, SZ1); F(SX1, SX1 + 0.3, SZ0, SZ1);
  const BAR = '#3a3f47', WIRE = '#1d1f23';
  for (let x = SX0; x <= SX1; x += 1.6) for (const z of [SZ0, SZ1]) D(x - 0.04, x + 0.04, 0, FH, z - 0.04, z + 0.04, BAR);
  for (let z = SZ0; z <= SZ1; z += 1.6) for (const x of [SX0, SX1]) D(x - 0.04, x + 0.04, 0, FH, z - 0.04, z + 0.04, BAR);
  for (const y of [0.3, 1.8, FH - 0.1]) {
    for (const z of [SZ0, SZ1]) D(SX0, SX1, y, y + 0.1, z - 0.06, z + 0.06, BAR);
    for (const x of [SX0, SX1]) D(x - 0.06, x + 0.06, y, y + 0.1, SZ0, SZ1, BAR);
  }
  // колючая проволока над забором (две нитки и шипы)
  for (const y of [FH + 0.15, FH + 0.35]) {
    for (const z of [SZ0, SZ1]) D(SX0, SX1, y, y + 0.03, z - 0.03, z + 0.03, WIRE);
    for (const x of [SX0, SX1]) D(x - 0.03, x + 0.03, y, y + 0.03, SZ0, SZ1, WIRE);
  }
  for (let x = SX0; x <= SX1; x += 2) for (const z of [SZ0, SZ1]) D(x - 0.03, x + 0.03, FH, FH + 0.5, z - 0.03, z + 0.03, WIRE);
  for (let z = SZ0; z <= SZ1; z += 2) for (const x of [SX0, SX1]) D(x - 0.03, x + 0.03, FH, FH + 0.5, z - 0.03, z + 0.03, WIRE);
  // сторожевые вышки в углах
  for (const [tx, tz] of [[SX0 + 3, SZ1 - 3], [SX1 - 3, SZ0 + 3]]) {
    for (const dx of [-1.2, 1.2]) for (const dz of [-1.2, 1.2]) S(tx + dx - 0.15, tx + dx + 0.15, 0, 6, tz + dz - 0.15, tz + dz + 0.15, '#5b4a38');
    D(tx - 1.6, tx + 1.6, 6, 6.2, tz - 1.6, tz + 1.6, '#7a5b3a'); D(tx - 1.6, tx + 1.6, 7.6, 7.8, tz - 1.6, tz + 1.6, '#4a4f58');
    D(tx - 1.6, tx + 1.6, 6.2, 6.9, tz - 1.6, tz - 1.5, '#7a5b3a'); D(tx - 1.6, tx + 1.6, 6.2, 6.9, tz + 1.5, tz + 1.6, '#7a5b3a');
  }
  // здание полиции
  const BX0 = -166, BX1 = -132, BZ0 = 16, BZ1 = 34;
  wallZ(BZ0, BX0, BX1, [[-150, -147.6]], '#c9ccd3'); wallZ(BZ1, BX0, BX1, [], '#c9ccd3'); wallX(BX0, BZ0, BZ1, [], '#c9ccd3'); wallX(BX1, BZ0, BZ1, [], '#c9ccd3');
  S(BX0 - 0.2, BX1 + 0.2, H, H + 0.3, BZ0 - 0.2, BZ1 + 0.2, '#4c5057');
  addDoor(-148.8, BZ0, 'x', 2.4);                                   // 11: входная дверь здания
  D(-152, -145.6, 3.2, 4.2, BZ0 - 0.3, BZ0 - 0.2, '#1f48a8'); D(-150.6, -147, 3.5, 3.9, BZ0 - 0.35, BZ0 - 0.3, '#f2c12e');
  for (const x of [-162, -156, -142, -136]) D(x - 1, x + 1, 1.2, 2.6, BZ0 - 0.25, BZ0 - 0.2, '#a9c7e8');
  wallZ(26, BX0, -148, [[-158, -155]], '#c9ccd3'); wallX(-140, 26, BZ1, [[29, 32]], '#c9ccd3');  // перегородки внутри
  for (const [x, z] of [[-161, 21], [-153, 21], [-143, 20.5], [-136, 20.5]]) S(x - 1.5, x + 1.5, 0, 1.0, z - 0.7, z + 0.7, '#8a6a43');
  S(-165.7, -164.5, 0, 2.2, 28, 31, METAL); S(-146, -144.8, 0, 2.2, 29, 32, METAL); S(-133.2, -132.2, 0, 2.2, 18, 21, METAL);
  S(-160, -156, 0, 1.0, 31.2, 32.4, '#8a6a43'); S(-137, -134, 0, 1.0, 30, 33, '#8a6a43');
  // препятствия: контейнеры, машины, мусорные баки, стены, деревья, ящики
  const box = (x0, x1, z0, z1, h, c) => S(x0, x1, 0, h, z0, z1, c);
  [[-160, -154, -18, -15.6, RUST], [-154, -148, -18, -15.6, BLUE], [-140, -134, -8, -5.6, GREEN], [-128, -122, 4, 6.4, YEL], [-182, -176, 12, 14.4, RUST],
   [-170, -164, 4, 6.4, BLUE], [-150, -144, -30, -27.6, GREEN], [-128, -122, -24, -21.6, RUST], [-190, -184, 24, 26.4, YEL]].forEach(([a, b, c, d, col]) => {
    box(a, b, c, d, 2.6, col); D(a + 0.1, b - 0.1, 2.6, 2.7, c + 0.1, d - 0.1, '#2f3338');
  });
  const car = (cx, cz, along, col) => { // машина длиной 4.4
    const lx = along === 'x' ? 2.2 : 0.95, lz = along === 'x' ? 0.95 : 2.2, cl = along === 'x' ? 1.1 : 0.85, cw = along === 'x' ? 0.85 : 1.1;
    S(cx - lx, cx + lx, 0.25, 1.2, cz - lz, cz + lz, col); S(cx - cl, cx + cl, 1.2, 1.8, cz - cw, cz + cw, '#aebfd3');
    for (const a of [-1.3, 1.3]) for (const b of [-1, 1]) { const wx = along === 'x' ? a : b * lz, wz = along === 'x' ? b * lz : a; D(cx + wx - 0.3, cx + wx + 0.3, 0, 0.5, cz + wz - 0.3, cz + wz + 0.3, '#151515'); }
  };
  car(-138, -26, 'x', '#2a55b8'); car(-132, -16, 'z', '#d8d8d8'); car(-176, 22, 'x', '#2a55b8'); car(-158, -2, 'x', '#222'); car(-128, 20, 'z', '#d8d8d8'); car(-188, 6, 'z', '#2a55b8');
  [[-146, -3], [-170, -12], [-124, -10], [-174, 30], [-180, 3]].forEach(([x, z]) => { box(x - 0.9, x + 0.9, z - 0.6, z + 0.6, 1.3, '#3d6b4f'); D(x - 1, x + 1, 1.3, 1.4, z - 0.7, z + 0.7, '#2c5038'); });
  box(-136, -128, 10, 10.4, 2.4, CONC); box(-188, -180, -2, -1.6, 2.4, CONC); box(-146, -145.6, -26, -18, 2.4, CONC); box(-200 + 20, -178, 18, 18.4, 2.4, CONC); box(-126, -125.6, -14, -6, 2.4, CONC);
  [[-160, 8], [-136, 18], [-186, 16], [-132, -30], [-172, -30], [-143, 0], [-130, 28], [-193, -2]].forEach(([x, z]) => { S(x - 0.3, x + 0.3, 0, 3.2, z - 0.3, z + 0.3, '#6b4a2b'); D(x - 1.6, x + 1.6, 3, 5, z - 1.6, z + 1.6, '#2f6b3a'); });
  [[-166, 12], [-164, 13.2], [-165, 12.6], [-124, -2], [-123, -3.2], [-179, -8]].forEach(([x, z]) => box(x - 0.6, x + 0.6, z - 0.6, z + 0.6, x < -150 && z === 12.6 ? 1.2 : 0.9, '#a07b4c'));

  /* ---------- двери, места, дорожки для ботов ---------- */
  const doorBox = (d) => d.axis === 'x'
    ? { pos: [d.x, d.h / 2, d.z], size: [d.w, d.h, 0.25], color: '#4a4f58' }
    : { pos: [d.x, d.h / 2, d.z], size: [0.25, d.h, d.w], color: '#4a4f58' };
  const doorBoxes = doors.map(doorBox);
  // регион карты: меню (x>40), улица (x<-100), тюрьма
  const region = (b) => (b.pos[0] > 40 ? 'm' : b.pos[0] < -100 ? 's' : 'p');
  const regSol = { m: solids.filter((b) => region(b) === 'm'), s: solids.filter((b) => region(b) === 's'), p: solids.filter((b) => region(b) === 'p') };
  const doorReg = doorBoxes.map(region);
  // двери закрыты: список твёрдых тел с учётом открытых дверей (reg: 'm' | 's' | 'p' ограничивает карту)
  const allSolids = (open, reg) => {
    const base = reg ? regSol[reg] : solids;
    const ds = doorBoxes.filter((b, i) => (!open || !open[i]) && (!reg || doorReg[i] === reg));
    return ds.length ? base.concat(ds) : base;
  };
  const CELL_SPAWN = CELLS.map((c) => [c, 0, 17]);
  const COP_SPAWN = [16, 0, 8];
  const STREET = { cop: [-148.8, 0, 12.5], bandits: { x0: -195, x1: -170, z0: -30, z1: -10 } };
  const MENU = { x0: MX0 + 1.5, x1: MX1 - 1.5, z0: MZ0 + 1.5, z1: MZ1 - 1.5 };

  // узлы дорожек: [имя, x, y, z]; ребро — [a, b, дверь?]
  const N = {};
  const node = (id, x, z, y = 0) => { N[id] = { id, x, y, z }; };
  [['h0', -28, 8], ['h1', -24, 8], ['h2', -20, 8], ['hc', -18, 8], ['h3', -16, 8], ['h4', -12, 8], ['h5', -8, 8], ['h6', -3, 8], ['h7', 0, 8], ['h8', 4.5, 8],
   ['S0', 0, 2], ['S1', 0, -1], ['S2', 0, -6], ['S3', 0, -12],
   ['P0', 9, 8], ['P1', 16, 8], ['P2', 22, 8], ['P3', 9, 15], ['P4', 16, 14.5], ['P5', 22, 15], ['P6', 9, 1.5], ['P7', 16, 2], ['P8', 22, 1.5],
   ['T0', 4, -8], ['tA', 8, -8], ['tB', 8, -4], ['tC', 16, -4], ['tD', 22, -4], ['tH', 8, -12], ['e1', 17.25, -9.5], ['e2', 19.75, -9.5], ['e3', 22.25, -9.5],
   ['s1', 17.25, -12.5], ['s2', 19.75, -12.5], ['s3', 22.25, -12.5],
   ['C1', -27.5, 0], ['C2', -22, 0], ['C0', -18, 0], ['C3', -12, 0], ['C4', -6, 0], ['C5', -6, -6], ['Ce', -4, -6], ['C6', -6, -12], ['C7', -12, -12], ['C8', -18, -12], ['C9', -27.5, -12], ['C10', -18, -6]]
    .forEach(([id, x, z]) => node(id, x, z));
  CELLS.forEach((c, i) => node('c' + i, c, 16));
  [['w1', -10.5, -8], ['w2', -4, -8], ['w3', 2, -8], ['w4', 8, -8], ['w5', 10.5, -8], ['w6', 4, -8.5], ['w7', 4, -2.5]].forEach(([id, x, z]) => node(id, x, z, -4));
  node('x1', -16.5, -8); node('x2', 15.5, -8); node('x3', 4, 3);
    const edges = [];
  const E = (a, b, door, one) => edges.push([a, b, door, one]);
  ['h0-h1', 'h1-h2', 'h2-hc', 'hc-h3', 'h3-h4', 'h4-h5', 'h5-h6', 'h6-h7', 'h7-h8', 'h7-S0', 'S0-S1', 'S1-S2', 'S2-S3', 'hc-C0',
   'P0-P1', 'P1-P2', 'P0-P3', 'P1-P4', 'P2-P5', 'P3-P4', 'P4-P5', 'P0-P6', 'P1-P7', 'P2-P8', 'P6-P7', 'P7-P8',
   'S2-T0', 'tA-tB', 'tB-tC', 'tC-tD', 'tC-e1', 'e1-e2', 'e2-e3', 'tD-e3', 'tA-tH', 'tH-e1',
   'C1-C2', 'C2-C0', 'C0-C3', 'C3-C4', 'C0-C10', 'C10-C8', 'C8-C7', 'C7-C6', 'C4-C5', 'C5-C6', 'C5-Ce', 'S2-Ce', 'C8-C9', 'C9-C1',
   'w1-w2', 'w2-w3', 'w3-w4', 'w4-w5', 'w3-w6', 'w6-w7']
    .forEach((s) => { const [a, b] = s.split('-'); E(a, b); });
  E('h8', 'P0', 6); E('T0', 'tA', 7);
  E('e1', 's1', 8); E('e2', 's2', 9); E('e3', 's3', 10);
  CELLS.forEach((c, i) => E('c' + i, ['h0', 'h1', 'h2', 'h3', 'h4', 'h5'][i], i));
  // в канализацию спрыгнуть и выбраться по ступеням
  E('C3', 'w1', undefined, true); E('w1', 'x1'); E('x1', 'C10'); E('w5', 'x2'); E('x2', 'tC'); E('w7', 'x3'); E('x3', 'S0');
  const free = new Set(['C3-w1', 'w1-x1', 'w5-x2', 'w7-x3']); // эти рёбра идут по физике (падение и подъём)
  const adj = {};
  for (const id in N) adj[id] = [];
  for (const [a, b, d, one] of edges) { adj[a].push({ to: b, door: d, free: free.has(a + '-' + b) || free.has(b + '-' + a) }); if (!one) adj[b].push({ to: a, door: d, free: free.has(a + '-' + b) || free.has(b + '-' + a) }); }

  /* ---------- общая физика тела ---------- */
  const hit = (me, b) => Math.abs(me.x - b.pos[0]) < HALF + b.size[0] / 2 && Math.abs(me.z - b.pos[2]) < HALF + b.size[2] / 2
    && me.y < b.pos[1] + b.size[1] / 2 - 1e-4 && me.y + HEIGHT > b.pos[1] - b.size[1] / 2 + 1e-4;
  function step(me, vx, vz, jump, dt, list) {
    me.jumpCool = Math.max(0, (me.jumpCool || 0) - dt);
    if (me.ground && jump) { me.vy = me.jumpV ?? JUMP; me.ground = false; }
    me.vy -= (me.grav ?? GRAVITY) * dt;
    for (const [axis, i, delta] of [['x', 0, vx * dt], ['z', 2, vz * dt]]) {
      if (!delta) continue;
      me[axis] += delta;
      for (const b of list) if (hit(me, b) && !(b.pos[1] + b.size[1] / 2 - me.y <= 0.15 && me.vy <= 0.5) && Math.abs(me[axis] - delta - b.pos[i]) >= b.size[i] / 2 + HALF - 0.01) {
        const s = b.pos[i] - Math.sign(delta) * (b.size[i] / 2 + HALF);
        if (Math.abs(s - (me[axis] - delta)) <= Math.abs(delta) + 0.02) { me[axis] = s; me.bump = true; }
      }
    }
    const prevY = me.y;
    me.y += me.vy * dt; me.ground = false;
    for (const b of list) {
      if (!hit(me, b)) continue;
      const top = b.pos[1] + b.size[1] / 2, bottom = b.pos[1] - b.size[1] / 2;
      if (me.vy <= 0 && prevY >= top - 0.35) { me.y = top; me.ground = true; me.vy = 0; }
      else if (me.vy > 0 && prevY + HEIGHT <= bottom + 0.35) { me.y = bottom - HEIGHT; me.vy = 0; }
      else {
        const px = b.size[0] / 2 + HALF - Math.abs(me.x - b.pos[0]), pz = b.size[2] / 2 + HALF - Math.abs(me.z - b.pos[2]);
        if (px < pz) me.x = b.pos[0] + (me.x >= b.pos[0] ? 1 : -1) * (b.size[0] / 2 + HALF + 0.001);
        else me.z = b.pos[2] + (me.z >= b.pos[2] ? 1 : -1) * (b.size[2] / 2 + HALF + 0.001);
      }
    }
  }
  // луч глаз-в-глаза: мешают ли стены (закрытые двери тоже)
  function sees(a, b, list) {
    const ay = a.y + 1.5, by = b.y + 1.5, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), n = Math.max(2, Math.ceil(d / 0.35));
    for (let i = 1; i < n; i++) {
      const u = i / n, x = a.x + dx * u, z = a.z + dz * u, y = ay + (by - ay) * u;
      for (const s of list) {
        if (s.thin) continue;
        if (Math.abs(x - s.pos[0]) < s.size[0] / 2 && Math.abs(z - s.pos[2]) < s.size[2] / 2 && y > s.pos[1] - s.size[1] / 2 && y < s.pos[1] + s.size[1] / 2) return false;
      }
    }
    return true;
  }
  const inToilet = (p) => p.x > 6 && p.x < 26 && p.z > -14 && p.z < -2 && p.y > -1;


  /* ---------- дорожки ботов на улице: сетка 5 м, рёбра только там, где пройти можно ---------- */
  const mapNodes = { prison: Object.keys(N), street: [] };
  const STALL = solids.filter((b) => region(b) === 's' && b.pos[1] + b.size[1] / 2 > 1.1).concat(doorBoxes.filter((_, i) => doorReg[i] === 's'));
  const clearAt = (x, z) => !STALL.some((b) => hit({ x, y: 0, z }, b));
  const clearSeg = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.ceil(d / 0.25));
    for (let i = 0; i <= n; i++) if (!clearAt(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false;
    return true;
  };
  const sid = (i, j) => `Y${i}_${j}`;
  const mk = (id, x, z) => { node(id, x, z); adj[id] = []; mapNodes.street.push(id); };
  for (let i = 0; i < 16; i++) for (let j = 0; j < 14; j++) {
    const x = SX0 + 2.5 + i * 5, z = SZ0 + 2.5 + j * 5;
    if (clearAt(x, z)) mk(sid(i, j), x, z);
  }
  mk('dO', -148.8, 13); mk('dI', -148.8, 19.5);
  const link = (a, b) => { if (!adj[a].some((e) => e.to === b)) { adj[a].push({ to: b, door: undefined, free: false }); adj[b].push({ to: a, door: undefined, free: false }); } };
  for (const a of mapNodes.street) for (const b of mapNodes.street) {
    if (a >= b) continue;
    const A = N[a], B = N[b], d = Math.hypot(A.x - B.x, A.z - B.z);
    if (d > 7.2 || (a === 'dO' && b === 'dI') || (a === 'dI' && b === 'dO')) continue;
    if (clearSeg(A, B)) link(a, b);
  }
  adj.dO.push({ to: 'dI', door: 11, free: false }); adj.dI.push({ to: 'dO', door: 11, free: false });
  // где прятаться: рядом с высокими предметами и в здании
  const streetHide = mapNodes.street.filter((id) => STALL.some((b) => b.size[0] < 40 && Math.abs(N[id].x - b.pos[0]) < b.size[0] / 2 + 2.6 && Math.abs(N[id].z - b.pos[2]) < b.size[2] / 2 + 2.6 && !b.hidden));
  const MAPS = { prison: { cop: COP_SPAWN }, street: STREET };

  return { free, solids, decor, doors, doorBoxes, allSolids, CELLS, CELL_SPAWN, COP_SPAWN, MENU, N, adj, edges, step, sees, inToilet, HALF, HEIGHT, H, MH,
    hit, region, regSol, doorReg, mapNodes, streetHide, MAPS, STREET, SPEED: 6, COP_SPEED: 5.2 };
})();
