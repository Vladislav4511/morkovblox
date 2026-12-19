/* Карта Обби: 8 уровней, чекпоинты и всё, что движется */
const Level = (() => {
  const solids = [], decor = [], fish = [];
  const solid = (x, top, z, w, h, d, color) => solids.push({ pos: [x, top - h/2, z], size: [w, h, d], color });
  const box = (x, y, z, w, h, d, color) => ({ pos: [x, y, z], size: [w, h, d], color });
  const flag = (x, y, z) => decor.push(box(x, y + 1.2, z, 0.15, 2.4, 0.15, '#ffffff'), box(x + 0.5, y + 2.1, z, 0.9, 0.55, 0.08, '#2fd06b'));

  /* 1. Двенадцать блоков */
  solid(0, 0, 0, 10, 1, 10, '#54b866');
  const palette = ['#f4781f', '#e8505b', '#8e6cc9', '#3f8fd6'];
  [[0,0,8],[1.4,.3,12],[0,.6,16.2],[-1.6,.6,20.4],[-1.6,1.2,24.4],[0,1.5,28.4],
   [1.8,1.5,32.6],[1.8,2.1,36.6],[.4,2.4,40.6],[-1.4,2.1,44.8],[-1.4,2.7,48.8],[0,3,52.8]]
    .forEach(([x, y, z], i) => solid(x, y, z, 2.2, 0.6, 2.2, palette[i % 4]));

  /* 2. Препятствия: красное трогать нельзя */
  solid(0, 3, 58.7, 6, 1, 6, '#f5c542');
  solid(0, 3, 76.7, 6, 0.8, 30, '#c9ccd6');
  solid(0, 3.02, 78, 6, 0.1, 2, '#f5c542');
  const RED = '#e02b2b';
  const still = [
    box(0, 3.25, 65, 6, 0.5, 0.45, RED), box(0, 3.25, 69, 6, 0.5, 0.45, RED),
    box(-1.25, 4.3, 72.3, 3.5, 2.6, 0.6, RED), box(1.25, 4.3, 75.4, 3.5, 2.6, 0.6, RED)
  ];
  const movers = [{ z: 81.6, speed: 1.6, phase: 0 }, { z: 85, speed: 2, phase: 2 }, { z: 88.4, speed: 2.3, phase: 4 }];

  /* 3. Озеро с рыбками */
  solid(0, 3, 94.7, 12, 4, 6, '#f5c542');
  const water = { x: 6, z0: 97.7, z1: 121.7, surface: 2.6 };
  decor.push(box(0, 0.6, 109.7, 12, 4, 24, '#2f8fe0'));
  solid(0, -1, 109.7, 12, 1, 24, '#2a6fb0'); // дно: под блоки не провалиться
  for (const s of [-1, 1]) solid(s * 6.5, 5, 109.7, 1, 8, 24, '#d9b36c');
  for (let i = 0; i < 7; i++)
    fish.push({ z: 101 + i * 2.8, speed: 1.1 + (i % 3) * 0.35, phase: i * 1.7, color: ['#ff8a2b', '#ff4f8b', '#ffd23f'][i % 3] });

  /* 4. Горка вниз */
  solid(0, 3, 124.7, 12, 4, 6, '#f5c542');
  const ramp = { x: 0, w: 5, z0: 127.7, z1: 157.7, y0: 3, y1: -9 };
  for (const s of [-1, 1]) solid(s * 4.3, 4.2, 127.2, 3.4, 1.2, 1, '#8e6cc9');

  /* 5. Крутящаяся палка */
  solid(0, -9, 166.7, 10, 1, 18, '#7b85a8');
  const spinner = { x: 0, y: -9, z: 166.7, length: 12.4, speed: 1.5 };
  decor.push(box(0, -8.6, 166.7, 0.8, 0.9, 0.8, '#2b2118'));
  solid(0, -8.98, 174.4, 10, 0.1, 2.6, '#ffd23f');
  for (const s of [-1, 1]) decor.push(box(s * 4.6, -7, 175.4, 0.4, 4, 0.4, '#ffffff'));
  decor.push(box(0, -5.4, 175.4, 9.6, 1, 0.3, '#e8505b'));

  /* 6. Узкие дорожки: один неверный шаг, и падаешь */
  const BW = 0.6, H = BW / 2, TONE = '#e8d08a';
  const beamZ = (x, z0, z1) => solid(x, -9, (z0 + z1) / 2, BW, 1, z1 - z0, TONE);        // вдоль z
  const beamX = (z, x0, x1) => solid((x0 + x1) / 2, -9, z, Math.abs(x1 - x0), 1, BW, TONE); // вдоль x
  beamZ(0, 175.7, 185 + H);
  beamX(185, -H, 5 + H);
  beamZ(5, 185 + H, 195 + H);
  beamX(195, -3 - H, 5 + H);
  beamZ(-3, 195 + H, 205 + H);
  beamX(205, -3 - H, 0.2);
  solid(0, -9, 208.4, 5, 1, 5.9, '#f5c542');       // площадка 7 уровня (z 205.45 – 211.35)

  /* 7. Лава: прыгай по пяти блокам */
  const lava = { x: 13, z0: 205, z1: 241, y: -9.5 };
  // реалистичная лава: тёмное основание, раскалённая плёнка, тёмные остывшие корки и яркие жилы
  decor.push(box(0, -10.4, 223, 26, 1.6, 36, '#7a1605'), box(0, -9.54, 223, 26, 0.04, 36, '#f0500f'));
  {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const glow = ['#ff8a1f', '#ff6a1a', '#ffa530', '#ff7a14'], vein = ['#ffd36b', '#ffe38a', '#ffc04a'], crust = ['#3b0d05', '#4e1206', '#5e1708', '#2c0a04'];
    for (let i = 0; i < 70; i++) decor.push(box((rnd() - .5) * 25, -9.52 + (i % 3) * 0.005, 205.5 + rnd() * 35, 1.5 + rnd() * 3.5, 0.03, 1 + rnd() * 3, glow[i % 4]));
    for (let i = 0; i < 22; i++) decor.push(box((rnd() - .5) * 25, -9.49 + (i % 4) * 0.005, 205.5 + rnd() * 35, 0.7 + rnd() * 2.2, 0.05, 0.5 + rnd() * 1.6, crust[i % 4]));
    for (let i = 0; i < 40; i++) {
      const long = rnd() < .5, w = long ? 0.12 + rnd() * 0.1 : 1.2 + rnd() * 2.6, d = long ? 1.2 + rnd() * 2.6 : 0.12 + rnd() * 0.1;
      decor.push(box((rnd() - .5) * 25, -9.44 + (i % 3) * 0.005, 205.5 + rnd() * 35, w, 0.04, d, vein[i % 3]));
    }
    for (let i = 0; i < 18; i++) decor.push(box((rnd() - .5) * 24, -9.4, 206 + rnd() * 34, 0.25 + rnd() * 0.35, 0.03, 0.25 + rnd() * 0.35, '#fff1a8')); // искры
  }
  const lavaBlocks = [[1.2, 215.2], [-1.2, 219.8], [1.4, 224.4], [-1.0, 229], [1.0, 233.6]];
  lavaBlocks.forEach(([x, z], i) => solid(x, -9, z, 2, 1, 2, palette[i % 4]));
  solid(0, -9, 245.4, 6, 1, 17.4, '#54b866');      // конечная площадка: немного пройти до победы

  /* 8. Зелёный блок: запрыгни на него, взлетишь и пролетишь над пропастью между чёрными блоками */
  const pad = { x: 0, z: 250.5, top: -8, r: 1.6 };
  solid(pad.x, pad.top, pad.z, 3, 1, 3, '#2fd06b');
  for (const dz of [-0.7, 0, 0.7]) decor.push(box(0, pad.top + 0.02, pad.z + dz, 1.6 - Math.abs(dz) * 1.4, 0.04, 0.2, '#ffffff'));
  const fly = { z0: pad.z, z1: 294, alt: -2, speed: 10, steer: 5.5, xmax: 3.4 };
  const air = [box(-1.3, -1, 262, 4.2, 2.6, 1.2, '#1a1a1a'), box(1.3, -1, 274, 4.2, 2.6, 1.2, '#1a1a1a'), box(0, -1, 286, 2.6, 2.6, 1.2, '#1a1a1a')];
  for (const b of air) decor.push(box(b.pos[0], b.pos[1] + 1.35, b.pos[2], 0.12, 0.1, 0.12, '#1a1a1a')); // метки сверху
  for (let z = 256; z < 294; z += 6) for (const s of [-1, 1]) decor.push(box(s * 4.2, -2, z, 0.12, 6, 0.12, '#bfe6ff')); // воздушный коридор
  solid(0, -9, 304, 8, 1, 24, '#54b866');          // посадочная площадка и финиш
  solid(0, -8.98, 311.6, 6, 0.1, 2.6, '#ffd23f');
  for (const s of [-1, 1]) decor.push(box(s * 2.7, -7, 312.6, 0.4, 4, 0.4, '#ffffff'));
  decor.push(box(0, -5.4, 312.6, 5.4, 1, 0.3, '#2fd06b'));

  for (const [x, y, z] of [[-16,9,12],[18,12,30],[-20,14,55],[17,9,75],[-19,11,100],[20,8,130],[-17,3,150],[18,0,170],[-8,6,195]])
    decor.push(box(x, y, z, 6, 1.4, 3, '#f4f8ff'), box(x + 1, y + 1.1, z, 3, 1, 2.2, '#f4f8ff'));

  // чекпоинты по порядку: где появляешься и какой это уровень
  const checkpoints = [
    { x: 0, y: 0, z: -1, level: 1 }, { x: 0, y: 3, z: 57.5, level: 2 }, { x: 0, y: 3, z: 78, level: 2 },
    { x: 0, y: 3, z: 94, level: 3 }, { x: 0, y: 3, z: 123.5, level: 4 }, { x: 0, y: -9, z: 159, level: 5 },
    { x: 0, y: -9, z: 174.4, level: 6 }, { x: 0, y: -9, z: 208.4, level: 7 }, { x: 0, y: -9, z: 243, level: 8 }
  ];
  // флажки стоят у края площадки, чтобы не загораживать обзор
  for (const c of checkpoints.slice(1)) flag(c.x - (c.level === 5 || c.level === 6 ? 4.7 : c.level >= 7 ? 2.2 : 2.8), c.y, c.z);

  /* Опасности в момент времени t (секунды) */
  const moverBoxes = (t) => movers.map((m) => box(Math.sin(t * m.speed + m.phase) * 1.9, 4.3, m.z, 2.2, 2.6, 0.6, RED));
  const fishBoxes = (t) => fish.map((f) => ({
    ...box(Math.sin(t * f.speed + f.phase) * 4.8, 2.5, f.z, 1.2, 0.6, 0.6, f.color),
    dir: Math.cos(t * f.speed + f.phase) >= 0 ? 1 : -1
  }));
  // угол держим в пределах одного оборота: с огромными числами видеокарта телефона не рисует палку
  const spinnerAngle = (t) => (t * spinner.speed) % (Math.PI * 2);

  return { solids, decor, still, movers, moverBoxes, fish, fishBoxes, water, ramp, spinner, spinnerAngle,
    checkpoints, lava, pad, fly, air, finishZ: 310.4 };
})();
