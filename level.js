/* Карта Обби: 5 уровней, чекпоинты и всё, что движется */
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

  for (const [x, y, z] of [[-16,9,12],[18,12,30],[-20,14,55],[17,9,75],[-19,11,100],[20,8,130],[-17,3,150],[18,0,170],[-8,6,195]])
    decor.push(box(x, y, z, 6, 1.4, 3, '#f4f8ff'), box(x + 1, y + 1.1, z, 3, 1, 2.2, '#f4f8ff'));

  // чекпоинты по порядку: где появляешься и какой это уровень
  const checkpoints = [
    { x: 0, y: 0, z: -1, level: 1 }, { x: 0, y: 3, z: 57.5, level: 2 }, { x: 0, y: 3, z: 78, level: 2 },
    { x: 0, y: 3, z: 94, level: 3 }, { x: 0, y: 3, z: 123.5, level: 4 }, { x: 0, y: -9, z: 159, level: 5 }
  ];
  // флажки стоят у края площадки, чтобы не загораживать обзор
  for (const c of checkpoints.slice(1)) flag(c.x - (c.level === 5 ? 4.7 : 2.8), c.y, c.z);

  /* Опасности в момент времени t (секунды) */
  const moverBoxes = (t) => movers.map((m) => box(Math.sin(t * m.speed + m.phase) * 1.9, 4.3, m.z, 2.2, 2.6, 0.6, RED));
  const fishBoxes = (t) => fish.map((f) => ({
    ...box(Math.sin(t * f.speed + f.phase) * 4.8, 2.5, f.z, 1.2, 0.6, 0.6, f.color),
    dir: Math.cos(t * f.speed + f.phase) >= 0 ? 1 : -1
  }));
  // угол держим в пределах одного оборота: с огромными числами видеокарта телефона не рисует палку
  const spinnerAngle = (t) => (t * spinner.speed) % (Math.PI * 2);

  return { solids, decor, still, movers, moverBoxes, fish, fishBoxes, water, ramp, spinner, spinnerAngle,
    checkpoints, finishZ: 173.4 };
})();
