// A small lofi band in Web Audio. Notes are scheduled slightly ahead of the clock.
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export class Synth {
  start() {
    if (this.ctx) return this.ctx.resume();
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain(); this.master.gain.value = 1.15;
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 7500;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3;
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 1024;
    this.master.connect(tone).connect(comp).connect(this.analyser).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    this.noise.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });
    this.dust = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
    this.dust.getChannelData(0).forEach((_, i, a) => { a[i] = (Math.random() - 0.5) * 0.012 + (Math.random() < 0.00012 ? (Math.random() - 0.5) * 0.7 : 0); });
    return ctx.resume();
  }

  play(score, from, sideB) {
    this.stop();
    const ctx = this.ctx;
    const bus = (this.bus = ctx.createGain());
    this.wear = ctx.createBiquadFilter(); this.wear.type = 'lowpass';
    this.wear.frequency.value = sideB ? 2600 : 9000; // side B has thinner evidence, so it sounds more worn
    bus.connect(this.wear).connect(this.master);
    const echo = ctx.createDelay(1), feedback = ctx.createGain(); this.send = ctx.createGain();
    echo.delayTime.value = Math.min(0.9, score.stepSeconds * 3); feedback.gain.value = 0.32; this.send.gain.value = score.echo;
    this.send.connect(echo); echo.connect(feedback).connect(echo); echo.connect(bus);
    const dust = ctx.createBufferSource(); dust.buffer = this.dust; dust.loop = true;
    const level = ctx.createGain(); level.gain.value = sideB ? 0.55 : 0.28;
    dust.connect(level).connect(bus); dust.start(); this.dustSource = dust;
    this.score = score;
    this.zero = ctx.currentTime + 0.08 - from;
    this.next = score.notes.findIndex((n) => n.step * score.stepSeconds >= from - 0.001);
    if (this.next < 0) this.next = score.notes.length;
    this.timer = setInterval(() => this.pump(), 40);
    this.pump();
  }

  get position() { return this.score ? this.ctx.currentTime - this.zero : 0; }

  pump() {
    const { notes, stepSeconds } = this.score;
    // Background tabs slow timers to about once a second, so look further ahead there.
    const horizon = this.ctx.currentTime + (document.hidden ? 1.6 : 0.2);
    for (; this.next < notes.length; this.next++) {
      const n = notes[this.next];
      const swing = n.step % 2 ? stepSeconds * 0.16 : 0;
      const at = this.zero + n.step * stepSeconds + swing;
      if (at > horizon) break;
      if (at > this.ctx.currentTime - 0.05) this.note(n, Math.max(at, this.ctx.currentTime), n.len * stepSeconds);
    }
  }

  stop() {
    clearInterval(this.timer);
    if (this.bus) {
      const bus = this.bus, wear = this.wear, dust = this.dustSource, now = this.ctx.currentTime;
      bus.gain.setValueAtTime(1, now); bus.gain.linearRampToValueAtTime(0, now + 0.06);
      dust.stop(now + 0.1);
      setTimeout(() => { bus.disconnect(); wear.disconnect(); }, 150);
    }
    this.bus = null; this.score = null;
  }

  env(at, peak, attack, length) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + length);
    g.connect(this.bus);
    return g;
  }

  osc(type, freq, at, end, out) {
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, at);
    o.connect(out); o.start(at); o.stop(end);
    return o;
  }

  burst(at, peak, length, kind, freq) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = kind; f.frequency.value = freq;
    s.connect(f).connect(this.env(at, peak, 0.002, length)); s.start(at, 0.1, length + 0.05);
  }

  lead(kind, f, vel, at, len) {
    // [peak, attack, tail, [wave, ratio, share, length]...]
    const [peak, attack, tail, ...parts] = {
      guitar: [0.24, 0.003, Math.max(0.45, len * 1.4), ['triangle', 1, 1], ['sawtooth', 1, 0.16, 0.3], ['sine', 3, 0.2, 0.15]],
      organ: [0.14, 0.025, Math.max(0.3, len * 1.3), ['sine', 1, 1], ['sine', 2, 0.5], ['sine', 3, 0.3], ['sine', 0.5, 0.5]],
      flute: [0.2, 0.06, Math.max(0.4, len * 1.5), ['sine', 1, 1], ['triangle', 2, 0.14]],
      marimba: [0.36, 0.002, 0.45, ['sine', 1, 1], ['sine', 3.93, 0.3, 0.08]],
      music_box: [0.18, 0.002, 1.1, ['sine', 2, 1], ['sine', 5.4, 0.25, 0.25]],
    }[kind];
    const out = this.env(at, vel * peak, attack, tail);
    out.connect(this.send);
    for (const [wave, ratio, share, length = tail] of parts) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(share, at); if (length < tail) g.gain.exponentialRampToValueAtTime(0.0001, at + length);
      g.connect(out); this.osc(wave, f * ratio, at, at + length + 0.1, g);
    }
  }

  note({ midi, vel, voice }, at, len) {
    const f = hz(midi);
    if (voice === 'me' && this.score.lead !== 'epiano') this.lead(this.score.lead, f, vel, at, len);
    else if (voice === 'me') { // electric piano
      const tail = Math.max(0.5, len * 1.8), out = this.env(at, vel * 0.26, 0.006, tail);
      out.connect(this.send);
      const carrier = this.osc('sine', f, at, at + tail + 0.1, out);
      const bite = this.ctx.createGain(); bite.gain.setValueAtTime(f * 1.6 * vel, at); bite.gain.exponentialRampToValueAtTime(1, at + 0.35);
      bite.connect(carrier.frequency); this.osc('sine', f * 2, at, at + tail + 0.1, bite);
    } else if (voice === 'claude') { // glassy pluck, an octave up
      const tail = Math.max(0.3, len), out = this.env(at, vel * 0.13, 0.002, tail);
      out.connect(this.send);
      this.osc('triangle', f * 2, at, at + tail + 0.1, out); this.osc('sine', f * 6.01, at, at + 0.12, out);
    } else if (voice === 'pad') {
      const g = this.ctx.createGain(), lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 750;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vel * 0.11, at + len * 0.3); g.gain.linearRampToValueAtTime(0.0001, at + len * 1.12);
      lp.connect(g).connect(this.bus);
      for (const d of [-5, 6]) this.osc('sawtooth', f, at, at + len * 1.15, lp).detune.value = d;
    } else if (voice === 'bass') {
      this.osc('triangle', f, at, at + len + 0.2, this.env(at, vel * 0.42, 0.01, len));
    } else if (voice === 'kick') {
      this.osc('sine', 115, at, at + 0.35, this.env(at, vel * 0.7, 0.003, 0.26)).frequency.exponentialRampToValueAtTime(42, at + 0.11);
    } else if (voice === 'snare') this.burst(at, vel * 0.3, 0.13, 'bandpass', 1700);
    else this.burst(at, vel * 0.22, 0.035, 'highpass', 6500);
  }
}
