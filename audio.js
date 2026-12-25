(function () {
  window.Verona = window.Verona || {};

  class SynthAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastSirenTime = 0;

      // Grunge rock beat loop state
      this.musicGain = null;
      this.distCurve = null;
      this.grungeTimer = null;
      this.grungeRunning = false;
      this.grungeStep = 0;
    }

    ensure() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.muted ? 0.0001 : 0.34;
        this.musicGain.connect(this.ctx.destination);
        this.distCurve = this.makeDistortionCurve(140);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.muted) return null;
      return this.ctx;
    }

    makeDistortionCurve(amount = 120) {
      const n = 2048;
      const curve = new Float32Array(n);
      const deg = Math.PI / 180;
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
      }
      return curve;
    }

    setMuted(flag) {
      this.muted = !!flag;
      if (this.ctx && this.musicGain) {
        const now = this.ctx.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.34, now, 0.04);
      }
    }

    tone(type, freqStart, freqEnd, duration, gainPeak = 0.16, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    noise(duration, gainPeak = 0.12, filterFreq = 1200, filterType = 'bandpass', freqEnd = null, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      const sampleCount = Math.max(128, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      const now = ctx.currentTime + delay;
      filter.frequency.setValueAtTime(Math.max(40, filterFreq), now);
      if (freqEnd && freqEnd !== filterFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.02, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
    }

    // ==================== ENHANCED GOLF SWING & IMPACT SFX ====================

    playBackswing() {
      // Rising air draw & metallic shaft tension as the player charges Stage 1
      this.noise(0.24, 0.11, 320, 'bandpass', 1100);
      this.tone('sine', 160, 290, 0.2, 0.08);
    }

    playGolfDownswing() {
      // Dramatic multi-layered golf-club whip slicing through the midnight rain
      this.noise(0.26, 0.24, 420, 'bandpass', 2400);
      this.noise(0.18, 0.14, 1800, 'highpass', 550, 0.06);
      this.tone('sawtooth', 320, 95, 0.22, 0.11);
    }

    playGolfStrike(isHoleInOne = false) {
      // Crisp titanium driver/iron CRACK + resonant golf ball ping + sub punch
      this.noise(0.045, 0.3, 3200, 'highpass');
      this.tone('triangle', 980, 260, 0.09, 0.28);
      this.tone('sine', isHoleInOne ? 1680 : 1320, isHoleInOne ? 2120 : 880, 0.16, 0.16, 0.008);
      this.tone('sine', 150, 52, 0.14, 0.24);
      // Trailing air whoosh as ball rockets off the face
      this.noise(0.22, 0.14, 1500, 'bandpass', 620, 0.04);
    }

    playCupDrop() {
      // Classic hollow golf-cup rattle: clack -> rattle -> drop!
      this.tone('triangle', 740, 520, 0.06, 0.22, 0);
      this.tone('triangle', 920, 610, 0.055, 0.18, 0.075);
      this.tone('sine', 420, 210, 0.12, 0.2, 0.14);
      this.noise(0.06, 0.12, 1900, 'bandpass', 1100, 0.07);
    }

    playPutt(isCrit = false) {
      this.tone('triangle', isCrit ? 660 : 450, isCrit ? 220 : 150, 0.11, isCrit ? 0.24 : 0.17);
      this.tone('sine', isCrit ? 1240 : 820, isCrit ? 1820 : 540, 0.08, 0.11, 0.01);
    }

    playRicochet(bounce = 1) {
      const base = 560 + Math.min(bounce, 5) * 180;
      this.tone('sine', base, base * 1.38, 0.12, 0.16);
      this.tone('triangle', base * 0.5, base * 0.75, 0.09, 0.08);
    }

    playSwing() {
      // Punchy cyber-driver air whip for 2D/3D melee swings
      this.noise(0.2, 0.2, 520, 'bandpass', 2100);
      this.tone('sawtooth', 290, 88, 0.16, 0.13);
    }

    playHack() {
      this.tone('square', 440, 880, 0.08, 0.08, 0);
      this.tone('square', 660, 1320, 0.09, 0.08, 0.05);
      this.tone('sine', 990, 1760, 0.14, 0.1, 0.1);
    }

    playLuck() {
      this.tone('sine', 220, 90, 0.35, 0.18, 0);
      this.tone('triangle', 523.25, 1046.5, 0.28, 0.12, 0.04);
      this.tone('sine', 783.99, 1567.98, 0.32, 0.11, 0.09);
    }

    playHit(armored = false) {
      if (armored) {
        this.tone('square', 300, 170, 0.08, 0.11);
      } else {
        this.tone('sawtooth', 220, 80, 0.1, 0.14);
      }
    }

    playHurt() {
      this.tone('sawtooth', 160, 55, 0.18, 0.2);
      this.noise(0.12, 0.14, 520);
    }

    playExplosion() {
      this.noise(0.32, 0.22, 420);
      this.tone('sine', 130, 35, 0.35, 0.24);
    }

    playDash() {
      this.noise(0.16, 0.12, 2200);
      this.tone('sine', 340, 720, 0.12, 0.09);
    }

    playUnlock() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        this.tone('triangle', f, f, 0.16, 0.12, idx * 0.065);
      });
    }

    playGlitch() {
      this.noise(0.45, 0.18, 1800);
      this.tone('sawtooth', 140, 880, 0.15, 0.1, 0.05);
      this.tone('square', 720, 110, 0.22, 0.1, 0.2);
    }

    playSiren() {
      const now = performance.now();
      if (now - this.lastSirenTime < 2200) return;
      this.lastSirenTime = now;
      this.tone('sine', 520, 780, 0.45, 0.055, 0);
      this.tone('sine', 780, 480, 0.45, 0.055, 0.46);
    }

    // ==================== BROODING GRUNGE ROCK BEAT LOOP ====================

    startGrungeBeat() {
      if (this.grungeRunning) return;
      const ctx = this.ensure();
      if (!ctx && !this.ctx) return;
      this.grungeRunning = true;
      this.grungeStep = 0;

      // 88 BPM brooding grunge groove (eighth-note step = 340ms, 16th-note = 170ms)
      const stepMs = 170;
      const tickStep = () => {
        if (!this.grungeRunning) return;
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.triggerGrungeStep(this.grungeStep);
        }
        this.grungeStep = (this.grungeStep + 1) % 64; // 4-bar cycle (16 sixteenths per bar)
      };
      tickStep();
      this.grungeTimer = setInterval(tickStep, stepMs);
    }

    stopGrungeBeat() {
      this.grungeRunning = false;
      if (this.grungeTimer) {
        clearInterval(this.grungeTimer);
        this.grungeTimer = null;
      }
    }

    triggerGrungeStep(step) {
      const ctx = this.ctx;
      if (!ctx || !this.musicGain) return;
      const now = ctx.currentTime;
      const bar = Math.floor(step / 16); // 0..3
      const s = step % 16; // 0..15

      // Heavy brooding Drop-D Grunge Riff (frequencies in Hz: D2=73.42, F2=87.31, G2=98.00, C2=65.41, Bb1=58.27, A1=55.00)
      const riffByBar = [
        { 0: 73.42, 3: 73.42, 6: 87.31, 10: 98.0, 14: 87.31 },
        { 0: 73.42, 3: 73.42, 6: 65.41, 10: 58.27, 13: 55.0 },
        { 0: 73.42, 3: 73.42, 6: 87.31, 8: 98.0, 12: 110.0 },
        { 0: 87.31, 4: 65.41, 8: 58.27, 12: 55.0 }
      ];

      // 1. Heavy Punchy Kick Drum
      if (s === 0 || s === 6 || s === 8 || s === 14 || (bar === 3 && s === 10)) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(128, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
        g.gain.setValueAtTime(0.55, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.21);
      }

      // 2. Raw Crunchy Grunge Snare on 2 & 4 (steps 4 & 12) + ghost fill on bar 3 step 15
      if (s === 4 || s === 12 || (bar === 3 && s === 15)) {
        const isGhost = s === 15;
        const dur = isGhost ? 0.11 : 0.2;
        const sampleCount = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) d[i] = Math.random() * 2 - 1;
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1450;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(isGhost ? 0.18 : 0.38, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
        nSrc.connect(bp);
        bp.connect(ng);
        ng.connect(this.musicGain);
        nSrc.start(now);

        // Snare body thwack
        const body = ctx.createOscillator();
        const bg = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(195, now);
        body.frequency.exponentialRampToValueAtTime(105, now + 0.09);
        bg.gain.setValueAtTime(isGhost ? 0.12 : 0.28, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        body.connect(bg);
        bg.connect(this.musicGain);
        body.start(now);
        body.stop(now + 0.12);
      }

      // 3. Trashy Grunge Hi-Hat / Open Crash on 8ths
      if (s % 2 === 0) {
        const isCrash = bar === 0 && s === 0;
        const dur = isCrash ? 0.42 : s === 6 || s === 14 ? 0.12 : 0.05;
        const sampleCount = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) d[i] = Math.random() * 2 - 1;
        const hSrc = ctx.createBufferSource();
        hSrc.buffer = buf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = isCrash ? 4200 : 6800;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(isCrash ? 0.22 : 0.11, now);
        hg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        hSrc.connect(hp);
        hp.connect(hg);
        hg.connect(this.musicGain);
        hSrc.start(now);
      }

      // 4. Distorted Drop-D Power-Chord Guitar + Fuzzy Sub Bass
      const noteFreq = riffByBar[bar][s];
      if (noteFreq) {
        const dur = s === 12 || s === 10 || s === 0 ? 0.56 : 0.4;
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.distCurve;
        shaper.oversample = '2x';

        const cab = ctx.createBiquadFilter();
        cab.type = 'lowpass';
        cab.frequency.setValueAtTime(1380, now);
        cab.Q.value = 1.6;

        const gtrGain = ctx.createGain();
        gtrGain.gain.setValueAtTime(0.001, now);
        gtrGain.gain.linearRampToValueAtTime(0.18, now + 0.018);
        gtrGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        // Power chord: Root + Perfect Fifth (1.498x) + slightly detuned octave grit
        [1, 1.498, 2.006].forEach((mult, idx) => {
          const o = ctx.createOscillator();
          o.type = idx === 2 ? 'square' : 'sawtooth';
          o.frequency.setValueAtTime(noteFreq * mult, now);
          const og = ctx.createGain();
          og.gain.value = idx === 0 ? 0.5 : idx === 1 ? 0.36 : 0.18;
          o.connect(og);
          og.connect(shaper);
          o.start(now);
          o.stop(now + dur + 0.04);
        });

        shaper.connect(cab);
        cab.connect(gtrGain);
        gtrGain.connect(this.musicGain);

        // Deep fuzzy bassline locking the low end
        const bass = ctx.createOscillator();
        const bassFilter = ctx.createBiquadFilter();
        const bassGain = ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(noteFreq, now);
        bassFilter.type = 'lowpass';
        bassFilter.frequency.value = 320;
        bassGain.gain.setValueAtTime(0.001, now);
        bassGain.gain.linearRampToValueAtTime(0.32, now + 0.02);
        bassGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.06);
        bass.connect(bassFilter);
        bassFilter.connect(bassGain);
        bassGain.connect(this.musicGain);
        bass.start(now);
        bass.stop(now + dur + 0.08);
      }
    }
  }

  window.Verona.audio = new SynthAudio();
})();
