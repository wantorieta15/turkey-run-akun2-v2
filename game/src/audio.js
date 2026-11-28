// Tiny WebAudio synth: no sound files, every effect is an oscillator
// shaped in code. Created lazily on the first user gesture (browsers
// refuse audio before one), and silent in screenshot mode.

export function makeAudio() {
  const audio = { ctx: null, muted: false, master: null };

  audio.ensure = function ensure() {
    if (audio.ctx || audio.muted) return;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      audio.ctx = new Ctor();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.16;
      audio.master.connect(audio.ctx.destination);
    } catch {
      audio.ctx = null;
    }
  };

  function tone(freq, dur, type, slideTo, delay) {
    if (!audio.ctx || audio.muted) return;
    const start = audio.ctx.currentTime + (delay || 0);
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(1, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  audio.pickup = function pickup() {
    tone(880, 0.09, 'sine');
    tone(1318, 0.12, 'sine', null, 0.07);
  };
  // The combo chime climbs a step with the multiplier, so a x4 cob
  // sounds like a small win by itself.
  audio.combo = function combo(multiplier) {
    const base = 660 + multiplier * 110;
    tone(base, 0.09, 'sine');
    tone(base * 1.5, 0.12, 'sine', null, 0.06);
  };
  // Dash: a short airy whoosh, low to high and gone.
  audio.dash = function dash() {
    tone(320, 0.14, 'sawtooth', 900);
  };
  // Golden feather: a bright two-note chime, nothing like a corn pickup.
  audio.feather = function feather() {
    tone(1568, 0.12, 'triangle');
    tone(2093, 0.18, 'triangle', null, 0.08);
  };
  // Pumpkin: a warm low thump with a rising note — a life coming back.
  audio.pumpkin = function pumpkin() {
    tone(262, 0.16, 'triangle');
    tone(392, 0.2, 'triangle', null, 0.1);
  };
  audio.gobble = function gobble() {
    tone(300, 0.1, 'square', 180);
    tone(260, 0.1, 'square', 150, 0.11);
    tone(340, 0.14, 'square', 200, 0.22);
  };
  audio.hurt = function hurt() {
    tone(220, 0.25, 'sawtooth', 70);
    tone(110, 0.3, 'square', 55, 0.05);
  };
  audio.spotted = function spotted() {
    tone(1567, 0.08, 'square');
    tone(1567, 0.08, 'square', null, 0.12);
  };
  audio.levelClear = function levelClear() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'triangle', null, i * 0.09));
  };
  audio.escaped = function escaped() {
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, 0.22, 'triangle', null, i * 0.11));
  };
  audio.caught = function caught() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'sawtooth', f * 0.8, i * 0.16));
  };
  return audio;
}
