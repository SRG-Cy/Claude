// Tiny synthesized soundscape: no audio files. Everything is created on first user gesture.
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; }

  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    const c = (this.ctx = new A());
    this.master = c.createGain(); this.master.gain.value = 0.8; this.master.connect(c.destination);

    // short echo bus: gives drips, clicks and whooshes a big-hall tail
    this.fx = c.createGain(); this.fx.gain.value = 0.5;
    const delay = c.createDelay(1); delay.delayTime.value = 0.23;
    const fb = c.createGain(); fb.gain.value = 0.42;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    this.fx.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(this.master);

    const len = c.sampleRate * 3;
    this.brown = c.createBuffer(1, len, c.sampleRate);
    const d = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    this.white = c.createBuffer(1, len, c.sampleRate);
    const w = this.white.getChannelData(0);
    for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;

    // ambient bed: tunnel rumble + mains hum
    const src = c.createBufferSource(); src.buffer = this.brown; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = c.createGain(); g.gain.value = 0.5;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    for (const [freq, gain, type] of [[50, 0.03, 'sine'], [100, 0.012, 'triangle'], [150, 0.006, 'sine']]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
      const og = c.createGain(); og.gain.value = gain; o.connect(og); og.connect(this.master); o.start();
    }
    const drip = () => {
      if (this.ctx) this.tone({ f0: 2100 + Math.random() * 700, f1: 1300, dur: 0.09, gain: 0.05, wet: 1 });
      setTimeout(drip, 2500 + Math.random() * 7000);
    };
    setTimeout(drip, 3000);
  }

  _out(node, wet = 0.3) {
    node.connect(this.master);
    if (wet) { const s = this.ctx.createGain(); s.gain.value = wet; node.connect(s); s.connect(this.fx); }
  }

  tone({ f0 = 440, f1 = f0, dur = 0.15, gain = 0.1, type = 'sine', wet = 0.3, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); this._out(g, wet); o.start(t); o.stop(t + dur + 0.05);
  }

  burst({ f0 = 800, f1 = f0, q = 1, dur = 0.2, gain = 0.1, type = 'bandpass', buf = 'white', wet = 0.2, attack = 0.005, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this[buf]; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); this._out(g, wet); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  step(sprint) { this.burst({ f0: 380 + Math.random() * 120, f1: 160, q: 0.8, dur: 0.11, gain: sprint ? 0.2 : 0.14, type: 'lowpass', buf: 'brown', wet: 0.25 }); }
  plate(on) { on ? (this.tone({ f0: 520, f1: 760, dur: 0.16, gain: 0.09, type: 'triangle' }), this.burst({ f0: 2400, dur: 0.05, gain: 0.05 }))
                 : this.tone({ f0: 420, f1: 300, dur: 0.16, gain: 0.07, type: 'triangle' }); }
  gate(open) { this.burst({ f0: open ? 220 : 700, f1: open ? 900 : 180, q: 2, dur: 0.85, gain: 0.16, wet: 0.35, attack: 0.15 });
               this.tone({ f0: open ? 90 : 140, f1: open ? 140 : 70, dur: 0.8, gain: 0.07, type: 'sawtooth', wet: 0.1 }); }
  rewind() { this.burst({ f0: 3200, f1: 180, q: 3, dur: 0.5, gain: 0.18, wet: 0.5, attack: 0.02 }); this.tone({ f0: 700, f1: 80, dur: 0.5, gain: 0.08, type: 'sawtooth' }); }
  tick(urgent) { this.tone({ f0: urgent ? 1500 : 1000, dur: 0.05, gain: 0.05, type: 'square', wet: 0.1 }); }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone({ f0: f, dur: 0.5, gain: 0.08, type: 'triangle', wet: 0.6, delay: i * 0.11 })); }
  chime() { this.tone({ f0: 880, dur: 0.5, gain: 0.07, type: 'sine', wet: 0.8 }); this.tone({ f0: 660, dur: 0.7, gain: 0.07, type: 'sine', wet: 0.8, delay: 0.28 }); }
  read() { this.tone({ f0: 1200, f1: 1800, dur: 0.12, gain: 0.05, type: 'triangle' }); this.burst({ f0: 3000, dur: 0.06, gain: 0.03 }); }
  drip() { this.tone({ f0: 1700 + Math.random() * 500, f1: 900, dur: 0.07, gain: 0.04, wet: 0.9 }); }
  ghostSpawn() { this.tone({ f0: 300, f1: 900, dur: 0.3, gain: 0.05, type: 'sine', wet: 0.7 }); }
}
