/* Synthesized sound effects with WebAudio, so the project needs no audio assets. */
(function () {
  'use strict';
  let ctx = null;
  const Snd = { on: localStorage.getItem('speedo-mute') !== '1' };

  function ac() {
    if (!Snd.on) return null;
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, dur, type, vol, when, slideTo) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, when) {
    const a = ac(); if (!a) return;
    const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1800;
    g.gain.value = vol || 0.15; s.buffer = buf;
    s.connect(f).connect(g).connect(a.destination);
    s.start(a.currentTime + (when || 0));
  }

  Snd.click = () => tone(660, 0.08, 'triangle', 0.08);
  Snd.dice = () => { for (let i = 0; i < 7; i++) noise(0.06, 0.12, i * 0.14); tone(180, 0.2, 'square', 0.03, 1.0); };
  Snd.rev = (dur) => tone(90, dur || 0.6, 'sawtooth', 0.07, 0, 420);
  Snd.cash = (up) => up ? (tone(880, 0.1, 'square', 0.06), tone(1320, 0.18, 'square', 0.06, 0.09))
                        : (tone(520, 0.12, 'square', 0.06), tone(330, 0.2, 'square', 0.06, 0.1));
  Snd.card = () => { tone(500, 0.1, 'triangle', 0.1); tone(750, 0.16, 'triangle', 0.1, 0.1); };
  Snd.siren = () => { for (let i = 0; i < 6; i++) tone(i % 2 ? 700 : 950, 0.22, 'sawtooth', 0.07, i * 0.25); };
  Snd.slam = () => { noise(0.25, 0.3); tone(70, 0.3, 'square', 0.15, 0, 40); };
  Snd.win = () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, i * 0.12));
  Snd.turn = () => { tone(740, 0.1, 'sine', 0.1); tone(988, 0.16, 'sine', 0.1, 0.1); };
  Snd.toggle = () => { Snd.on = !Snd.on; localStorage.setItem('speedo-mute', Snd.on ? '0' : '1'); return Snd.on; };

  window.Snd = Snd;
})();
