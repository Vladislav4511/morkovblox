/* Мини 3D-движок: всё (персонажи и мир) собирается из цветных кубиков на WebGL */
function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) return null;
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
    attribute vec3 p; attribute vec3 n;
    uniform mat4 vp; uniform vec3 pos, size; uniform vec4 model; uniform float scale; uniform vec4 joint;
    varying float light;
    void main(){
      vec3 v = p * size + pos, m = n;
      // joint: мах вперёд-назад, отведение в сторону, точка вращения x и y
      float c = cos(joint.y), s = sin(joint.y);
      vec2 d = v.xy - joint.zw;
      v.xy = joint.zw + vec2(c*d.x - s*d.y, s*d.x + c*d.y);
      m.xy = vec2(c*m.x - s*m.y, s*m.x + c*m.y);
      c = cos(joint.x); s = sin(joint.x);
      float y = v.y - joint.w;
      v = vec3(v.x, joint.w + c*y - s*v.z, s*y + c*v.z);
      m = vec3(m.x, c*m.y - s*m.z, s*m.y + c*m.z);
      v *= scale;
      c = cos(model.w); s = sin(model.w);
      v = vec3(c*v.x + s*v.z, v.y, -s*v.x + c*v.z) + model.xyz;
      m = vec3(c*m.x + s*m.z, m.y, -s*m.x + c*m.z);
      light = 0.66 + 0.38 * max(dot(m, normalize(vec3(0.35, 0.8, -0.3))), 0.0)
                   + 0.14 * max(dot(m, normalize(vec3(-0.2, 0.2, 0.9))), 0.0);
      gl_Position = vp * vec4(v, 1.0);
    }`));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
    precision mediump float; uniform vec3 color; varying float light;
    void main(){ gl_FragColor = vec4(color * light, 1.0); }`));
  gl.linkProgram(prog); gl.useProgram(prog);

  const data = [];
  for (const n of [[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]]) {
    const u = n[0] ? [0,1,0] : [1,0,0];
    const v = [n[1]*u[2]-n[2]*u[1], n[2]*u[0]-n[0]*u[2], n[0]*u[1]-n[1]*u[0]];
    for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]])
      data.push(...n.map((x, i) => (x + a*u[i] + b*v[i]) / 2), ...n);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  for (const [name, off] of [['p', 0], ['n', 12]]) {
    const loc = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, off);
  }
  const U = {};
  for (const n of ['vp','pos','size','model','scale','joint','color']) U[n] = gl.getUniformLocation(prog, n);
  gl.enable(gl.DEPTH_TEST);

  const cache = {};
  const rgb = (h) => cache[h] ||= [1, 3, 5].map((i) => parseInt(h.slice(i, i+2), 16) / 255);

  function box(b, x = 0, y = 0, z = 0, yaw = 0, scale = 1, swing = 0, roll = 0) {
    gl.uniform3fv(U.pos, b.pos);
    gl.uniform3fv(U.size, b.size);
    gl.uniform3fv(U.color, rgb(b.color));
    gl.uniform4f(U.model, x, y, z, yaw);
    gl.uniform1f(U.scale, scale);
    gl.uniform4f(U.joint, swing, roll, b.pivot?.[0] || 0, b.pivot?.[1] || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  }

  return {
    // камера смотрит из eye в target; zoom: чем больше, тем крупнее
    // overlay: рисовать поверх уже нарисованного (руки от первого лица)
    begin(eye, target, zoom, near = 0.5, overlay = false) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return null;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clear(overlay ? gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
      const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
      const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
      const f = norm(target.map((c, i) => c - eye[i]));
      const r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
      const aspect = w / h, fy = zoom, fx = zoom / aspect;
      const far = 250, A = (far + near) / (far - near), B = -2 * far * near / (far - near);
      // матрица по столбцам: проекция * вид
      const m = [];
      for (let i = 0; i < 3; i++) m.push(fx * r[i], fy * u[i], A * f[i], f[i]);
      m.push(-fx * dot(r, eye), -fy * dot(u, eye), -A * dot(f, eye) + B, -dot(f, eye));
      gl.uniformMatrix4fv(U.vp, false, new Float32Array(m));
      // перевод точки мира в координаты экрана (для подписей с никами)
      return (p) => {
        const v = [0, 1, 3].map((row) => m[row]*p[0] + m[4+row]*p[1] + m[8+row]*p[2] + m[12+row]);
        return v[2] > 0 ? [(v[0]/v[2] + 1) / 2 * canvas.clientWidth, (1 - v[1]/v[2]) / 2 * canvas.clientHeight] : null;
      };
    },
    box,
    // pose: углы рук и ног, spread — насколько руки разведены в стороны
    avatar(boxes, x, y, z, yaw, scale, pose) {
      for (const b of boxes)
        box(b, x, y, z, yaw, scale, pose?.[b.limb] || 0, b.limb?.endsWith('a') ? b.side * (pose?.spread || 0) : 0);
    }
  };
}

/* Персонаж Морковик: ступни на высоте 0, смотрит в сторону +z */
function buildAvatar(a) {
  const out = [];
  const box = (x, y, z, w, h, d, color, extra) => out.push({ pos: [x,y,z], size: [w,h,d], color, ...extra });
  const head = { head: true }; // эти части не видны самому игроку от первого лица
  const { skin, colors } = a;
  const leg = (s) => ({ limb: s < 0 ? 'll' : 'rl', side: s, pivot: [s*0.51, 2] });
  const arm = (s) => ({ limb: s < 0 ? 'la' : 'ra', side: s, pivot: [s*1.3, 3.7] });

  for (const s of [-1, 1]) {
    box(s*0.51, 1, 0, 0.98, 2, 1, skin.legs, leg(s));
    box(s*1.52, 3, 0, 0.98, 2, 1, skin.arms, arm(s));
  }
  box(0, 3, 0, 2, 2, 1, skin.torso);
  box(0, 4.68, 0, 1.3, 1.3, 1.3, skin.head, head);
  let from = out.length;
  // обычное лицо: два овальных глаза, ровные брови и спокойная улыбка (без щёчек)
  const ink = '#171212';
  for (const s of [-1, 1]) {
    box(s*0.22, 4.86, 0.66, 0.14, 0.24, 0.04, ink);
    box(s*0.22, 4.86, 0.66, 0.1, 0.3, 0.04, ink);
    box(s*0.22, 5.12, 0.66, 0.2, 0.04, 0.04, ink);
  }
  box(0, 4.27, 0.66, 0.2, 0.045, 0.04, ink);
  for (const s of [-1, 1]) {
    box(s*0.2, 4.3, 0.66, 0.12, 0.045, 0.04, ink);
    box(s*0.3, 4.35, 0.66, 0.1, 0.045, 0.04, ink);
    box(s*0.37, 4.4, 0.66, 0.05, 0.05, 0.04, ink);
  }
  for (const part of out.slice(from)) part.head = true;

  // рисунок из клеток 16x16 на плоскости (cx,cy,cz) размером w x h; одинаковые клетки в ряду склеиваются в один брусок
  const designs = a.designs || {};
  function pix(d, cx, cy, cz, w, h, depth, extra, mirror, c0 = 0, c1 = 16) {
    const N = 16, R = d.grid.length / N, cw = w / N, ch = h / R;
    for (let r = 0; r < R; r++) {
      let c = c0;
      while (c < c1) {
        const col = d.grid[r * N + c];
        if (!col) { c++; continue; }
        let e = c;
        while (e + 1 < c1 && d.grid[r * N + e + 1] === col) e++;
        const mid = (c + e + 1) / 2;
        box(mirror ? cx + w / 2 - mid * cw : cx - w / 2 + mid * cw, cy + h / 2 - (r + 0.5) * ch, cz, (e - c + 1) * cw, ch, depth, col, extra);
        c = e + 1;
      }
    }
  }
  // то же самое, но на боковой плоскости (рисунок идёт вдоль z); flip — зеркально, чтобы с боку читалось слева направо
  function pixZ(grid, x, cy, d, h, thick, extra, flip) {
    if (!grid) return;
    const N = 16, R = grid.length / N, cw = d / N, ch = h / R;
    for (let r = 0; r < R; r++) {
      let c = 0;
      while (c < N) {
        const col = grid[r * N + c];
        if (!col) { c++; continue; }
        let e = c;
        while (e + 1 < N && grid[r * N + e + 1] === col) e++;
        const mid = (c + e + 1) / 2;
        box(x, cy + h / 2 - (r + 0.5) * ch, flip ? d / 2 - mid * cw : -d / 2 + mid * cw, thick, ch, (e - c + 1) * cw, col, extra);
        c = e + 1;
      }
    }
  }
  const back = (m) => m && m.back ? { ...m, grid: m.back } : null;
  const madePants = a.pants && a.pants.startsWith('c_') ? designs[a.pants] : null;
  if (a.pants && (madePants || !a.pants.startsWith('c_'))) {
    const c = madePants ? madePants.base : a.pants === 'bee' ? '#f6c619' : colors[a.pants], long = madePants ? madePants.len === 'long' : a.pants === 'jeans';
    for (const s of [-1, 1]) box(s*0.51, long ? 1.02 : 1.55, 0, 1.04, long ? 2 : 0.96, 1.06, c, leg(s));
    box(0, 2.14, 0, 2.06, 0.3, 1.06, c);
    if (a.pants === 'bee') for (const y of [1.3, 1.75]) for (const s of [-1, 1]) box(s*0.51, y, 0, 1.07, 0.2, 1.09, '#1b1b1b', leg(s));
    if (madePants) {
      const top = 2.02, bottom = long ? 0.04 : 1.07, h = top - bottom;
      pix(madePants, 0, (top + bottom) / 2, 0.545, 2.06, h, 0.03, leg(-1), false, 0, 8);
      pix(madePants, 0, (top + bottom) / 2, 0.545, 2.06, h, 0.03, leg(1), false, 8, 16);
      const bp = back(madePants);
      if (bp) { // сзади: зеркально, поэтому левая половина рисунка у правой ноги
        pix(bp, 0, (top + bottom) / 2, -0.545, 2.06, h, 0.03, leg(1), true, 0, 8);
        pix(bp, 0, (top + bottom) / 2, -0.545, 2.06, h, 0.03, leg(-1), true, 8, 16);
      }
      pixZ(madePants.left, -1.045, (top + bottom) / 2, 1.06, h, 0.03, leg(-1), false);
      pixZ(madePants.right, 1.045, (top + bottom) / 2, 1.06, h, 0.03, leg(1), true);
    }
  }
  const madeShirt = a.shirt && a.shirt.startsWith('c_') ? designs[a.shirt] : null;
  if (a.shirt) {
    const c = madeShirt ? madeShirt.base : a.shirt === 'bee' ? '#f6c619' : (colors[a.shirt] || '#cccccc');
    box(0, 3, 0, 2.08, 2.04, 1.08, c);
    for (const s of [-1, 1]) box(s*1.53, 3.62, 0, 1.06, 0.82, 1.08, c, arm(s));
    if (a.shirt === 'bee') {
      for (const y of [2.45, 3.0, 3.55]) box(0, y, 0, 2.11, 0.22, 1.11, '#1b1b1b');
      for (const s of [-1, 1]) { box(s*1.53, 3.45, 0, 1.09, 0.2, 1.11, '#1b1b1b', arm(s)); box(s*1.53, 3.85, 0, 1.09, 0.14, 1.11, '#1b1b1b', arm(s)); }
      for (const s of [-1, 1]) { box(s*0.62, 3.9, -0.78, 0.8, 1.0, 0.08, '#bfe9ff'); box(s*0.62, 3.9, -0.82, 0.5, 0.7, 0.04, '#e8f7ff'); } // крылышки
    } else if (a.shirt === 'stripes') {
      for (const y of [2.5, 3.05, 3.6]) box(0, y, 0, 2.11, 0.2, 1.11, '#ffffff');
      for (const s of [-1, 1]) box(s*1.53, 3.55, 0, 1.09, 0.2, 1.11, '#ffffff', arm(s));
    } else if (a.shirt.startsWith('c_')) {
      if (madeShirt) {
        pix(madeShirt, 0, 3, 0.555, 1.9, 1.9, 0.03);
        const bs = back(madeShirt);
        if (bs) pix(bs, 0, 3, -0.555, 1.9, 1.9, 0.03, undefined, true);
        pixZ(madeShirt.left, -2.075, 3.62, 1.08, 0.82, 0.03, arm(-1), false);
        pixZ(madeShirt.right, 2.075, 3.62, 1.08, 0.82, 0.03, arm(1), true);
      }
    } else if (a.shirt === 'bear') {
      // свой мишка на груди
      box(0, 3.2, 0.56, 0.74, 0.58, 0.04, '#b9814a');
      for (const s of [-1, 1]) {
        box(s*0.32, 3.56, 0.56, 0.22, 0.22, 0.04, '#b9814a');
        box(s*0.32, 3.56, 0.585, 0.11, 0.11, 0.02, '#8a5a30');
        box(s*0.17, 3.3, 0.585, 0.08, 0.1, 0.03, '#1a1a1a');
      }
      box(0, 3.1, 0.585, 0.32, 0.22, 0.03, '#ecd2a8');
      box(0, 3.17, 0.6, 0.11, 0.08, 0.02, '#2b1a10');
    } else {
      // морковка спереди и сзади
      for (const z of [0.56, -0.56]) {
        box(0, 3.3, z, 0.62, 0.34, 0.04, '#f4781f');
        box(0, 2.99, z, 0.42, 0.3, 0.04, '#f4781f');
        box(0, 2.72, z, 0.2, 0.26, 0.04, '#f4781f');
        for (const s of [-1, 0, 1]) box(s*0.17, 3.6 - Math.abs(s)*0.04, z, 0.12, 0.28, 0.04, '#7be04f');
      }
    }
  }
  from = out.length;
  if (a.glasses) {
    from = out.length;
    for (const s of [-1, 1]) {
      box(s*0.29, 4.82, 0.7, 0.46, 0.38, 0.03, '#111111');
      box(s*0.29, 4.82, 0.725, 0.36, 0.28, 0.02, colors.glasses);
      box(s*0.37, 4.88, 0.742, 0.08, 0.08, 0.01, '#ffffff');
      box(s*0.67, 4.9, 0.2, 0.04, 0.08, 1.04, '#111111');
      box(s*0.56, 4.9, 0.7, 0.2, 0.08, 0.03, '#111111');
    }
    box(0, 4.9, 0.7, 0.14, 0.08, 0.03, '#111111');
    for (const part of out.slice(from)) part.head = true;
  }
  if (a.hat) {
    const c = colors.ushanka, fur = '#e8dcc4';
    box(0, 5.43, 0, 1.46, 0.42, 1.46, c);
    box(0, 5.7, 0, 1.18, 0.16, 1.18, c);
    box(0, 5.3, 0.74, 1.2, 0.34, 0.1, fur);
    for (const s of [-1, 1]) {
      box(s*0.75, 4.82, -0.02, 0.18, 0.96, 0.82, c);
      box(s*0.76, 4.27, -0.02, 0.2, 0.18, 0.84, fur);
    }
    box(0, 4.95, -0.74, 1.4, 0.7, 0.14, c);
    box(0, 5.42, 0.8, 0.18, 0.18, 0.04, '#d8333a');
  }
  for (const part of out.slice(from)) part.head = true;
  const madeAcc = a.acc ? designs[a.acc] : null;
  if (madeAcc) {
    from = out.length;
    const rowsOf = madeAcc.grid.length / 16;
    const filled = [...Array(rowsOf).keys()].filter((r) => madeAcc.grid.slice(r * 16, r * 16 + 16).some(Boolean));
    const first = filled[0] ?? 0, last = filled[filled.length - 1] ?? rowsOf - 1;
    const shade = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
    const bc = madeAcc.base || '#888888', P = madeAcc.place;
    if (P === 'cap') {
      box(0, 5.46, 0, 1.44, 0.48, 1.44, bc);
      box(0, 5.74, 0, 1.1, 0.1, 1.1, bc);
      box(0, 5.8, 0, 0.18, 0.08, 0.18, shade(bc, 0.7));
      box(0, 5.24, 0.95, 1.3, 0.06, 0.5, shade(bc, 0.75)); // козырёк
      pix(madeAcc, 0, 5.46, 0.735, 1.44, 0.48, 0.03);
      const bk = back(madeAcc); if (bk) pix(bk, 0, 5.46, -0.735, 1.44, 0.48, 0.03, undefined, true);
      pixZ(madeAcc.left, -0.735, 5.46, 1.44, 0.48, 0.03, undefined, false);
      pixZ(madeAcc.right, 0.735, 5.46, 1.44, 0.48, 0.03, undefined, true);
    } else if (P === 'ushanka') {
      const fur = '#e8dcc4';
      box(0, 5.43, 0, 1.46, 0.42, 1.46, bc);
      box(0, 5.7, 0, 1.18, 0.16, 1.18, bc);
      box(0, 5.2, 0, 1.5, 0.1, 1.5, fur);
      for (const sx of [-1, 1]) { box(sx*0.75, 4.82, -0.02, 0.18, 0.96, 0.82, bc); box(sx*0.76, 4.27, -0.02, 0.2, 0.18, 0.84, fur); }
      box(0, 4.95, -0.74, 1.4, 0.7, 0.14, bc);
      pix(madeAcc, 0, 5.43, 0.745, 1.46, 0.42, 0.03);
      const bk = back(madeAcc); if (bk) pix(bk, 0, 5.43, -0.745, 1.46, 0.42, 0.03, undefined, true);
      pixZ(madeAcc.left, -0.762, 5.43, 1.46, 0.42, 0.03, undefined, false);
      pixZ(madeAcc.right, 0.762, 5.43, 1.46, 0.42, 0.03, undefined, true);
      if (madeAcc.star && madeAcc.star.some(Boolean)) {
        const g = madeAcc.star, cw = 0.4 / 8; // своя картинка вместо звёздочки
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (g[r * 8 + c]) box(-0.2 + (c + 0.5) * cw, 5.63 - (r + 0.5) * cw, 0.8, cw, cw, 0.04, g[r * 8 + c]);
      } else box(0, 5.43, 0.8, 0.18, 0.18, 0.04, '#d8333a');
    } else if (P === 'bandana') {
      box(0, 5.25, 0, 1.4, 0.16, 1.4, bc);
      box(0, 5.25, -0.76, 0.3, 0.3, 0.12, shade(bc, 0.8));
      for (const sx of [-1, 1]) box(sx*0.1, 5.0, -0.78, 0.12, 0.3, 0.06, bc);
    } else if (madeAcc.place === 'glasses') {
      // очки сидят на глазах: середина нарисованного совпадает с уровнем глаз
      const h = 1.4 * 6 / 16, ch = h / rowsOf, mid = (first + last + 1) / 2;
      pix(madeAcc, 0, 4.86 - h / 2 + mid * ch, 0.7, 1.4, h, 0.07);
    } else if (madeAcc.place === 'hat') {
      // головной убор не висит в воздухе: нижний нарисованный ряд касается головы
      const h = 0.75, ch = h / rowsOf;
      const cyH = 5.27 - h / 2 + (last + 1) * ch;
      pix(madeAcc, 0, cyH, 0, 1.5, h, 1.5);
      // свои рисунки сзади и по бокам лежат тонкими пластинами поверх
      const ba = back(madeAcc);
      if (ba) pix(ba, 0, cyH, -0.765, 1.5, h, 0.03, undefined, true);
      pixZ(madeAcc.left, -0.765, cyH, 1.5, h, 0.03, undefined, false);
      pixZ(madeAcc.right, 0.765, cyH, 1.5, h, 0.03, undefined, true);
    }
    // старые вещи («лицо», «спина») больше не показываются
    for (const part of out.slice(from)) part.head = true;
  }
  return out;
}

/* Персонаж на подставке в каталоге */
function createAvatarView(canvas) {
  const r = createRenderer(canvas);
  if (!r) return null;
  let boxes = [], yaw = -0.45;
  const stand = { pos: [0, -0.14, 0], size: [4.6, 0.24, 2.6], color: '#4fae62' };
  function draw() {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    if (!r.begin([0, 5.1, 15.8], [0, 2.55, 0], 4.15 * Math.min(1, aspect * 1.45))) return;
    r.box(stand, 0, 0, 0, yaw);
    r.avatar(boxes, 0, 0, 0, yaw, 1);
  }
  new ResizeObserver(draw).observe(canvas);
  return {
    set(avatar) { boxes = buildAvatar(avatar); draw(); },
    rotate(d) { yaw += d; draw(); },
    face(y) { yaw = y; draw(); }
  };
}
