(function () {
  window.Verona = window.Verona || {};

  // Normalized coordinates matching room1_bg.jpg (2000x1125 ink-and-crosshatch artwork)
  const PT = {
    TEE: { u: 0.742, v: 0.314 },
    BUNKER: { u: 0.445, v: 0.505 },
    CUP: { u: 0.275, v: 0.772 },
    FLAG: { u: 0.295, v: 0.295 },
    GREEN_CENTER: { u: 0.372, v: 0.785 }
  };

  const JUMBLE_WORDS = ['CUP', 'GREEN', 'HACK', 'SWING', 'BIRDIE'];

  const DIALOGUE = {
    opening:
      "A lag o' both their houses. Clear the bunker, drop it in the cup—anything short gets swept.",
    hint:
      "Sweet-spot telemetry locked: Hold Stage 1 until the power bar hits the glowing emerald zone (~76%–84%) to clear the bunker, then release Stage 2 dead-center in the green contact band for cup-seeking spin!",
    prose:
      "If love be blind, it best agrees with night—and so does a sneaky approach shot over the sand. They've fenced this turf in neon and grudge, like the grass cares who signs the deeds. Still, fortune's a fool, and you've got one clean swing to laugh at her.",
    hackSuccess:
      "Clean breach, Netrunner! You cracked my caddie-deck. Exact hold cue unlocked on your meters—emerald power band (~1.0s hold), dead-center impact. Drop it in!",
    victory:
      "Dead center! Not even that tin-can tractor got a smell of it. Step through the glass—the balcony's waiting."
  };

  function scrambleWord(word) {
    const arr = word.split('');
    for (let tries = 0; tries < 12; tries++) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      if (arr.join('') !== word) return arr;
    }
    // Guaranteed swap fallback
    const out = word.split('');
    const t = out[0];
    out[0] = out[out.length - 1];
    out[out.length - 1] = t;
    return out;
  }

  class Room1Golf {
    constructor(gameAPI) {
      this.api = gameAPI;
      this.active = false;
      this.time = 0;

      // Assets
      this.bgImg = new Image();
      this.bgLoaded = false;
      this.bgImg.onload = () => {
        this.bgLoaded = true;
      };
      this.bgImg.src = 'room1_bg.jpg';

      // State Machine: dialogue | stage1_ready | stage1_hold | stage2_sweep | flight | tractor_sweep | victory
      this.phase = 'dialogue';
      this.hintUnlocked = false;
      this.aiHacked = false;

      // Jumble Mini-Game state
      this.jumbleActive = false;
      this.jumbleWord = '';
      this.jumbleTiles = [];
      this.jumblePicked = [];

      // Two-Stage Swing Meter State
      this.powerVal = 0; // 0..1
      this.powerDir = 1;
      this.holdDuration = 0;
      this.stage2Pos = 0.08; // 0..1 (0.5 = dead center)
      this.stage2Dir = 1;
      this.stage2Holding = false;
      this.lockedPower = 0;
      this.lockedAcc = 0.5;
      this.attempts = 0;

      // Flight & Outcome State
      this.shot = null;
      this.flagFlashTimer = 0;
      this.pipGlitchTimer = 0;
      this.fxParticles = [];
      this.floatMsgs = [];

      // Rain streaks
      this.rain = [];
      for (let i = 0; i < 95; i++) {
        this.rain.push({
          x: Math.random(),
          y: Math.random(),
          len: 0.025 + Math.random() * 0.03,
          speed: 0.65 + Math.random() * 0.5
        });
      }

      // Motorized Ground Drone Ball-Sweeper (Mini-Tractor) patrolling the green
      this.tractor = {
        u: 0.49,
        v: 0.81,
        facing: -1, // -1 left, +1 right
        patrolPhase: 0.4,
        wheelAngle: 0,
        mode: 'patrol', // patrol | chase | scoop | confused
        scoopTimer: 0,
        targetU: 0.49,
        targetV: 0.81
      };

      // DOM Cache
      this.elRoot = document.getElementById('room1-ui');
      this.elDialogue = document.getElementById('r1-dialogue');
      this.elDiagText = document.getElementById('r1-diag-text');
      this.elDiagChoices = document.getElementById('r1-diag-choices');
      this.elDiagVictory = document.getElementById('r1-diag-victory');
      this.elJumbleBox = document.getElementById('r1-jumble-box');
      this.elJumbleSlots = document.getElementById('r1-jumble-slots');
      this.elJumbleLetters = document.getElementById('r1-jumble-letters');
      this.elJumbleStatus = document.getElementById('r1-jumble-status');

      this.elSwingPanel = document.getElementById('r1-swing-panel');
      this.elSwingLabel = document.getElementById('r1-swing-label');
      this.elSwingSub = document.getElementById('r1-swing-sub');
      this.elPowerRow = document.getElementById('r1-power-row');
      this.elPowerFill = document.getElementById('r1-power-fill');
      this.elPowerSweet = document.getElementById('r1-power-sweet');
      this.elAccRow = document.getElementById('r1-acc-row');
      this.elAccSweet = document.getElementById('r1-acc-sweet');
      this.elAccNeedle = document.getElementById('r1-acc-needle');
      this.elSwingBtn = document.getElementById('r1-swing-btn');
      this.elFeedback = document.getElementById('r1-shot-feedback');

      this.elPip = document.getElementById('r1-pip');
      this.elPipCanvas = document.getElementById('r1-pip-canvas');
      this.pipCtx = this.elPipCanvas ? this.elPipCanvas.getContext('2d') : null;
      this.elPipGlitch = document.getElementById('r1-pip-glitch');
      this.elStatHang = document.getElementById('r1-stat-hang');
      this.elStatApex = document.getElementById('r1-stat-apex');
      this.elStatDist = document.getElementById('r1-stat-dist');
      this.elStatSpeed = document.getElementById('r1-stat-speed');

      this.bound = false;
      this.bindUI();
    }

    bindUI() {
      if (this.bound) return;
      this.bound = true;

      document.getElementById('r1-opt-hint').addEventListener('click', () => {
        if (!this.active) return;
        window.Verona.audio.ensure();
        window.Verona.audio.startGrungeBeat();
        window.Verona.audio.playHack();
        this.hintUnlocked = true;
        this.jumbleActive = false;
        this.elJumbleBox.classList.add('hidden');
        this.elDiagText.textContent = DIALOGUE.hint;
        this.popPortrait();
        this.updateMeterSweetSpots();
      });

      document.getElementById('r1-opt-hack').addEventListener('click', () => {
        if (!this.active) return;
        window.Verona.audio.ensure();
        window.Verona.audio.startGrungeBeat();
        window.Verona.audio.playHack();
        this.popPortrait();
        if (this.aiHacked) {
          this.elDiagText.textContent = DIALOGUE.hackSuccess;
          return;
        }
        this.startJumbleGame();
      });

      document.getElementById('r1-opt-prose').addEventListener('click', () => {
        if (!this.active) return;
        window.Verona.audio.ensure();
        window.Verona.audio.startGrungeBeat();
        window.Verona.audio.playPutt(false);
        this.jumbleActive = false;
        this.elJumbleBox.classList.add('hidden');
        this.elDiagText.textContent = DIALOGUE.prose;
        this.popPortrait();
      });

      document.getElementById('r1-btn-tee').addEventListener('click', () => {
        if (!this.active) return;
        window.Verona.audio.ensure();
        window.Verona.audio.playPutt(false);
        this.enterTeePhase();
      });

      document.getElementById('r1-btn-talk').addEventListener('click', () => {
        if (!this.active) return;
        if (this.phase === 'stage1_ready' || this.phase === 'stage1_hold') {
          this.openDialogue(this.hintUnlocked ? DIALOGUE.hint : DIALOGUE.opening);
        }
      });

      document.getElementById('r1-jumble-clear').addEventListener('click', () => {
        if (!this.jumbleActive) return;
        this.jumblePicked = [];
        this.elJumbleStatus.textContent = 'Tap letters in order to unscramble';
        this.renderJumbleUI();
      });

      document.getElementById('r1-btn-next-room').addEventListener('click', () => {
        if (!this.active) return;
        window.Verona.audio.playUnlock();
        this.api.onRoom1Complete();
      });

      // Two-stage hold/release swing button (Touch + Mouse pointer events)
      const onSwingDown = (e) => {
        if (!this.active) return;
        e.preventDefault();
        e.stopPropagation();
        window.Verona.audio.ensure();
        this.handleSwingPress();
      };
      const onSwingUp = (e) => {
        if (!this.active) return;
        e.preventDefault();
        e.stopPropagation();
        this.handleSwingRelease();
      };

      this.elSwingBtn.addEventListener('pointerdown', onSwingDown);
      const mainCanvas = document.getElementById('game2d');
      if (mainCanvas) {
        mainCanvas.addEventListener('pointerdown', (e) => {
          if (!this.active) return;
          if (this.phase === 'stage1_ready' || this.phase === 'stage2_sweep') {
            onSwingDown(e);
          }
        });
      }
      window.addEventListener('pointerup', (e) => {
        if (!this.active) return;
        if (this.phase === 'stage1_hold' || (this.phase === 'stage2_sweep' && this.stage2Holding)) {
          this.handleSwingRelease();
        }
      });

      // Keyboard support for letter jumble & Spacebar two-stage swing
      window.addEventListener('keydown', (e) => {
        if (!this.active) return;
        if (this.jumbleActive) {
          if (e.code === 'Backspace') {
            this.jumblePicked.pop();
            this.renderJumbleUI();
            return;
          }
          const ch = (e.key || '').toUpperCase();
          if (/^[A-Z]$/.test(ch)) {
            const idx = this.jumbleTiles.findIndex(
              (t, i) => t === ch && !this.jumblePicked.includes(i)
            );
            if (idx !== -1) {
              this.pickJumbleTile(idx);
            }
          }
          return;
        }
        if (e.code === 'Space' && !e.repeat) {
          if (this.phase === 'stage1_ready' || this.phase === 'stage2_sweep') {
            e.preventDefault();
            window.Verona.audio.ensure();
            this.handleSwingPress();
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        if (!this.active) return;
        if (e.code === 'Space') {
          if (this.phase === 'stage1_hold' || (this.phase === 'stage2_sweep' && this.stage2Holding)) {
            e.preventDefault();
            this.handleSwingRelease();
          }
        }
      });
    }

    mount() {
      this.active = true;
      this.time = 0;
      this.hintUnlocked = false;
      this.aiHacked = false;
      this.jumbleActive = false;
      this.attempts = 0;
      this.shot = null;
      this.flagFlashTimer = 0;
      this.pipGlitchTimer = 0;
      this.fxParticles = [];
      this.floatMsgs = [];

      this.tractor = {
        u: 0.49,
        v: 0.81,
        facing: -1,
        patrolPhase: 0.4,
        wheelAngle: 0,
        mode: 'patrol',
        scoopTimer: 0,
        targetU: 0.49,
        targetV: 0.81
      };

      this.elRoot.classList.remove('hidden');
      this.elPip.classList.add('hidden');
      this.elPipGlitch.classList.add('hidden');
      this.elFeedback.textContent = '';

      this.updateMeterSweetSpots();
      this.openDialogue(DIALOGUE.opening);
      window.Verona.audio.startGrungeBeat();
    }

    popPortrait() {
      const wrap = this.elDialogue ? this.elDialogue.querySelector('.r1-portrait-wrap') : null;
      if (!wrap) return;
      wrap.classList.remove('promo-pop');
      void wrap.offsetWidth;
      wrap.classList.add('promo-pop');
    }

    unmount() {
      this.active = false;
      this.jumbleActive = false;
      this.elRoot.classList.add('hidden');
      this.elPip.classList.add('hidden');
    }

    getPowerSweetRange() {
      // Returns [min, max] in 0..1
      if (this.aiHacked) return [0.69, 0.89];
      if (this.hintUnlocked) return [0.72, 0.86];
      return [0.74, 0.85];
    }

    getAccSweetRange() {
      // Returns [min, max] in 0..1 (centered at 0.5)
      if (this.aiHacked) return [0.38, 0.62];
      if (this.hintUnlocked) return [0.41, 0.59];
      return [0.43, 0.57];
    }

    updateMeterSweetSpots() {
      const [pMin, pMax] = this.getPowerSweetRange();
      const [aMin, aMax] = this.getAccSweetRange();
      const boosted = this.hintUnlocked || this.aiHacked;

      this.elPowerSweet.style.left = `${pMin * 100}%`;
      this.elPowerSweet.style.width = `${(pMax - pMin) * 100}%`;
      this.elPowerSweet.classList.toggle('hinted', boosted);

      this.elAccSweet.style.left = `${aMin * 100}%`;
      this.elAccSweet.style.width = `${(aMax - aMin) * 100}%`;
      this.elAccSweet.classList.toggle('hinted', boosted);
    }

    openDialogue(text) {
      this.phase = 'dialogue';
      this.jumbleActive = false;
      this.elJumbleBox.classList.add('hidden');
      this.elSwingPanel.classList.add('hidden');
      this.elDiagVictory.classList.add('hidden');
      this.elDiagChoices.classList.remove('hidden');
      this.elDialogue.classList.remove('hidden');
      this.elDiagText.textContent = text;
      document.getElementById('hud-objective-text').textContent = 'Talk to MercUI2o or Step Up to the Tee';
    }

    startJumbleGame() {
      this.jumbleActive = true;
      this.jumbleWord = JUMBLE_WORDS[Math.floor(Math.random() * JUMBLE_WORDS.length)];
      this.jumbleTiles = scrambleWord(this.jumbleWord);
      this.jumblePicked = [];
      this.elDiagText.textContent = 'AI BREACH ACTIVE — Unscramble the cyber-golf keyword to extract MercUI2o\'s exact sweet-spot telemetry:';
      this.elJumbleStatus.textContent = `Unscramble ${this.jumbleWord.length} letters`;
      this.elJumbleBox.classList.remove('hidden');
      this.renderJumbleUI();
    }

    pickJumbleTile(tileIdx) {
      if (!this.jumbleActive || this.jumblePicked.includes(tileIdx)) return;
      window.Verona.audio.playPutt(false);
      this.jumblePicked.push(tileIdx);
      this.renderJumbleUI();

      if (this.jumblePicked.length === this.jumbleWord.length) {
        const attempt = this.jumblePicked.map((i) => this.jumbleTiles[i]).join('');
        if (attempt === this.jumbleWord) {
          this.jumbleActive = false;
          this.aiHacked = true;
          this.hintUnlocked = true;
          this.api.addLuck(25);
          window.Verona.audio.playUnlock();
          this.elJumbleBox.classList.add('hidden');
          this.elDiagText.textContent = DIALOGUE.hackSuccess;
          this.updateMeterSweetSpots();
        } else {
          window.Verona.audio.playHurt();
          this.elJumbleStatus.textContent = `"${attempt}" — Access denied! Try again.`;
          setTimeout(() => {
            if (this.jumbleActive) {
              this.jumblePicked = [];
              this.renderJumbleUI();
            }
          }, 420);
        }
      }
    }

    renderJumbleUI() {
      this.elJumbleSlots.innerHTML = '';
      for (let i = 0; i < this.jumbleWord.length; i++) {
        const slot = document.createElement('span');
        slot.className = 'r1-slot' + (i < this.jumblePicked.length ? ' filled' : '');
        slot.textContent = i < this.jumblePicked.length ? this.jumbleTiles[this.jumblePicked[i]] : '_';
        this.elJumbleSlots.appendChild(slot);
      }

      this.elJumbleLetters.innerHTML = '';
      this.jumbleTiles.forEach((ch, idx) => {
        const btn = document.createElement('button');
        btn.className = 'r1-letter-tile';
        btn.textContent = ch;
        btn.disabled = this.jumblePicked.includes(idx);
        btn.addEventListener('click', () => this.pickJumbleTile(idx));
        this.elJumbleLetters.appendChild(btn);
      });
    }

    enterTeePhase(feedbackText = '') {
      this.phase = 'stage1_ready';
      this.powerVal = 0;
      this.powerDir = 1;
      this.holdDuration = 0;
      this.stage2Pos = 0.08;
      this.stage2Dir = 1;
      this.stage2Holding = false;
      this.shot = null;

      this.elDialogue.classList.add('hidden');
      this.elSwingPanel.classList.remove('hidden');
      this.elPowerRow.classList.add('active-stage');
      this.elAccRow.classList.remove('active-stage');
      this.elPowerFill.style.width = '0%';
      this.elAccNeedle.style.left = '8%';
      this.elFeedback.textContent = feedbackText;

      this.elSwingLabel.textContent = 'STAGE 1 — SWING POWER';
      this.elSwingSub.textContent = this.aiHacked
        ? 'HOLD ~1.0s & RELEASE IN GLOWING EMERALD ZONE (69%–89%)'
        : this.hintUnlocked
        ? 'HOLD & RELEASE IN THE EMERALD SWEET SPOT (72%–86%)'
        : 'HOLD & RELEASE TO CHARGE SWING SPEED OVER THE BUNKER';
      this.elSwingBtn.textContent = 'HOLD TO CHARGE POWER (SPACE)';
      this.elSwingBtn.className = 'r1-swing-cta stage1';
      this.elSwingBtn.disabled = false;

      document.getElementById('hud-objective-text').textContent = 'Sink a HOLE-IN-ONE over the Sandtrap!';
    }

    handleSwingPress() {
      window.Verona.audio.startGrungeBeat();
      if (this.phase === 'stage1_ready') {
        this.phase = 'stage1_hold';
        this.powerVal = 0;
        this.powerDir = 1;
        this.holdDuration = 0;
        this.elFeedback.textContent = '';
        this.elSwingBtn.textContent = 'RELEASE AT TARGET POWER!';
        window.Verona.audio.playBackswing();
      } else if (this.phase === 'stage2_sweep') {
        this.stage2Holding = true;
        this.elSwingBtn.textContent = 'RELEASE AT CENTER CONTACT!';
      }
    }

    handleSwingRelease() {
      if (this.phase === 'stage1_hold') {
        this.lockedPower = this.powerVal;
        this.phase = 'stage2_sweep';
        this.stage2Pos = 0.06;
        this.stage2Dir = 1;
        this.stage2Holding = false;

        this.elPowerRow.classList.remove('active-stage');
        this.elAccRow.classList.add('active-stage');
        this.elSwingLabel.textContent = 'STAGE 2 — IMPACT ACCURACY & SPIN';
        this.elSwingSub.textContent = 'HOLD & RELEASE (OR TAP) RIGHT IN THE CENTER BAND AT BALL CONTACT!';
        this.elSwingBtn.textContent = 'HOLD / RELEASE AT IMPACT (SPACE)';
        this.elSwingBtn.className = 'r1-swing-cta stage2';
        window.Verona.audio.playGolfDownswing();
      } else if (this.phase === 'stage2_sweep') {
        this.lockedAcc = this.stage2Pos;
        this.stage2Holding = false;
        this.launchShot();
      }
    }

    launchShot() {
      this.attempts++;
      this.phase = 'flight';
      this.elSwingPanel.classList.add('hidden');

      const [pMin, pMax] = this.getPowerSweetRange();
      const [aMin, aMax] = this.getAccSweetRange();

      const powerInSweet = this.lockedPower >= pMin && this.lockedPower <= pMax;
      const accInSweet = this.lockedAcc >= aMin && this.lockedAcc <= aMax;
      const isHoleInOne = powerInSweet && accInSweet;

      // Compute landing coordinates on the artwork
      let landU = PT.CUP.u;
      let landV = PT.CUP.v;
      let landZone = 'cup'; // cup | bunker | green_short | green_long | green_wide

      if (isHoleInOne) {
        landU = PT.CUP.u;
        landV = PT.CUP.v;
        landZone = 'cup';
      } else {
        // Map power (0..1) along Tee -> Bunker -> Cup -> Back Green line
        // Power ~ 0.79 maps directly to Cup distance (progress = 1.0)
        const distRatio = Math.max(0.28, Math.min(1.18, this.lockedPower / 0.79));
        const lateral = (this.lockedAcc - 0.5) * 0.42; // left/right offset

        if (distRatio < 0.76) {
          // Short — lands right in the glowing sandtrap bunker!
          landZone = 'bunker';
          landU = PT.BUNKER.u + lateral * 0.45 + (Math.random() - 0.5) * 0.04;
          landV = PT.BUNKER.v + (distRatio - 0.55) * 0.14;
        } else {
          // Reaches the putting green area, but misses the cup
          landU = PT.CUP.u + lateral * 0.55;
          landV = PT.CUP.v + (distRatio - 1.0) * 0.34;
          // Ensure misses don't visually sit on top of the exact cup center
          const dCup = Math.hypot(landU - PT.CUP.u, landV - PT.CUP.v);
          if (dCup < 0.045) {
            landU += lateral >= 0 ? 0.055 : -0.055;
          }
          // Clamp nicely onto the foreground green/apron
          landU = Math.max(0.12, Math.min(0.64, landU));
          landV = Math.max(0.66, Math.min(0.89, landV));
          landZone = distRatio > 1.06 ? 'green_long' : Math.abs(lateral) > 0.08 ? 'green_wide' : 'green_short';
        }
      }

      const carryYards = isHoleInOne ? 168 : Math.round(92 + this.lockedPower * 96);
      const speedMph = Math.round(88 + this.lockedPower * 44);
      const peakApexFt = Math.round(42 + this.lockedPower * 54);
      const flightDuration = 2.65 + this.lockedPower * 0.85;

      this.shot = {
        elapsed: 0,
        duration: flightDuration,
        isHoleInOne,
        landZone,
        landU,
        landV,
        u: PT.TEE.u,
        v: PT.TEE.v,
        arcHeight: 0,
        carryYards,
        speedMph,
        peakApexFt,
        trail: [],
        landed: false,
        bounceTimer: 0
      };

      window.Verona.audio.playGolfStrike(isHoleInOne);

      // Open PiP Flight Cam immediately!
      this.elPipGlitch.classList.add('hidden');
      this.elPip.classList.remove('hidden');
      this.elStatSpeed.textContent = `${speedMph} MPH`;
      this.elStatHang.textContent = '0.00s';
      this.elStatApex.textContent = '0 FT';
      this.elStatDist.textContent = '0 YDS';
    }

    spawnParticles(u, v, color, count = 16) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 0.06 + Math.random() * 0.18;
        this.fxParticles.push({
          u,
          v,
          vu: Math.cos(a) * s,
          vv: Math.sin(a) * s,
          r: 2 + Math.random() * 3.5,
          color,
          life: 0.45 + Math.random() * 0.4,
          maxLife: 0.85
        });
      }
    }

    addFloat(u, v, text, color = '#ffcc33') {
      this.floatMsgs.push({ u, v, text, color, life: 1.5, maxLife: 1.5 });
    }

    update(dt) {
      if (!this.active) return;
      this.time += dt;

      if (this.flagFlashTimer > 0) this.flagFlashTimer = Math.max(0, this.flagFlashTimer - dt);

      // Update rain streaks
      for (const r of this.rain) {
        r.x -= r.speed * 0.22 * dt;
        r.y += r.speed * dt;
        if (r.y > 1.05) {
          r.y = -0.05;
          r.x = Math.random() * 1.25;
        }
      }

      // Stage 1 charging
      if (this.phase === 'stage1_hold') {
        this.holdDuration += dt;
        const rate = 0.78;
        this.powerVal += this.powerDir * rate * dt;
        if (this.powerVal >= 1) {
          this.powerVal = 1;
          this.powerDir = -1;
        } else if (this.powerVal <= 0) {
          this.powerVal = 0;
          this.powerDir = 1;
        }
        this.elPowerFill.style.width = `${(this.powerVal * 100).toFixed(1)}%`;
      }

      // Stage 2 impact timing needle sweep
      if (this.phase === 'stage2_sweep') {
        // Holding slows the needle slightly for crisp precision
        const sweepRate = this.stage2Holding ? 0.62 : 1.05;
        this.stage2Pos += this.stage2Dir * sweepRate * dt;
        if (this.stage2Pos >= 0.96) {
          this.stage2Pos = 0.96;
          this.stage2Dir = -1;
        } else if (this.stage2Pos <= 0.04) {
          this.stage2Pos = 0.04;
          this.stage2Dir = 1;
        }
        this.elAccNeedle.style.left = `${(this.stage2Pos * 100).toFixed(1)}%`;
      }

      // Update Mini-Tractor Ground Sweeper
      this.updateTractor(dt);

      // Update Ball Flight & PiP Telemetry
      if (this.phase === 'flight' && this.shot) {
        const s = this.shot;
        s.elapsed += dt;
        const t = Math.min(1, s.elapsed / s.duration);

        // Smooth perspective interpolation from elevated tee to landing spot
        const easeT = t < 0.85 ? t / 0.85 : 1;
        // Parabolic height curve peaking at midpoint
        const arc = Math.sin(easeT * Math.PI);
        s.u = PT.TEE.u + (s.landU - PT.TEE.u) * easeT;
        s.v = PT.TEE.v + (s.landV - PT.TEE.v) * easeT;
        s.arcHeight = arc * 0.28;

        s.trail.push({ u: s.u, v: s.v - s.arcHeight });
        if (s.trail.length > 26) s.trail.shift();

        // Update live PiP telemetry
        const hang = Math.min(s.elapsed, s.duration * 0.85);
        const curApex = Math.round(s.peakApexFt * Math.sin(Math.min(1, easeT * 2) * (Math.PI / 2)));
        const curDist = Math.round(s.carryYards * easeT);
        const remFt = s.isHoleInOne
          ? Math.max(0, Math.round((1 - easeT) * 504))
          : Math.max(4, Math.round(Math.hypot(s.landU - PT.CUP.u, s.landV - PT.CUP.v) * 190));

        this.elStatHang.textContent = `${hang.toFixed(2)}s`;
        this.elStatApex.textContent = `${curApex} FT`;
        this.elStatDist.textContent = easeT < 0.99 ? `${curDist} YDS` : `${curDist}Y (${remFt}FT)`;

        // Render PiP Side-Profile Flight Cam
        this.drawPipCam(easeT);

        // Ball landing event!
        if (!s.landed && easeT >= 1) {
          s.landed = true;
          if (s.isHoleInOne) {
            this.triggerHoleInOne();
          } else {
            this.triggerMissAndSweep();
          }
        }
      }

      // PiP glitch close countdown
      if (this.pipGlitchTimer > 0) {
        this.pipGlitchTimer -= dt;
        if (this.pipGlitchTimer <= 0) {
          this.elPipGlitch.classList.add('hidden');
          this.elPip.classList.add('hidden');
        }
      }

      // FX particles & floating messages
      for (let i = this.fxParticles.length - 1; i >= 0; i--) {
        const p = this.fxParticles[i];
        p.life -= dt;
        p.u += p.vu * dt;
        p.v += p.vv * dt;
        if (p.life <= 0) this.fxParticles.splice(i, 1);
      }
      for (let i = this.floatMsgs.length - 1; i >= 0; i--) {
        const m = this.floatMsgs[i];
        m.life -= dt;
        m.v -= 0.04 * dt;
        if (m.life <= 0) this.floatMsgs.splice(i, 1);
      }
    }

    updateTractor(dt) {
      const tr = this.tractor;
      if (tr.mode === 'patrol') {
        tr.patrolPhase += dt * 0.72;
        const prevU = tr.u;
        // Patrol cleanly across foreground putting green oval, avoiding sitting over the cup
        tr.u = 0.43 + Math.sin(tr.patrolPhase) * 0.16;
        tr.v = 0.805 + Math.cos(tr.patrolPhase * 2) * 0.045;
        tr.facing = tr.u >= prevU ? 1 : -1;
        tr.wheelAngle += dt * 10;
      } else if (tr.mode === 'chase' && this.shot) {
        const dx = this.shot.landU - tr.u;
        const dy = this.shot.landV - tr.v;
        const d = Math.hypot(dx, dy);
        tr.facing = dx >= 0 ? 1 : -1;
        tr.wheelAngle += dt * 24;

        if (d < 0.025) {
          tr.mode = 'scoop';
          tr.scoopTimer = 0.72;
          window.Verona.audio.playGlitch();
          this.spawnParticles(this.shot.landU, this.shot.landV, '#00e5ff', 14);
          this.addFloat(tr.u, tr.v - 0.06, 'SWEPT! BACK TO TEE', '#ff9d1c');
          // Flash static glitch on PiP cam and close
          this.elPipGlitch.classList.remove('hidden');
          this.pipGlitchTimer = 0.55;
          this.shot = null;
        } else {
          const spd = 0.42;
          tr.u += (dx / d) * spd * dt;
          tr.v += (dy / d) * spd * dt;
        }
      } else if (tr.mode === 'scoop') {
        tr.scoopTimer -= dt;
        tr.wheelAngle += dt * 6;
        if (tr.scoopTimer <= 0) {
          tr.mode = 'patrol';
          const reason = this.lastMissReason || 'Missed the cup — tractor swept your ball!';
          this.enterTeePhase(reason);
        }
      } else if (tr.mode === 'confused') {
        // Halted in confusion on Hole-in-One!
      }
    }

    triggerMissAndSweep() {
      const s = this.shot;
      this.phase = 'tractor_sweep';
      if (s.landZone === 'bunker') {
        window.Verona.audio.playHurt();
        this.spawnParticles(s.landU, s.landV, '#ffcc66', 22);
        this.addFloat(s.landU, s.landV - 0.04, 'BUNKER TRAP!', '#ffcc33');
        this.lastMissReason = 'Short into the Sandtrap! Charge a bit more Stage 1 power.';
      } else {
        window.Verona.audio.playRicochet(1);
        this.spawnParticles(s.landU, s.landV, '#00f59b', 12);
        if (s.landZone === 'green_long') {
          this.addFloat(s.landU, s.landV - 0.04, 'TOO LONG!', '#ff9d1c');
          this.lastMissReason = 'Overshot the cup! Ease off Stage 1 power slightly.';
        } else if (s.landZone === 'green_wide') {
          this.addFloat(s.landU, s.landV - 0.04, 'OFF LINE!', '#ff9d1c');
          this.lastMissReason = 'Missed left/right! Release Stage 2 closer to dead center.';
        } else {
          this.addFloat(s.landU, s.landV - 0.04, 'SHORT OF CUP!', '#ff9d1c');
          this.lastMissReason = 'Just short! Aim for the emerald power band.';
        }
      }

      // Send mini-tractor zipping straight to scoop up the missed ball
      this.tractor.mode = 'chase';
      this.tractor.targetU = s.landU;
      this.tractor.targetV = s.landV;
    }

    triggerHoleInOne() {
      this.phase = 'victory';
      this.flagFlashTimer = 2.6;
      this.tractor.mode = 'confused';
      this.api.addLuck(35);
      this.api.state.ricochetHits++;

      window.Verona.audio.playCupDrop();
      window.Verona.audio.playUnlock();
      window.Verona.audio.playLuck();
      this.spawnParticles(PT.CUP.u, PT.CUP.v, '#ffcc33', 36);
      this.spawnParticles(PT.CUP.u, PT.CUP.v, '#ff2e5b', 28);
      this.addFloat(PT.CUP.u, PT.CUP.v - 0.07, '★ HOLE-IN-ONE! ★', '#ffcc33');
      this.addFloat(this.tractor.u, this.tractor.v - 0.07, '?!?', '#00e5ff');

      // Show MercUI2o's victory dialogue after brief celebration beat
      setTimeout(() => {
        if (!this.active || this.phase !== 'victory') return;
        this.elPip.classList.add('hidden');
        this.elDialogue.classList.remove('hidden');
        this.elDiagChoices.classList.add('hidden');
        this.elJumbleBox.classList.add('hidden');
        this.elDiagVictory.classList.remove('hidden');
        this.elDiagText.textContent = DIALOGUE.victory;
        this.popPortrait();
        document.getElementById('hud-objective-text').textContent = 'HOLE-IN-ONE! Proceed to Room 2';
      }, 1150);
    }

    // ==================== MAIN CANVAS RENDERER ====================

    getBgRect(w, h) {
      const imgAspect = this.bgLoaded ? this.bgImg.width / this.bgImg.height : 16 / 9;
      const viewAspect = w / h;
      let dw, dh, ox, oy;
      if (viewAspect > imgAspect) {
        dw = w;
        dh = w / imgAspect;
        ox = 0;
        oy = (h - dh) * 0.5;
      } else {
        dh = h;
        dw = h * imgAspect;
        ox = (w - dw) * 0.5;
        oy = 0;
      }
      return { ox, oy, dw, dh };
    }

    draw(ctx, w, h) {
      if (!this.active) return;
      ctx.fillStyle = '#050811';
      ctx.fillRect(0, 0, w, h);

      const bg = this.getBgRect(w, h);
      const toX = (u) => bg.ox + u * bg.dw;
      const toY = (v) => bg.oy + v * bg.dh;

      // 1. Hand-drawn Ink-and-Crosshatch Golf Hole Background Artwork
      if (this.bgLoaded) {
        ctx.drawImage(this.bgImg, bg.ox, bg.oy, bg.dw, bg.dh);
      }

      // Subtle atmospheric dark vignette so HUD & neon effects read cleanly
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(4, 7, 15, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // 2. Subtle pulsing neon glow on Cup & C ApUl@s Flag
      const cupX = toX(PT.CUP.u);
      const cupY = toY(PT.CUP.v);
      const cupPulse = 0.55 + Math.sin(this.time * 4.5) * 0.3;
      ctx.save();
      ctx.strokeStyle = this.flagFlashTimer > 0 ? '#ffcc33' : `rgba(255, 46, 91, ${cupPulse})`;
      ctx.lineWidth = this.flagFlashTimer > 0 ? 4 : 2.2;
      ctx.shadowColor = this.flagFlashTimer > 0 ? '#ffcc33' : '#ff2e5b';
      ctx.shadowBlur = this.flagFlashTimer > 0 ? 24 : 12;
      ctx.beginPath();
      ctx.ellipse(cupX, cupY, bg.dw * 0.015, bg.dh * 0.011, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Crimson/gold flare on flag banner during Hole-in-One!
      if (this.flagFlashTimer > 0) {
        const flagX = toX(PT.FLAG.u);
        const flagY = toY(PT.FLAG.v);
        const a = Math.min(1, this.flagFlashTimer);
        const fg = ctx.createRadialGradient(flagX, flagY, 4, flagX, flagY, bg.dw * 0.085);
        fg.addColorStop(0, `rgba(255, 204, 51, ${0.75 * a})`);
        fg.addColorStop(0.5, `rgba(255, 46, 91, ${0.45 * a})`);
        fg.addColorStop(1, 'rgba(255, 46, 91, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(flagX, flagY, bg.dw * 0.085, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Subtle dotted shot preview arc from distant Tee -> Cup while lining up on the tee
      if (this.phase === 'stage1_ready' || this.phase === 'stage1_hold' || this.phase === 'stage2_sweep') {
        const teeX = toX(PT.TEE.u);
        const teeY = toY(PT.TEE.v);
        const ctrlX = toX(0.49);
        const ctrlY = toY(0.22);
        ctx.save();
        ctx.strokeStyle = this.hintUnlocked ? 'rgba(0, 245, 155, 0.58)' : 'rgba(255, 204, 51, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 9]);
        ctx.lineDashOffset = -this.time * 36;
        ctx.beginPath();
        ctx.moveTo(teeX, teeY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, cupX, cupY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing ball sitting on tee
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#00f59b';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(teeX, teeY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Mini-Tractor Ground Drone Ball-Sweeper on the Putting Green
      this.drawMiniTractor(ctx, toX(this.tractor.u), toY(this.tractor.v), bg.dw);

      // 5. Active Golf Ball in Flight or Sitting on Green/Bunker
      if (this.shot && (!this.shot.landed || !this.shot.isHoleInOne)) {
        const s = this.shot;
        const bx = toX(s.u);
        const groundY = toY(s.v);
        const airY = toY(s.v - s.arcHeight);
        // Perspective size: tiny at distant tee, bigger as it nears foreground green!
        const depthScale = 0.45 + Math.max(0, Math.min(1, (s.v - 0.3) / 0.5)) * 1.0;
        const ballR = Math.max(3.5, 7.5 * depthScale * (1 + s.arcHeight * 1.4));

        // Neon flight trail
        if (s.trail.length > 1) {
          ctx.save();
          ctx.strokeStyle = s.isHoleInOne ? 'rgba(255, 204, 51, 0.8)' : 'rgba(0, 245, 155, 0.72)';
          ctx.lineWidth = Math.max(2, 4 * depthScale);
          ctx.beginPath();
          s.trail.forEach((pt, idx) => {
            const px = toX(pt.u);
            const py = toY(pt.v);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          ctx.restore();
        }

        // Ground shadow under arcing ball
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.ellipse(bx, groundY + 3, ballR * 1.05, ballR * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();

        // Glowing golf ball
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = s.isHoleInOne ? '#ffcc33' : '#00f59b';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(bx, airY, ballR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6. Slanted Midnight Rain Streaks
      ctx.save();
      ctx.strokeStyle = 'rgba(185, 225, 255, 0.24)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      for (const r of this.rain) {
        const rx = r.x * w;
        const ry = r.y * h;
        const rl = r.len * h;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - rl * 0.22, ry + rl);
      }
      ctx.stroke();
      ctx.restore();

      // 7. Particles & Floating Labels
      for (const p of this.fxParticles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(toX(p.u), toY(p.v), p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const m of this.floatMsgs) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, m.life / m.maxLife);
        ctx.font = '900 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = m.color;
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 6;
        ctx.fillText(m.text, toX(m.u), toY(m.v));
        ctx.restore();
      }
    }

    drawMiniTractor(ctx, x, y, bgW) {
      const tr = this.tractor;
      const scale = Math.max(0.75, Math.min(1.25, bgW / 1280));
      const bump = tr.mode === 'confused' ? 0 : Math.sin(tr.wheelAngle * 1.4) * 1.4;

      ctx.save();
      ctx.translate(x, y + bump);
      ctx.scale(tr.facing * scale, scale);

      // Soft ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 18, 36, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Headlight beam sweeping ahead
      if (tr.mode !== 'confused') {
        ctx.fillStyle = tr.mode === 'chase' ? 'rgba(255, 157, 28, 0.28)' : 'rgba(0, 229, 255, 0.2)';
        ctx.beginPath();
        ctx.moveTo(26, -2);
        ctx.lineTo(78, -20);
        ctx.lineTo(78, 18);
        ctx.lineTo(26, 10);
        ctx.closePath();
        ctx.fill();
      }

      // Front motorized rotating ball-sweeper scoop & roller
      ctx.fillStyle = '#182433';
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.fillRect(22, 2, 14, 14);
      ctx.strokeRect(22, 2, 14, 14);

      // Rotating bristle lines on front scoop
      ctx.strokeStyle = '#ffcc33';
      ctx.lineWidth = 1.8;
      const bristleY = 4 + ((tr.wheelAngle * 3) % 10);
      ctx.beginPath();
      ctx.moveTo(24, bristleY);
      ctx.lineTo(35, bristleY);
      ctx.stroke();

      // Mini-Tractor Body & Hood (gritty ink + C ApUl@s crimson/gold trim)
      ctx.fillStyle = '#24141d';
      ctx.strokeStyle = '#ff2e5b';
      ctx.lineWidth = 2.2;
      ctx.fillRect(-24, -10, 46, 20);
      ctx.strokeRect(-24, -10, 46, 20);

      // Cab / Drone Sensor Dome
      ctx.fillStyle = '#101b29';
      ctx.strokeStyle = '#ffcc33';
      ctx.lineWidth = 2;
      ctx.fillRect(-20, -23, 22, 13);
      ctx.strokeRect(-20, -23, 22, 13);

      // Glowing visor sensor inside cab
      ctx.fillStyle = tr.mode === 'chase' ? '#ff9d1c' : '#00e5ff';
      ctx.fillRect(-6, -19, 7, 6);

      // Roof flashing warning beacon
      const beaconOn = Math.floor(this.time * 8) % 2 === 0;
      ctx.fillStyle = tr.mode === 'confused' ? '#00e5ff' : beaconOn ? '#ffcc33' : '#ff2e5b';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(-9, -26, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Chunky Tractor Wheels (big rear tire + smaller front tire)
      const drawWheel = (wx, wy, wr) => {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.fillStyle = '#0c0f15';
        ctx.strokeStyle = '#9db4c8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, wr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.rotate(tr.wheelAngle);
        ctx.strokeStyle = '#ffcc33';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-wr * 0.65, 0);
        ctx.lineTo(wr * 0.65, 0);
        ctx.moveTo(0, -wr * 0.65);
        ctx.lineTo(0, wr * 0.65);
        ctx.stroke();
        ctx.restore();
      };
      drawWheel(-14, 12, 10.5);
      drawWheel(14, 14, 7.5);

      ctx.restore();

      // Label above tractor (upright, unflipped)
      ctx.save();
      ctx.font = 'bold 9.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = tr.mode === 'confused' ? '#ffcc33' : '#7bf2ff';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      ctx.fillText(
        tr.mode === 'confused' ? 'TRACTOR STUMPED?!' : tr.mode === 'chase' ? 'SWEEPING BALL!' : 'BALL-SWEEPER TRACTOR',
        x,
        y - 34 * scale
      );
      ctx.restore();
    }

    // ==================== PiP ZOOMED SIDE-PROFILE FLIGHT CAM ====================

    drawPipCam(progress) {
      if (!this.pipCtx || !this.elPipCanvas || !this.shot) return;
      const pctx = this.pipCtx;
      const pw = this.elPipCanvas.width;
      const ph = this.elPipCanvas.height;
      const s = this.shot;

      // Dark rainy night sky gradient
      const sky = pctx.createLinearGradient(0, 0, 0, ph);
      sky.addColorStop(0, '#070b14');
      sky.addColorStop(0.7, '#111b24');
      sky.addColorStop(1, '#1b2622');
      pctx.fillStyle = sky;
      pctx.fillRect(0, 0, pw, ph);

      // Slanted parallax rain streaks zooming past the tracked ball
      pctx.strokeStyle = 'rgba(180, 230, 255, 0.35)';
      pctx.lineWidth = 1.2;
      pctx.beginPath();
      for (let i = 0; i < 28; i++) {
        const rx = ((i * 37 - this.time * 240) % (pw + 40) + pw + 40) % (pw + 40) - 20;
        const ry = ((i * 23 + this.time * 190) % (ph + 20));
        pctx.moveTo(rx, ry);
        pctx.lineTo(rx - 7, ry + 16);
      }
      pctx.stroke();

      // Horizon & ground profile (Tee mound -> Sandtrap Bunker -> Putting Green & C ApUl@s Flag)
      const groundY = ph - 22;
      pctx.fillStyle = '#0d1917';
      pctx.beginPath();
      pctx.moveTo(0, ph);
      pctx.lineTo(0, groundY - 8);
      pctx.quadraticCurveTo(pw * 0.2, groundY - 12, pw * 0.35, groundY);
      pctx.lineTo(pw, groundY);
      pctx.lineTo(pw, ph);
      pctx.closePath();
      pctx.fill();

      // Glowing Sandtrap dip in mid-profile
      pctx.fillStyle = 'rgba(255, 200, 120, 0.45)';
      pctx.beginPath();
      pctx.ellipse(pw * 0.5, groundY + 1, 28, 6, 0, 0, Math.PI * 2);
      pctx.fill();

      // Putting green & C ApUl@s flag on right side of PiP
      const pinX = pw * 0.84;
      pctx.fillStyle = 'rgba(0, 245, 155, 0.38)';
      pctx.fillRect(pw * 0.68, groundY - 2, pw * 0.3, 4);

      pctx.strokeStyle = '#ff2e5b';
      pctx.lineWidth = 2;
      pctx.beginPath();
      pctx.moveTo(pinX, groundY);
      pctx.lineTo(pinX, groundY - 34);
      pctx.stroke();

      pctx.fillStyle = '#ff2e5b';
      pctx.beginPath();
      pctx.moveTo(pinX, groundY - 34);
      pctx.lineTo(pinX + 18, groundY - 28);
      pctx.lineTo(pinX, groundY - 22);
      pctx.closePath();
      pctx.fill();

      // Parabolic side-profile trajectory arc
      const startX = pw * 0.1;
      const endX = s.isHoleInOne
        ? pinX
        : s.landZone === 'bunker'
        ? pw * 0.5
        : s.landZone === 'green_long'
        ? pw * 0.93
        : pw * 0.75;
      const arcPeakY = Math.max(18, groundY - 22 - (s.peakApexFt / 96) * 58);

      // Draw dashed arc trajectory up to current progress
      pctx.strokeStyle = s.isHoleInOne ? 'rgba(255, 204, 51, 0.75)' : 'rgba(0, 245, 155, 0.75)';
      pctx.lineWidth = 2;
      pctx.beginPath();
      for (let step = 0; step <= 24; step++) {
        const f = (step / 24) * progress;
        const px = startX + (endX - startX) * f;
        const py = groundY - Math.sin(f * Math.PI) * (groundY - arcPeakY);
        if (step === 0) pctx.moveTo(px, py);
        else pctx.lineTo(px, py);
      }
      pctx.stroke();

      // Tracked zoomed-in dimpled golf ball
      const curX = startX + (endX - startX) * progress;
      const curY = groundY - Math.sin(progress * Math.PI) * (groundY - arcPeakY);
      pctx.save();
      pctx.fillStyle = '#ffffff';
      pctx.shadowColor = s.isHoleInOne ? '#ffcc33' : '#00f59b';
      pctx.shadowBlur = 12;
      pctx.beginPath();
      pctx.arc(curX, curY, 6, 0, Math.PI * 2);
      pctx.fill();
      // Spin highlight line
      pctx.shadowBlur = 0;
      pctx.strokeStyle = '#00e5ff';
      pctx.lineWidth = 1.4;
      pctx.beginPath();
      pctx.arc(curX, curY, 9, this.time * 12, this.time * 12 + 1.8);
      pctx.stroke();
      pctx.restore();
    }
  }

  window.Verona.Room1Golf = Room1Golf;
})();
