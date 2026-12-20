/* Звуки игры (рисуем сами через WebAudio, файлов не нужно). Включаются и выключаются в настройках */
const Sound = (() => {
  const KEY = 'mb_sound';
  let ac = null;
  const enabled = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
  const setEnabled = (v) => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch {} };
  const VKEY = 'mb_vol';
  const volume = () => { try { const v = parseInt(localStorage.getItem(VKEY), 10); return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 70; } catch { return 70; } };
  const setVolume = (v) => { try { localStorage.setItem(VKEY, String(v)); } catch {} if (master) master.gain.value = gainOf(v); };
  const gainOf = (v) => (v / 70) ** 1.5; // 70 — как было раньше, 100 — громче, 0 — тишина
  let master = null;
  const audio = () => {
    try {
      if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = gainOf(volume()); master.connect(ac.destination); }
      if (ac.state === 'suspended') ac.resume();
      return ac;
    } catch { return null; }
  };
  // одна нота: частота, начало (сек), длина, тип волны, громкость, до какой частоты скользит
  function tone(a, f, at, len, type = 'sine', vol = 0.18, to) {
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(master || a.destination);
    o.start(t); o.stop(t + len + 0.05);
  }
  const sounds = {
    // мусор: грустное «уа-уа» вниз
    junk(a) { tone(a, 330, 0, 0.3, 'sawtooth', 0.12, 220); tone(a, 262, 0.32, 0.55, 'sawtooth', 0.12, 130); },
    // обычная: весёлый «блюп»
    common(a) { tone(a, 620, 0, 0.12, 'triangle', 0.2); tone(a, 830, 0.1, 0.2, 'triangle', 0.2); },
    // редкая: чуть лучше обычной, но рядом с ней: три ноты вверх и блеск
    rare(a) { tone(a, 620, 0, 0.12, 'triangle', 0.2); tone(a, 830, 0.1, 0.12, 'triangle', 0.2); tone(a, 1050, 0.2, 0.3, 'triangle', 0.2); tone(a, 1580, 0.32, 0.35, 'sine', 0.1); },
    // чекпоинт: две весёлые ноты, новый уровень: три и звон
    checkpoint(a) { tone(a, 784, 0, 0.14, 'triangle', 0.2); tone(a, 1175, 0.12, 0.3, 'triangle', 0.2); },
    level(a) { tone(a, 523, 0, 0.14, 'triangle', 0.2); tone(a, 659, 0.12, 0.14, 'triangle', 0.2); tone(a, 784, 0.24, 0.14, 'triangle', 0.2); tone(a, 1047, 0.36, 0.5, 'triangle', 0.22); tone(a, 2093, 0.4, 0.3, 'sine', 0.06); },
    // скример: резкий низкий удар и визг
    scare(a) { tone(a, 70, 0, 0.9, 'sawtooth', 0.4, 40); tone(a, 1500, 0, 0.5, 'square', 0.22, 300); tone(a, 220, 0.05, 0.8, 'sawtooth', 0.25, 90); },
    click(a) { tone(a, 500, 0, 0.06, 'square', 0.06); }
  };
  function play(name) {
    if (!enabled()) return;
    const a = audio();
    if (a) sounds[name]?.(a);
  }
  // на телефоне звук разрешают только после касания: разбудим при первом нажатии
  addEventListener('pointerdown', () => { if (enabled()) audio(); }, { once: true });
  // тревожная музыка: низкий пульс и вой сирены; играет, пока вызвана tense(true)
  let tenseTimer = 0, beat = 0;
  function tense(on) {
    clearInterval(tenseTimer); tenseTimer = 0;
    if (!on) return;
    const go = () => {
      if (!enabled()) return;
      const a = audio(); if (!a) return;
      tone(a, 55, 0, 0.35, 'sawtooth', 0.22, 48);
      if (beat % 2 === 0) tone(a, 110, 0.02, 0.2, 'square', 0.07, 104);
      if (beat % 8 === 0) { tone(a, 440, 0, 1.6, 'sawtooth', 0.05, 660); tone(a, 466, 0, 1.6, 'sawtooth', 0.05, 700); }
      if (beat % 8 === 4) { tone(a, 660, 0, 1.6, 'sawtooth', 0.05, 440); tone(a, 700, 0, 1.6, 'sawtooth', 0.05, 466); }
      beat++;
    };
    beat = 0; go(); tenseTimer = setInterval(go, 420);
  }
  return { play, enabled, setEnabled, volume, setVolume, tense };
})();
