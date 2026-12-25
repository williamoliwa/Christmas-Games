(function () {
  window.Verona = window.Verona || {};

  // Exact normalized artwork coordinates matching room2_bg.jpg (2000x1125)
  const PT = {
    SPAWN: { u: 0.45, v: 0.72 },
    CUP: { u: 0.566, v: 0.465 },
    FLAG: { u: 0.578, v: 0.358 },
    TERMINAL: { u: 0.662, v: 0.785 },
    SANDTRAP: { u: 0.335, v: 0.545, ru: 0.088, rv: 0.095 },
    GREEN: { u: 0.555, v: 0.505, ru: 0.145, rv: 0.125 }
  };

  // Harder multi-step / order-of-operations / squares cyber-math puzzles
  const MATH_PUZZLES = [
    { eq: '(6 × 7) − ? = 29', ans: 13, opts: [11, 13, 15, 17] },
    { eq: '3 × ? + 8 = 35', ans: 9, opts: [7, 8, 9, 11] },
    { eq: '(48 ÷ 6) × ? = 56', ans: 7, opts: [6, 7, 8, 9] },
    { eq: '7² − ? = 31', ans: 18, opts: [16, 17, 18, 19] },
    { eq: '4 × (? + 5) = 52', ans: 8, opts: [7, 8, 9, 12] },
    { eq: '(9 × 8) − ? = 45', ans: 27, opts: [23, 25, 27, 29] },
    { eq: '5 × ? − 11 = 44', ans: 11, opts: [9, 10, 11, 12] },
    { eq: '(81 ÷ 9) + ? = 26', ans: 17, opts: [15, 16, 17, 19] }
  ];

  const NUR5E_LINE =
    "O, well-a-day, that ever I was coded to guard you! One minute you're playing arithmetic with enemy swarms, the next you're sinking putts beneath their noses. Now hie you down to the Back Nine—and tread softly, lamb, for Tybalt's traps wait in the dark.";

  class Room2Conservatory {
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
      this.bgImg.src = 'room2_bg.jpg';

      this.spriteImg = new Image();
      this.spriteLoaded = false;
      this.spriteImg.onload = () => {
        this.spriteLoaded = true;
      };
      this.spriteImg.src = 'player_sprite.png';

      // Phase: dodge | math_hack | swarm_stun | putt | nur5e_dialogue
      this.phase = 'dodge';
      this.terminalHacked = false;
      this.cupSunk = false;
      this.swarmTimer = 0;
      this.flagFlashTimer = 0;

      // Player state in normalized atrium coords (u, v)
      this.player = {
        u: PT.SPAWN.u,
        v: PT.SPAWN.v,
        facing: 0,
        moving: false,
        walkPhase: 0,
        swingAnim: 0,
        invuln: 0.6,
        dashTimer: 0,
        dashCd: 0,
        dashVu: 0,
        dashVv: 0,
        shotCd: 0
      };

      // Easy Aiming with magnetic drone/cup assist + multiple fast balls
      this.aim = {
        active: false,
        id: null,
        mode: null,
        startX: 0,
        startY: 0,
        angle: -Math.PI / 2,
        power: 0.78,
        lockedTarget: null
      };
      this.balls = [];

      // Entities & FX
      this.drones = [];
      this.aiSwarm = []; // 24 buzzing cyan/emerald AI nano-drones stunning the security drones!
      this.stunArcs = [];
      this.stunRings = [];
      this.particles = [];
      this.floats = [];
      this.rain = [];
      for (let i = 0; i < 55; i++) {
        this.rain.push({
          x: Math.random(),
          y: Math.random() * 0.36,
          len: 0.02 + Math.random() * 0.02,
          speed: 0.45 + Math.random() * 0.35
        });
      }

      this.currentPuzzle = null;

      // DOM elements
      this.elRoot = document.getElementById('room2-ui');
      this.elHackPrompt = document.getElementById('r2-hack-prompt');
      this.elMathModal = document.getElementById('r2-math-modal');
      this.elMathEq = document.getElementById('r2-math-eq');
      this.elMathOpts = document.getElementById('r2-math-opts');
      this.elMathFeedback = document.getElementById('r2-math-feedback');
      this.elNur5eModal = document.getElementById('r2-nur5e-modal');
      this.elNur5eText = document.getElementById('r2-nur5e-text');

      this.bound = false;
      this.bindUI();
    }

    bindUI() {
      if (this.bound) return;
      this.bound = true;

      document.getElementById('r2-hack-prompt-btn').addEventListener('click', () => {
        if (!this.active || this.phase !== 'dodge') return;
        window.Verona.audio.ensure();
        window.Verona.audio.startMetalBeat();
        this.openMathHack();
      });

      document.getElementById('r2-math-close').addEventListener('click', () => {
        if (!this.active || this.phase !== 'math_hack') return;
        this.closeMathHack();
      });

      document.getElementById('r2-btn-continue').addEventListener('click', () => {
        if (!this.active) return;
        window.Verona.audio.playUnlock();
        this.api.onRoom2Complete();
      });

      const canvas = document.getElementById('game2d');

      const tryTapTerminal = (clientX, clientY) => {
        if (!this.active || this.phase !== 'dodge' || this.terminalHacked) return false;
        const bg = this.getBgRect(window.innerWidth, window.innerHeight);
        const tx = bg.ox + PT.TERMINAL.u * bg.dw;
        const ty = bg.oy + PT.TERMINAL.v * bg.dh;
        if (Math.hypot(clientX - tx, clientY - ty) <= 58) {
          this.openMathHack();
          return true;
        }
        return false;
      };

      const canAimNow = () => this.active && (this.phase === 'dodge' || this.phase === 'putt');

      canvas.addEventListener('mousedown', (e) => {
        if (!this.active || e.button !== 0) return;
        window.Verona.audio.ensure();
        window.Verona.audio.startMetalBeat();
        if (tryTapTerminal(e.clientX, e.clientY)) return;
        if (!canAimNow()) return;

        this.aim.active = true;
        this.aim.mode = 'mouse';
        this.updateMouseAim(e.clientX, e.clientY);
      });

      window.addEventListener('mousemove', (e) => {
        if (!this.active || !this.aim.active || this.aim.mode !== 'mouse') return;
        this.updateMouseAim(e.clientX, e.clientY);
      });

      window.addEventListener('mouseup', (e) => {
        if (!this.active || !this.aim.active || this.aim.mode !== 'mouse' || e.button !== 0) return;
        this.aim.active = false;
        if (canAimNow()) {
          this.fireBall(this.aim.angle, this.aim.power);
        }
      });

      canvas.addEventListener('touchstart', (e) => {
        if (!this.active) return;
        window.Verona.audio.ensure();
        window.Verona.audio.startMetalBeat();
        for (const t of e.changedTouches) {
          if (tryTapTerminal(t.clientX, t.clientY)) {
            e.preventDefault();
            return;
          }
          if (canAimNow() && t.clientX >= window.innerWidth * 0.28 && !this.aim.active) {
            e.preventDefault();
            this.aim.active = true;
            this.aim.id = t.identifier;
            this.aim.mode = 'touch';
            this.aim.startX = t.clientX;
            this.aim.startY = t.clientY;
            this.updateMouseAim(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });

      canvas.addEventListener('touchmove', (e) => {
        if (!this.active || !this.aim.active || this.aim.mode !== 'touch') return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.aim.id) {
            e.preventDefault();
            const dx = t.clientX - this.aim.startX;
            const dy = t.clientY - this.aim.startY;
            const d = Math.hypot(dx, dy);
            if (d > 14) {
              this.applyAimWithAssist(Math.atan2(dy, dx), Math.min(1, Math.max(0.45, d / 120)));
            } else {
              this.updateMouseAim(t.clientX, t.clientY);
            }
            break;
          }
        }
      }, { passive: false });

      const endTouchAim = (e) => {
        if (!this.active || !this.aim.active || this.aim.mode !== 'touch') return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.aim.id) {
            this.aim.active = false;
            this.aim.id = null;
            if (canAimNow()) {
              this.fireBall(this.aim.angle, this.aim.power);
            }
            break;
          }
        }
      };
      canvas.addEventListener('touchend', endTouchAim);
      canvas.addEventListener('touchcancel', () => {
        if (this.aim.mode === 'touch') {
          this.aim.active = false;
          this.aim.id = null;
        }
      });
    }

    updateMouseAim(clientX, clientY) {
      const bg = this.getBgRect(window.innerWidth, window.innerHeight);
      const px = bg.ox + this.player.u * bg.dw;
      const py = bg.oy + this.player.v * bg.dh;
      const rawAngle = Math.atan2(clientY - py, clientX - px);
      const rawPower = Math.min(1, Math.max(0.42, Math.hypot(clientX - px, clientY - py) / (bg.dw * 0.25)));
      this.applyAimWithAssist(rawAngle, rawPower);
    }

    // Generous magnetic aim-assist snapping cleanly onto nearby M12GUIs drones (or cup in putt phase!)
    applyAimWithAssist(rawAngle, rawPower) {
      let bestAngle = rawAngle;
      let bestTarget = null;
      let bestDiff = 0.42; // ~24 degree soft-lock cone so hitting moving drones feels effortless!

      const targets = [];
      if (this.phase === 'dodge') {
        for (const d of this.drones) {
          if (d.alive && !d.permStunned) {
            targets.push({ kind: 'drone', ref: d, u: d.u, v: d.v });
          }
        }
      } else if (this.phase === 'putt' && !this.cupSunk) {
        targets.push({ kind: 'cup', ref: PT.CUP, u: PT.CUP.u, v: PT.CUP.v });
      }

      for (const t of targets) {
        const ang = Math.atan2(t.v - this.player.v, t.u - this.player.u);
        let diff = Math.abs(ang - rawAngle);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff < bestDiff) {
          bestDiff = diff;
          bestAngle = ang;
          bestTarget = t;
        }
      }

      this.aim.angle = bestAngle;
      this.aim.power = rawPower;
      this.aim.lockedTarget = bestTarget;
    }

    mount() {
      this.active = true;
      this.time = 0;
      this.phase = 'dodge';
      this.terminalHacked = false;
      this.cupSunk = false;
      this.swarmTimer = 0;
      this.flagFlashTimer = 0;
      this.balls = [];
      this.aiSwarm = [];
      this.stunArcs = [];
      this.stunRings = [];
      this.particles = [];
      this.floats = [];
      this.aim.active = false;
      this.aim.lockedTarget = null;

      this.player = {
        u: PT.SPAWN.u,
        v: PT.SPAWN.v,
        facing: 0,
        moving: false,
        walkPhase: 0,
        swingAnim: 0,
        invuln: 0.7,
        dashTimer: 0,
        dashCd: 0,
        dashVu: 0,
        dashVv: 0,
        shotCd: 0
      };

      // 4 Patrolling M12GUIs Drones
      this.drones = [
        {
          id: 'bot_low',
          kind: 'sentinel',
          u: 0.755,
          v: 0.585,
          waypoints: [{ u: 0.755, v: 0.585 }, { u: 0.67, v: 0.64 }, { u: 0.78, v: 0.52 }],
          wpIdx: 0,
          speed: 0.062,
          coneLen: 0.17,
          coneHalf: 0.34,
          angle: Math.PI * 0.95,
          sweepBase: Math.PI * 0.95,
          sweepSpeed: 1.5,
          alive: true,
          permStunned: false,
          alert: false,
          stunTimer: 0,
          hitFlash: 0,
          hp: 2
        },
        {
          id: 'bot_high',
          kind: 'sentinel',
          u: 0.845,
          v: 0.445,
          waypoints: [{ u: 0.845, v: 0.445 }, { u: 0.74, v: 0.42 }, { u: 0.82, v: 0.50 }],
          wpIdx: 0,
          speed: 0.065,
          coneLen: 0.175,
          coneHalf: 0.34,
          angle: Math.PI * 1.05,
          sweepBase: Math.PI * 1.05,
          sweepSpeed: 1.7,
          alive: true,
          permStunned: false,
          alert: false,
          stunTimer: 0,
          hitFlash: 0,
          hp: 2
        },
        {
          id: 'swarm_1',
          kind: 'swarm',
          u: 0.44,
          v: 0.42,
          waypoints: [{ u: 0.32, v: 0.41 }, { u: 0.68, v: 0.41 }],
          wpIdx: 1,
          speed: 0.105,
          coneLen: 0.16,
          coneHalf: 0.35,
          angle: Math.PI * 0.5,
          sweepBase: Math.PI * 0.5,
          sweepSpeed: 2.0,
          alive: true,
          permStunned: false,
          alert: false,
          stunTimer: 0,
          hitFlash: 0,
          hp: 2
        },
        {
          id: 'swarm_2',
          kind: 'swarm',
          u: 0.62,
          v: 0.61,
          waypoints: [{ u: 0.64, v: 0.62 }, { u: 0.30, v: 0.64 }],
          wpIdx: 1,
          speed: 0.10,
          coneLen: 0.155,
          coneHalf: 0.35,
          angle: -Math.PI * 0.5,
          sweepBase: -Math.PI * 0.5,
          sweepSpeed: 1.85,
          alive: true,
          permStunned: false,
          alert: false,
          stunTimer: 0,
          hitFlash: 0,
          hp: 2
        }
      ];

      this.elRoot.classList.remove('hidden');
      this.elHackPrompt.classList.add('hidden');
      this.elMathModal.classList.add('hidden');
      this.elNur5eModal.classList.add('hidden');

      document.getElementById('hud-room-title').textContent = 'ROOM 2/5 — BALCONY CONSERVATORY';
      document.getElementById('hud-objective-text').textContent = 'Shoot/Dodge Drones & Hack Bottom-Right Math Terminal';

      // Start the low, quick cyber-metal soundtrack!
      window.Verona.audio.startMetalBeat();

      this.api.showComms(
        'CYBERDECK // BALCONY CONSERVATORY',
        'Drag or tap SWING to nail M12GUIs drones with Smart-Balls! Tap/hack the bottom-right Math Terminal to unleash the AI stun swarm.',
        6.5
      );
    }

    unmount() {
      this.active = false;
      this.aim.active = false;
      this.elRoot.classList.add('hidden');
      this.elHackPrompt.classList.add('hidden');
      this.elMathModal.classList.add('hidden');
      this.elNur5eModal.classList.add('hidden');
    }

    fireBall(angle, power = 0.85) {
      if (this.player.shotCd > 0) return;
      this.player.shotCd = 0.28;
      this.player.swingAnim = 0.28;
      this.player.facing = angle;

      const isPutt = this.phase === 'putt';
      const spd = isPutt ? 0.26 + power * 0.32 : 0.62;
      this.balls.push({
        u: this.player.u + Math.cos(angle) * 0.025,
        v: this.player.v + Math.sin(angle) * 0.025,
        vu: Math.cos(angle) * spd,
        vv: Math.sin(angle) * spd,
        isPutt,
        bounces: 0,
        trail: [],
        life: isPutt ? 3.2 : 1.9
      });

      if (isPutt) {
        window.Verona.audio.playPutt(false);
      } else {
        window.Verona.audio.playGolfStrike(false);
      }
      this.spawnParticles(this.player.u + Math.cos(angle) * 0.02, this.player.v + Math.sin(angle) * 0.02, '#00f59b', 8);
    }

    triggerHackAction() {
      if (!this.active) return;
      window.Verona.audio.startMetalBeat();
      if (this.phase === 'dodge' && !this.terminalHacked) {
        const dTerm = Math.hypot(this.player.u - PT.TERMINAL.u, this.player.v - PT.TERMINAL.v);
        if (dTerm <= 0.17) {
          this.openMathHack();
          return;
        }
        window.Verona.audio.playHack();
        this.spawnParticles(this.player.u, this.player.v, '#00e5ff', 14);
        let stunned = false;
        for (const d of this.drones) {
          if (d.alive && !d.permStunned && Math.hypot(d.u - this.player.u, d.v - this.player.v) < 0.24) {
            d.stunTimer = 2.6;
            stunned = true;
            window.Verona.audio.playDroneStun();
            this.addFloat(d.u, d.v - 0.04, 'DISRUPTED!', '#00e5ff');
          }
        }
        if (!stunned) {
          this.addFloat(this.player.u, this.player.v - 0.05, 'TAP TERMINAL →', '#00e5ff');
        }
      }
    }

    // Pressing SWING / Space auto-aims cleanly at the nearest drone (or the red cup in putt phase!)
    triggerSwingAction() {
      if (!this.active || this.player.shotCd > 0) return;
      window.Verona.audio.startMetalBeat();
      if (this.phase === 'putt' && !this.cupSunk) {
        const ang = Math.atan2(PT.CUP.v - this.player.v, PT.CUP.u - this.player.u);
        const dist = Math.hypot(PT.CUP.u - this.player.u, PT.CUP.v - this.player.v);
        this.fireBall(ang, Math.min(0.92, Math.max(0.42, dist * 3.1)));
        return;
      }
      if (this.phase === 'dodge') {
        let best = null;
        let bestD = 999;
        for (const d of this.drones) {
          if (!d.alive || d.permStunned) continue;
          const dist = Math.hypot(d.u - this.player.u, d.v - this.player.v);
          if (dist < bestD) {
            bestD = dist;
            best = d;
          }
        }
        const ang = best
          ? Math.atan2(best.v - this.player.v, best.u - this.player.u)
          : this.player.facing;
        this.fireBall(ang, 0.9);
      }
    }

    triggerDashAction(mv) {
      if (!this.active || !this.api.hasUpgrade('sand_wedge_dash') || this.player.dashCd > 0) return;
      this.player.dashCd = 2.2;
      this.player.dashTimer = 0.2;
      this.player.invuln = Math.max(this.player.invuln, 0.35);
      const ang = Math.hypot(mv.x, mv.y) > 0.15 ? Math.atan2(mv.y, mv.x) : this.player.facing;
      this.player.dashVu = Math.cos(ang) * 0.58;
      this.player.dashVv = Math.sin(ang) * 0.58;
      window.Verona.audio.playDash();
      this.spawnParticles(this.player.u, this.player.v, '#ffcc33', 14);
    }

    // ==================== HARDER MATH HACK PUZZLE ====================

    openMathHack() {
      if (this.terminalHacked) return;
      this.phase = 'math_hack';
      this.elHackPrompt.classList.add('hidden');
      this.currentPuzzle = MATH_PUZZLES[Math.floor(Math.random() * MATH_PUZZLES.length)];
      this.elMathEq.textContent = this.currentPuzzle.eq;
      this.elMathFeedback.textContent = 'Solve the equation to unleash the AI stun swarm!';
      this.elMathFeedback.className = 'r2-math-feedback';
      this.elMathOpts.innerHTML = '';

      // Shuffle options order cleanly
      const shuffled = this.currentPuzzle.opts.slice().sort(() => Math.random() - 0.5);
      shuffled.forEach((val) => {
        const btn = document.createElement('button');
        btn.className = 'r2-math-btn';
        btn.textContent = String(val);
        btn.addEventListener('click', () => {
          window.Verona.audio.playMathClick();
          this.submitMathAnswer(val);
        });
        this.elMathOpts.appendChild(btn);
      });

      this.elMathModal.classList.remove('hidden');
      window.Verona.audio.playHack();
    }

    closeMathHack() {
      this.elMathModal.classList.add('hidden');
      if (!this.terminalHacked) {
        this.phase = 'dodge';
      }
    }

    submitMathAnswer(val) {
      if (!this.currentPuzzle || this.phase !== 'math_hack') return;
      if (val === this.currentPuzzle.ans) {
        this.terminalHacked = true;
        this.elMathModal.classList.add('hidden');
        this.api.addLuck(25);
        window.Verona.audio.playUnlock();
        window.Verona.audio.playSwarmBuzz();
        this.startAiSwarmStunSequence();
      } else {
        window.Verona.audio.playHurt();
        this.elMathFeedback.textContent = `${val} — Incorrect! Check order of operations and try again.`;
        this.elMathFeedback.className = 'r2-math-feedback error';
      }
    }

    // ==================== AI SWARM STUNNING THE DRONES ANIMATION ====================

    startAiSwarmStunSequence() {
      this.phase = 'swarm_stun';
      this.swarmTimer = 2.75;
      this.aiSwarm = [];

      const activeTargets = this.drones.filter((d) => d.alive);
      const count = 24;
      for (let i = 0; i < count; i++) {
        const target = activeTargets.length > 0 ? activeTargets[i % activeTargets.length] : null;
        const spreadAng = (i / count) * Math.PI * 2;
        this.aiSwarm.push({
          u: PT.TERMINAL.u + Math.cos(spreadAng) * 0.015,
          v: PT.TERMINAL.v + Math.sin(spreadAng) * 0.015,
          vu: Math.cos(spreadAng) * 0.22,
          vv: Math.sin(spreadAng) * 0.22 - 0.14,
          target,
          orbitAngle: spreadAng,
          orbitRad: 0.028 + (i % 3) * 0.014,
          orbitSpeed: (i % 2 === 0 ? 1 : -1) * (8 + Math.random() * 5),
          color: i % 3 === 0 ? '#00f59b' : i % 3 === 1 ? '#00e5ff' : '#ffcc33',
          trail: []
        });
      }

      this.spawnParticles(PT.TERMINAL.u, PT.TERMINAL.v, '#00e5ff', 28);
      this.stunRings.push({ u: PT.TERMINAL.u, v: PT.TERMINAL.v, r: 0.01, maxR: 0.22, color: '#00e5ff', life: 0.55, maxLife: 0.55 });
      this.addFloat(PT.TERMINAL.u, PT.TERMINAL.v - 0.06, 'AI SWARM DEPLOYED! +25 LUCK', '#00f59b');
      document.getElementById('hud-objective-text').textContent = 'AI Swarm Stunning M12GUIs Drones!';
      this.api.showComms(
        'CYBERDECK // AI SWARM UNLEASHED',
        'Math override accepted! Friendly AI micro-swarm is rushing and electro-stunning every M12GUIs drone on the terrace!',
        4.5
      );
    }

    triggerCupSunk() {
      if (this.cupSunk) return;
      this.cupSunk = true;
      this.balls = [];
      this.flagFlashTimer = 2.6;
      this.api.addLuck(25);
      window.Verona.audio.playCupDrop();
      window.Verona.audio.playUnlock();

      this.spawnParticles(PT.CUP.u, PT.CUP.v, '#ffcc33', 34);
      this.spawnParticles(PT.CUP.u, PT.CUP.v, '#ff2e5b', 24);
      this.addFloat(PT.CUP.u, PT.CUP.v - 0.06, 'ELEVATOR UNLOCKED!', '#ffcc33');
      document.getElementById('hud-objective-text').textContent = 'Back Nine Elevator Unlocked!';

      // Fade in Room-1-style open-background NUR5-E dialogue scene!
      setTimeout(() => {
        if (!this.active) return;
        this.phase = 'nur5e_dialogue';
        this.elNur5eText.textContent = NUR5E_LINE;
        this.elNur5eModal.classList.remove('hidden');
      }, 550);
    }

    // ==================== UPDATE LOOP ====================

    spawnParticles(u, v, color, count = 12) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 0.04 + Math.random() * 0.14;
        this.particles.push({
          u,
          v,
          vu: Math.cos(a) * s,
          vv: Math.sin(a) * s,
          r: 2 + Math.random() * 3,
          color,
          life: 0.35 + Math.random() * 0.35,
          maxLife: 0.7
        });
      }
    }

    addFloat(u, v, text, color = '#00f59b') {
      this.floats.push({ u, v, text, color, life: 1.4, maxLife: 1.4 });
    }

    isInSandtrap(u, v) {
      const dx = (u - PT.SANDTRAP.u) / PT.SANDTRAP.ru;
      const dy = (v - PT.SANDTRAP.v) / PT.SANDTRAP.rv;
      return dx * dx + dy * dy <= 1;
    }

    clampToAtrium(ent) {
      ent.u = Math.max(0.17, Math.min(0.87, ent.u));
      const domeTop = 0.34 + Math.pow((ent.u - 0.52) / 0.42, 2) * 0.11;
      const railingBot = 0.78 - Math.pow((ent.u - 0.52) / 0.48, 2) * 0.06;
      ent.v = Math.max(domeTop, Math.min(railingBot, ent.v));
    }

    update(dt, mv) {
      if (!this.active) return;
      this.time += dt;

      if (this.flagFlashTimer > 0) this.flagFlashTimer = Math.max(0, this.flagFlashTimer - dt);
      if (this.player.invuln > 0) this.player.invuln = Math.max(0, this.player.invuln - dt);
      if (this.player.dashCd > 0) this.player.dashCd = Math.max(0, this.player.dashCd - dt);
      if (this.player.shotCd > 0) this.player.shotCd = Math.max(0, this.player.shotCd - dt);
      if (this.player.swingAnim > 0) this.player.swingAnim = Math.max(0, this.player.swingAnim - dt);

      // Ambient rain along glass dome arches
      for (const r of this.rain) {
        r.x -= r.speed * 0.18 * dt;
        r.y += r.speed * dt;
        if (r.y > 0.38) {
          r.y = 0;
          r.x = Math.random() * 1.15;
        }
      }

      // Move Juliet during dodge, swarm_stun, or putt
      this.player.moving = false;
      if (this.phase === 'dodge' || this.phase === 'swarm_stun' || this.phase === 'putt') {
        if (this.player.dashTimer > 0) {
          this.player.dashTimer -= dt;
          this.player.u += this.player.dashVu * dt;
          this.player.v += this.player.dashVv * dt;
          this.player.moving = true;
        } else if (Math.hypot(mv.x, mv.y) > 0.06) {
          const slow = this.isInSandtrap(this.player.u, this.player.v) ? 0.62 : 1.0;
          const spd = 0.195 * slow;
          this.player.u += mv.x * spd * dt;
          this.player.v += mv.y * spd * dt * 1.25;
          this.player.moving = true;
          this.player.walkPhase += dt * 9.5;
          if (!this.aim.active) {
            this.player.facing = Math.atan2(mv.y, mv.x);
          }
        }
        this.clampToAtrium(this.player);
      }

      // Show proximity Math Hack prompt when near bottom-right railing terminal
      if (this.phase === 'dodge' && !this.terminalHacked) {
        const dTerm = Math.hypot(this.player.u - PT.TERMINAL.u, this.player.v - PT.TERMINAL.v);
        this.elHackPrompt.classList.toggle('hidden', dTerm > 0.16);
      } else {
        this.elHackPrompt.classList.add('hidden');
      }

      // Phase 1: Patrolling M12GUIs Drones
      if (this.phase === 'dodge') {
        const coneScale = this.api.hasUpgrade('ghost_firmware') ? 0.72 : 1.0;
        for (const d of this.drones) {
          if (!d.alive) continue;
          if (d.hitFlash > 0) d.hitFlash = Math.max(0, d.hitFlash - dt);
          if (d.permStunned || d.stunTimer > 0) {
            if (d.stunTimer > 0) d.stunTimer = Math.max(0, d.stunTimer - dt);
            d.alert = false;
            continue;
          }

          const wp = d.waypoints[d.wpIdx];
          const dx = wp.u - d.u;
          const dy = wp.v - d.v;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.015) {
            d.wpIdx = (d.wpIdx + 1) % d.waypoints.length;
          } else {
            d.u += (dx / dist) * d.speed * dt;
            d.v += (dy / dist) * d.speed * dt;
          }

          d.angle = d.sweepBase + Math.sin(this.time * d.sweepSpeed) * 0.62;

          // Scanner cone hit check
          const pdx = this.player.u - d.u;
          const pdy = this.player.v - d.v;
          const pDist = Math.hypot(pdx, pdy);
          const range = d.coneLen * coneScale;
          let spotted = false;
          if (pDist <= range) {
            const angToP = Math.atan2(pdy, pdx);
            let diff = Math.abs(angToP - d.angle);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff <= d.coneHalf) spotted = true;
          }
          d.alert = spotted;
          if (spotted && this.player.invuln <= 0) {
            this.player.invuln = 0.85;
            this.api.damagePlayer(8);
            this.addFloat(this.player.u, this.player.v - 0.05, 'SCANNER HIT!', '#ff2e5b');
            this.stunArcs.push({ u1: d.u, v1: d.v, u2: this.player.u, v2: this.player.v, color: '#ff2e5b', life: 0.2 });
          }
        }
      }

      // Phase 2B: Animated AI Micro-Swarm Flying Out & Electro-Stunning Every Drone!
      if (this.phase === 'swarm_stun') {
        this.swarmTimer -= dt;

        // Animate buzzing AI micro-swarm steering toward and orbiting each drone
        for (const w of this.aiSwarm) {
          w.trail.push({ u: w.u, v: w.v });
          if (w.trail.length > 7) w.trail.shift();

          if (w.target) {
            w.orbitAngle += w.orbitSpeed * dt;
            const goalU = w.target.u + Math.cos(w.orbitAngle) * w.orbitRad;
            const goalV = w.target.v + Math.sin(w.orbitAngle) * w.orbitRad * 0.85;
            const dx = goalU - w.u;
            const dy = goalV - w.v;
            w.vu += dx * 18 * dt;
            w.vv += dy * 18 * dt;
            w.vu *= Math.pow(0.08, dt);
            w.vv *= Math.pow(0.08, dt);
          }
          w.u += w.vu * dt;
          w.v += w.vv * dt;
        }

        // Staggered EMP stun strikes as the AI swarm surrounds each drone!
        const stunMarks = [2.15, 1.65, 1.15, 0.65];
        this.drones.forEach((d, idx) => {
          if (d.alive && !d.permStunned && this.swarmTimer <= stunMarks[idx]) {
            d.permStunned = true;
            d.alert = false;
            d.hitFlash = 0.4;
            window.Verona.audio.playDroneStun();
            this.stunRings.push({ u: d.u, v: d.v, r: 0.01, maxR: 0.14, color: '#00e5ff', life: 0.48, maxLife: 0.48 });
            this.spawnParticles(d.u, d.v, '#00e5ff', 18);
            this.spawnParticles(d.u, d.v, '#ffcc33', 12);
            this.addFloat(d.u, d.v - 0.05, '⚡ SWARM STUNNED!', '#00e5ff');
          }
        });

        // Electric stun arcs crackling from AI micro-swarm into stunned drones
        if (Math.random() < dt * 16 && this.aiSwarm.length > 0) {
          const wasp = this.aiSwarm[Math.floor(Math.random() * this.aiSwarm.length)];
          if (wasp.target && Math.hypot(wasp.u - wasp.target.u, wasp.v - wasp.target.v) < 0.09) {
            this.stunArcs.push({
              u1: wasp.u,
              v1: wasp.v,
              u2: wasp.target.u,
              v2: wasp.target.v,
              color: Math.random() < 0.5 ? '#00e5ff' : '#ffcc33',
              life: 0.12
            });
          }
        }

        if (this.swarmTimer <= 0) {
          this.drones.forEach((d) => {
            if (d.alive) d.permStunned = true;
          });
          this.aiSwarm = [];
          this.phase = 'putt';
          document.getElementById('hud-objective-text').textContent = 'Drones Stunned! Sink Putt into Red Flag Cup';
          this.api.showComms(
            'CYBERDECK // DRONES STUNNED',
            'AI swarm locked down all M12GUIs drones! Line up and sink your putt into the glowing red C ApUl@s cup.',
            5.5
          );
        }
      }

      // Ongoing idle electric sparks on permanently stunned drones (visible in putt & NUR5-E end scene!)
      for (const d of this.drones) {
        if (d.alive && d.permStunned && Math.random() < dt * 2.4) {
          this.spawnParticles(d.u, d.v, Math.random() < 0.5 ? '#00e5ff' : '#ffcc33', 2);
        }
      }

      // Update Active Golf Balls (hitting drones in dodge phase OR sinking cup in putt phase!)
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const b = this.balls[i];
        b.life -= dt;
        b.trail.push({ u: b.u, v: b.v });
        if (b.trail.length > 14) b.trail.shift();

        b.u += b.vu * dt;
        b.v += b.vv * dt;

        // Slight turf friction on putts; fast straight zip on drone shots
        if (b.isPutt) {
          const drag = this.isInSandtrap(b.u, b.v) ? 0.18 : 0.56;
          b.vu *= Math.pow(drag, dt);
          b.vv *= Math.pow(drag, dt);
        }

        // Bounce cleanly inside conservatory walls
        if (b.u < 0.18 || b.u > 0.87) {
          b.vu = -b.vu * 0.8;
          b.u = Math.max(0.18, Math.min(0.87, b.u));
          b.bounces++;
          window.Verona.audio.playRicochet(b.bounces);
        }
        if (b.v < 0.35 || b.v > 0.78) {
          b.vv = -b.vv * 0.8;
          b.v = Math.max(0.35, Math.min(0.78, b.v));
          b.bounces++;
          window.Verona.audio.playRicochet(b.bounces);
        }

        let remove = b.life <= 0 || (b.isPutt && Math.hypot(b.vu, b.vv) < 0.022);

        // Hit-test against M12GUIs Drones (generous hitbox so shooting drones feels great!)
        if (!remove && this.phase === 'dodge') {
          for (const d of this.drones) {
            if (!d.alive || d.permStunned) continue;
            if (Math.hypot(b.u - d.u, b.v - d.v) <= 0.044) {
              d.hp--;
              d.hitFlash = 0.25;
              d.stunTimer = 3.2;
              this.api.addLuck(14);
              if (b.bounces > 0) this.api.state.ricochetHits++;
              window.Verona.audio.playDroneClang();
              window.Verona.audio.playDroneStun();
              this.stunRings.push({ u: d.u, v: d.v, r: 0.008, maxR: 0.085, color: '#ffcc33', life: 0.35, maxLife: 0.35 });
              this.spawnParticles(d.u, d.v, '#00e5ff', 16);
              if (d.hp <= 0) {
                d.permStunned = true;
                this.addFloat(d.u, d.v - 0.05, 'DRONE KNOCKED OUT! ⚡', '#ffcc33');
              } else {
                this.addFloat(d.u, d.v - 0.05, 'STUNNED 3s!', '#00e5ff');
              }
              remove = true;
              break;
            }
          }
        }

        // Check Red Flagstick Cup in Putt Phase
        if (!remove && this.phase === 'putt' && !this.cupSunk) {
          const dCup = Math.hypot(b.u - PT.CUP.u, b.v - PT.CUP.v);
          if (dCup < 0.072) {
            b.vu += ((PT.CUP.u - b.u) / (dCup || 1)) * 0.6 * dt;
            b.vv += ((PT.CUP.v - b.v) / (dCup || 1)) * 0.6 * dt;
          }
          if (dCup <= 0.028) {
            this.triggerCupSunk();
            remove = true;
          }
        }

        if (remove) {
          if (b.isPutt && !this.cupSunk && this.phase === 'putt') {
            this.addFloat(b.u, b.v - 0.04, 'MISSED CUP — PUTT AGAIN!', '#ff9d1c');
          }
          this.balls.splice(i, 1);
        }
      }

      // Update FX
      for (let i = this.stunArcs.length - 1; i >= 0; i--) {
        this.stunArcs[i].life -= dt;
        if (this.stunArcs[i].life <= 0) this.stunArcs.splice(i, 1);
      }
      for (let i = this.stunRings.length - 1; i >= 0; i--) {
        const sr = this.stunRings[i];
        sr.life -= dt;
        sr.r = sr.maxR * (1 - sr.life / sr.maxLife);
        if (sr.life <= 0) this.stunRings.splice(i, 1);
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        p.u += p.vu * dt;
        p.v += p.vv * dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.floats.length - 1; i >= 0; i--) {
        const f = this.floats[i];
        f.life -= dt;
        f.v -= 0.035 * dt;
        if (f.life <= 0) this.floats.splice(i, 1);
      }
    }

    // ==================== RENDERER ====================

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

      // 1. Isometric Glass-Domed Conservatory Background Artwork
      if (this.bgLoaded) {
        ctx.drawImage(this.bgImg, bg.ox, bg.oy, bg.dw, bg.dh);
      }

      // Subtle rain & faint crimson/gold reflections on the upper glass arches
      ctx.save();
      ctx.strokeStyle = 'rgba(170, 225, 255, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const r of this.rain) {
        const rx = r.x * w;
        const ry = r.y * h;
        const rl = r.len * h;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - rl * 0.2, ry + rl);
      }
      ctx.stroke();

      const archGlow = ctx.createLinearGradient(0, 0, w, h * 0.28);
      archGlow.addColorStop(0, 'rgba(255, 46, 91, 0.08)');
      archGlow.addColorStop(0.5, 'rgba(255, 204, 51, 0.06)');
      archGlow.addColorStop(1, 'rgba(0, 229, 255, 0.08)');
      ctx.fillStyle = archGlow;
      ctx.fillRect(0, 0, w, h * 0.34);
      ctx.restore();

      // 2. Interactive Glowing Math Hack Terminal Overlay on Bottom-Right Railing Console
      const tx = toX(PT.TERMINAL.u);
      const ty = toY(PT.TERMINAL.v);
      const tPulse = 1 + Math.sin(this.time * 6) * 0.16;
      ctx.save();
      const termCol = this.terminalHacked ? '#00f59b' : '#00e5ff';
      ctx.strokeStyle = termCol;
      ctx.lineWidth = this.terminalHacked ? 2 : 3;
      ctx.shadowColor = termCol;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(tx, ty, 22 * (this.terminalHacked ? 1 : tPulse), 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = termCol;
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 5;
      ctx.fillText(this.terminalHacked ? 'AI SWARM DEPLOYED ✓' : 'MATH HACK TERMINAL [TAP/E]', tx, ty - 30);
      ctx.restore();

      // 3. Glowing Red Flagstick Cup Target
      const cupX = toX(PT.CUP.u);
      const cupY = toY(PT.CUP.v);
      const cupPulse = 1 + Math.sin(this.time * 7) * 0.18;
      ctx.save();
      const cupCol = this.cupSunk ? '#00f59b' : this.phase === 'putt' ? '#ffcc33' : 'rgba(255, 46, 91, 0.65)';
      ctx.strokeStyle = cupCol;
      ctx.lineWidth = this.phase === 'putt' || this.flagFlashTimer > 0 ? 3.5 : 2;
      ctx.shadowColor = cupCol;
      ctx.shadowBlur = this.phase === 'putt' ? 20 : 10;
      ctx.beginPath();
      ctx.ellipse(cupX, cupY, 18 * cupPulse, 11 * cupPulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (this.phase === 'putt' && !this.cupSunk) {
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffcc33';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 5;
        ctx.fillText('★ PUTT HERE TO UNLOCK ELEVATOR ★', cupX, cupY - 22);
      }
      ctx.restore();

      // 4. Diegetic Floor Arrow Guiding Juliet
      const px = toX(this.player.u);
      const py = toY(this.player.v);
      if (this.phase === 'dodge' || this.phase === 'putt') {
        const tgtX = this.phase === 'dodge' ? tx : cupX;
        const tgtY = this.phase === 'dodge' ? ty : cupY;
        const d = Math.hypot(tgtX - px, tgtY - py);
        if (d > 68) {
          const ang = Math.atan2(tgtY - py, tgtX - px);
          const ax = px + Math.cos(ang) * 46;
          const ay = py + Math.sin(ang) * 46;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = this.phase === 'dodge' ? '#00e5ff' : '#ffcc33';
          ctx.globalAlpha = 0.6 + Math.sin(this.time * 7) * 0.35;
          ctx.beginPath();
          ctx.moveTo(10, 0);
          ctx.lineTo(-5, -7);
          ctx.lineTo(-2, 0);
          ctx.lineTo(-5, 7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // 5. Patrolling & Stunned M12GUIs Drones
      const coneScale = this.api.hasUpgrade('ghost_firmware') ? 0.72 : 1.0;
      for (const d of this.drones) {
        if (!d.alive) continue;
        const jitterX = d.permStunned ? (Math.random() - 0.5) * 3 : 0;
        const jitterY = d.permStunned ? (Math.random() - 0.5) * 3 : Math.sin(this.time * 6 + d.u * 10) * 3;
        const dx = toX(d.u) + jitterX;
        const dy = toY(d.v) + jitterY;
        const isStunned = d.permStunned || d.stunTimer > 0;

        // Translucent Cyan Spotlight Cone (off when stunned!)
        if (!isStunned && this.phase === 'dodge') {
          const rPx = d.coneLen * coneScale * bg.dw;
          const coneGrad = ctx.createRadialGradient(dx, dy, 8, dx, dy, rPx);
          if (d.alert) {
            coneGrad.addColorStop(0, 'rgba(255, 46, 91, 0.45)');
            coneGrad.addColorStop(1, 'rgba(255, 46, 91, 0.04)');
          } else {
            coneGrad.addColorStop(0, 'rgba(0, 229, 255, 0.34)');
            coneGrad.addColorStop(1, 'rgba(0, 245, 155, 0.03)');
          }
          ctx.save();
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.moveTo(dx, dy);
          ctx.arc(dx, dy, rPx, d.angle - d.coneHalf, d.angle + d.coneHalf);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Drone Body
        ctx.save();
        ctx.translate(dx, dy);
        const stroke = d.hitFlash > 0 ? '#ffffff' : isStunned ? '#ffcc33' : d.alert ? '#ff2e5b' : '#00e5ff';
        ctx.fillStyle = isStunned ? '#152432' : '#0b1c2a';
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.6;
        ctx.shadowColor = stroke;
        ctx.shadowBlur = isStunned ? 16 : 12;

        if (d.kind === 'sentinel') {
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = stroke;
          ctx.beginPath();
          ctx.arc(Math.cos(d.angle) * 6, Math.sin(d.angle) * 6, 4.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.rotate(d.angle);
          ctx.beginPath();
          ctx.moveTo(17, 0);
          ctx.lineTo(0, 12);
          ctx.lineTo(-15, 0);
          ctx.lineTo(0, -12);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();

        // Stun badge & crackling ring above stunned drones
        if (isStunned) {
          ctx.save();
          ctx.strokeStyle = 'rgba(0, 229, 255, 0.75)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(dx, dy, 21, this.time * 5, this.time * 5 + Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = 'bold 9.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffcc33';
          ctx.shadowColor = '#000';
          ctx.shadowBlur = 4;
          ctx.fillText('⚡ STUNNED', dx, dy - 24);
          ctx.restore();
        }
      }

      // 6. Buzzing AI Micro-Swarm Nano-Drones (Post-Math-Hack Animation!)
      for (const w of this.aiSwarm) {
        const wx = toX(w.u);
        const wy = toY(w.v);
        ctx.save();
        if (w.trail.length > 1) {
          ctx.strokeStyle = w.color;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 2;
          ctx.beginPath();
          w.trail.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(toX(pt.u), toY(pt.v));
            else ctx.lineTo(toX(pt.u), toY(pt.v));
          });
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = w.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(wx, wy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. Expanding EMP Stun Rings & Jagged Electric Arcs
      for (const sr of this.stunRings) {
        const a = Math.max(0, sr.life / sr.maxLife);
        ctx.save();
        ctx.strokeStyle = sr.color;
        ctx.globalAlpha = a;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(toX(sr.u), toY(sr.v), sr.r * bg.dw, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const l of this.stunArcs) {
        const x1 = toX(l.u1);
        const y1 = toY(l.v1);
        const x2 = toX(l.u2);
        const y2 = toY(l.v2);
        const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * 16;
        const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * 16;
        ctx.save();
        ctx.strokeStyle = l.color;
        ctx.lineWidth = 2.8;
        ctx.shadowColor = l.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(mx, my);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Easy Aim Preview Line + Target Lock-On Reticle (Works on Drones AND Cup!)
      if ((this.phase === 'dodge' || this.phase === 'putt') && this.aim.active) {
        const locked = this.aim.lockedTarget;
        const ex = locked ? toX(locked.u) : px + Math.cos(this.aim.angle) * (120 + this.aim.power * 200);
        const ey = locked ? toY(locked.v) : py + Math.sin(this.aim.angle) * (120 + this.aim.power * 200);
        const lineCol = locked ? '#ffcc33' : '#00f59b';

        ctx.save();
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = locked ? 3.5 : 2.8;
        ctx.setLineDash([8, 8]);
        ctx.lineDashOffset = -this.time * 48;
        ctx.shadowColor = lineCol;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);

        if (locked) {
          // Pulsing target lock reticle on the targeted drone or cup!
          ctx.strokeStyle = '#ffcc33';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(ex, ey, 22 + Math.sin(this.time * 14) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = 'bold 9.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffcc33';
          ctx.fillText(locked.kind === 'cup' ? 'CUP LOCK' : 'DRONE LOCK', ex, ey - 28);
        } else {
          ctx.fillStyle = '#00f59b';
          ctx.beginPath();
          ctx.arc(ex, ey, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 9. Active Golf Balls
      for (const b of this.balls) {
        const bx = toX(b.u);
        const by = toY(b.v);
        ctx.save();
        if (b.trail.length > 1) {
          ctx.strokeStyle = b.isPutt ? 'rgba(0, 245, 155, 0.7)' : 'rgba(255, 204, 51, 0.75)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          b.trail.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(toX(pt.u), toY(pt.v));
            else ctx.lineTo(toX(pt.u), toY(pt.v));
          });
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = b.isPutt ? '#00f59b' : '#ffcc33';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 10. Animated 4-Frame Juliet Golfer Sprite
      this.drawJulietSprite(ctx, px, py);

      // 11. Particles & Floating Text
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(toX(p.u), toY(p.v), p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const f of this.floats) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
        ctx.font = '900 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = f.color;
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 5;
        ctx.fillText(f.text, toX(f.u), toY(f.v));
        ctx.restore();
      }
    }

    drawJulietSprite(ctx, x, y) {
      const aimAngle = this.aim.active ? this.aim.angle : this.player.facing;
      const flash = this.player.invuln > 0 && Math.floor(this.time * 18) % 2 === 0;

      // Pick sprite frame: 3 = swing follow-through, 1/2 = walk stride, 0 = idle bob
      let frameIdx = 0;
      if (this.player.swingAnim > 0) {
        frameIdx = 3;
      } else if (this.player.moving) {
        frameIdx = Math.floor(this.player.walkPhase) % 2 === 0 ? 1 : 2;
      }
      const idleBob = this.player.moving ? 0 : Math.sin(this.time * 4.5) * 2;
      const spriteSize = 78;

      ctx.save();
      ctx.translate(x, y);

      // Ground shadow + subtle glowing foot ring
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 26, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      const ringCol = flash ? '#ffffff' : this.phase === 'putt' ? '#ffcc33' : '#00f59b';
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = ringCol;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(0, 25, 21, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Render animated sprite frame from player_sprite.png (4 frames x 256px)
      if (this.spriteLoaded) {
        ctx.save();
        ctx.translate(0, idleBob - 10);
        if (Math.cos(aimAngle) >= 0) ctx.scale(-1, 1);
        ctx.drawImage(
          this.spriteImg,
          frameIdx * 256,
          0,
          256,
          256,
          -spriteSize / 2,
          -spriteSize / 2,
          spriteSize,
          spriteSize
        );
        ctx.restore();
      }

      // Small glowing aim direction indicator chevron
      ctx.save();
      ctx.rotate(aimAngle);
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.moveTo(32, 0);
      ctx.lineTo(24, -4.5);
      ctx.lineTo(26, 0);
      ctx.lineTo(24, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }
  }

  window.Verona.Room2Conservatory = Room2Conservatory;
})();
