(function () {
  window.Verona = window.Verona || {};

  class SynthAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastSirenTime = 0;

      // Background soundtrack loop state
      this.masterMusicGain = null;
      this.musicGain = null;
      this.romanticGain = null;
      this.distCurve = null;
      this.musicTimer = null;
      this.romanticTimer = null;
      this.currentTrack = null;
      this.musicStep = 0;
      this.romanticStep = 0;
    }

    ensure() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterMusicGain = this.ctx.createGain();
        this.masterMusicGain.gain.value = this.muted ? 0.0001 : 1.0;
        this.masterMusicGain.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.34;
        this.musicGain.connect(this.masterMusicGain);

        this.romanticGain = this.ctx.createGain();
        this.romanticGain.gain.value = 0.0001;
        this.romanticGain.connect(this.masterMusicGain);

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
      if (this.ctx && this.masterMusicGain) {
        const now = this.ctx.currentTime;
        this.masterMusicGain.gain.cancelScheduledValues(now);
        this.masterMusicGain.gain.setTargetAtTime(this.muted ? 0.0001 : 1.0, now, 0.04);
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

    // ==================== ROOM 2 DRONE & AI SWARM SFX ====================

    playMathClick() {
      this.tone('square', 780, 1080, 0.05, 0.08);
    }

    playDroneClang() {
      // Crisp metallic impact when a golf ball smacks an M12GUIs drone
      this.noise(0.08, 0.22, 2400, 'bandpass', 1100);
      this.tone('square', 640, 290, 0.11, 0.16);
      this.tone('triangle', 1180, 740, 0.14, 0.14, 0.01);
    }

    playSwarmBuzz() {
      // Electric cyber-swarm eruption buzz + rising data trill
      this.noise(0.45, 0.18, 900, 'bandpass', 3200);
      this.tone('sawtooth', 180, 620, 0.32, 0.12, 0);
      this.tone('square', 360, 940, 0.28, 0.09, 0.08);
      this.tone('sawtooth', 520, 1280, 0.25, 0.08, 0.18);
    }

    playDroneStun() {
      // High-voltage EMP crackle + descending servo shutdown whine
      this.noise(0.18, 0.22, 2800, 'highpass', 900);
      this.tone('sawtooth', 880, 140, 0.26, 0.16);
      this.tone('square', 520, 95, 0.22, 0.11, 0.04);
    }

    // ==================== ROOM 4 3D RANGE & RACETRACK SFX ====================

    playHoleClink() {
      // Metallic ring-gate drop clink when ball sails through a scoring hole
      this.tone('triangle', 880, 1320, 0.1, 0.22, 0);
      this.tone('sine', 1320, 1760, 0.14, 0.18, 0.06);
    }

    playTurfBounce(bounceNum = 1) {
      // Crisp hollow golf-ball bounce thump on the driving range fairway
      const vol = Math.max(0.06, 0.22 - bounceNum * 0.045);
      const pitch = 190 + Math.min(bounceNum, 4) * 35;
      this.tone('sine', pitch, 68, 0.09, vol);
      this.noise(0.04, vol * 0.45, 780, 'bandpass');
    }

    playRingChime(combo = 1) {
      // Rising synth chime per gold ring collected on the racetrack
      const base = 587.33 * Math.pow(1.06, Math.min(combo, 12));
      this.tone('sine', base, base * 1.5, 0.13, 0.18, 0);
      this.tone('triangle', base * 1.5, base * 2.0, 0.16, 0.12, 0.045);
    }

    playCoreShatter() {
      // Dramatic firewall core-shatter chord + sub explosion when reaching 150 pts
      this.noise(0.55, 0.28, 900, 'bandpass', 2400);
      this.tone('sine', 140, 34, 0.55, 0.3);
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      chord.forEach((f, i) => {
        this.tone('triangle', f, f * 1.02, 0.48, 0.12, i * 0.045);
      });
    }

    playSkyJump() {
      // Joyful rising arcade launch whoosh when golf ball sprouts limbs & jumps to the sky!
      this.tone('sine', 240, 980, 0.42, 0.2);
      this.tone('triangle', 480, 1460, 0.36, 0.14, 0.05);
      this.noise(0.32, 0.14, 700, 'bandpass', 2600);
    }

    playLoopWhoosh() {
      // Exhilarating 360-degree loop-de-loop rush sweep
      this.noise(0.85, 0.18, 420, 'bandpass', 2400);
      this.tone('sine', 280, 740, 0.45, 0.12, 0);
      this.tone('sine', 740, 320, 0.45, 0.12, 0.45);
    }

    // ==================== ROOM 5: VAULT TOMB PUZZLE & PAYOFF SFX ====================

    playTileSlide() {
      // Crisp cyber-slate tile click & soft metallic glide
      this.noise(0.055, 0.12, 2200, 'bandpass', 950);
      this.tone('triangle', 460, 620, 0.065, 0.12);
    }

    playTileLock() {
      // Subtle cyan lock confirmation ping when a tile lands in its solved slot
      this.tone('sine', 784, 1174.66, 0.11, 0.13);
    }

    playGlassOverride() {
      // Dramatic glass-shatter sparkle + lush override chime on solving the 3x3 puzzle
      this.noise(0.42, 0.24, 3400, 'highpass', 1400);
      this.noise(0.28, 0.16, 1800, 'bandpass', 720, 0.05);
      const sparkles = [1046.5, 1318.5, 1567.98, 2093.0, 2637.02];
      sparkles.forEach((f, idx) => {
        this.tone('sine', f, f * 1.01, 0.32, 0.11, idx * 0.045);
      });
      this.tone('triangle', 523.25, 1046.5, 0.45, 0.16, 0.02);
    }

    playDuelClash() {
      // Distant muffled golf-club clash behind thick cracked glass
      this.noise(0.06, 0.055, 1600, 'bandpass', 650);
      this.tone('triangle', 520, 290, 0.07, 0.055);
    }

    // ==================== TRACK SWITCHER & CROSSFADE ENGINE ====================

    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      if (this.romanticTimer) {
        clearInterval(this.romanticTimer);
        this.romanticTimer = null;
      }
      if (this.ctx && this.musicGain && this.romanticGain) {
        const now = this.ctx.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(0.34, now);
        this.romanticGain.gain.cancelScheduledValues(now);
        this.romanticGain.gain.setValueAtTime(0.0001, now);
      }
      this.currentTrack = null;
    }

    // ==================== ROOM 5A: UP-TEMPO 90s INDIE ROCK (~136 BPM) ====================

    startIndieRock90s() {
      if (this.currentTrack === 'indie_90s' && this.musicTimer) return;
      this.stopMusic();
      const ctx = this.ensure();
      if (!ctx && !this.ctx) return;
      if (this.ctx && this.musicGain) {
        const now = this.ctx.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(0.36, now);
      }
      this.currentTrack = 'indie_90s';
      this.musicStep = 0;

      // 136 BPM up-tempo 90s indie rock (16th-note = 110ms, 64 steps = 4 bars)
      const stepMs = 110;
      const tickStep = () => {
        if (this.currentTrack !== 'indie_90s' && this.currentTrack !== 'crossfade_romantic') return;
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.triggerIndie90sStep(this.musicStep);
        }
        this.musicStep = (this.musicStep + 1) % 64;
      };
      tickStep();
      this.musicTimer = setInterval(tickStep, stepMs);
    }

    triggerIndie90sStep(step) {
      const ctx = this.ctx;
      if (!ctx || !this.musicGain) return;
      const now = ctx.currentTime;
      const bar = Math.floor(step / 16); // 0..3: D -> A -> Bm -> G (classic anthemic 90s indie!)
      const s = step % 16;

      // Fuzzy indie chord voicings (D5/Dmaj, A5/A, Bm7, Gmaj7)
      const chords = [
        [146.83, 220.0, 293.66, 369.99],  // D major
        [110.0, 164.81, 220.0, 277.18],   // A major
        [123.47, 185.0, 246.94, 293.66],  // B minor
        [98.0, 146.83, 196.0, 246.94]     // G major
      ];

      // Bouncy melodic 90s indie bassline (8th-note driving runs!)
      const bassBars = [
        [73.42, 73.42, 73.42, 82.41, 92.5, 92.5, 110.0, 98.0],
        [110.0, 110.0, 110.0, 98.0, 92.5, 92.5, 82.41, 110.0],
        [123.47, 123.47, 123.47, 110.0, 98.0, 98.0, 92.5, 110.0],
        [98.0, 98.0, 98.0, 110.0, 123.47, 110.0, 98.0, 82.41]
      ];

      // Bright jangly 90s lead riff (Pixies / Weezer / Pavement style hook!)
      const leadBars = [
        { 0: 587.33, 3: 659.25, 6: 739.99, 8: 587.33, 12: 493.88, 14: 587.33 },
        { 0: 554.37, 2: 587.33, 6: 659.25, 10: 554.37, 12: 440.0 },
        { 0: 587.33, 3: 659.25, 6: 739.99, 10: 783.99, 12: 739.99, 14: 659.25 },
        { 0: 493.88, 4: 587.33, 6: 659.25, 8: 739.99, 12: 659.25, 14: 587.33 }
      ];

      // 1. Crunchy / Fuzzy Indie Guitar Chord Strums (driving syncopated pattern)
      const isStrum = s === 0 || s === 3 || s === 6 || s === 8 || s === 10 || s === 14;
      if (isStrum) {
        const isAccent = s === 0 || s === 8;
        const dur = isAccent ? 0.28 : 0.16;
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.distCurve;
        const bp = ctx.createBiquadFilter();
        bp.type = 'lowpass';
        bp.frequency.setValueAtTime(isAccent ? 2350 : 1750, now);
        const gg = ctx.createGain();
        gg.gain.setValueAtTime(0.001, now);
        gg.gain.linearRampToValueAtTime(isAccent ? 0.145 : 0.1, now + 0.012);
        gg.gain.exponentialRampToValueAtTime(0.001, now + dur);

        chords[bar].forEach((freq, idx) => {
          const o = ctx.createOscillator();
          o.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
          o.frequency.setValueAtTime(freq * (idx === 1 ? 1.003 : 1), now);
          const og = ctx.createGain();
          og.gain.value = idx < 2 ? 0.34 : 0.22;
          o.connect(og);
          og.connect(shaper);
          o.start(now);
          o.stop(now + dur + 0.03);
        });
        shaper.connect(bp);
        bp.connect(gg);
        gg.connect(this.musicGain);
      }

      // 2. Bouncy Melodic Bassline on 8th notes
      if (s % 2 === 0) {
        const freq = bassBars[bar][s / 2];
        const b = ctx.createOscillator();
        const bf = ctx.createBiquadFilter();
        const bg = ctx.createGain();
        b.type = 'sawtooth';
        b.frequency.setValueAtTime(freq, now);
        bf.type = 'lowpass';
        bf.frequency.value = 540;
        bg.gain.setValueAtTime(0.001, now);
        bg.gain.linearRampToValueAtTime(0.27, now + 0.012);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        b.connect(bf);
        bf.connect(bg);
        bg.connect(this.musicGain);
        b.start(now);
        b.stop(now + 0.21);
      }

      // 3. Bright Jangly Indie Lead Riff
      const lead = leadBars[bar][s];
      if (lead) {
        [lead, lead * 1.004].forEach((f, idx) => {
          const l = ctx.createOscillator();
          const hp = ctx.createBiquadFilter();
          const lg = ctx.createGain();
          l.type = idx === 0 ? 'square' : 'triangle';
          l.frequency.setValueAtTime(f, now);
          hp.type = 'bandpass';
          hp.frequency.value = 1850;
          hp.Q.value = 0.7;
          lg.gain.setValueAtTime(0.001, now);
          lg.gain.linearRampToValueAtTime(idx === 0 ? 0.085 : 0.1, now + 0.01);
          lg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
          l.connect(hp);
          hp.connect(lg);
          lg.connect(this.musicGain);
          l.start(now);
          l.stop(now + 0.3);
        });
      }

      // 4. Snappy 90s Indie Drum Groove (Kick + Snare + Driving Hi-Hat)
      if (s === 0 || s === 6 || s === 8 || s === 10 || (bar === 3 && s === 14)) {
        const k = ctx.createOscillator();
        const kg = ctx.createGain();
        k.type = 'sine';
        k.frequency.setValueAtTime(140, now);
        k.frequency.exponentialRampToValueAtTime(46, now + 0.1);
        kg.gain.setValueAtTime(0.46, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        k.connect(kg);
        kg.connect(this.musicGain);
        k.start(now);
        k.stop(now + 0.15);
      }

      if (s === 4 || s === 12 || (bar === 3 && s === 15)) {
        const dur = s === 15 ? 0.09 : 0.15;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1900;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(s === 15 ? 0.18 : 0.34, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp);
        bp.connect(sg);
        sg.connect(this.musicGain);
        src.start(now);

        const body = ctx.createOscillator();
        const bg = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(220, now);
        body.frequency.exponentialRampToValueAtTime(115, now + 0.07);
        bg.gain.setValueAtTime(0.2, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        body.connect(bg);
        bg.connect(this.musicGain);
        body.start(now);
        body.stop(now + 0.09);
      }

      if (s % 2 === 0) {
        const isCrash = bar === 0 && s === 0;
        const isOpen = s === 6 || s === 14;
        const dur = isCrash ? 0.32 : isOpen ? 0.11 : 0.045;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = isCrash ? 4800 : 7400;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(isCrash ? 0.18 : isOpen ? 0.11 : 0.08, now);
        hg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(hp);
        hp.connect(hg);
        hg.connect(this.musicGain);
        src.start(now);
      }
    }

    // ==================== ROOM 5B: WARM ROMANTIC ("LOVEY") PAYOFF SOUNDTRACK ====================

    crossfadeToRomantic() {
      const ctx = this.ensure();
      if (!ctx && !this.ctx) return;
      if (this.currentTrack === 'romantic' && this.romanticTimer) return;

      const now = this.ctx.currentTime;
      const wasPlayingIndie = !!this.musicTimer;

      // Smoothly crossfade indie/current bus DOWN over 1.5s while fading romantic bus UP!
      if (wasPlayingIndie && this.musicGain) {
        this.currentTrack = 'crossfade_romantic';
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(Math.max(0.0001, this.musicGain.gain.value), now);
        this.musicGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
        setTimeout(() => {
          if (this.currentTrack === 'crossfade_romantic') {
            if (this.musicTimer) {
              clearInterval(this.musicTimer);
              this.musicTimer = null;
            }
            this.currentTrack = 'romantic';
          }
        }, 1550);
      } else {
        this.stopMusic();
        this.currentTrack = 'romantic';
      }

      if (this.romanticGain) {
        this.romanticGain.gain.cancelScheduledValues(now);
        this.romanticGain.gain.setValueAtTime(0.0001, now);
        this.romanticGain.gain.linearRampToValueAtTime(0.42, now + 1.8);
      }

      if (this.romanticTimer) {
        clearInterval(this.romanticTimer);
        this.romanticTimer = null;
      }

      this.romanticStep = 0;
      // Gentle dreamy ~74 BPM eighth-note pulse (405ms per step, 8 steps/bar x 4 bars = 32 steps)
      const stepMs = 405;
      const tickRom = () => {
        if (this.currentTrack !== 'romantic' && this.currentTrack !== 'crossfade_romantic') return;
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.triggerRomanticStep(this.romanticStep);
        }
        this.romanticStep = (this.romanticStep + 1) % 32;
      };
      tickRom();
      this.romanticTimer = setInterval(tickRom, stepMs);
    }

    triggerRomanticStep(step) {
      const ctx = this.ctx;
      if (!ctx || !this.romanticGain) return;
      const now = ctx.currentTime;
      const bar = Math.floor(step / 8); // 0..3: Fmaj7 -> Dm9 -> Bbmaj7 -> C6/9
      const s = step % 8;

      const padChords = [
        [174.61, 220.0, 261.63, 329.63],  // Fmaj7
        [146.83, 220.0, 261.63, 329.63],  // Dm9
        [116.54, 174.61, 220.0, 293.66],  // Bbmaj7
        [130.81, 196.0, 220.0, 293.66]    // C6/9
      ];

      // Gentle dreamy bell/piano arpeggio notes
      const arpNotes = [
        [349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 523.25, 659.25],
        [293.66, 440.0, 523.25, 659.25, 587.33, 523.25, 440.0, 523.25],
        [233.08, 349.23, 440.0, 587.33, 523.25, 440.0, 349.23, 440.0],
        [261.63, 392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0]
      ];

      // Tender romantic vocal-bell top melody
      const melodyMap = [
        { 0: 659.25, 3: 698.46, 5: 659.25 },
        { 0: 587.33, 4: 523.25, 6: 440.0 },
        { 0: 587.33, 3: 659.25, 5: 587.33 },
        { 0: 523.25, 4: 587.33, 6: 659.25 }
      ];

      // 1. Soft Lush Warm Synth Pad Swell at the start of each bar
      if (s === 0) {
        const dur = 3.55;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(920, now);
        lp.frequency.linearRampToValueAtTime(1240, now + 1.6);
        lp.frequency.linearRampToValueAtTime(780, now + dur);

        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.001, now);
        pg.gain.linearRampToValueAtTime(0.18, now + 0.75);
        pg.gain.setValueAtTime(0.16, now + 2.3);
        pg.gain.exponentialRampToValueAtTime(0.001, now + dur);

        padChords[bar].forEach((freq) => {
          [-0.003, 0.003].forEach((det) => {
            const o = ctx.createOscillator();
            o.type = 'triangle';
            o.frequency.setValueAtTime(freq * (1 + det), now);
            const og = ctx.createGain();
            og.gain.value = 0.16;
            o.connect(og);
            og.connect(lp);
            o.start(now);
            o.stop(now + dur + 0.08);
          });
        });

        lp.connect(pg);
        pg.connect(this.romanticGain);

        // Warm deep heart-bass foundation
        const sub = ctx.createOscillator();
        const sg = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(padChords[bar][0] * 0.5, now);
        sg.gain.setValueAtTime(0.001, now);
        sg.gain.linearRampToValueAtTime(0.24, now + 0.45);
        sg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        sub.connect(sg);
        sg.connect(this.romanticGain);
        sub.start(now);
        sub.stop(now + dur + 0.05);
      }

      // 2. Gentle Electric-Piano / Music-Box Bell Arpeggio
      const arpFreq = arpNotes[bar][s];
      if (arpFreq) {
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const ag = ctx.createGain();
        const o2g = ctx.createGain();
        o1.type = 'sine';
        o2.type = 'triangle';
        o1.frequency.setValueAtTime(arpFreq, now);
        o2.frequency.setValueAtTime(arpFreq * 2.0, now);
        o2g.gain.value = 0.18;
        ag.gain.setValueAtTime(0.001, now);
        ag.gain.linearRampToValueAtTime(0.14, now + 0.025);
        ag.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
        o1.connect(ag);
        o2.connect(o2g);
        o2g.connect(ag);
        ag.connect(this.romanticGain);
        o1.start(now);
        o2.start(now);
        o1.stop(now + 1.2);
        o2.stop(now + 1.2);
      }

      // 3. Dreamy Tender Melody Bell
      const mel = melodyMap[bar][s];
      if (mel) {
        const m = ctx.createOscillator();
        const mg = ctx.createGain();
        m.type = 'sine';
        m.frequency.setValueAtTime(mel, now);
        mg.gain.setValueAtTime(0.001, now);
        mg.gain.linearRampToValueAtTime(0.16, now + 0.05);
        mg.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
        m.connect(mg);
        mg.connect(this.romanticGain);
        m.start(now);
        m.stop(now + 1.55);
      }
    }

    startGrungeBeat() {
      if (this.currentTrack === 'grunge' && this.musicTimer) return;
      this.stopMusic();
      const ctx = this.ensure();
      if (!ctx && !this.ctx) return;
      this.currentTrack = 'grunge';
      this.musicStep = 0;

      // 88 BPM brooding grunge groove (16th-note = 170ms)
      const stepMs = 170;
      const tickStep = () => {
        if (this.currentTrack !== 'grunge') return;
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.triggerGrungeStep(this.musicStep);
        }
        this.musicStep = (this.musicStep + 1) % 64;
      };
      tickStep();
      this.musicTimer = setInterval(tickStep, stepMs);
    }

    startMetalBeat() {
      if (this.currentTrack === 'metal' && this.musicTimer) return;
      this.stopMusic();
      const ctx = this.ensure();
      if (!ctx && !this.ctx) return;
      this.currentTrack = 'metal';
      this.musicStep = 0;

      // 150 BPM low, quick chugging cyber-metal groove (16th-note = 100ms)
      const stepMs = 100;
      const tickStep = () => {
        if (this.currentTrack !== 'metal') return;
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.triggerMetalStep(this.musicStep);
        }
        this.musicStep = (this.musicStep + 1) % 64;
      };
      tickStep();
      this.musicTimer = setInterval(tickStep, stepMs);
    }

    // ==================== ROOM 3: SOMBER CHRISTMAS ROCK OPERA (TRANS-SIBERIAN VIBE) ====================

    startRockOperaChristmas() {
      if (this.currentTrack === 'rock_opera_xmas' && this.musicTimer) return;
      this.stopMusic();
      const ctx = this.ensure();
      if (!ctx && !this.ctx) return;
      this.currentTrack = 'rock_opera_xmas';
      this.musicStep = 0;

      // Dramatic 3/4 waltz-rock-opera pulse (~132 BPM eighth-note = 225ms, 6 steps/bar x 8 bars = 48 steps)
      const stepMs = 220;
      const tickStep = () => {
        if (this.currentTrack !== 'rock_opera_xmas') return;
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.triggerRockOperaStep(this.musicStep);
        }
        this.musicStep = (this.musicStep + 1) % 48;
      };
      tickStep();
      this.musicTimer = setInterval(tickStep, stepMs);
    }

    triggerRockOperaStep(step) {
      const ctx = this.ctx;
      if (!ctx || !this.musicGain) return;
      const now = ctx.currentTime;
      const bar = Math.floor(step / 6); // 0..7 (8 bars of 3/4)
      const s = step % 6; // 0..5

      // Haunting Carol of the Bells ostinato in E minor (E5=659.25, D#5=622.25, C5=523.25, B4=493.88, A4=440, G4=392, F#4=369.99)
      const bellPattern = [659.25, 0, 622.25, 659.25, 523.25, 0];
      const highBarPattern = [
        [659.25, 0, 622.25, 659.25, 523.25, 0],
        [659.25, 0, 622.25, 659.25, 523.25, 0],
        [783.99, 0, 739.99, 659.25, 587.33, 0],
        [587.33, 0, 523.25, 493.88, 440.0, 0],
        [493.88, 0, 440.0, 493.88, 392.0, 0],
        [523.25, 0, 493.88, 523.25, 440.0, 0],
        [659.25, 0, 587.33, 523.25, 493.88, 0],
        [493.88, 0, 466.16, 493.88, 369.99, 0]
      ];
      const bellFreq = (bar < 2 ? bellPattern[s] : highBarPattern[bar][s]);

      // 1. Haunting Cathedral Chime / Bell Lead
      if (bellFreq > 0) {
        const osc = ctx.createOscillator();
        const over = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        over.type = 'sine';
        osc.frequency.setValueAtTime(bellFreq, now);
        over.frequency.setValueAtTime(bellFreq * 2.0, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.22, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        const og = ctx.createGain();
        og.gain.value = 0.25;
        osc.connect(g);
        over.connect(og);
        og.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        over.start(now);
        osc.stop(now + 0.58);
        over.stop(now + 0.58);
      }

      // 2. Somber Rock-Opera Distorted Power-Chord Swells (Em -> D -> C -> B7)
      const roots = [82.41, 82.41, 73.42, 73.42, 65.41, 65.41, 61.74, 61.74];
      if (s === 0) {
        const root = roots[bar];
        const dur = 1.25;
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.distCurve;
        const cab = ctx.createBiquadFilter();
        cab.type = 'lowpass';
        cab.frequency.value = 1280;
        const gg = ctx.createGain();
        gg.gain.setValueAtTime(0.001, now);
        gg.gain.linearRampToValueAtTime(0.16, now + 0.08);
        gg.gain.exponentialRampToValueAtTime(0.001, now + dur);

        [1, 1.498, 2].forEach((m, idx) => {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(root * m, now);
          const og = ctx.createGain();
          og.gain.value = idx === 0 ? 0.5 : idx === 1 ? 0.35 : 0.2;
          o.connect(og);
          og.connect(shaper);
          o.start(now);
          o.stop(now + dur + 0.05);
        });
        shaper.connect(cab);
        cab.connect(gg);
        gg.connect(this.musicGain);

        // Deep somber cello-bass sustain
        const cello = ctx.createOscillator();
        const cf = ctx.createBiquadFilter();
        const cg = ctx.createGain();
        cello.type = 'sawtooth';
        cello.frequency.setValueAtTime(root, now);
        cf.type = 'lowpass';
        cf.frequency.value = 280;
        cg.gain.setValueAtTime(0.001, now);
        cg.gain.linearRampToValueAtTime(0.28, now + 0.12);
        cg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        cello.connect(cf);
        cf.connect(cg);
        cg.connect(this.musicGain);
        cello.start(now);
        cello.stop(now + dur + 0.05);
      }

      // 3. Dramatic Stadium Rock-Opera Drums (Kick on 1 & 4, Snare on 3, Timpani roll)
      if (s === 0 || s === 4) {
        const k = ctx.createOscillator();
        const kg = ctx.createGain();
        k.type = 'sine';
        k.frequency.setValueAtTime(118, now);
        k.frequency.exponentialRampToValueAtTime(42, now + 0.16);
        kg.gain.setValueAtTime(0.48, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        k.connect(kg);
        kg.connect(this.musicGain);
        k.start(now);
        k.stop(now + 0.24);
      }
      if (s === 2 || (bar === 7 && s === 5)) {
        const dur = 0.22;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1300;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.32, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp);
        bp.connect(sg);
        sg.connect(this.musicGain);
        src.start(now);
      }
    }

    // ==================== ROOM 4: LIGHT POPPY 80s ALT-ROCK CHRISTMAS SONG ====================

    startPoppy80sChristmas() {
      if (this.currentTrack === 'pop_80s_xmas' && this.musicTimer) return;
      this.stopMusic();
      const ctx = this.ensure();
      if (!ctx && !this.ctx) return;
      this.currentTrack = 'pop_80s_xmas';
      this.musicStep = 0;

      // Bright upbeat 128 BPM 80s jangle-pop / alt-rock Christmas groove (16th-note = 117ms)
      const stepMs = 117;
      const tickStep = () => {
        if (this.currentTrack !== 'pop_80s_xmas') return;
        if (this.ctx && this.ctx.state === 'running' && !this.muted) {
          this.triggerPop80sXmasStep(this.musicStep);
        }
        this.musicStep = (this.musicStep + 1) % 64; // 4-bar catchy loop
      };
      tickStep();
      this.musicTimer = setInterval(tickStep, stepMs);
    }

    triggerPop80sXmasStep(step) {
      const ctx = this.ctx;
      if (!ctx || !this.musicGain) return;
      const now = ctx.currentTime;
      const bar = Math.floor(step / 16); // 0..3: C -> Am -> F -> G (classic bright 80s Christmas pop!)
      const s = step % 16;

      // Bright shimmering 80s jangle-guitar arpeggio chords
      const arpChords = [
        [261.63, 329.63, 392.0, 523.25], // C major
        [220.0, 261.63, 329.63, 440.0],  // A minor
        [174.61, 220.0, 261.63, 349.23], // F major
        [196.0, 246.94, 293.66, 392.0]   // G major
      ];
      const bassRoots = [130.81, 110.0, 87.31, 98.0];

      // Cheerful 80s holiday synth-bell melody hook
      const melodyBars = [
        { 0: 659.25, 2: 659.25, 4: 659.25, 8: 523.25, 10: 587.33, 12: 659.25 },
        { 0: 523.25, 4: 440.0, 6: 493.88, 8: 523.25, 12: 659.25 },
        { 0: 698.46, 2: 698.46, 4: 659.25, 8: 587.33, 10: 523.25, 12: 440.0 },
        { 0: 587.33, 4: 659.25, 8: 783.99, 12: 587.33, 14: 659.25 }
      ];

      // 1. Bouncy 80s Alt-Rock Dancing Bassline (8th notes with octave jump!)
      if (s % 2 === 0) {
        const root = bassRoots[bar];
        const freq = (s === 6 || s === 14) ? root * 2 : root;
        const b = ctx.createOscillator();
        const bf = ctx.createBiquadFilter();
        const bg = ctx.createGain();
        b.type = 'sawtooth';
        b.frequency.setValueAtTime(freq, now);
        bf.type = 'lowpass';
        bf.frequency.value = 620;
        bg.gain.setValueAtTime(0.001, now);
        bg.gain.linearRampToValueAtTime(0.24, now + 0.01);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        b.connect(bf);
        bf.connect(bg);
        bg.connect(this.musicGain);
        b.start(now);
        b.stop(now + 0.21);
      }

      // 2. Shimmering Chorus Jangle Guitar Arpeggio (light, bright 80s alt-rock!)
      if (s % 2 === 0) {
        const chord = arpChords[bar];
        const note = chord[(s / 2) % 4];
        [note, note * 1.005].forEach((f) => {
          const g = ctx.createOscillator();
          const hp = ctx.createBiquadFilter();
          const gg = ctx.createGain();
          g.type = 'triangle';
          g.frequency.setValueAtTime(f, now);
          hp.type = 'highpass';
          hp.frequency.value = 260;
          gg.gain.setValueAtTime(0.001, now);
          gg.gain.linearRampToValueAtTime(0.09, now + 0.012);
          gg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          g.connect(hp);
          hp.connect(gg);
          gg.connect(this.musicGain);
          g.start(now);
          g.stop(now + 0.26);
        });
      }

      // 3. Cheerful Festive 80s Synth-Bell Lead Melody
      const mel = melodyBars[bar][s];
      if (mel) {
        const m = ctx.createOscillator();
        const mg = ctx.createGain();
        m.type = 'sine';
        m.frequency.setValueAtTime(mel, now);
        mg.gain.setValueAtTime(0.001, now);
        mg.gain.linearRampToValueAtTime(0.16, now + 0.015);
        mg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        m.connect(mg);
        mg.connect(this.musicGain);
        m.start(now);
        m.stop(now + 0.36);
      }

      // 4. Upbeat 80s Pop-Rock Kick (four-on-the-floor / pop bounce)
      if (s === 0 || s === 6 || s === 8 || s === 10) {
        const k = ctx.createOscillator();
        const kg = ctx.createGain();
        k.type = 'sine';
        k.frequency.setValueAtTime(135, now);
        k.frequency.exponentialRampToValueAtTime(48, now + 0.1);
        kg.gain.setValueAtTime(0.42, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        k.connect(kg);
        kg.connect(this.musicGain);
        k.start(now);
        k.stop(now + 0.15);
      }

      // 5. Crisp 80s Gated Snare on 2 & 4
      if (s === 4 || s === 12) {
        const dur = 0.16;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1850;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.28, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp);
        bp.connect(sg);
        sg.connect(this.musicGain);
        src.start(now);
      }

      // 6. Sparkling Sleigh-Bell / Tambourine Shimmer on every 8th note!
      if (s % 2 === 0) {
        const dur = s % 4 === 2 ? 0.11 : 0.06;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 8200;
        const jg = ctx.createGain();
        jg.gain.setValueAtTime(s % 4 === 2 ? 0.14 : 0.08, now);
        jg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(hp);
        hp.connect(jg);
        jg.connect(this.musicGain);
        src.start(now);
      }
    }

    triggerMetalStep(step) {
      const ctx = this.ctx;
      if (!ctx || !this.musicGain) return;
      const now = ctx.currentTime;
      const bar = Math.floor(step / 16); // 0..3
      const s = step % 16; // 0..15

      // Low Drop-B / Phrygian Metal Chug Riff (B1=61.74, C2=65.41, D2=73.42, Eb2=77.78, F2=87.31, A1=55.00)
      const chugBars = [
        { 0: 61.74, 2: 61.74, 3: 61.74, 4: 65.41, 6: 61.74, 8: 61.74, 10: 73.42, 12: 65.41, 14: 61.74 },
        { 0: 61.74, 2: 61.74, 3: 61.74, 4: 77.78, 6: 73.42, 8: 65.41, 10: 61.74, 12: 55.0, 14: 61.74 },
        { 0: 61.74, 1: 61.74, 2: 61.74, 4: 87.31, 6: 77.78, 8: 61.74, 10: 65.41, 12: 73.42, 14: 65.41 },
        { 0: 73.42, 2: 65.41, 4: 61.74, 6: 55.0, 8: 61.74, 10: 61.74, 12: 55.0, 14: 58.27 }
      ];

      // 1. Fast Double-Kick Metal Gallop
      if (s === 0 || s === 2 || s === 3 || s === 6 || s === 8 || s === 10 || s === 11 || s === 14) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.085);
        g.gain.setValueAtTime(0.5, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.12);
      }

      // 2. Tight Aggressive Snare on 2 & 4 (steps 4 & 12) + double-hit turnaround on bar 3
      if (s === 4 || s === 12 || (bar === 3 && (s === 14 || s === 15))) {
        const dur = s >= 14 ? 0.08 : 0.14;
        const sampleCount = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) d[i] = Math.random() * 2 - 1;
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1750;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(s >= 14 ? 0.2 : 0.36, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
        nSrc.connect(bp);
        bp.connect(ng);
        ng.connect(this.musicGain);
        nSrc.start(now);

        const body = ctx.createOscillator();
        const bg = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(215, now);
        body.frequency.exponentialRampToValueAtTime(110, now + 0.065);
        bg.gain.setValueAtTime(0.24, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        body.connect(bg);
        bg.connect(this.musicGain);
        body.start(now);
        body.stop(now + 0.085);
      }

      // 3. Quick Metallic Hi-Hat / Crash on 8ths
      if (s % 2 === 0) {
        const isCrash = bar === 0 && s === 0;
        const dur = isCrash ? 0.34 : 0.04;
        const sampleCount = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) d[i] = Math.random() * 2 - 1;
        const hSrc = ctx.createBufferSource();
        hSrc.buffer = buf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = isCrash ? 4600 : 7600;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(isCrash ? 0.2 : 0.095, now);
        hg.gain.exponentialRampToValueAtTime(0.001, now + dur);
        hSrc.connect(hp);
        hp.connect(hg);
        hg.connect(this.musicGain);
        hSrc.start(now);
      }

      // 4. Low Palm-Muted Chugging Metal Guitar & Heavy Sub Bass
      const noteFreq = chugBars[bar][s];
      if (noteFreq) {
        const isAccent = s === 4 || s === 12 || s === 0;
        const dur = isAccent ? 0.22 : 0.14;
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.distCurve;
        shaper.oversample = '2x';

        // Low, dark guitar cabinet filter so it stays heavy and low-end!
        const cab = ctx.createBiquadFilter();
        cab.type = 'lowpass';
        cab.frequency.setValueAtTime(isAccent ? 1180 : 880, now);
        cab.Q.value = 1.9;

        const gtrGain = ctx.createGain();
        gtrGain.gain.setValueAtTime(0.001, now);
        gtrGain.gain.linearRampToValueAtTime(isAccent ? 0.2 : 0.15, now + 0.008);
        gtrGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        [1, 1.498].forEach((mult, idx) => {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(noteFreq * mult, now);
          const og = ctx.createGain();
          og.gain.value = idx === 0 ? 0.56 : 0.42;
          o.connect(og);
          og.connect(shaper);
          o.start(now);
          o.stop(now + dur + 0.03);
        });

        shaper.connect(cab);
        cab.connect(gtrGain);
        gtrGain.connect(this.musicGain);

        // Tight low metal bass locking the chug
        const bass = ctx.createOscillator();
        const bf = ctx.createBiquadFilter();
        const bg = ctx.createGain();
        bass.type = 'triangle';
        bass.frequency.setValueAtTime(noteFreq, now);
        bf.type = 'lowpass';
        bf.frequency.value = 260;
        bg.gain.setValueAtTime(0.001, now);
        bg.gain.linearRampToValueAtTime(0.32, now + 0.01);
        bg.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.03);
        bass.connect(bf);
        bf.connect(bg);
        bg.connect(this.musicGain);
        bass.start(now);
        bass.stop(now + dur + 0.05);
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
