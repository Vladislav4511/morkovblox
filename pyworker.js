/* Воркер с настоящим Python (Pyodide). Живёт отдельно от страницы: у него нет ни страницы, ни паролей, ни хранилища.
   После загрузки ему отключается сеть и всё лишнее, а страница проверяет каждое его сообщение. */
const BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
const post = self.postMessage.bind(self);

function lockdown() {
  const names = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'importScripts', 'Worker', 'SharedWorker', 'indexedDB', 'caches', 'BroadcastChannel', 'Request', 'Response', 'Headers', 'Cache', 'CacheStorage', 'FileReaderSync', 'RTCPeerConnection'];
  for (let o = self; o; o = Object.getPrototypeOf(o)) {
    for (const k of names) {
      if (!Object.prototype.hasOwnProperty.call(o, k)) continue;
      try { delete o[k]; } catch { /* ничего */ }
      try { Object.defineProperty(o, k, { value: undefined, configurable: true, writable: true }); } catch { /* ничего */ }
    }
  }
  try { Object.defineProperty(self.navigator, 'serviceWorker', { value: undefined }); } catch { /* ничего */ }
}

(async () => {
  try {
    importScripts(BASE + 'pyodide.js');
    const pyodide = await loadPyodide({ indexURL: BASE });
    const src = await (await fetch('/pybridge.py')).text();
    pyodide.runPython(src);
    pyodide.globals.set('_send', (s) => post({ t: 'py', s: String(s) }));
    const onMsg = pyodide.globals.get('on_msg');
    lockdown();
    self.onmessage = (e) => {
      const m = e.data;
      if (m && m.t === 'py' && typeof m.s === 'string') {
        try { onMsg(m.s); } catch (err) { post({ t: 'fail', msg: String(err).slice(0, 300) }); }
      }
    };
    post({ t: 'ready' });
  } catch (err) {
    post({ t: 'fail', msg: String(err && err.message || err).slice(0, 300) });
  }
})();
