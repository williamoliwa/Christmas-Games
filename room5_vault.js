(function () {
  window.Verona = window.Verona || {};

  // ==================== ROOM 5: THE VAULT TOMB (FINAL PAYOFF) ====================
  // Narrative & Visual Sliding-Tile Hacking Puzzle Climax (Zero Golfing Mechanics)
  // - Full-screen 434f1c23.jpeg vault hall + sedative vignette & edge-blur pulse
  // - Live slow-motion duel behind the cracked glass: 4af254f3.png (R0M3O) vs d664d80d.png (Tybalt)
  // - Up-tempo 90s Indie Rock during hacking -> smooth crossfade to warm Romantic ("lovey") track on solve
  // - 3x3 mathematically solvable biometric crest sliding-tile puzzle + 60s sedative countdown
  // - Payoff reveal of hand-drawn romeojuliet.jpg + Final Choice (Expose Both Families / Fake Their Deaths)

  class Room5Vault {
    constructor(api) {
      this.api = api;
      this.active = false;
      this.phase = 'puzzle'; // 'puzzle' | 'timeout' | 'payoff'

      // Artwork assets
      this.bgImg = new Image();
      this.bgLoaded = false;
      this.bgImg.onload = () => { this.bgLoaded = true; };
      this.bgImg.src = '434f1c23.jpeg';

      this.romeoImg = new Image();
      this.romeoLoaded = false;
      this.romeoImg.onload = () => { this.romeoLoaded = true; };
      this.romeoImg.src = '4af254f3.png';

      this.tybaltImg = new Image();
      this.tybaltLoaded = false;
      this.tybaltImg.onload = () => { this.tybaltLoaded = true; };
      this.tybaltImg.src = 'd664d80d.png';

      // Animation & duel timers
      this.time = 0;
      this.duelTime = 0;
      this.duelPaused = false;
      this.lastClashCycle = -1;
      this.sparks = [];
      this.clashFlash = 0;
      this.hallDim = 0;

      // Sedative countdown (60s generous tension timer)
      this.maxTime = 60.0;
      this.timeLeft = 60.0;

      // 3x3 Sliding-Tile Puzzle state (0..7 = tiles, 8 = empty slot)
      this.board = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      this.initialBoard = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      this.moveCount = 0;
      this.crestDataUrl = null;

      // DOM refs
      this.elRoot = document.getElementById('room5-ui');
      this.elSedativeBlur = document.getElementById('r5-sedative-blur');
      this.elPuzzlePanel = document.getElementById('r5-puzzle-panel');
      this.elTimerFill = document.getElementById('r5-timer-fill');
      this.elTimerVal = document.getElementById('r5-timer-val');
      this.elGrid = document.getElementById('r5-tile-grid');
      this.elMoves = document.getElementById('r5-moves');
      this.elResetBtn = document.getElementById('r5-btn-reset');
      this.elPreviewImg = document.getElementById('r5-crest-preview');
      this.elTimeoutModal = document.getElementById('r5-timeout-modal');
      this.elRetryBtn = document.getElementById('r5-btn-retry');
      this.elPayoffOverlay = document.getElementById('r5-payoff-overlay');
      this.elChoiceBtns = document.querySelectorAll('.r5-choice-btn');

      this.crestDataUrl = this.generateBiometricCrestDataUrl();
      if (this.elPreviewImg && this.crestDataUrl) {
        this.elPreviewImg.src = this.crestDataUrl;
      }

      this.bindEvents();
    }

    bindEvents() {
      if (this.elResetBtn) {
        this.elResetBtn.addEventListener('click', () => {
          if (!this.active || this.phase !== 'puzzle') return;
          window.Verona.audio.ensure();
          window.Verona.audio.playHack();
          this.board = this.initialBoard.slice();
          this.moveCount = 0;
          this.renderTiles();
        });
      }

      if (this.elRetryBtn) {
        this.elRetryBtn.addEventListener('click', () => {
          if (!this.active) return;
          window.Verona.audio.ensure();
          window.Verona.audio.playHack();
          this.startPuzzleAttempt(true);
        });
      }

      this.elChoiceBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!this.active || this.phase !== 'payoff') return;
          const choice = btn.dataset.choice;
          if (this.api.onRoom5Choice) {
            this.api.onRoom5Choice(choice);
          }
        });
      });

      // Desktop keyboard arrow / WASD support for sliding adjacent tiles
      window.addEventListener('keydown', (e) => {
        if (!this.active || this.phase !== 'puzzle') return;
        const emptyIdx = this.board.indexOf(8);
        const er = Math.floor(emptyIdx / 3);
        const ec = emptyIdx % 3;
        let tr = er;
        let tc = ec;
        if (e.code === 'ArrowUp' || e.code === 'KeyW') tr = er + 1;
        else if (e.code === 'ArrowDown' || e.code === 'KeyS') tr = er - 1;
        else if (e.code === 'ArrowLeft' || e.code === 'KeyA') tc = ec + 1;
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') tc = ec - 1;
        else return;

        if (tr >= 0 && tr < 3 && tc >= 0 && tc < 3) {
          e.preventDefault();
          this.trySlideTile(tr * 3 + tc);
        }
      });
    }

    // ==================== PROCEDURAL BIOMETRIC CREST GRAPHIC (360x360) ====================

    generateBiometricCrestDataUrl() {
      const c = document.createElement('canvas');
      c.width = 360;
      c.height = 360;
      const g = c.getContext('2d');

      // Deep dark-ink backdrop split crimson (C ApUl@s) & cyan (M12GUIs)
      g.fillStyle = '#070b14';
      g.fillRect(0, 0, 360, 360);

      // Left half crimson-gold glow (C ApUl@s)
      const gradL = g.createLinearGradient(0, 0, 180, 360);
      gradL.addColorStop(0, '#4d0b1e');
      gradL.addColorStop(0.5, '#2b0916');
      gradL.addColorStop(1, '#120810');
      g.fillStyle = gradL;
      g.fillRect(0, 0, 180, 360);

      // Right half electric-cyan glow (M12GUIs)
      const gradR = g.createLinearGradient(180, 0, 360, 360);
      gradR.addColorStop(0, '#072f42');
      gradR.addColorStop(0.5, '#081e30');
      gradR.addColorStop(1, '#06111c');
      g.fillStyle = gradR;
      g.fillRect(180, 0, 180, 360);

      // Subtle sketchy crosshatch ink texture across the keycard
      g.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      g.lineWidth = 1;
      for (let i = -360; i < 720; i += 14) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 240, 360);
        g.stroke();
      }

      // Outer ornate double-border frame
      g.strokeStyle = '#ffcc33';
      g.lineWidth = 6;
      g.strokeRect(14, 14, 332, 332);
      g.strokeStyle = '#00e5ff';
      g.lineWidth = 2;
      g.strokeRect(24, 24, 312, 312);

      // Corner alignment brackets (makes corner tiles unmistakable!)
      const corners = [
        [28, 28, 1, 1, '#ff2e5b'],
        [332, 28, -1, 1, '#00e5ff'],
        [28, 332, 1, -1, '#ffcc33'],
        [332, 332, -1, -1, '#00f59b']
      ];
      corners.forEach(([x, y, sx, sy, col]) => {
        g.strokeStyle = col;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(x, y + sy * 34);
        g.lineTo(x, y);
        g.lineTo(x + sx * 34, y);
        g.stroke();
      });

      // Top Crest Header Ribbon
      g.fillStyle = 'rgba(5, 8, 16, 0.82)';
      g.fillRect(44, 32, 272, 42);
      g.strokeStyle = '#ffcc33';
      g.lineWidth = 2;
      g.strokeRect(44, 32, 272, 42);

      g.font = '900 18px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ff4d79';
      g.fillText('C ApUl@s', 112, 53);
      g.fillStyle = '#ffcc33';
      g.fillText('×', 180, 53);
      g.fillStyle = '#00e5ff';
      g.fillText('M12GUIs', 248, 53);

      // Center Shield & Biometric Iris Emblem
      g.save();
      g.translate(180, 184);

      // Hexagonal dark shield core
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        const px = Math.cos(a) * 96;
        const py = Math.sin(a) * 96;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = '#090f1d';
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = '#ffcc33';
      g.stroke();

      // Split Left/Right Arcs inside Shield
      g.lineWidth = 9;
      g.strokeStyle = '#ff2e5b';
      g.beginPath();
      g.arc(0, 0, 72, Math.PI * 0.55, Math.PI * 1.45);
      g.stroke();

      g.strokeStyle = '#00e5ff';
      g.beginPath();
      g.arc(0, 0, 72, -Math.PI * 0.45, Math.PI * 0.45);
      g.stroke();

      // Crossed Golf Clubs inside the Crest
      g.lineCap = 'round';
      g.strokeStyle = '#f4f8ff';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(-46, 46);
      g.lineTo(44, -44);
      g.moveTo(46, 46);
      g.lineTo(-44, -44);
      g.stroke();

      // Club Heads (Crimson & Cyan)
      g.fillStyle = '#ff2e5b';
      g.beginPath();
      g.ellipse(-46, -42, 13, 8, -0.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#00e5ff';
      g.beginPath();
      g.ellipse(46, -42, 13, 8, 0.5, 0, Math.PI * 2);
      g.fill();

      // Glowing Biometric Golf-Ball Core in exact center
      g.fillStyle = '#ffcc33';
      g.beginPath();
      g.arc(0, 0, 26, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#050811';
      g.lineWidth = 3;
      g.stroke();

      // Fingerprint / Star-crossed data lines inside the core
      g.strokeStyle = '#070b14';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(0, 0, 15, 0, Math.PI * 1.6);
      g.stroke();
      g.beginPath();
      g.arc(0, 0, 7, Math.PI * 0.3, Math.PI * 1.9);
      g.stroke();

      g.restore();

      // Bottom Biometric Keycard Footer
      g.fillStyle = 'rgba(5, 8, 16, 0.86)';
      g.fillRect(44, 290, 272, 36);
      g.strokeStyle = '#00f59b';
      g.lineWidth = 2;
      g.strokeRect(44, 290, 272, 36);

      g.font = '900 15px system-ui, sans-serif';
      g.fillStyle = '#00f59b';
      g.fillText('VAULT OVERRIDE // KEY-05', 180, 308);

      return c.toDataURL('image/png');
    }

    // ==================== LIFECYCLE ====================

    mount() {
      this.active = true;
      this.time = 0;
      this.duelTime = 0;
      this.duelPaused = false;
      this.lastClashCycle = -1;
      this.sparks = [];
      this.clashFlash = 0;
      this.hallDim = 0;

      if (this.elRoot) this.elRoot.classList.remove('hidden');

      document.getElementById('hud-room-title').textContent = 'ROOM 5/5 — THE VAULT TOMB';
      document.getElementById('hud-objective-text').textContent = 'Solve the 3×3 Biometric Keycard to Override the Vault Glass!';

      this.startPuzzleAttempt(true);
    }

    unmount() {
      this.active = false;
      if (this.elRoot) this.elRoot.classList.add('hidden');
      if (this.elPuzzlePanel) this.elPuzzlePanel.classList.add('hidden');
      if (this.elTimeoutModal) this.elTimeoutModal.classList.add('hidden');
      if (this.elPayoffOverlay) {
        this.elPayoffOverlay.classList.add('hidden');
        this.elPayoffOverlay.classList.remove('visible');
      }
      if (this.elSedativeBlur) this.elSedativeBlur.style.opacity = '0';
      window.Verona.audio.stopMusic();
    }

    startPuzzleAttempt(newShuffle = true) {
      this.phase = 'puzzle';
      this.duelPaused = false;
      this.hallDim = 0;
      this.timeLeft = this.maxTime;
      this.moveCount = 0;

      if (newShuffle) {
        this.generateSolvableShuffle();
      } else {
        this.board = this.initialBoard.slice();
      }

      if (this.elTimeoutModal) this.elTimeoutModal.classList.add('hidden');
      if (this.elPayoffOverlay) {
        this.elPayoffOverlay.classList.add('hidden');
        this.elPayoffOverlay.classList.remove('visible');
      }
      if (this.elPuzzlePanel) this.elPuzzlePanel.classList.remove('hidden');

      this.renderTiles();
      this.updateTimerUI();

      // Immediately start up-tempo 90s Indie Rock puzzle soundtrack!
      window.Verona.audio.ensure();
      window.Verona.audio.startIndieRock90s();

      if (this.api.showComms) {
        this.api.showComms(
          'JULIET // FIGHTING SEDATIVE',
          'Romeo and Tybalt are clashing behind the glass! Slide the biometric keycard tiles before the sedative pulls me under!',
          6.2
        );
      }
    }

    // ==================== MATHEMATICALLY SOLVABLE 3x3 SHUFFLE ====================

    generateSolvableShuffle() {
      // Perform valid random adjacent moves from the solved board so every shuffle is 100% mathematically solvable!
      let arr = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      let emptyIdx = 8;
      let prevIdx = -1;

      const steps = 36;
      for (let s = 0; s < steps; s++) {
        const r = Math.floor(emptyIdx / 3);
        const c = emptyIdx % 3;
        const neighbors = [];
        if (r > 0) neighbors.push((r - 1) * 3 + c);
        if (r < 2) neighbors.push((r + 1) * 3 + c);
        if (c > 0) neighbors.push(r * 3 + (c - 1));
        if (c < 2) neighbors.push(r * 3 + (c + 1));

        const filtered = neighbors.filter((n) => n !== prevIdx);
        const pick = filtered[Math.floor(Math.random() * filtered.length)];
        arr[emptyIdx] = arr[pick];
        arr[pick] = 8;
        prevIdx = emptyIdx;
        emptyIdx = pick;
      }

      // Ensure puzzle isn't accidentally solved or trivial (at least 5 misplaced tiles)
      let misplaced = 0;
      for (let i = 0; i < 8; i++) {
        if (arr[i] !== i) misplaced++;
      }
      if (misplaced < 5) {
        return this.generateSolvableShuffle();
      }

      this.board = arr.slice();
      this.initialBoard = arr.slice();
    }

    isSolved() {
      for (let i = 0; i < 9; i++) {
        if (this.board[i] !== i) return false;
      }
      return true;
    }

    trySlideTile(tileIndex) {
      if (!this.active || this.phase !== 'puzzle') return;
      const emptyIdx = this.board.indexOf(8);
      if (tileIndex === emptyIdx) return;

      const tr = Math.floor(tileIndex / 3);
      const tc = tileIndex % 3;
      const er = Math.floor(emptyIdx / 3);
      const ec = emptyIdx % 3;

      if (Math.abs(tr - er) + Math.abs(tc - ec) !== 1) return;

      window.Verona.audio.ensure();
      window.Verona.audio.startIndieRock90s();

      // Swap clicked tile into the empty slot
      const movedVal = this.board[tileIndex];
      this.board[emptyIdx] = movedVal;
      this.board[tileIndex] = 8;
      this.moveCount++;

      if (movedVal === emptyIdx) {
        window.Verona.audio.playTileLock();
      } else {
        window.Verona.audio.playTileSlide();
      }

      this.renderTiles();

      if (this.isSolved()) {
        this.triggerPayoffReveal();
      }
    }

    renderTiles() {
      if (!this.elGrid) return;
      this.elGrid.innerHTML = '';

      const emptyIdx = this.board.indexOf(8);
      const er = Math.floor(emptyIdx / 3);
      const ec = emptyIdx % 3;

      for (let pos = 0; pos < 9; pos++) {
        const val = this.board[pos];
        const btn = document.createElement('button');
        btn.type = 'button';

        if (val === 8) {
          btn.className = 'r5-tile empty';
          btn.disabled = true;
          btn.setAttribute('aria-label', 'Empty slot');
        } else {
          const origRow = Math.floor(val / 3);
          const origCol = val % 3;
          const pr = Math.floor(pos / 3);
          const pc = pos % 3;
          const isAdj = Math.abs(pr - er) + Math.abs(pc - ec) === 1;
          const isCorrect = val === pos;

          btn.className = 'r5-tile' + (isCorrect ? ' correct' : '') + (isAdj ? ' movable' : '');
          btn.style.backgroundImage = `url(${this.crestDataUrl})`;
          btn.style.backgroundSize = '300% 300%';
          btn.style.backgroundPosition = `${origCol * 50}% ${origRow * 50}%`;
          btn.innerHTML = `<span class="r5-tile-num">${val + 1}</span>`;
          btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            this.trySlideTile(pos);
          });
        }
        this.elGrid.appendChild(btn);
      }

      if (this.elMoves) {
        this.elMoves.textContent = `MOVES: ${this.moveCount}`;
      }
    }

    updateTimerUI() {
      const pct = Math.max(0, Math.min(100, (this.timeLeft / this.maxTime) * 100));
      if (this.elTimerFill) {
        this.elTimerFill.style.width = `${pct}%`;
        this.elTimerFill.classList.toggle('danger', this.timeLeft <= 15);
      }
      if (this.elTimerVal) {
        this.elTimerVal.textContent = `${Math.max(0, this.timeLeft).toFixed(1)}s`;
        this.elTimerVal.classList.toggle('danger', this.timeLeft <= 15);
      }
    }

    triggerSedativeTimeout() {
      this.phase = 'timeout';
      window.Verona.audio.playGlitch();
      window.Verona.audio.stopMusic();

      const glitchEl = document.getElementById('glitch-transition');
      const gTitle = document.getElementById('glitch-title');
      const gSub = document.getElementById('glitch-sub');
      if (gTitle) gTitle.textContent = 'SEDATIVE OVERLOAD // SIGNAL DROP';
      if (gSub) gSub.textContent = 'REBOOTING BIOMETRIC OVERRIDE TERMINAL...';

      if (glitchEl) {
        glitchEl.classList.remove('hidden');
        setTimeout(() => {
          glitchEl.classList.add('hidden');
          if (this.active && this.phase === 'timeout' && this.elTimeoutModal) {
            this.elTimeoutModal.classList.remove('hidden');
          }
        }, 650);
      } else if (this.elTimeoutModal) {
        this.elTimeoutModal.classList.remove('hidden');
      }
    }

    // ==================== PAYOFF REVEAL & ROMANTIC CROSSFADE ====================

    triggerPayoffReveal() {
      if (this.phase === 'payoff') return;
      this.phase = 'payoff';
      this.duelPaused = true;

      // Snap tiles visually to solved state (e.g. if triggered via LUCK shortcut)
      this.board = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      this.renderTiles();

      // 1. Glass-shatter / override chime + brief screen flash
      window.Verona.audio.playGlassOverride();
      const flash = document.getElementById('shatter-flash');
      if (flash) {
        flash.classList.add('active');
        setTimeout(() => flash.classList.remove('active'), 420);
      }

      // 2. Smoothly crossfade from up-tempo 90s indie rock -> warm romantic "lovey" soundtrack!
      window.Verona.audio.crossfadeToRomantic();

      // 3. Hide puzzle & sedative blur, reveal hand-drawn romeojuliet.jpg + Final Choice below it
      if (this.elPuzzlePanel) this.elPuzzlePanel.classList.add('hidden');
      if (this.elTimeoutModal) this.elTimeoutModal.classList.add('hidden');
      if (this.elSedativeBlur) this.elSedativeBlur.style.opacity = '0';

      document.getElementById('hud-objective-text').textContent = 'Glass Barrier Overridden — Choose Verona\'s Fate!';

      if (this.elPayoffOverlay) {
        this.elPayoffOverlay.classList.remove('hidden');
        requestAnimationFrame(() => {
          this.elPayoffOverlay.classList.add('visible');
        });
      }
    }

    // ==================== UPDATE LOOP ====================

    update(dt) {
      if (!this.active) return;
      this.time += dt;

      if (this.phase === 'puzzle') {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        this.updateTimerUI();

        // Occasional brief sedative edge-blur pulse
        if (this.elSedativeBlur) {
          const wave = Math.pow(Math.max(0, Math.sin(this.time * 1.15)), 4);
          const urgency = this.timeLeft <= 15 ? 0.45 : 0.0;
          this.elSedativeBlur.style.opacity = String(Math.min(0.85, wave * 0.55 + urgency));
        }

        if (this.timeLeft <= 0) {
          this.triggerSedativeTimeout();
          return;
        }
      }

      if (this.phase === 'payoff') {
        this.hallDim = Math.min(1, this.hallDim + dt * 1.4);
      }

      // Live slow-motion background duel behind cracked glass
      if (!this.duelPaused) {
        this.duelTime += dt;
        const cycleLen = 3.6;
        const cycleNum = Math.floor(this.duelTime / cycleLen);
        const phase = (this.duelTime % cycleLen) / cycleLen;

        // Trigger club-clash spark flash at lunge apex (phase ~ 0.58)
        if (phase >= 0.57 && this.lastClashCycle !== cycleNum) {
          this.lastClashCycle = cycleNum;
          this.clashFlash = 1.0;
          this.spawnDuelSparks();
          if (this.phase === 'puzzle') {
            window.Verona.audio.playDuelClash();
          }
        }
      }

      if (this.clashFlash > 0) {
        this.clashFlash = Math.max(0, this.clashFlash - dt * 3.4);
      }

      // Update sparks
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const sp = this.sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 190 * dt;
        sp.life -= dt;
        if (sp.life <= 0) this.sparks.splice(i, 1);
      }
    }

    spawnDuelSparks() {
      for (let i = 0; i < 18; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 45 + Math.random() * 145;
        this.sparks.push({
          x: 0,
          y: 0,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          size: 1.8 + Math.random() * 2.8,
          color: i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#ffcc33' : '#ff9d1c',
          life: 0.35 + Math.random() * 0.45,
          maxLife: 0.8
        });
      }
    }

    // ==================== RENDER SCENE ====================

    draw(ctx, w, h) {
      ctx.save();
      ctx.fillStyle = '#060810';
      ctx.fillRect(0, 0, w, h);

      // 1. Full-Screen Background Hall (434f1c23.jpeg) with object-fit: cover scaling
      if (this.bgLoaded && this.bgImg.naturalWidth > 0) {
        const iw = this.bgImg.naturalWidth;
        const ih = this.bgImg.naturalHeight;
        const scale = Math.max(w / iw, h / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = (w - dw) * 0.5;
        const dy = (h - dh) * 0.5;
        ctx.drawImage(this.bgImg, dx, dy, dw, dh);
      } else {
        this.drawFallbackVaultHall(ctx, w, h);
      }

      // 2. Live Slow-Motion Background Duel behind the cracked glass barrier
      this.drawBackgroundDuel(ctx, w, h);

      // 3. Subtle Cracked Glass Observation Reflections & Depth Pass over the fighters
      this.drawCrackedGlassPass(ctx, w, h);

      // 4. Pulsing Dark-Ink Sedative Vignette (while waking up on gurney during puzzle)
      if (this.phase === 'puzzle') {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 1.8);
        const lowTimeBoost = this.timeLeft <= 15 ? 0.16 : 0;
        const alphaOuter = 0.58 + pulse * 0.18 + lowTimeBoost;
        const vig = ctx.createRadialGradient(
          w * 0.42, h * 0.48, Math.min(w, h) * 0.22,
          w * 0.5, h * 0.5, Math.max(w, h) * 0.72
        );
        vig.addColorStop(0, 'rgba(6, 8, 16, 0)');
        vig.addColorStop(0.68, `rgba(10, 6, 18, ${alphaOuter * 0.38})`);
        vig.addColorStop(1, `rgba(4, 3, 10, ${alphaOuter})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);

        // Emergency amber-crimson sedative corner pulse
        if (this.timeLeft <= 15) {
          const warnA = 0.08 + 0.12 * (0.5 + 0.5 * Math.sin(this.time * 7));
          ctx.fillStyle = `rgba(255, 46, 91, ${warnA})`;
          ctx.fillRect(0, 0, w, h);
        }
      }

      // 5. Soft dim behind the hand-drawn romeojuliet.jpg payoff reveal
      if (this.hallDim > 0) {
        ctx.fillStyle = `rgba(5, 7, 14, ${this.hallDim * 0.72})`;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();
    }

    drawBackgroundDuel(ctx, w, h) {
      // Compute slow-motion lunge / clash / recoil offsets
      const cycleLen = 3.6;
      const p = (this.duelTime % cycleLen) / cycleLen;

      let lunge = 0; // 0 = ready stance, +1 = forward clash, -0.35 = recoil
      if (p < 0.38) {
        lunge = Math.sin((p / 0.38) * Math.PI) * 0.12;
      } else if (p < 0.58) {
        const t = (p - 0.38) / 0.2;
        lunge = t * t; // slow dramatic lunge into clash
      } else if (p < 0.78) {
        const t = (p - 0.58) / 0.2;
        lunge = 1 - t * 1.32; // clash recoil
      } else {
        const t = (p - 0.78) / 0.22;
        lunge = -0.32 * (1 - t); // recover stance
      }

      // Compute background cover rect so fighter placement aligns pixel-accurately with the center glass window!
      let dx = 0, dy = 0, dw = w, dh = h;
      if (this.bgLoaded && this.bgImg.naturalWidth > 0) {
        const iw = this.bgImg.naturalWidth;
        const ih = this.bgImg.naturalHeight;
        const scale = Math.max(w / iw, h / ih);
        dw = iw * scale;
        dh = ih * scale;
        dx = (w - dw) * 0.5;
        dy = (h - dh) * 0.5;
      }

      // Center cracked-glass observation pane coordinates inside 434f1c23.jpeg
      const winLeft = dx + dw * 0.295;
      const winRight = dx + dw * 0.708;
      const winTop = dy + dh * 0.242;
      const winBottom = dy + dh * 0.672;

      const floorY = dy + dh * 0.635;
      const spriteH = Math.min(dh * 0.35, (winRight - winLeft) * 0.52);
      const lungePx = (winRight - winLeft) * 0.085 * lunge;
      const idleBob = Math.sin(this.duelTime * 2.2) * 3.0;

      const romeoBaseX = dx + dw * 0.415;
      const tybaltBaseX = dx + dw * 0.595;

      const rx = romeoBaseX + lungePx;
      const ry = floorY + idleBob;
      const tx = tybaltBaseX - lungePx;
      const ty = floorY - idleBob;

      ctx.save();
      // Clip fighters cleanly inside the center observation glass window!
      ctx.beginPath();
      ctx.rect(winLeft, winTop, winRight - winLeft, winBottom - winTop);
      ctx.clip();

      // Ground contact shadows in the stone battle hall
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.beginPath();
      ctx.ellipse(rx, floorY + 2, spriteH * 0.24, spriteH * 0.055, 0, 0, Math.PI * 2);
      ctx.ellipse(tx, floorY + 2, spriteH * 0.24, spriteH * 0.055, 0, 0, Math.PI * 2);
      ctx.fill();

      // Draw R0M3O (left side facing right)
      if (this.romeoLoaded && this.romeoImg.naturalWidth > 0) {
        const aspect = this.romeoImg.naturalWidth / this.romeoImg.naturalHeight;
        const sw = spriteH * aspect;
        const sh = spriteH;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(lunge * 0.055);
        ctx.globalAlpha = 0.92;
        ctx.drawImage(this.romeoImg, -sw * 0.5, -sh, sw, sh);
        ctx.restore();
      } else {
        this.drawFallbackFighter(ctx, rx, ry, spriteH, '#00e5ff', 1);
      }

      // Draw Tybalt (right side facing left, squared off against Romeo)
      if (this.tybaltLoaded && this.tybaltImg.naturalWidth > 0) {
        const aspect = this.tybaltImg.naturalWidth / this.tybaltImg.naturalHeight;
        const sw = spriteH * aspect;
        const sh = spriteH;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(-lunge * 0.065);
        ctx.globalAlpha = 0.92;
        ctx.drawImage(this.tybaltImg, -sw * 0.5, -sh, sw, sh);
        ctx.restore();
      } else {
        this.drawFallbackFighter(ctx, tx, ty, spriteH, '#ff2e5b', -1);
      }

      // Clash Spark Burst between their golf clubs!
      const clashX = (rx + tx) * 0.5;
      const clashY = floorY - spriteH * 0.46;

      if (this.clashFlash > 0) {
        ctx.save();
        const rGlow = spriteH * (0.14 + (1 - this.clashFlash) * 0.24);
        const rad = ctx.createRadialGradient(clashX, clashY, 2, clashX, clashY, rGlow);
        rad.addColorStop(0, `rgba(255, 255, 255, ${this.clashFlash * 0.95})`);
        rad.addColorStop(0.35, `rgba(255, 204, 51, ${this.clashFlash * 0.75})`);
        rad.addColorStop(1, 'rgba(255, 140, 20, 0)');
        ctx.fillStyle = rad;
        ctx.beginPath();
        ctx.arc(clashX, clashY, rGlow, 0, Math.PI * 2);
        ctx.fill();

        // Sharp star-cross flare
        ctx.strokeStyle = `rgba(255, 250, 220, ${this.clashFlash})`;
        ctx.lineWidth = 2.2;
        const fl = spriteH * 0.18 * this.clashFlash;
        ctx.beginPath();
        ctx.moveTo(clashX - fl, clashY);
        ctx.lineTo(clashX + fl, clashY);
        ctx.moveTo(clashX, clashY - fl);
        ctx.lineTo(clashX, clashY + fl);
        ctx.stroke();
        ctx.restore();
      }

      // Floating amber/white sparks from club impact
      if (this.sparks.length > 0) {
        ctx.save();
        for (const sp of this.sparks) {
          ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(clashX + sp.x, clashY + sp.y, sp.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Subtle floating fighter nameplate tags (ink-and-neon aesthetic)
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0, 229, 255, 0.84)';
      ctx.fillText('R0M3O', rx, floorY + 14);
      ctx.fillStyle = 'rgba(255, 77, 121, 0.88)';
      ctx.fillText('TYBALT', tx, floorY + 14);

      ctx.restore();
    }

    drawCrackedGlassPass(ctx, w, h) {
      ctx.save();
      // Subtle diagonal glass specular reflection sheen across the observation window
      const sheen = ctx.createLinearGradient(0, 0, w, h * 0.7);
      sheen.addColorStop(0, 'rgba(0, 229, 255, 0.05)');
      sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0.08)');
      sheen.addColorStop(0.38, 'rgba(255, 255, 255, 0)');
      sheen.addColorStop(0.7, 'rgba(255, 170, 50, 0.04)');
      sheen.addColorStop(1, 'rgba(0, 229, 255, 0.05)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, w, h * 0.74);

      // Delicate cracked-glass fracture lines layered gently in front of the duelists
      const cx = w * 0.36;
      const cy = h * 0.36;
      const cracks = [
        [[0, 0], [-65, -48], [-130, -70]],
        [[0, 0], [58, -55], [140, -90]],
        [[0, 0], [82, 42], [160, 72]],
        [[0, 0], [-42, 68], [-98, 120]],
        [[0, 0], [18, 86], [28, 155]]
      ];
      ctx.strokeStyle = 'rgba(220, 245, 255, 0.16)';
      ctx.lineWidth = 1.4;
      cracks.forEach((pts) => {
        ctx.beginPath();
        pts.forEach(([ox, oy], idx) => {
          if (idx === 0) ctx.moveTo(cx + ox, cy + oy);
          else ctx.lineTo(cx + ox, cy + oy);
        });
        ctx.stroke();
      });
      ctx.restore();
    }

    drawFallbackFighter(ctx, x, y, h, color, dir) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(15, 20, 32, 0.88)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-h * 0.16, -h * 0.78, h * 0.32, h * 0.56, 12);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -h * 0.88, h * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Golf club line
      ctx.strokeStyle = '#eaf6ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(dir * h * 0.12, -h * 0.52);
      ctx.lineTo(dir * h * 0.42, -h * 0.24);
      ctx.stroke();
      ctx.restore();
    }

    drawFallbackVaultHall(ctx, w, h) {
      // Atmospheric loose ink-and-watercolor fallback hall if 434f1c23.jpeg is still loading
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0a0f1c');
      bg.addColorStop(0.55, '#141a28');
      bg.addColorStop(1, '#090b12');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Echoing stone pillars behind the glass
      ctx.fillStyle = 'rgba(7, 10, 18, 0.72)';
      for (let i = 0; i < 6; i++) {
        const px = w * (0.06 + i * 0.18);
        ctx.fillRect(px, 0, w * 0.045, h * 0.72);
      }

      // Battle hall floor
      ctx.fillStyle = '#181e2c';
      ctx.fillRect(0, h * 0.58, w, h * 0.16);

      // Foreground stone dais
      ctx.fillStyle = '#10141f';
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.72);
      ctx.lineTo(w, h * 0.72);
      ctx.stroke();
    }
  }

  window.Verona.Room5Vault = Room5Vault;
})();
