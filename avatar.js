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
    uniform mat4 vp; uniform vec3 pos, size; uniform vec4 model; uniform float scale; uniform vec2 swing;
    varying float light;
    void main(){
      vec3 v = p * size + pos, m = n;
      float c = cos(swing.x), s = sin(swing.x), y = v.y - swing.y;
      v = vec3(v.x, swing.y + c*y - s*v.z, s*y + c*v.z);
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
  for (const n of ['vp','pos','size','model','scale','swing','color']) U[n] = gl.getUniformLocation(prog, n);
  gl.enable(gl.DEPTH_TEST);

  const cache = {};
  const rgb = (h) => cache[h] ||= [1, 3, 5].map((i) => parseInt(h.slice(i, i+2), 16) / 255);

  function box(b, x = 0, y = 0, z = 0, yaw = 0, scale = 1, angle = 0) {
    gl.uniform3fv(U.pos, b.pos);
    gl.uniform3fv(U.size, b.size);
    gl.uniform3fv(U.color, rgb(b.color));
    gl.uniform4f(U.model, x, y, z, yaw);
    gl.uniform1f(U.scale, scale);
    gl.uniform2f(U.swing, angle, b.pivot || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  }

  return {
    // камера смотрит из eye в target; zoom: чем больше, тем крупнее
    begin(eye, target, zoom) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return null;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
      const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
      const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
      const f = norm(target.map((c, i) => c - eye[i]));
      const r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
      const aspect = w / h, fy = zoom, fx = zoom / aspect;
      const near = 0.5, far = 250, A = (far + near) / (far - near), B = -2 * far * near / (far - near);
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
    avatar(boxes, x, y, z, yaw, scale, walk = 0) {
      for (const b of boxes) box(b, x, y, z, yaw, scale, walk * (b.side || 0));
    }
  };
}

/* Персонаж Морковик: ступни на высоте 0, смотрит в сторону +z */
function buildAvatar(a) {
  const out = [];
  const box = (x, y, z, w, h, d, color, extra) => out.push({ pos: [x,y,z], size: [w,h,d], color, ...extra });
  const { skin, colors } = a;
  const leg = (s) => ({ pivot: 2, side: s });
  const arm = (s) => ({ pivot: 3.7, side: -s });

  for (const s of [-1, 1]) {
    box(s*0.51, 1, 0, 0.98, 2, 1, skin.legs, leg(s));
    box(s*1.52, 3, 0, 0.98, 2, 1, skin.arms, arm(s));
  }
  box(0, 3, 0, 2, 2, 1, skin.torso);
  box(0, 4.68, 0, 1.3, 1.3, 1.3, skin.head);
  for (const s of [-1, 1]) {
    box(s*0.27, 4.82, 0.66, 0.18, 0.28, 0.04, '#241a14');
    box(s*0.31, 4.9, 0.685, 0.06, 0.08, 0.02, '#ffffff');
    box(s*0.45, 4.56, 0.66, 0.16, 0.09, 0.03, '#ee8a7a');
    box(s*0.21, 4.45, 0.66, 0.08, 0.08, 0.04, '#241a14');
  }
  box(0, 4.39, 0.66, 0.36, 0.08, 0.04, '#241a14');

  if (a.pants) {
    const c = colors[a.pants], long = a.pants === 'jeans';
    for (const s of [-1, 1]) box(s*0.51, long ? 1.02 : 1.55, 0, 1.04, long ? 2 : 0.96, 1.06, c, leg(s));
    box(0, 2.14, 0, 2.06, 0.3, 1.06, c);
  }
  if (a.shirt) {
    const c = colors[a.shirt];
    box(0, 3, 0, 2.08, 2.04, 1.08, c);
    for (const s of [-1, 1]) box(s*1.53, 3.62, 0, 1.06, 0.82, 1.08, c, arm(s));
    if (a.shirt === 'stripes') {
      for (const y of [2.5, 3.05, 3.6]) box(0, y, 0, 2.11, 0.2, 1.11, '#ffffff');
      for (const s of [-1, 1]) box(s*1.53, 3.55, 0, 1.09, 0.2, 1.11, '#ffffff', arm(s));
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
    rotate(d) { yaw += d; draw(); }
  };
}
