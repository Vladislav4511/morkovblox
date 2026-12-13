/* Мини 3D-движок: персонаж собирается из цветных кубиков на WebGL */
function createAvatarView(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) return null;

  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
    attribute vec3 p; attribute vec3 n; uniform vec3 pos, size; uniform float yaw, aspect; varying float light;
    void main(){
      vec3 v = p * size + pos; v.y -= 2.55;
      float c = cos(yaw), s = sin(yaw);
      v = vec3(c*v.x + s*v.z, v.y, -s*v.x + c*v.z);
      vec3 m = vec3(c*n.x + s*n.z, n.y, -s*n.x + c*n.z);
      float a = 0.16; float ca = cos(a), sa = sin(a);
      v = vec3(v.x, ca*v.y - sa*v.z, sa*v.y + ca*v.z);
      light = 0.62 + 0.42 * max(dot(m, normalize(vec3(0.35, 0.6, 0.72))), 0.0);
      float d = 16.0 - v.z; float f = 4.15;
      float k = min(1.0, aspect * 1.45);
      gl_Position = vec4(v.x*f*k/aspect, v.y*f*k, (d - 8.0)/16.0*d, d);
    }`));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
    precision mediump float; uniform vec3 color; varying float light;
    void main(){ gl_FragColor = vec4(color * light, 1.0); }`));
  gl.linkProgram(prog); gl.useProgram(prog);

  const faces = [[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0]];
  const data = [];
  for (const n of faces) {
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
  for (const n of ['pos','size','yaw','aspect','color']) U[n] = gl.getUniformLocation(prog, n);
  gl.enable(gl.DEPTH_TEST);

  let boxes = [], yaw = -0.45;

  function build(a) {
    const out = [];
    const box = (x, y, z, w, h, d, color) => out.push({ pos: [x,y,z], size: [w,h,d], color });
    const { skin, colors } = a;

    // тело
    for (const s of [-1, 1]) {
      box(s*0.51, 1, 0, 0.98, 2, 1, skin.legs);
      box(s*1.52, 3, 0, 0.98, 2, 1, skin.arms);
    }
    box(0, 3, 0, 2, 2, 1, skin.torso);
    box(0, 4.68, 0, 1.3, 1.3, 1.3, skin.head);
    // лицо Морковика
    for (const s of [-1, 1]) {
      box(s*0.27, 4.82, 0.66, 0.18, 0.28, 0.04, '#241a14');
      box(s*0.31, 4.9, 0.685, 0.06, 0.08, 0.02, '#ffffff');
      box(s*0.45, 4.56, 0.66, 0.16, 0.09, 0.03, '#ee8a7a');
      box(s*0.21, 4.45, 0.66, 0.08, 0.08, 0.04, '#241a14');
    }
    box(0, 4.39, 0.66, 0.36, 0.08, 0.04, '#241a14');

    if (a.pants) {
      const c = colors[a.pants], long = a.pants === 'jeans';
      for (const s of [-1, 1]) box(s*0.51, long ? 1.17 : 1.55, 0, 1.04, long ? 1.72 : 0.96, 1.06, c);
      box(0, 2.14, 0, 2.06, 0.3, 1.06, c);
    }
    if (a.shirt) {
      const c = colors[a.shirt];
      box(0, 3.13, 0, 2.08, 1.76, 1.08, c);
      for (const s of [-1, 1]) box(s*1.53, 3.62, 0, 1.06, 0.82, 1.08, c);
      if (a.shirt === 'stripes') {
        for (const y of [2.6, 3.1, 3.6]) box(0, y, 0, 2.11, 0.2, 1.11, '#ffffff');
        for (const s of [-1, 1]) box(s*1.53, 3.55, 0, 1.09, 0.2, 1.11, '#ffffff');
      } else {
        box(0, 3.3, 0.56, 0.62, 0.34, 0.04, '#f4781f');
        box(0, 2.99, 0.56, 0.42, 0.3, 0.04, '#f4781f');
        box(0, 2.72, 0.56, 0.2, 0.26, 0.04, '#f4781f');
        for (const s of [-1, 0, 1]) box(s*0.17, 3.6 - Math.abs(s)*0.04, 0.56, 0.12, 0.28, 0.04, '#7be04f');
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
    // подставка
    box(0, -0.14, 0, 4.6, 0.24, 2.6, '#4fae62');
    return out;
  }

  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i+2), 16) / 255);

  function draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(U.yaw, yaw);
    gl.uniform1f(U.aspect, w / h);
    for (const b of boxes) {
      gl.uniform3fv(U.pos, b.pos);
      gl.uniform3fv(U.size, b.size);
      gl.uniform3fv(U.color, rgb(b.color));
      gl.drawArrays(gl.TRIANGLES, 0, 36);
    }
  }
  new ResizeObserver(draw).observe(canvas);

  return {
    set(avatar) { boxes = build(avatar); draw(); },
    rotate(d) { yaw += d; draw(); }
  };
}
