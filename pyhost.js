/* Управляет воркером с настоящим Python. Один воркер на всю страницу: он грузится один раз и кэшируется браузером */
const PyHost = (() => {
  let worker = null, status = 'idle', handler = null, seq = 0, watch = 0, lastAt = 0, failMsg = '';
  const readyCbs = [], checks = new Map(), queue = [];
  const subs = new Set();

  function setStatus(s, msg) { status = s; failMsg = msg || ''; for (const f of subs) f(status); if (s === 'ready') { for (const f of readyCbs.splice(0)) f(); queue.splice(0).forEach((m) => worker.postMessage(m)); } }
  function ensure() {
    if (worker || status === 'failed') return;
    status = 'loading';
    try { worker = new Worker('/pyworker.js'); } catch (e) { return setStatus('failed', String(e)); }
    const give = setTimeout(() => { if (status === 'loading') fail('Python не загрузился за 90 секунд'); }, 90000);
    worker.onmessage = (e) => {
      const m = e.data; lastAt = Date.now();
      if (m.t === 'ready') { clearTimeout(give); setStatus('ready'); }
      else if (m.t === 'fail') { clearTimeout(give); fail(m.msg); }
      else if (m.t === 'py' && typeof m.s === 'string' && m.s.length < 20000) {
        let d; try { d = JSON.parse(m.s); } catch { return; }
        if (d && d.t === 'check') { const f = checks.get(d.id); if (f) { checks.delete(d.id); f(d.ok ? null : { line: +d.line || 0, msg: String(d.msg || '') }); } }
        else handler?.(d);
      }
    };
    worker.onerror = (e) => { clearTimeout(give); fail(e.message || 'ошибка воркера'); };
  }
  function fail(msg) {
    if (worker) { worker.terminate(); worker = null; }
    for (const f of checks.values()) f(undefined); checks.clear();
    setStatus('failed', msg);
  }
  function send(obj) { const m = { t: 'py', s: JSON.stringify(obj) }; if (status === 'ready') worker.postMessage(m); else if (status === 'loading') queue.push(m); }
  // сторожевой таймер: если Python завис (бесконечный цикл без пауз), воркер перезапускается
  function guard(on, onHang) {
    clearInterval(watch);
    if (!on) return;
    let pending = 0;
    watch = setInterval(() => {
      if (status !== 'ready') return;
      if (Date.now() - lastAt < 4000) { pending = 0; return; }
      send({ t: 'ping' });
      if (++pending >= 3) { clearInterval(watch); worker.terminate(); worker = null; status = 'idle'; onHang?.(); ensure(); }
    }, 2000);
  }
  return {
    ensure, send, guard,
    status: () => status, error: () => failMsg,
    onStatus: (f) => { subs.add(f); return () => subs.delete(f); },
    onReady: (f) => (status === 'ready' ? f() : readyCbs.push(f)),
    bind: (f) => { handler = f; },
    touchAlive: () => { lastAt = Date.now(); },
    // проверка кода: null — всё хорошо, {line,msg} — ошибка, undefined — Python недоступен
    check: (code) => new Promise((ok) => {
      if (status === 'failed') return ok(undefined);
      ensure(); const id = ++seq; checks.set(id, ok);
      send({ t: 'check', id, code });
      setTimeout(() => { if (checks.delete(id)) ok(undefined); }, 15000);
    })
  };
})();
