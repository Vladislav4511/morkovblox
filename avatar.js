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
    varying float light; varying vec3 lp, ln;
    void main(){
      lp = (p + 0.5) * size; ln = n;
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
    precision mediump float; uniform vec3 color, tint; uniform float mat, alpha; varying float light; varying vec3 lp, ln;
    float rnd(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = color; float l = light;
      if (mat > 0.5) {
        vec2 q = abs(ln.y) > 0.7 ? lp.xz : abs(ln.x) > 0.7 ? lp.zy : lp.xy;
        if (mat < 1.5) { gl_FragColor = vec4(min(c * 1.25 + 0.12, 1.0), alpha); return; }
        else if (mat < 2.5) c *= 0.82 + 0.18 * step(0.5, fract(q.y * 2.2 + 0.18 * sin(q.x * 3.0))) + 0.08 * rnd(floor(q * vec2(3.0, 14.0))) - (fract(q.y * 1.1) < 0.05 ? 0.25 : 0.0);
        else if (mat < 3.5) { float row = floor(q.y / 0.4); float x = q.x / 0.9 + mod(row, 2.0) * 0.5;
          if (fract(q.y / 0.4) < 0.14 || fract(x) < 0.07) c = mix(c, vec3(0.85), 0.7); else c *= 0.88 + 0.2 * rnd(vec2(floor(x), row)); }
        else if (mat < 4.5) c *= 0.75 + 0.4 * rnd(floor(q * 7.0));
        else if (mat < 5.5) l = light * (0.92 + 0.3 * pow(abs(sin(q.x * 1.3 + q.y * 0.9)), 6.0));
        else if (mat < 6.5) c = mix(c, vec3(1.0), fract((q.x + q.y) * 0.45) < 0.09 ? 0.75 : 0.15);
        else c *= 0.8 + 0.22 * rnd(floor(q * 2.6)) + 0.1 * rnd(floor(q * 9.0));
      }
      gl_FragColor = vec4(c * l * tint, alpha);
    }`));
  gl.bindAttribLocation(prog, 0, 'p'); gl.bindAttribLocation(prog, 1, 'n');
  gl.linkProgram(prog); gl.useProgram(prog);

  // формы: куб, шар, цилиндр, клин (горка поднимается в сторону +z)
  const shapes = {};
  const mesh = (name, arr) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); shapes[name] = { buf, n: arr.length / 6 }; };
  {
    const ball = [], cyl = [], W = 16, H = 10;
    const at = (i, j) => { const a = i / W * Math.PI * 2, b = j / H * Math.PI - Math.PI / 2; const n = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)]; return [...n.map((v) => v / 2), ...n]; };
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) ball.push(...at(i, j), ...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j), ...at(i + 1, j + 1), ...at(i, j + 1));
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * Math.PI * 2, b = (i + 1) / 20 * Math.PI * 2;
      const side = (t, y) => [Math.cos(t) / 2, y, Math.sin(t) / 2, Math.cos(t), 0, Math.sin(t)];
      cyl.push(...side(a, -0.5), ...side(b, -0.5), ...side(b, 0.5), ...side(a, -0.5), ...side(b, 0.5), ...side(a, 0.5));
      for (const y of [-0.5, 0.5]) cyl.push(0, y, 0, 0, y * 2, 0, Math.cos(a) / 2, y, Math.sin(a) / 2, 0, y * 2, 0, Math.cos(b) / 2, y, Math.sin(b) / 2, 0, y * 2, 0);
    }
    mesh('ball', ball); mesh('cyl', cyl);
    const w = [], tri = (n, ...pts) => pts.forEach((p) => w.push(...p, ...n)), k = Math.SQRT1_2;
    const A = [-.5, -.5, -.5], B = [.5, -.5, -.5], C = [.5, -.5, .5], D = [-.5, -.5, .5], E = [-.5, .5, .5], F = [.5, .5, .5];
    tri([0, -1, 0], A, B, C, A, C, D); tri([0, 0, 1], D, C, F, D, F, E); tri([0, k, -k], A, E, F, A, F, B); tri([-1, 0, 0], A, D, E); tri([1, 0, 0], B, F, C);
    mesh('ramp', w);
  }
  const data = [];
  for (const n of [[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]]) {
    const u = n[0] ? [0,1,0] : [1,0,0];
    const v = [n[1]*u[2]-n[2]*u[1], n[2]*u[0]-n[0]*u[2], n[0]*u[1]-n[1]*u[0]];
    for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]])
      data.push(...n.map((x, i) => (x + a*u[i] + b*v[i]) / 2), ...n);
  }
  const mainBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mainBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  shapes.box = { buf: mainBuf, n: 36 };
  let shape = shapes.box, tint = [1, 1, 1];
  const setupMain = () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, shape.buf);
    for (const [loc, off] of [[0, 0], [1, 12]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, off); }
  };
  setupMain();
  const U = {};
  for (const n of ['vp','pos','size','model','scale','joint','color','tint','mat','alpha']) U[n] = gl.getUniformLocation(prog, n);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  /* Наклейки: настоящие фото на одежде (одна текстура вместо сотен кубиков, поэтому без пикселей) */
  const dprog = gl.createProgram();
  gl.attachShader(dprog, shader(gl.VERTEX_SHADER, `
    attribute vec2 q;
    uniform mat4 vp; uniform vec3 dpos, ddim; uniform vec4 duv, model, joint; uniform float scale;
    varying vec2 uv; varying float light;
    void main(){
      float u = q.x + 0.5;
      uv = vec2(duv.x + (duv.y - duv.x) * u, 0.5 - q.y);
      float lx = (u - 0.5) * ddim.x * (duv.z > 0.5 ? -1.0 : 1.0), ly = q.y * ddim.y;
      vec3 v, m;
      if (ddim.z < 0.5) { v = dpos + vec3(lx, ly, 0.0); m = vec3(0.0, 0.0, duv.w); }
      else { v = dpos + vec3(0.0, ly, lx); m = vec3(duv.w, 0.0, 0.0); }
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
  gl.attachShader(dprog, shader(gl.FRAGMENT_SHADER, `
    precision mediump float; uniform sampler2D tex; varying vec2 uv; varying float light;
    void main(){ vec4 c = texture2D(tex, uv); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * light, 1.0); }`));
  gl.bindAttribLocation(dprog, 0, 'q');
  gl.linkProgram(dprog);
  const D = {};
  for (const n of ['vp', 'dpos', 'ddim', 'duv', 'model', 'joint', 'scale', 'tex']) D[n] = gl.getUniformLocation(dprog, n);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, .5, .5, -.5, -.5, .5, .5, -.5, .5]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, mainBuf);
  let curVP = null, onTex = null, loading = 0;
  const textures = new Map();
  function texture(url) {
    let t = textures.get(url);
    if (t) return t.ready ? t.tex : null;
    t = { tex: gl.createTexture(), ready: false };
    textures.set(url, t); loading++;
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t.ready = true; loading--; onTex?.();
    };
    img.onerror = () => { loading--; };
    img.src = url;
    return null;
  }
  function decal(b, x, y, z, yaw, scale, swing, roll) {
    const tex = texture(b.tex);
    if (!tex || !curVP) return;
    gl.useProgram(dprog);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(D.tex, 0);
    gl.uniformMatrix4fv(D.vp, false, curVP);
    gl.uniform3fv(D.dpos, b.pos); gl.uniform3fv(D.ddim, b.dim); gl.uniform4fv(D.duv, b.uv);
    gl.uniform4f(D.model, x, y, z, yaw); gl.uniform1f(D.scale, scale);
    gl.uniform4f(D.joint, swing, roll, b.pivot?.[0] || 0, b.pivot?.[1] || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.useProgram(prog); setupMain();
  }

  const cache = {};
  const rgb = (h) => cache[h] ||= [1, 3, 5].map((i) => parseInt(h.slice(i, i+2), 16) / 255);

  function box(b, x = 0, y = 0, z = 0, yaw = 0, scale = 1, swing = 0, roll = 0) {
    const sh = shapes[b.sh] || shapes.box;
    if (sh !== shape) { shape = sh; setupMain(); }
    const a = b.alpha ?? 1;
    if (a < 1) { gl.enable(gl.BLEND); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); }
    gl.uniform1f(U.mat, b.mat || 0); gl.uniform1f(U.alpha, a);
    if (b.yaw != null) { x = b.pos[0]; y = b.pos[1]; z = b.pos[2]; yaw = b.yaw; gl.uniform3f(U.pos, 0, 0, 0); } else gl.uniform3fv(U.pos, b.pos);
    gl.uniform3fv(U.size, b.size);
    gl.uniform3fv(U.color, rgb(b.color));
    gl.uniform4f(U.model, x, y, z, yaw);
    gl.uniform1f(U.scale, scale);
    gl.uniform4f(U.joint, swing, roll, b.pivot?.[0] || 0, b.pivot?.[1] || 0);
    gl.drawArrays(gl.TRIANGLES, 0, shape.n);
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
      gl.depthMask(true); gl.uniform3fv(U.tint, tint);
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
      curVP = new Float32Array(m);
      gl.uniformMatrix4fv(U.vp, false, curVP);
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
        (b.tex ? decal : box)(b, x, y, z, yaw, scale, pose?.[b.limb] || 0, b.limb?.endsWith('a') ? b.side * (pose?.spread || 0) : 0);
    },
    set onTexture(fn) { onTex = fn; },
    set tint(v) { tint = v || [1, 1, 1]; },
    get loading() { return loading; }
  };
}

/* Старые вещи с фото были сжаты до сетки 16x16 (мозаика). Если в рисунке много оттенков, это фото:
   растягиваем его гладко (как картинку), а не кубиками. Нарисованные узоры с парой цветов остаются пиксельными. */
const smoothCache = new WeakMap();
function smoothGrid(grid, cols) {
  if (!Array.isArray(grid) || typeof document === 'undefined') return null;
  if (smoothCache.has(grid)) return smoothCache.get(grid);
  let url = null;
  if (new Set(grid.filter(Boolean)).size >= 24) {
    const rows = grid.length / cols;
    let c = document.createElement('canvas'); c.width = cols; c.height = rows;
    let g = c.getContext('2d');
    const img = g.createImageData(cols, rows);
    grid.forEach((col, i) => {
      if (!col) return;
      img.data.set([1, 3, 5].map((k) => parseInt(col.slice(k, k + 2), 16)).concat(255), i * 4);
    });
    g.putImageData(img, 0, 0);
    for (let w = cols * 2; w <= 128; w *= 2) { // ступенями вдвое: получается гладче, чем одним прыжком
      const n = document.createElement('canvas'); n.width = w; n.height = rows * w / cols;
      const ng = n.getContext('2d'); ng.imageSmoothingEnabled = true; ng.imageSmoothingQuality = 'high';
      ng.drawImage(c, 0, 0, n.width, n.height); c = n;
    }
    url = c.toDataURL('image/png');
  }
  smoothCache.set(grid, url);
  return url;
}
const smoothDesign = (() => {
  const cache = new WeakMap();
  return (d) => {
    if (!d) return d;
    if (cache.has(d)) return cache.get(d);
    const out = { ...d, photos: { ...(d.photos || {}) } };
    for (const k of ['grid', 'back', 'left', 'right', 'star']) {
      if (!d[k] || out.photos[k]) continue;
      const url = smoothGrid(d[k], k === 'star' ? 8 : 16);
      if (url) { out.photos[k] = url; out[k] = d[k].map(() => ''); }
    }
    cache.set(d, out);
    return out;
  };
})();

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
  // фото-наклейка на плоскость: axis 0 — смотрит вдоль z, 1 — вдоль x; u0..u1 — какая часть картинки; flip — зеркально
  const decal = (url, cx, cy, cz, w, h, axis, facing, u0, u1, flip, extra) => out.push({ tex: url, pos: [cx, cy, cz], dim: [w, h, axis], uv: [u0, u1, flip ? 1 : 0, facing], ...extra });
  // вертикальная плоскость спереди/сзади, берём кусок картинки c0..c1 (из 16 колонок), как это делает pix()
  const front = (url, cx, cy, cz, w, h, mirror, c0, c1, extra) => {
    const cw = w / 16, mid = (c0 + c1) / 2;
    decal(url, mirror ? cx + w / 2 - mid * cw : cx - w / 2 + mid * cw, cy, cz, (c1 - c0) * cw, h, 0, mirror ? -1 : 1, c0 / 16, c1 / 16, mirror, extra);
  };
  const madePants = a.pants && a.pants.startsWith('c_') ? smoothDesign(designs[a.pants]) : null;
  if (a.pants && (madePants || !a.pants.startsWith('c_'))) {
    const c = madePants ? madePants.base : a.pants === 'bee' ? '#f6c619' : colors[a.pants], long = madePants ? madePants.len === 'long' : a.pants === 'jeans';
    for (const s of [-1, 1]) box(s*0.51, long ? 1.02 : 1.55, 0, 1.04, long ? 2 : 0.96, 1.06, c, leg(s));
    box(0, 2.14, 0, 2.06, 0.3, 1.06, c);
    if (a.pants === 'bee') for (const y of [1.25, 1.7]) for (const s of [-1, 1]) box(s*0.51, y, 0, 1.07, 0.2, 1.09, '#1b1b1b', leg(s));
    if (madePants) {
      const top = 2.02, bottom = long ? 0.04 : 1.07, h = top - bottom;
      const ph = madePants.photos || {}, cy = (top + bottom) / 2;
      if (ph.grid) { front(ph.grid, 0, cy, 0.535, 2.06, h, false, 0, 8, leg(-1)); front(ph.grid, 0, cy, 0.535, 2.06, h, false, 8, 16, leg(1)); }
      if (ph.back) { front(ph.back, 0, cy, -0.535, 2.06, h, true, 0, 8, leg(1)); front(ph.back, 0, cy, -0.535, 2.06, h, true, 8, 16, leg(-1)); }
      if (ph.left) decal(ph.left, -1.033, cy, 0, 1.06, h, 1, -1, 0, 1, false, leg(-1));
      if (ph.right) decal(ph.right, 1.033, cy, 0, 1.06, h, 1, 1, 0, 1, true, leg(1));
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
  const madeShirt = a.shirt && a.shirt.startsWith('c_') ? smoothDesign(designs[a.shirt]) : null;
  if (a.shirt) {
    const c = madeShirt ? madeShirt.base : a.shirt === 'bee' ? '#f6c619' : (colors[a.shirt] || '#cccccc');
    box(0, 3, 0, 2.08, 2.04, 1.08, c);
    for (const s of [-1, 1]) box(s*1.53, 3.62, 0, 1.06, 0.82, 1.08, c, arm(s));
    if (a.shirt === 'bee') {
      for (const y of [2.25, 2.8, 3.35, 3.9]) box(0, y, 0, 2.11, 0.2, 1.11, '#1b1b1b');
      for (const s of [-1, 1]) for (const y of [3.35, 3.9]) box(s*1.53, y, 0, 1.09, 0.2, 1.11, '#1b1b1b', arm(s));
    } else if (a.shirt === 'stripes') {
      for (const y of [2.5, 3.05, 3.6]) box(0, y, 0, 2.11, 0.2, 1.11, '#ffffff');
      for (const s of [-1, 1]) box(s*1.53, 3.55, 0, 1.09, 0.2, 1.11, '#ffffff', arm(s));
    } else if (a.shirt.startsWith('c_')) {
      if (madeShirt) {
        const ph = madeShirt.photos || {};
        if (ph.grid) front(ph.grid, 0, 3, 0.546, 1.9, 1.9, false, 0, 16);
        if (ph.back) front(ph.back, 0, 3, -0.546, 1.9, 1.9, true, 0, 16);
        if (ph.left) decal(ph.left, -2.066, 3.62, 0, 1.08, 0.82, 1, -1, 0, 1, false, arm(-1));
        if (ph.right) decal(ph.right, 2.066, 3.62, 0, 1.08, 0.82, 1, 1, 0, 1, true, arm(1));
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
  if (a.santa) { // шапка Деда Мороза: красный колпак с белой оторочкой и помпоном
    const red = '#d8222b', white = '#ffffff';
    box(0, 5.34, 0, 1.56, 0.36, 1.56, white);
    box(0, 5.68, 0, 1.3, 0.36, 1.3, red);
    box(0.1, 5.98, 0, 0.98, 0.3, 0.98, red);
    box(0.3, 6.24, 0, 0.66, 0.26, 0.66, red);
    box(0.62, 6.22, 0, 0.34, 0.34, 0.34, white);
  }
  for (const part of out.slice(from)) part.head = true;
  const madeAcc = a.acc ? smoothDesign(designs[a.acc]) : null;
  const aph = madeAcc?.photos || {};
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
      if (aph.grid) front(aph.grid, 0, 5.46, 0.755, 1.44, 0.48, false, 0, 16);
      if (aph.back) front(aph.back, 0, 5.46, -0.755, 1.44, 0.48, true, 0, 16);
      if (aph.left) decal(aph.left, -0.755, 5.46, 0, 1.44, 0.48, 1, -1, 0, 1, false);
      if (aph.right) decal(aph.right, 0.755, 5.46, 0, 1.44, 0.48, 1, 1, 0, 1, true);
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
      if (aph.grid) front(aph.grid, 0, 5.43, 0.765, 1.46, 0.42, false, 0, 16);
      if (aph.back) front(aph.back, 0, 5.43, -0.765, 1.46, 0.42, true, 0, 16);
      if (aph.left) decal(aph.left, -0.782, 5.43, 0, 1.46, 0.42, 1, -1, 0, 1, false);
      if (aph.right) decal(aph.right, 0.782, 5.43, 0, 1.46, 0.42, 1, 1, 0, 1, true);
      if (aph.star) decal(aph.star, 0, 5.43, 0.825, 0.4, 0.4, 0, 1, 0, 1, false);
      else if (madeAcc.star && madeAcc.star.some(Boolean)) {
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
      if (aph.grid) front(aph.grid, 0, 4.86 - h / 2 + mid * ch, 0.745, 1.4, h, false, 0, 16);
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
  r.onTexture = () => draw();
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
    face(y) { yaw = y; draw(); },
    get loading() { return r.loading; }
  };
}
