// All sound is synthesized with WebAudio — no audio files. A plucked
// pentatonic market tune loops under the race, the engine tracks speed,
// drifts hiss, and every item has its own little noise.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicOn = false;
    this.step = 0;
    this.nextNoteAt = 0;
  }

  // Browsers require a user gesture before audio; call on first input.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);

    // Engine: two detuned oscillators through a lowpass, pitch follows speed.
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.4;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(g2).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Drift hiss: looped noise through a bandpass, gain follows sliding.
    const noise = this.noiseBuffer();
    this.driftSource = this.ctx.createBufferSource();
    this.driftSource.buffer = noise;
    this.driftSource.loop = true;
    this.driftFilter = this.ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass';
    this.driftFilter.frequency.value = 1400;
    this.driftFilter.Q.value = 2.2;
    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;
    this.driftSource.connect(this.driftFilter).connect(this.driftGain).connect(this.master);
    this.driftSource.start();
    this.noise = noise;
  }

  noiseBuffer() {
    const len = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    return this.muted;
  }

  // Called every frame with the player's state.
  updateEngine(speedRatio, drifting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedRatio * 175;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1500, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedRatio * 0.05 : 0, t, 0.1);
    this.driftGain.gain.setTargetAtTime(drifting && racing ? 0.11 : 0, t, 0.06);
    if (this.musicOn) this.scheduleMusic();
  }

  startMusic() {
    if (!this.ctx) return;
    this.musicOn = true;
    this.step = 0;
    this.nextNoteAt = this.ctx.currentTime + 0.06;
  }

  stopMusic() {
    this.musicOn = false;
  }

  // A bright D-major pentatonic loop: plucked melody, soft bass, shaker.
  scheduleMusic() {
    const spb = 60 / 132 / 2; // eighth notes at 132 bpm
    const melody = [
      587, 0, 740, 880, 0, 740, 587, 494, 587, 0, 587, 740, 988, 0, 880, 740,
      587, 0, 740, 880, 1175, 0, 988, 880, 740, 587, 494, 587, 0, 0, 494, 0,
    ];
    const bass = [147, 0, 0, 220, 0, 0, 196, 0, 147, 0, 0, 220, 0, 0, 247, 0];
    while (this.nextNoteAt < this.ctx.currentTime + 0.18) {
      const i = this.step % 32;
      const at = this.nextNoteAt;
      if (melody[i]) this.pluck(melody[i], at, 0.16, 0.5);
      if (i % 2 === 0 && bass[i / 2]) this.pluck(bass[i / 2], at, 0.2, 0.9, 'sine');
      if (i % 2 === 1) this.shaker(at);
      this.step++;
      this.nextNoteAt += spb;
    }
  }

  pluck(freq, at, gain, decay, type = 'triangle') {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + decay);
    osc.connect(g).connect(this.master);
    osc.start(at);
    osc.stop(at + decay + 0.05);
  }

  shaker(at) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.028, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + 0.07);
    src.connect(filter).connect(g).connect(this.master);
    src.start(at, Math.random() * 0.5);
    src.stop(at + 0.1);
  }

  tone(freq, dur = 0.15, gain = 0.16, type = 'sine', slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  burst(dur = 0.25, gain = 0.2, freq = 900, type = 'lowpass') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.3), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.05);
  }

  countdown(final) {
    this.tone(final ? 880 : 440, final ? 0.5 : 0.18, 0.2, 'square');
  }

  pickup() {
    this.tone(784, 0.12, 0.14, 'triangle');
    setTimeout(() => this.tone(1175, 0.18, 0.14, 'triangle'), 70);
  }

  itemReady() {
    this.tone(1047, 0.14, 0.15, 'triangle', 1568);
  }

  boost() {
    this.burst(0.45, 0.16, 2400, 'bandpass');
    this.tone(320, 0.4, 0.1, 'sawtooth', 880);
  }

  hit() {
    this.burst(0.35, 0.28, 700);
    this.tone(160, 0.35, 0.2, 'sine', 55);
  }

  blocked() {
    this.tone(520, 0.2, 0.16, 'triangle', 340);
  }

  explode() {
    this.burst(0.55, 0.34, 500);
    this.tone(90, 0.5, 0.26, 'sine', 40);
  }

  bump() {
    this.burst(0.12, 0.1, 900);
  }

  golden() {
    [880, 1109, 1319, 1760].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 0.13, 'triangle'), i * 80));
  }

  lap(finalLap) {
    this.tone(finalLap ? 988 : 740, 0.22, 0.16, 'square');
    setTimeout(() => this.tone(finalLap ? 1319 : 988, 0.3, 0.16, 'square'), 130);
  }

  finish() {
    [587, 740, 880, 1175, 880, 1175].forEach((f, i) =>
      setTimeout(() => this.tone(f, 0.42, 0.17, 'triangle'), i * 150));
  }

  click() {
    this.tone(660, 0.07, 0.1, 'triangle');
  }
}
