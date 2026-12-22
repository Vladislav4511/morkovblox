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
    click(a) { tone(a, 500, 0, 0.06, 'square', 0.06); },
    // звуки для игр игроков
    coin(a) { tone(a, 988, 0, 0.08, 'square', 0.12); tone(a, 1319, 0.07, 0.25, 'square', 0.12); },
    jump(a) { tone(a, 260, 0, 0.25, 'square', 0.12, 900); },
    boom(a) { tone(a, 120, 0, 0.6, 'sawtooth', 0.35, 30); tone(a, 800, 0, 0.3, 'square', 0.12, 80); },
    win(a) { tone(a, 523, 0, 0.14, 'triangle', 0.2); tone(a, 659, 0.14, 0.14, 'triangle', 0.2); tone(a, 784, 0.28, 0.14, 'triangle', 0.2); tone(a, 1047, 0.42, 0.6, 'triangle', 0.22); },
    lose(a) { tone(a, 392, 0, 0.25, 'sawtooth', 0.14, 300); tone(a, 262, 0.25, 0.5, 'sawtooth', 0.14, 110); },
    pop(a) { tone(a, 700, 0, 0.09, 'sine', 0.25, 200); },
    magic(a) { for (let i = 0; i < 5; i++) tone(a, 800 + i * 260, i * 0.07, 0.25, 'sine', 0.1); },
    laser(a) { tone(a, 1800, 0, 0.3, 'sawtooth', 0.1, 200); },
    bell(a) { tone(a, 880, 0, 0.9, 'sine', 0.2); tone(a, 1760, 0, 0.6, 'sine', 0.08); },
    drum(a) { tone(a, 160, 0, 0.3, 'sine', 0.4, 60); },
    beep1(a) { tone(a, 880, 0, 0.12, 'square', 0.1); },
    beep2(a) { tone(a, 880, 0, 0.08, 'square', 0.1); tone(a, 880, 0.14, 0.08, 'square', 0.1); },
    beep3(a) { tone(a, 1760, 0, 0.1, 'square', 0.08); },
    error(a) { tone(a, 200, 0, 0.18, 'sawtooth', 0.14); tone(a, 150, 0.2, 0.3, 'sawtooth', 0.14); },
    ok(a) { tone(a, 660, 0, 0.1, 'triangle', 0.18); tone(a, 880, 0.1, 0.2, 'triangle', 0.18); },
    click2(a) { tone(a, 1200, 0, 0.03, 'square', 0.08); },
    tick(a) { tone(a, 1500, 0, 0.04, 'triangle', 0.15); },
    tock(a) { tone(a, 900, 0, 0.05, 'triangle', 0.15); },
    alarm(a) { for (let i = 0; i < 4; i++) tone(a, i % 2 ? 700 : 950, i * 0.18, 0.16, 'square', 0.1); },
    siren(a) { tone(a, 500, 0, 0.6, 'sawtooth', 0.1, 900); tone(a, 900, 0.6, 0.6, 'sawtooth', 0.1, 500); },
    whoosh(a) { tone(a, 200, 0, 0.35, 'sawtooth', 0.08, 1800); },
    boing(a) { tone(a, 300, 0, 0.5, 'sine', 0.3, 700); tone(a, 700, 0.15, 0.4, 'sine', 0.15, 250); },
    zap(a) { tone(a, 2200, 0, 0.12, 'sawtooth', 0.12, 300); tone(a, 120, 0, 0.15, 'square', 0.1); },
    power(a) { tone(a, 200, 0, 0.6, 'triangle', 0.2, 1200); },
    powerdown(a) { tone(a, 1200, 0, 0.6, 'triangle', 0.2, 150); },
    shoot(a) { tone(a, 900, 0, 0.15, 'square', 0.14, 100); tone(a, 150, 0, 0.1, 'sawtooth', 0.2, 60); },
    hit(a) { tone(a, 180, 0, 0.12, 'square', 0.3, 60); },
    punch(a) { tone(a, 120, 0, 0.2, 'sawtooth', 0.35, 40); tone(a, 400, 0, 0.05, 'square', 0.15); },
    crash(a) { tone(a, 90, 0, 0.8, 'sawtooth', 0.35, 25); tone(a, 1300, 0, 0.4, 'square', 0.12, 120); tone(a, 700, 0.05, 0.5, 'sawtooth', 0.15, 80); },
    explode2(a) { tone(a, 60, 0, 1.1, 'sawtooth', 0.4, 20); tone(a, 300, 0, 0.7, 'square', 0.15, 40); },
    splash(a) { tone(a, 900, 0, 0.25, 'sine', 0.15, 200); tone(a, 500, 0.05, 0.35, 'triangle', 0.1, 150); },
    drop(a) { tone(a, 1200, 0, 0.12, 'sine', 0.2, 500); },
    bubble(a) { tone(a, 300, 0, 0.15, 'sine', 0.2, 900); tone(a, 400, 0.12, 0.12, 'sine', 0.15, 1000); },
    chime(a) { tone(a, 1318, 0, 1, 'sine', 0.15); tone(a, 1760, 0.1, 0.9, 'sine', 0.1); },
    harp(a) { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(a, f, i * 0.09, 0.6, 'triangle', 0.14)); },
    flute(a) { tone(a, 784, 0, 0.5, 'sine', 0.2); tone(a, 988, 0.35, 0.6, 'sine', 0.2); },
    piano(a) { tone(a, 523, 0, 0.7, 'triangle', 0.25); tone(a, 1046, 0, 0.4, 'sine', 0.08); },
    organ(a) { tone(a, 262, 0, 0.8, 'square', 0.08); tone(a, 330, 0, 0.8, 'square', 0.08); tone(a, 392, 0, 0.8, 'square', 0.08); },
    fanfare(a) { [[523, 0], [523, 0.15], [523, 0.3], [659, 0.45], [523, 0.65], [659, 0.8], [784, 0.95]].forEach(([f, t]) => tone(a, f, t, 0.25, 'square', 0.1)); },
    sad(a) { tone(a, 392, 0, 0.35, 'triangle', 0.2); tone(a, 349, 0.35, 0.35, 'triangle', 0.2); tone(a, 311, 0.7, 0.7, 'triangle', 0.2); },
    spooky(a) { tone(a, 140, 0, 1.2, 'sine', 0.25, 90); tone(a, 148, 0, 1.2, 'sine', 0.25, 94); },
    ghost(a) { tone(a, 500, 0, 1, 'sine', 0.18, 900); tone(a, 900, 0.5, 0.8, 'sine', 0.12, 300); },
    growl(a) { tone(a, 90, 0, 0.7, 'sawtooth', 0.3, 60); tone(a, 95, 0, 0.7, 'square', 0.1, 55); },
    step(a) { tone(a, 110, 0, 0.07, 'sine', 0.3, 70); },
    door(a) { tone(a, 80, 0, 0.12, 'square', 0.3, 50); tone(a, 220, 0.1, 0.4, 'sawtooth', 0.06, 160); },
    ding(a) { tone(a, 1568, 0, 0.7, 'sine', 0.2); },
    jingle(a) { [1568, 1976, 1568, 2349].forEach((f, i) => tone(a, f, i * 0.06, 0.2, 'triangle', 0.1)); },
    levelup(a) { [392, 523, 659, 784, 1047].forEach((f, i) => tone(a, f, i * 0.09, 0.25, 'triangle', 0.18)); },
    heal(a) { tone(a, 600, 0, 0.3, 'sine', 0.18, 900); tone(a, 900, 0.2, 0.4, 'sine', 0.18, 1400); },
    warp(a) { tone(a, 150, 0, 0.8, 'sawtooth', 0.1, 2000); tone(a, 2000, 0.5, 0.5, 'sine', 0.1, 100); }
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
