/* Анимации: стоит, идёт, прыгает, падает, приземляется. Позы плавно перетекают друг в друга */
const createPose = () => ({ ll: 0, rl: 0, la: 0, ra: 0, spread: 0, bob: 0, phase: 0, time: 0, land: 0, air: false });

function animate(p, dt, { moving, ground, vy }) {
  p.time += dt;
  if (moving && ground) p.phase += dt * 11;
  if (ground && p.air) p.land = 0.18; // только что приземлился
  p.air = !ground;
  p.land = Math.max(0, p.land - dt);
  const t = p.time;
  let to;
  if (!ground && vy > -1) {
    to = { ll: -0.95, rl: 0.45, la: -2.5, ra: -2.5, spread: 0.25, bob: 0 };
  } else if (!ground) {
    const flail = Math.sin(t * 17), kick = Math.sin(t * 13) * 0.45;
    to = { ll: -0.25 + kick, rl: 0.25 - kick, la: -0.7 + flail * 0.45, ra: -0.7 - flail * 0.45, spread: 1.75 + flail * 0.25, bob: 0 };
  } else if (moving) {
    const s = Math.sin(p.phase);
    to = { ll: s * 0.8, rl: -s * 0.8, la: -s * 0.7, ra: s * 0.7, spread: 0.06, bob: Math.abs(Math.cos(p.phase)) * 0.07 };
  } else {
    const breath = Math.sin(t * 2.2);
    to = { ll: 0, rl: 0, la: breath * 0.04, ra: -breath * 0.04, spread: 0.05 + breath * 0.02, bob: 0 };
  }
  if (p.land > 0) to.bob = -0.16 * Math.sin((p.land / 0.18) * Math.PI);
  const k = 1 - Math.exp(-dt * 16);
  for (const key in to) p[key] += (to[key] - p[key]) * k;
  return p;
}
