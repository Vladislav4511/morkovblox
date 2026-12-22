/* Python для игр игроков: маленький безопасный переводчик Python → JavaScript.
   Код игрока никогда не попадает в браузер «как есть»: всё, что он пишет, превращается в вызовы наших функций,
   поэтому достать до страницы, аккаунта или чужих данных из скрипта нельзя. */
const Py = (() => {
  class PyError extends Error { constructor(msg, line) { super(msg); this.line = line; } }
  class Stop extends Error {}
  class PyDict { constructor(pairs = []) { this.m = new Map(pairs); } }
  const KEYWORDS = new Set(['if', 'elif', 'else', 'while', 'for', 'in', 'def', 'return', 'break', 'continue', 'pass', 'and', 'or', 'not', 'True', 'False', 'None', 'global', 'import', 'from', 'is', 'lambda', 'del', 'class', 'try', 'except', 'with', 'yield', 'raise', 'assert', 'as', 'finally', 'nonlocal']);
  const UNSUPPORTED = new Set(['lambda', 'class', 'try', 'except', 'with', 'yield', 'raise', 'assert', 'finally', 'nonlocal', 'del']);

  /* ---------- разбор на слова ---------- */
  function tokenize(src) {
    const out = [], ind = [0], lines = src.replace(/\r/g, '').split('\n');
    let paren = 0;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li], ln = li + 1;
      let i = 0;
      if (paren === 0) {
        let w = 0;
        while (i < line.length && (line[i] === ' ' || line[i] === '\t')) { w += line[i] === '\t' ? 4 : 1; i++; }
        if (i >= line.length || line[i] === '#') continue;
        if (w > ind[ind.length - 1]) { ind.push(w); out.push({ t: 'ind', line: ln }); }
        else while (w < ind[ind.length - 1]) { ind.pop(); out.push({ t: 'ded', line: ln }); if (w > ind[ind.length - 1]) throw new PyError('Неправильный отступ', ln); }
      }
      while (i < line.length) {
        const c = line[i];
        if (c === ' ' || c === '\t') { i++; continue; }
        if (c === '#') break;
        if (c === '\\' && i === line.length - 1) { i++; continue; }
        const rest = line.slice(i);
        let m;
        if ((m = /^(?:[fFrRbB]{1,2})?("""|'''|"|')/.exec(rest))) {
          const prefix = m[0].slice(0, m[0].length - m[1].length).toLowerCase(), q = m[1];
          let j = i + m[0].length, s = '', closed = false;
          if (q.length === 3) throw new PyError('Тройные кавычки пока не поддерживаются, используй #', ln);
          while (j < line.length) {
            const d = line[j];
            if (d === '\\') { const e = line[j + 1]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e; j += 2; continue; }
            if (d === q) { closed = true; j++; break; }
            s += d; j++;
          }
          if (!closed) throw new PyError('Не закрыта кавычка', ln);
          out.push({ t: 'str', v: s, f: prefix.includes('f'), line: ln }); i = j; continue;
        }
        if ((m = /^(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/.exec(rest))) { out.push({ t: 'num', v: parseFloat(m[0]), line: ln }); i += m[0].length; continue; }
        if ((m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(rest))) { out.push({ t: 'name', v: m[0], line: ln }); i += m[0].length; continue; }
        if (c === ';') { if (paren === 0) out.push({ t: 'nl', line: ln }); i++; continue; }
        if ((m = /^(\*\*=|\/\/=|\*\*|\/\/|==|!=|<=|>=|\+=|-=|\*=|\/=|%=|->|[-+*/%()[\]{},:.=<>])/.exec(rest))) {
          if ('([{'.includes(m[0])) paren++; else if (')]}'.includes(m[0])) paren = Math.max(0, paren - 1);
          out.push({ t: 'op', v: m[0], line: ln }); i += m[0].length; continue;
        }
        throw new PyError(`Непонятный символ «${c}»`, ln);
      }
      if (paren === 0) out.push({ t: 'nl', line: ln });
    }
    const last = lines.length;
    while (ind.length > 1) { ind.pop(); out.push({ t: 'ded', line: last }); }
    out.push({ t: 'eof', line: last });
    return out;
  }

  /* ---------- разбор программы и перевод в JS ---------- */
  const V = (n) => 'v_' + n;
  function compile(src, envNames) {
    if (String(src).length > 6000) throw new PyError('Скрипт слишком длинный (до 6000 знаков)', 1);
    const toks = tokenize(src);
    let p = 0, scope = { assigned: new Set(), globals: new Set(), params: new Set() };
    const topDefs = [];
    const peek = () => toks[p], next = () => toks[p++];
    const err = (msg, t = peek()) => { throw new PyError(msg, t?.line || 1); };
    const isOp = (v) => peek().t === 'op' && peek().v === v;
    const isName = (v) => peek().t === 'name' && peek().v === v;
    const eatOp = (v) => { if (isOp(v)) { p++; return true; } return false; };
    const eatName = (v) => { if (isName(v)) { p++; return true; } return false; };
    const needOp = (v) => { if (!eatOp(v)) err(`Ожидалось «${v}»`); };
    const ident = () => { const t = next(); if (t.t !== 'name' || KEYWORDS.has(t.v)) err('Ожидалось имя', t); return t.v; };

    /* выражения */
    function parseExpr() { return ternary(); }
    function ternary() {
      const a = orE();
      if (isName('if')) { p++; const c = orE(); if (!eatName('else')) err('Ожидалось «else»'); const b = ternary(); return `($t(${c}) ? ${a} : ${b})`; }
      return a;
    }
    function orE() { let a = andE(); while (isName('or')) { p++; const b = andE(); a = `(await (async ($a) => $t($a) ? $a : ${b})(${a}))`; } return a; }
    function andE() { let a = notE(); while (isName('and')) { p++; const b = notE(); a = `(await (async ($a) => $t($a) ? ${b} : $a)(${a}))`; } return a; }
    function notE() { if (isName('not')) { p++; return `(!$t(${notE()}))`; } return cmp(); }
    function cmp() {
      let a = arith(); const parts = [];
      for (;;) {
        let op = null;
        const t = peek();
        if (t.t === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(t.v)) { op = t.v; p++; }
        else if (isName('in')) { p++; op = 'in'; }
        else if (isName('not') && toks[p + 1].t === 'name' && toks[p + 1].v === 'in') { p += 2; op = 'not in'; }
        else if (isName('is')) { p++; op = eatName('not') ? 'is not' : 'is'; }
        if (!op) break;
        const b = arith();
        const f = { '==': `$eq(${a},${b})`, '!=': `(!$eq(${a},${b}))`, '<': `$lt(${a},${b})`, '>': `$lt(${b},${a})`, '<=': `$le(${a},${b})`, '>=': `$le(${b},${a})`, 'in': `$in(${a},${b})`, 'not in': `(!$in(${a},${b}))`, is: `(${a} === ${b})`, 'is not': `(${a} !== ${b})` }[op];
        parts.push(f); a = b;
      }
      return parts.length ? (parts.length === 1 ? parts[0] : `(${parts.join(' && ')})`) : a;
    }
    function arith() {
      let a = term();
      while (isOp('+') || isOp('-')) { const op = next().v; const b = term(); a = op === '+' ? `$add(${a},${b})` : `$sub(${a},${b})`; }
      return a;
    }
    function term() {
      let a = unary();
      while (isOp('*') || isOp('/') || isOp('//') || isOp('%')) { const op = next().v; const b = unary(); a = { '*': `$mul(${a},${b})`, '/': `$div(${a},${b})`, '//': `$fdiv(${a},${b})`, '%': `$mod(${a},${b})` }[op]; }
      return a;
    }
    function unary() {
      if (eatOp('-')) return `$neg(${unary()})`;
      if (eatOp('+')) return unary();
      return power();
    }
    function power() { const a = postfix(); if (eatOp('**')) return `$pow(${a},${unary()})`; return a; }
    function args() {
      const out = [];
      while (!isOp(')')) {
        if (peek().t === 'name' && toks[p + 1].t === 'op' && toks[p + 1].v === '=') err('Аргументы вида имя=значение пока не поддерживаются, пиши просто значения по порядку');
        out.push(parseExpr()); if (!eatOp(',')) break;
      }
      needOp(')'); return out;
    }
    function postfix() {
      let a = atom();
      for (;;) {
        if (eatOp('(')) a = `(await $call(${a}, [${args().join(', ')}]))`;
        else if (eatOp('.')) {
          const name = ident();
          if (isOp('(')) { p++; a = `(await $m(${a}, ${JSON.stringify(name)}, [${args().join(', ')}]))`; }
          else a = `$g(${a}, ${JSON.stringify(name)})`;
        } else if (eatOp('[')) {
          const i = parseExpr(); needOp(']'); a = `$i(${a}, ${i})`;
        } else break;
      }
      return a;
    }
    function fstring(text, line) {
      const parts = []; let buf = '';
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '{' && text[i + 1] === '{') { buf += '{'; i++; }
        else if (c === '}' && text[i + 1] === '}') { buf += '}'; i++; }
        else if (c === '{') {
          let d = 1, j = i + 1; while (j < text.length && d) { if (text[j] === '{') d++; else if (text[j] === '}') d--; j++; }
          if (d) throw new PyError('В f-строке не закрыта «{»', line);
          if (buf) parts.push(JSON.stringify(buf)); buf = '';
          const inner = text.slice(i + 1, j - 1);
          const sub = compileExprOnly(inner, line); parts.push(`$str(${sub})`); i = j - 1;
        } else buf += c;
      }
      if (buf) parts.push(JSON.stringify(buf));
      return parts.length ? `(${parts.join(' + ')})` : '""';
    }
    function compileExprOnly(text, line) {
      const saved = [toks.slice(), p]; // переиспользуем разборщик на кусочке
      const sub = tokenize(text).filter((t) => t.t !== 'nl').map((t) => ({ ...t, line }));
      toks.length = 0; toks.push(...sub); p = 0;
      const r = parseExpr(); if (peek().t !== 'eof') err('Лишнее в выражении');
      toks.length = 0; toks.push(...saved[0]); p = saved[1];
      return r;
    }
    function atom() {
      const t = next();
      if (t.t === 'num') return String(t.v);
      if (t.t === 'str') {
        let s = t.f ? fstring(t.v, t.line) : JSON.stringify(t.v);
        while (peek().t === 'str') { const u = next(); s = `(${s} + ${u.f ? fstring(u.v, u.line) : JSON.stringify(u.v)})`; }
        return s;
      }
      if (t.t === 'op') {
        if (t.v === '(') {
          if (eatOp(')')) return '[]';
          const first = parseExpr();
          if (eatOp(',')) { const items = [first]; while (!isOp(')')) { items.push(parseExpr()); if (!eatOp(',')) break; } needOp(')'); return `[${items.join(', ')}]`; }
          needOp(')'); return first;
        }
        if (t.v === '[') {
          if (eatOp(']')) return '[]';
          const first = parseExpr();
          if (isName('for')) { // [выражение for x in список if условие]
            p++; const v = ident(); if (!eatName('in')) err('Ожидалось «in»'); const it = orE(); let cond = null; if (eatName('if')) cond = orE(); needOp(']');
            return `(await (async () => { const $r = []; let ${V(v)}; for (const $v of $iter(${it})) { ${V(v)} = $v; await $tick(); ${cond ? `if (!$t(${cond})) continue;` : ''} $r.push(${first}); } return $r; })())`;
          }
          const items = [first]; while (eatOp(',')) { if (isOp(']')) break; items.push(parseExpr()); } needOp(']'); return `[${items.join(', ')}]`;
        }
        if (t.v === '{') {
          const pairs = [];
          while (!isOp('}')) { const k = parseExpr(); needOp(':'); const v = parseExpr(); pairs.push(`[${k}, ${v}]`); if (!eatOp(',')) break; }
          needOp('}'); return `$dict([${pairs.join(', ')}])`;
        }
      }
      if (t.t === 'name') {
        if (t.v === 'True') return 'true';
        if (t.v === 'False') return 'false';
        if (t.v === 'None') return 'null';
        if (UNSUPPORTED.has(t.v)) err(`«${t.v}» пока не поддерживается`, t);
        if (KEYWORDS.has(t.v)) err(`Неожиданное слово «${t.v}»`, t);
        return V(t.v);
      }
      err('Не понял выражение', t);
    }

    /* операторы */
    const assign = (name) => { if (!scope.globals.has(name)) scope.assigned.add(name); return V(name); };
    function target(node) { // превращает выражение-слева в запись присваивания
      return node;
    }
    function parseAssignTarget() {
      // возвращает { kind:'name'|'attr'|'idx'|'tuple', ... } на основе разбора как выражения
      const startP = p;
      const t = peek();
      if (t.t === 'name' && !KEYWORDS.has(t.v) && !(toks[p + 1].t === 'op' && ['.', '['].includes(toks[p + 1].v))) {
        if (toks[p + 1].t === 'op' && (toks[p + 1].v === ',' || toks[p + 1].v === '=' || /^[-+*/%]=$|^\/\/=$|^\*\*=$/.test(toks[p + 1].v))) { p++; return { kind: 'name', name: t.v }; }
      }
      p = startP;
      void target;
      return null;
    }
    function simpleStmt() {
      const t = peek();
      if (t.t === 'name') {
        if (t.v === 'pass') { p++; return ''; }
        if (t.v === 'break') { p++; return 'break;'; }
        if (t.v === 'continue') { p++; return 'continue;'; }
        if (t.v === 'return') { p++; const e = peek().t === 'nl' ? 'null' : exprList(); return `return ${e};`; }
        if (t.v === 'global') { p++; do { const n = ident(); scope.globals.add(n); scope.assigned.delete(n); } while (eatOp(',')); return ''; }
        if (t.v === 'import') { p++; do { ident(); while (eatOp('.')) ident(); if (eatName('as')) ident(); } while (eatOp(',')); return ''; }
        if (t.v === 'from') { p++; ident(); while (eatOp('.')) ident(); if (!eatName('import')) err('Ожидалось «import»'); if (!eatOp('*')) do { ident(); if (eatName('as')) ident(); } while (eatOp(',')); return ''; }
        if (UNSUPPORTED.has(t.v)) err(`«${t.v}» пока не поддерживается`, t);
      }
      // присваивание?
      const save = p;
      const first = parseAssignTarget();
      if (first) {
        const names = [first.name];
        while (eatOp(',')) { const t2 = peek(); if (t2.t !== 'name') err('Ожидалось имя'); names.push(ident()); }
        if (names.length > 1 && isOp('=')) { p++; const rhs = exprList(); return `[${names.map(assign).join(', ')}] = $unpack(${rhs}, ${names.length});`; }
        const opTok = peek();
        if (names.length === 1 && opTok.t === 'op') {
          if (opTok.v === '=') { p++; const rhs = exprList(); return `${assign(names[0])} = ${rhs};`; }
          const m = /^(\*\*|\/\/|[-+*/%])=$/.exec(opTok.v);
          if (m) { p++; const rhs = parseExpr(); const fn = { '+': '$add', '-': '$sub', '*': '$mul', '/': '$div', '//': '$fdiv', '%': '$mod', '**': '$pow' }[m[1]]; return `${assign(names[0])} = ${fn}(${V(names[0])}, ${rhs});`; }
        }
        p = save;
      }
      // выражение, возможно с атрибутом/индексом слева
      const e = exprList();
      if (isOp('=')) { // obj.attr = v  или  obj[i] = v
        p++; const rhs = exprList();
        let m;
        if ((m = /^\$g\((.*), ("[^"]+")\)$/s.exec(e))) return `$s(${m[1]}, ${m[2]}, ${rhs});`;
        if ((m = /^\$i\((.*), ([^,]*)\)$/s.exec(e))) return `$is(${m[1]}, ${m[2]}, ${rhs});`;
        err('Сюда присвоить нельзя');
      }
      const aug = /^(\*\*|\/\/|[-+*/%])=$/.exec(isOp.length && peek().t === 'op' ? peek().v : '');
      if (aug) {
        p++; const rhs = parseExpr(); const fn = { '+': '$add', '-': '$sub', '*': '$mul', '/': '$div', '//': '$fdiv', '%': '$mod', '**': '$pow' }[aug[1]];
        let m;
        if ((m = /^\$g\((.*), ("[^"]+")\)$/s.exec(e))) return `$s(${m[1]}, ${m[2]}, ${fn}(${e}, ${rhs}));`;
        if ((m = /^\$i\((.*), ([^,]*)\)$/s.exec(e))) return `$is(${m[1]}, ${m[2]}, ${fn}(${e}, ${rhs}));`;
        err('Сюда присвоить нельзя');
      }
      return `${e};`;
    }
    function exprList() {
      const first = parseExpr();
      if (!isOp(',')) return first;
      const items = [first]; while (eatOp(',')) { if (peek().t === 'nl' || isOp(')') || isOp('=')) break; items.push(parseExpr()); }
      return `[${items.join(', ')}]`;
    }
    function block() {
      if (peek().t !== 'nl') { const s = simpleStmt(); if (peek().t === 'nl') p++; return s; } // if x: print(1)
      p++;
      if (peek().t !== 'ind') err('Ожидался отступ');
      p++;
      let out = '';
      while (peek().t !== 'ded' && peek().t !== 'eof') out += statement() + '\n';
      if (peek().t === 'ded') p++;
      return out;
    }
    function statement() {
      const t = peek();
      const mark = `$rt.line = ${t.line};\n`;
      return mark + statement2(t);
    }
    function statement2(t) {
      if (t.t === 'ind') err('Лишний отступ');
      if (t.t === 'name') {
        if (t.v === 'if') {
          p++; let out = `if ($t(${parseExpr()})) {\n`; needOp(':'); out += block() + '}';
          for (;;) {
            if (isName('elif')) { p++; out += ` else if ($t(${parseExpr()})) {\n`; needOp(':'); out += block() + '}'; }
            else if (isName('else')) { p++; needOp(':'); out += ' else {\n' + block() + '}'; break; }
            else break;
          }
          return out;
        }
        if (t.v === 'while') { p++; const c = parseExpr(); needOp(':'); return `while ($t(${c})) {\nawait $tick();\n${block()}}`; }
        if (t.v === 'for') {
          p++; const names = [ident()]; while (eatOp(',')) names.push(ident());
          if (!eatName('in')) err('Ожидалось «in»'); const it = exprList(); needOp(':');
          const set = names.length === 1 ? `${assign(names[0])} = $v;` : `[${names.map(assign).join(', ')}] = $unpack($v, ${names.length});`;
          return `for (const $v of $iter(${it})) {\n${set}\nawait $tick();\n${block()}}`;
        }
        if (t.v === 'def') {
          p++; const name = ident(); needOp('(');
          const params = [], defs = [];
          while (!isOp(')')) { const n = ident(); params.push(n); if (eatOp('=')) defs.push([n, parseExpr()]); if (!eatOp(',')) break; }
          needOp(')'); needOp(':');
          const outer = scope; scope = { assigned: new Set(), globals: new Set(), params: new Set(params) };
          const body = block();
          const locals = [...scope.assigned].filter((n) => !params.includes(n));
          scope = outer;
          const fn = `async function (${params.map(V).join(', ')}) {\n${locals.length ? `let ${locals.map(V).join(', ')};\n` : ''}${defs.map(([n, d]) => `if (${V(n)} === undefined) ${V(n)} = ${d};`).join('\n')}\n${body}\nreturn null;\n}`;
          if (outer.isTop) { outer.assigned.add(name); topDefs.push(`${V(name)} = ${fn};`); return ''; }
          assign(name); return `${V(name)} = ${fn};`;
        }
      }
      const s = simpleStmt();
      if (peek().t !== 'nl' && peek().t !== 'eof') err('Лишнее в конце строки');
      if (peek().t === 'nl') p++;
      return s;
    }
    scope.isTop = true;
    let body = '';
    while (peek().t !== 'eof') { if (peek().t === 'nl') { p++; continue; } body += statement() + '\n'; }
    const env = envNames.map((n) => `const ${V(n)} = $env[${JSON.stringify(n)}];`).join('\n');
    const lets = [...scope.assigned].filter((n) => !envNames.includes(n) || true).map(V);
    const code = `"use strict";\nreturn async function ($env, $h, $rt) {\nconst {$t,$eq,$lt,$le,$in,$add,$sub,$mul,$div,$fdiv,$mod,$pow,$neg,$str,$g,$s,$i,$is,$m,$call,$unpack,$iter,$dict,$tick} = $rt;\n${env}\n{\n${lets.length ? `let ${lets.join(', ')};\n` : ''}${topDefs.join('\n')}\n$h.on_touch = typeof ${V('on_touch')} === 'function' ? ${V('on_touch')} : null;\n$h.on_press = typeof ${V('on_press')} === 'function' ? ${V('on_press')} : null;\n${body}\n}\n};`;
    return new Function(code)();
  }

  /* ---------- «движок» Python: безопасные операции ---------- */
  const isApi = (o) => o && typeof o === 'object' && o.$api === true;
  const type = (x) => (x === null || x === undefined ? 'None' : Array.isArray(x) ? 'list' : x instanceof PyDict ? 'dict' : typeof x);
  const key = (k) => (typeof k === 'number' || typeof k === 'string' || typeof k === 'boolean' ? k : String(k));
  function makeRuntime(ctl) {
    // ctl: { tick(): Promise|void, alive(): boolean }
    const t = (x) => !(x === false || x === null || x === undefined || x === 0 || x === '' || (Array.isArray(x) && !x.length) || (x instanceof PyDict && !x.m.size) || Number.isNaN(x));
    const eq = (a, b) => { if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => eq(x, b[i])); return a === b || (a == null && b == null); };
    const num = (x) => { if (typeof x === 'boolean') return +x; if (typeof x !== 'number') throw new PyError(`Нужно число, а тут ${type(x)}`); return x; };
    const rt = {
      $t: t, $eq: eq,
      $lt: (a, b) => { if (typeof a !== typeof b) throw new PyError('Нельзя сравнивать разные типы'); return a < b; },
      $le: (a, b) => { if (typeof a !== typeof b) throw new PyError('Нельзя сравнивать разные типы'); return a <= b; },
      $in: (a, b) => (typeof b === 'string' ? String(b).includes(a) : Array.isArray(b) ? b.some((x) => eq(x, a)) : b instanceof PyDict ? b.m.has(key(a)) : (() => { throw new PyError('Тут нельзя «in»'); })()),
      $add: (a, b) => { if (typeof a === 'string' && typeof b === 'string') return a + b; if (Array.isArray(a) && Array.isArray(b)) return a.concat(b); if (typeof a === 'string' || typeof b === 'string') throw new PyError('Строку нельзя складывать с числом: используй str(число)'); return num(a) + num(b); },
      $sub: (a, b) => num(a) - num(b),
      $mul: (a, b) => { if (typeof a === 'string' && typeof b === 'number') return a.repeat(Math.max(0, Math.min(1000, b))); if (Array.isArray(a) && typeof b === 'number') { const o = []; for (let i = 0; i < Math.min(1000, b); i++) o.push(...a); return o; } return num(a) * num(b); },
      $div: (a, b) => { if (num(b) === 0) throw new PyError('Делить на ноль нельзя'); return num(a) / b; },
      $fdiv: (a, b) => { if (num(b) === 0) throw new PyError('Делить на ноль нельзя'); return Math.floor(num(a) / b); },
      $mod: (a, b) => { if (num(b) === 0) throw new PyError('Делить на ноль нельзя'); return ((num(a) % b) + b) % b; },
      $pow: (a, b) => num(a) ** num(b), $neg: (a) => -num(a),
      $str: (x) => str(x),
      $g: (o, k) => {
        if (isApi(o)) { const pr = Object.hasOwn(o.$props, k) ? o.$props[k] : null; if (!pr) throw new PyError(`У этого объекта нет «${k}»`); return pr.get(); }
        throw new PyError(`У этого значения нет «${k}»`);
      },
      $s: (o, k, v) => { if (isApi(o)) { const pr = Object.hasOwn(o.$props, k) ? o.$props[k] : null; if (!pr || !pr.set) throw new PyError(`«${k}» нельзя поменять`); pr.set(v); return; } throw new PyError('Сюда присвоить нельзя'); },
      $i: (o, k) => {
        if (Array.isArray(o) || typeof o === 'string') { if (typeof k !== 'number') throw new PyError('Индекс должен быть числом'); const n = k < 0 ? o.length + k : k; if (n < 0 || n >= o.length) throw new PyError('Такого номера нет в списке'); return o[n]; }
        if (o instanceof PyDict) { if (!o.m.has(key(k))) throw new PyError(`Нет ключа ${str(k)}`); return o.m.get(key(k)); }
        throw new PyError('Тут нельзя брать по номеру');
      },
      $is: (o, k, v) => {
        if (Array.isArray(o)) { const n = k < 0 ? o.length + k : k; if (!(n >= 0 && n < o.length)) throw new PyError('Такого номера нет в списке'); o[n] = v; return; }
        if (o instanceof PyDict) { o.m.set(key(k), v); return; }
        throw new PyError('Сюда присвоить нельзя');
      },
      $m: async (o, name, args) => {
        if (isApi(o)) { const f = Object.hasOwn(o.$methods, name) ? o.$methods[name] : null; if (!f) throw new PyError(`У этого объекта нет команды «${name}»`); return f(...args); }
        if (Array.isArray(o)) {
          switch (name) {
            case 'append': if (o.length > 5000) throw new PyError('Список слишком большой'); o.push(args[0]); return null;
            case 'pop': return args.length ? o.splice(args[0], 1)[0] : o.pop();
            case 'insert': o.splice(args[0], 0, args[1]); return null;
            case 'remove': { const i = o.findIndex((x) => eq(x, args[0])); if (i < 0) throw new PyError('Такого значения нет в списке'); o.splice(i, 1); return null; }
            case 'index': { const i = o.findIndex((x) => eq(x, args[0])); if (i < 0) throw new PyError('Такого значения нет в списке'); return i; }
            case 'count': return o.filter((x) => eq(x, args[0])).length;
            case 'reverse': o.reverse(); return null;
            case 'sort': o.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); return null;
            default: throw new PyError(`У списка нет команды «${name}»`);
          }
        }
        if (typeof o === 'string') {
          switch (name) {
            case 'upper': return o.toUpperCase(); case 'lower': return o.toLowerCase(); case 'strip': return o.trim();
            case 'replace': return o.split(String(args[0])).join(String(args[1]));
            case 'split': return args.length ? o.split(String(args[0])) : o.split(/\s+/).filter(Boolean);
            case 'join': return (args[0] || []).map(String).join(o);
            case 'startswith': return o.startsWith(String(args[0])); case 'endswith': return o.endsWith(String(args[0]));
            case 'find': return o.indexOf(String(args[0])); case 'count': return o.split(String(args[0])).length - 1;
            default: throw new PyError(`У строки нет команды «${name}»`);
          }
        }
        if (o instanceof PyDict) {
          switch (name) {
            case 'get': return o.m.has(key(args[0])) ? o.m.get(key(args[0])) : args.length > 1 ? args[1] : null;
            case 'keys': return [...o.m.keys()]; case 'values': return [...o.m.values()]; case 'items': return [...o.m.entries()].map((e) => [e[0], e[1]]);
            case 'pop': { const v = o.m.get(key(args[0])); o.m.delete(key(args[0])); return v ?? null; }
            default: throw new PyError(`У словаря нет команды «${name}»`);
          }
        }
        throw new PyError(`Нет команды «${name}»`);
      },
      $call: async (f, args) => { if (typeof f !== 'function') throw new PyError('Это нельзя вызвать как функцию'); return f(...args); },
      $unpack: (v, n) => { if (!Array.isArray(v) || v.length !== n) throw new PyError(`Нужно ровно ${n} значения(й)`); return v; },
      $iter: (v) => { if (Array.isArray(v)) return v.slice(0, 100000); if (typeof v === 'string') return [...v]; if (v instanceof PyDict) return [...v.m.keys()]; throw new PyError('По этому нельзя перебирать'); },
      $dict: (pairs) => new PyDict(pairs.map(([k, v]) => [key(k), v])),
      $tick: async () => { if (!ctl.alive()) throw new Stop(); if (++rt.steps % 300 === 0) await ctl.tick(); }
    };
    rt.steps = 0;
    return rt;
  }
  function str(x) {
    if (x === null || x === undefined) return 'None';
    if (x === true) return 'True'; if (x === false) return 'False';
    if (typeof x === 'number') return Number.isInteger(x) ? String(x) : String(+x.toFixed(6));
    if (Array.isArray(x)) return '[' + x.map(repr).join(', ') + ']';
    if (x instanceof PyDict) return '{' + [...x.m].map(([k, v]) => repr(k) + ': ' + repr(v)).join(', ') + '}';
    if (isApi(x)) return x.$name || 'объект';
    return String(x);
  }
  const repr = (x) => (typeof x === 'string' ? `'${x}'` : str(x));

  /* ---------- встроенные функции ---------- */
  function builtins(extra = {}) {
    const mk = (name, methods, props = {}) => ({ $api: true, $name: name, $methods: methods, $props: props });
    const numArg = (x) => { if (typeof x !== 'number') throw new PyError('Нужно число'); return x; };
    const B = {
      range: (a, b, c) => { let s = 0, e = a, st = 1; if (b !== undefined) { s = a; e = b; } if (c !== undefined) st = c; if (!st) throw new PyError('Шаг не может быть 0'); const o = []; for (let i = s; st > 0 ? i < e : i > e; i += st) { if (o.length >= 100000) break; o.push(i); } return o; },
      len: (x) => { if (typeof x === 'string' || Array.isArray(x)) return x.length; if (x instanceof PyDict) return x.m.size; throw new PyError('У этого нет длины'); },
      int: (x) => { const n = typeof x === 'string' ? parseFloat(x) : Number(x); if (Number.isNaN(n)) throw new PyError('Не получилось сделать число'); return Math.trunc(n); },
      float: (x) => { const n = Number(x); if (Number.isNaN(n)) throw new PyError('Не получилось сделать число'); return n; },
      str: (x) => str(x), bool: (x) => x === true || (x !== false && x !== null && x !== undefined && x !== 0 && x !== '' && !(Array.isArray(x) && !x.length)),
      abs: (x) => Math.abs(numArg(x)), round: (x, n = 0) => { const k = 10 ** n; return Math.round(numArg(x) * k) / k; },
      min: (...a) => Math.min(...(a.length === 1 ? a[0] : a)), max: (...a) => Math.max(...(a.length === 1 ? a[0] : a)),
      sum: (a) => a.reduce((s, x) => s + x, 0),
      list: (x) => (x === undefined ? [] : [...x]), dict: () => new PyDict(),
      print: (...a) => { extra.print?.(a.map(str).join(' ')); return null; },
      sorted: (a) => [...a].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)), reversed: (a) => [...a].reverse(),
      isinstance: () => false
    };
    const math = mk('math', {
      sqrt: (x) => Math.sqrt(x), sin: (x) => Math.sin(x), cos: (x) => Math.cos(x), tan: (x) => Math.tan(x), atan2: (y, x) => Math.atan2(y, x), floor: (x) => Math.floor(x), ceil: (x) => Math.ceil(x), radians: (x) => x * Math.PI / 180, degrees: (x) => x * 180 / Math.PI, hypot: (a, b) => Math.hypot(a, b)
    }, { pi: { get: () => Math.PI } });
    const random = mk('random', {
      random: () => Math.random(), randint: (a, b) => Math.floor(a + Math.random() * (b - a + 1)), uniform: (a, b) => a + Math.random() * (b - a),
      choice: (l) => { if (!Array.isArray(l) || !l.length) throw new PyError('Нечего выбирать'); return l[Math.floor(Math.random() * l.length)]; }
    });
    return { ...B, math, random, rand: (a, b) => a + Math.random() * (b - a), mkApi: mk };
  }
  function explain(e, rt) {
    let msg = e.message || String(e);
    const m = /^v_(.+) is not defined$/.exec(msg);
    if (m) msg = `Имя «${m[1]}» не определено`;
    else if (!(e instanceof PyError)) msg = 'Что-то пошло не так в этой строке';
    return { line: e.line || rt?.line || 0, msg };
  }
  return { compile, tokenize, makeRuntime, builtins, PyError, Stop, PyDict, str, explain };
})();
if (typeof module !== 'undefined') module.exports = Py;
