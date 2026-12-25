(function () {
  window.Verona = window.Verona || {};

  // Exact 15x9 tile grid matching room3_bg.jpg (1920x1080) to the single pixel!
  const COLS = 15;
  const ROWS = 9;
  const PAD_L = 84 / 1920;
  const PAD_T = 72 / 1080;
  const MAZE_W = (1920 - 168) / 1920;
  const MAZE_H = (1080 - 114) / 1080;
  const TW = MAZE_W / COLS;
  const TH = MAZE_H / ROWS;

  const GRID = [
    '###############',
    '#E.....#.....E#',
    '#.##.#.#.#.##.#',
    '#.#.........#.#',
    '#A..#..V..#..B#',
    '#.#.........#.#',
    '#.##.#.#.#.##.#',
    '#E...........E#',
    '###############'
  ];

  function tileCenter(c, r) {
    return {
      u: PAD_L + (c + 0.5) * TW,
      v: PAD_T + (r + 0.5) * TH
    };
  }

  function isWall(c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
    return GRID[r][c] === '#';
  }

  function tileRect(c, r) {
    return {
      x: PAD_L + c * TW,
      y: PAD_T + r * TH,
      w: TW,
      h: TH
    };
  }

  const DIRS = [
    { dc: 1, dr: 0 },
    { dc: -1, dr: 0 },
    { dc: 0, dr: 1 },
    { dc: 0, dr: -1 }
  ];

  class Room3Maze {
    constructor(gameAPI) {
      this.api = gameAPI;
      this.active = false;
      this.time = 0;

      // Assets
      this.bgImg = new Image();
      this.bgLoaded = false;
      this.bgImg.onload = () => { this.bgLoaded = true; };
      this.bgImg.src = 'room3_bg.jpg';

      this.cartImg = new Image();
      this.cartLoaded = false;
      this.cartImg.onload = () => { this.cartLoaded = true; };
      this.cartImg.src = 'golf_cart.png';

      this.spriteImg = new Image();
      this.spriteLoaded = false;
      this.spriteImg.onload = () => { this.spriteLoaded = true; };
      this.spriteImg.src = 'player_sprite.png';

      // Precompute hedge AABBs directly from GRID
      this.hedgeRects = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (isWall(c, r)) this.hedgeRects.push(tileRect(c, r));
        }
      }

      // State
      this.empTimer = 0;
      this.slowCartTimer = 0;
      this.vaultUnlocked = false;
      this.exiting = false;

      // Active Hacker Space Timing Modal
      this.hackingSpace = null;
      this.hackNeedle = 0.1;
      this.hackDir = 1;

      // Entities
      this.player = null;
      this.carts = [];
      this.empNodes = [];
      this.hackerSpaces = [];
      this.pips = [];
      this.particles = [];
      this.rings = [];
      this.floats = [];
      this.rain = [];
      for (let i = 0; i < 68; i++) {
        this.rain.push({
          x: Math.random(),
          y: Math.random(),
          len: 0.022 + Math.random() * 0.024,
          speed: 0.58 + Math.random() * 0.42
        });
      }

      // DOM elements
      this.elRoot = document.getElementById('room3-ui');
      this.elHackModal = document.getElementById('r3-hack-modal');
      this.elHackTitle = document.getElementById('r3-hack-title');
      this.elHackSub = document.getElementById('r3-hack-sub');
      this.elHackNeedle = document.getElementById('r3-hack-needle');
      this.elHackStatus = document.getElementById('r3-hack-status');
      this.elEmpBanner = document.getElementById('r3-emp-banner');

      this.bound = false;
      this.bindUI();
    }

    bindUI() {
      if (this.bound) return;
      this.bound = true;

      document.getElementById('r3-hack-lock-btn').addEventListener('pointerdown', (e) => {
        if (!this.active || !this.hackingSpace) return;
        e.preventDefault();
        window.Verona.audio.ensure();
        this.attemptHackLock();
      });

      document.getElementById('r3-hack-cancel').addEventListener('click', () => {
        if (!this.active || !this.hackingSpace) return;
        this.closeHackModal(false);
      });
    }

    mount() {
      this.active = true;
      this.time = 0;
      this.empTimer = 0;
      this.slowCartTimer = 0;
      this.vaultUnlocked = false;
      this.exiting = false;
      this.hackingSpace = null;
      this.particles = [];
      this.rings = [];
      this.floats = [];

      // Spawn Juliet cleanly at bottom-center tile (7, 7)
      const sp = tileCenter(7, 7);
      this.player = {
        u: sp.u,
        v: sp.v,
        ru: TW * 0.28,
        rv: TH * 0.28,
        facing: -Math.PI / 2,
        moving: false,
        walkPhase: 0,
        swingAnim: 0,
        swingCd: 0,
        dashCd: 0,
        dashTimer: 0,
        dashVu: 0,
        dashVv: 0,
        invuln: 1.0
      };

      // 2 Interactive Hacker Spaces (West Alcove (1,4) & East Alcove (13,4))
      const ha = tileCenter(1, 4);
      const hb = tileCenter(13, 4);
      this.hackerSpaces = [
        { id: 'A', label: 'HACKER SPACE A', u: ha.u, v: ha.v, hacked: false, reentryCooldown: 0 },
        { id: 'B', label: 'HACKER SPACE B', u: hb.u, v: hb.v, hacked: false, reentryCooldown: 0 }
      ];

      // 4 Corner EMP Nodes aligned with the 4 glowing cyan corner pads!
      this.empNodes = [
        { id: 'TL', ...tileCenter(1, 1), active: true },
        { id: 'TR', ...tileCenter(13, 1), active: true },
        { id: 'BL', ...tileCenter(1, 7), active: true },
        { id: 'BR', ...tileCenter(13, 7), active: true }
      ];

      // Scatter collectible Data-Pips across open corridor tiles (recharges Luck!)
      this.pips = [];
      for (let r = 1; r < ROWS - 1; r++) {
        for (let c = 1; c < COLS - 1; c++) {
          const ch = GRID[r][c];
          if (ch === '.' && !(c === 7 && r === 7)) {
            this.pips.push({ ...tileCenter(c, r), collected: false });
          }
        }
      }

      // 4 Autonomous Golf Carts (Chaser, Ambusher, 2 Patrollers) on clean grid tiles
      this.carts = [
        this.makeCart('chaser', 'CHASER', 5, 1, 1, 0, '#ff2e5b', 0.13, { c: 1, r: 1 }),
        this.makeCart('ambusher', 'AMBUSHER', 9, 1, -1, 0, '#ff9d1c', 0.125, { c: 13, r: 1 }),
        this.makeCart('patrol_w', 'PATROL', 3, 5, 0, -1, '#d9b85c', 0.115, { c: 1, r: 7 }),
        this.makeCart('patrol_e', 'PATROL', 11, 5, 0, -1, '#d9b85c', 0.115, { c: 13, r: 7 })
      ];

      this.elRoot.classList.remove('hidden');
      this.elHackModal.classList.add('hidden');
      this.elEmpBanner.classList.add('hidden');

      document.getElementById('hud-room-title').textContent = 'ROOM 3/5 — THE BACK NINE GAUNTLET';
      this.updateObjectiveHUD();

      // Somber Christmas Rock Opera Soundtrack!
      window.Verona.audio.startRockOperaChristmas();

      this.api.showComms(
        'CYBERDECK // BACK NINE HEDGE MAZE',
        'Hack BOTH West & East Hacker Spaces to open the central Vault Hatch! Grab cyan EMP corners to make carts flee & smash them with SWING.',
        6.5
      );
    }

    makeCart(role, label, c, r, dc, dr, color, speed, respawnTile) {
      const pos = tileCenter(c, r);
      const nextC = !isWall(c + dc, r + dr) ? c + dc : c;
      const nextR = !isWall(c + dc, r + dr) ? r + dr : r;
      return {
        role,
        label,
        u: pos.u,
        v: pos.v,
        curC: c,
        curR: r,
        toC: nextC,
        toR: nextR,
        dc,
        dr,
        color,
        baseSpeed: speed,
        angle: Math.atan2(dr, dc),
        respawnTile,
        respawnTimer: 0
      };
    }

    unmount() {
      this.active = false;
      this.hackingSpace = null;
      this.elRoot.classList.add('hidden');
      this.elHackModal.classList.add('hidden');
      this.elEmpBanner.classList.add('hidden');
    }

    updateObjectiveHUD() {
      const done = this.hackerSpaces.filter((h) => h.hacked).length;
      const el = document.getElementById('hud-objective-text');
      if (this.vaultUnlocked) {
        el.textContent = 'VAULT OPEN! Step onto the Central Hatch → Room 4 (3D)';
      } else {
        el.textContent = `Hack West & East Hacker Spaces (${done}/2) • Grab Corner EMP Nodes`;
      }
    }

    // ==================== HACKER SPACE QUICK TIMING MODAL ====================

    openHackModal(space) {
      this.hackingSpace = space;
      this.hackNeedle = 0.08;
      this.hackDir = 1;
      this.elHackTitle.textContent = `${space.label} // VAULT OVERRIDE`;
      this.elHackSub.textContent =
        space.id === 'A'
          ? 'Tap LOCK OVERRIDE in the emerald band to unlock 50% of the Vault & slow carts!'
          : 'Tap LOCK OVERRIDE in the emerald band to open the central Vault Hatch!';
      this.elHackStatus.textContent = 'Press SPACE / E or tap LOCK OVERRIDE';
      this.elHackStatus.className = 'r3-hack-status';
      this.elHackModal.classList.remove('hidden');
      window.Verona.audio.playHack();
    }

    closeHackModal(success) {
      if (this.hackingSpace && !success) {
        this.hackingSpace.reentryCooldown = 1.6;
      }
      this.hackingSpace = null;
      this.elHackModal.classList.add('hidden');
    }

    attemptHackLock() {
      if (!this.hackingSpace) return;
      if (this.hackNeedle >= 0.33 && this.hackNeedle <= 0.67) {
        const space = this.hackingSpace;
        space.hacked = true;
        this.closeHackModal(true);

        window.Verona.audio.playUnlock();
        this.api.addLuck(25);
        this.slowCartTimer = Math.max(this.slowCartTimer, 4.5);
        this.rings.push({ u: space.u, v: space.v, r: 0.01, maxR: 0.2, color: '#00f59b', life: 0.55, maxLife: 0.55 });
        this.spawnParticles(space.u, space.v, '#00f59b', 22);

        const done = this.hackerSpaces.filter((h) => h.hacked).length;
        const vc = tileCenter(7, 4);
        if (done === 1) {
          this.addFloat(space.u, space.v - 0.05, 'LOCK 1/2 CLEARED! CARTS SLOWED', '#00f59b');
          this.api.showComms(
            'CYBERDECK // 50% VAULT LOCK DROPPED',
            'First Hacker Space breached! Patrolling carts slowed briefly—head across to the opposite alcove!',
            5.0
          );
        } else {
          this.vaultUnlocked = true;
          this.rings.push({ u: vc.u, v: vc.v, r: 0.01, maxR: 0.26, color: '#ffcc33', life: 0.7, maxLife: 0.7 });
          this.addFloat(vc.u, vc.v - 0.06, 'VAULT ELEVATOR UNLOCKED!', '#ffcc33');
          this.api.showComms(
            'CYBERDECK // VAULT ELEVATOR OPEN!',
            'Both Hacker Spaces breached! Follow the pulsing arrow straight to the center hatch for Room 4 (3D)!',
            5.5
          );
        }
        this.updateObjectiveHUD();
      } else {
        window.Verona.audio.playHurt();
        this.elHackStatus.textContent = 'Timing missed! Tap inside the green center zone.';
        this.elHackStatus.className = 'r3-hack-status error';
      }
    }

    // ==================== PLAYER ACTIONS ====================

    triggerSwingAction() {
      if (!this.active) return;
      if (this.hackingSpace) {
        this.attemptHackLock();
        return;
      }
      if (this.player.swingCd > 0) return;
      this.player.swingCd = 0.4;
      this.player.swingAnim = 0.28;
      window.Verona.audio.playSwing();
      this.rings.push({ u: this.player.u, v: this.player.v, r: 0.01, maxR: 0.08, color: '#00f59b', life: 0.22, maxLife: 0.22 });

      for (const c of this.carts) {
        if (c.respawnTimer > 0) continue;
        const d = Math.hypot(c.u - this.player.u, (c.v - this.player.v) * 0.5625);
        if (d <= 0.085) {
          if (this.empTimer > 0) {
            this.smashCart(c);
          } else {
            window.Verona.audio.playDroneClang();
            this.spawnParticles(c.u, c.v, '#ffcc33', 10);
            this.addFloat(c.u, c.v - 0.04, 'GRAB EMP CORNER TO SMASH!', '#ff9d1c');
          }
        }
      }
    }

    triggerHackAction() {
      if (!this.active) return;
      if (this.hackingSpace) {
        this.attemptHackLock();
        return;
      }
      for (const hs of this.hackerSpaces) {
        if (!hs.hacked && Math.hypot(this.player.u - hs.u, (this.player.v - hs.v) * 0.5625) < 0.075) {
          this.openHackModal(hs);
          return;
        }
      }
      window.Verona.audio.playHack();
      this.slowCartTimer = Math.max(this.slowCartTimer, 2.2);
      this.rings.push({ u: this.player.u, v: this.player.v, r: 0.01, maxR: 0.14, color: '#00e5ff', life: 0.35, maxLife: 0.35 });
      this.addFloat(this.player.u, this.player.v - 0.05, 'PULSE: CARTS SLOWED', '#00e5ff');
    }

    triggerDashAction(mv) {
      if (!this.active || this.hackingSpace || !this.api.hasUpgrade('sand_wedge_dash') || this.player.dashCd > 0) return;
      this.player.dashCd = 2.2;
      this.player.dashTimer = 0.2;
      this.player.invuln = Math.max(this.player.invuln, 0.35);
      const ang = Math.hypot(mv.x, mv.y) > 0.15 ? Math.atan2(mv.y, mv.x) : this.player.facing;
      this.player.dashVu = Math.cos(ang) * 0.48;
      this.player.dashVv = Math.sin(ang) * 0.48 * 1.65;
      window.Verona.audio.playDash();
      this.spawnParticles(this.player.u, this.player.v, '#ffcc33', 14);
    }

    smashCart(c) {
      window.Verona.audio.playExplosion();
      window.Verona.audio.playDroneClang();
      this.spawnParticles(c.u, c.v, '#00e5ff', 20);
      this.spawnParticles(c.u, c.v, '#ffcc33', 16);
      this.addFloat(c.u, c.v - 0.05, 'CART SMASHED! +20 LUCK', '#ffcc33');
      this.api.addLuck(20);
      this.api.onEliminationReward();

      c.respawnTimer = 3.2;
      const rt = c.respawnTile;
      const pos = tileCenter(rt.c, rt.r);
      c.u = pos.u;
      c.v = pos.v;
      c.curC = rt.c;
      c.curR = rt.r;
      c.toC = rt.c;
      c.toR = rt.r;
    }

    // ==================== KINETIC FREE-FLOWING COLLISION & GRID CART AI ====================

    resolvePlayerHedges() {
      const p = this.player;
      for (let i = 0; i < this.hedgeRects.length; i++) {
        const r = this.hedgeRects[i];
        const cx = Math.max(r.x, Math.min(p.u, r.x + r.w));
        const cy = Math.max(r.y, Math.min(p.v, r.y + r.h));
        const dx = p.u - cx;
        const dy = p.v - cy;
        // Aspect-normalized ellipse collision so vertical & horizontal clearance feel identical
        const nx = dx / p.ru;
        const ny = dy / p.rv;
        const dSq = nx * nx + ny * ny;
        if (dSq < 1) {
          const d = Math.sqrt(dSq);
          if (d > 0.0001) {
            p.u += (nx / d - nx) * p.ru;
            p.v += (ny / d - ny) * p.rv;
          } else {
            const left = Math.abs(p.u - r.x);
            const right = Math.abs(r.x + r.w - p.u);
            const top = Math.abs(p.v - r.y);
            const bot = Math.abs(r.y + r.h - p.v);
            const m = Math.min(left, right, top, bot);
            if (m === left) p.u = r.x - p.ru;
            else if (m === right) p.u = r.x + r.w + p.ru;
            else if (m === top) p.v = r.y - p.rv;
            else p.v = r.y + r.h + p.rv;
          }
        }
      }
    }

    movePlayer(dt, mv) {
      const p = this.player;
      let du = 0;
      let dv = 0;
      if (p.dashTimer > 0) {
        p.dashTimer -= dt;
        du = p.dashVu * dt;
        dv = p.dashVv * dt;
        p.moving = true;
      } else if (Math.hypot(mv.x, mv.y) > 0.07) {
        const spd = 0.21;
        du = mv.x * spd * dt;
        dv = mv.y * spd * dt * 1.65;
        p.moving = true;
        p.walkPhase += dt * 10;
        p.facing = Math.atan2(mv.y, mv.x);
      } else {
        p.moving = false;
        return;
      }

      // Separate-axis sliding + subtle corner-alignment assist so Juliet NEVER snags on hedge corners!
      p.u += du;
      this.resolvePlayerHedges();
      p.v += dv;
      this.resolvePlayerHedges();
    }

    chooseCartNextTile(c) {
      const valid = [];
      for (const d of DIRS) {
        const nc = c.curC + d.dc;
        const nr = c.curR + d.dr;
        if (!isWall(nc, nr) && !(nc === 7 && nr === 4)) {
          valid.push({ c: nc, r: nr, dc: d.dc, dr: d.dr });
        }
      }
      const noReverse = valid.filter((v) => !(v.dc === -c.dc && v.dr === -c.dr));
      const opts = noReverse.length > 0 ? noReverse : valid;
      if (opts.length === 0) return { c: c.curC, r: c.curR, dc: 0, dr: 0 };

      // EMP Flee: maximize distance from Juliet
      if (this.empTimer > 0) {
        let best = opts[0];
        let bestD = -1;
        for (const o of opts) {
          const pos = tileCenter(o.c, o.r);
          const dist = Math.hypot(pos.u - this.player.u, (pos.v - this.player.v) * 0.5625);
          if (dist > bestD) { bestD = dist; best = o; }
        }
        return best;
      }

      // Patrollers prefer outer ring tiles (c===1, c===13, r===1, r===7) with smooth loop flow
      if (c.role === 'patrol_w' || c.role === 'patrol_e') {
        const outer = opts.filter((o) => o.c === 1 || o.c === 13 || o.r === 1 || o.r === 7);
        if (outer.length > 0) {
          const straight = outer.find((o) => o.dc === c.dc && o.dr === c.dr);
          return straight || outer[Math.floor(Math.random() * outer.length)];
        }
      }

      // Chaser targets Juliet directly; Ambusher leads ahead of Juliet!
      let targetU = this.player.u;
      let targetV = this.player.v;
      if (c.role === 'ambusher') {
        targetU += Math.cos(this.player.facing) * TW * 2.5;
        targetV += Math.sin(this.player.facing) * TH * 2.5;
      }

      let best = opts[0];
      let bestD = 999;
      for (const o of opts) {
        const pos = tileCenter(o.c, o.r);
        const dist = Math.hypot(pos.u - targetU, (pos.v - targetV) * 0.5625);
        if (dist < bestD) { bestD = dist; best = o; }
      }
      return best;
    }

    updateCarts(dt) {
      const slowMult = this.empTimer > 0 ? 0.54 : this.slowCartTimer > 0 ? 0.52 : 1.0;

      for (const c of this.carts) {
        if (c.respawnTimer > 0) {
          c.respawnTimer -= dt;
          continue;
        }

        const dst = tileCenter(c.toC, c.toR);
        const dx = dst.u - c.u;
        const dy = dst.v - c.v;
        const dist = Math.hypot(dx, dy);
        const step = c.baseSpeed * slowMult * dt;

        if (dist <= step + 0.004) {
          c.u = dst.u;
          c.v = dst.v;
          c.curC = c.toC;
          c.curR = c.toR;
          const next = this.chooseCartNextTile(c);
          c.toC = next.c;
          c.toR = next.r;
          c.dc = next.dc;
          c.dr = next.dr;
        } else {
          c.u += (dx / dist) * step;
          c.v += (dy / dist) * step;
          const targetAng = Math.atan2(dy * 0.5625, dx);
          let diff = targetAng - c.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          c.angle += diff * Math.min(1, dt * 15);
        }

        const dPlayer = Math.hypot(c.u - this.player.u, (c.v - this.player.v) * 0.5625);
        if (dPlayer < 0.04) {
          if (this.empTimer > 0) {
            if (this.player.swingAnim > 0) this.smashCart(c);
          } else if (this.player.invuln <= 0) {
            this.player.invuln = 1.25;
            this.api.damagePlayer(14);
            this.addFloat(this.player.u, this.player.v - 0.05, 'CART HIT!', '#ff2e5b');
            this.spawnParticles(this.player.u, this.player.v, '#ff2e5b', 14);
          }
        }
      }
    }

    // ==================== MAIN UPDATE LOOP ====================

    spawnParticles(u, v, color, count = 12) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 0.04 + Math.random() * 0.14;
        this.particles.push({
          u, v,
          vu: Math.cos(a) * s,
          vv: Math.sin(a) * s,
          r: 2 + Math.random() * 3,
          color,
          life: 0.32 + Math.random() * 0.35,
          maxLife: 0.67
        });
      }
    }

    addFloat(u, v, text, color = '#00f59b') {
      this.floats.push({ u, v, text, color, life: 1.4, maxLife: 1.4 });
    }

    update(dt, mv) {
      if (!this.active) return;
      this.time += dt;

      for (const r of this.rain) {
        r.x -= r.speed * 0.2 * dt;
        r.y += r.speed * dt;
        if (r.y > 1.05) { r.y = -0.04; r.x = Math.random() * 1.2; }
      }

      if (this.hackingSpace) {
        this.hackNeedle += this.hackDir * 1.15 * dt;
        if (this.hackNeedle >= 0.96) { this.hackNeedle = 0.96; this.hackDir = -1; }
        else if (this.hackNeedle <= 0.04) { this.hackNeedle = 0.04; this.hackDir = 1; }
        this.elHackNeedle.style.left = `${(this.hackNeedle * 100).toFixed(1)}%`;
        return;
      }

      if (this.empTimer > 0) {
        this.empTimer = Math.max(0, this.empTimer - dt);
        this.elEmpBanner.classList.remove('hidden');
        this.elEmpBanner.textContent = `⚡ EMP ACTIVE (${this.empTimer.toFixed(1)}s) — CARTS FLEEING! SWING TO SMASH!`;
        if (this.empTimer <= 0) this.elEmpBanner.classList.add('hidden');
      }
      if (this.slowCartTimer > 0) this.slowCartTimer = Math.max(0, this.slowCartTimer - dt);

      if (this.player.invuln > 0) this.player.invuln = Math.max(0, this.player.invuln - dt);
      if (this.player.swingCd > 0) this.player.swingCd = Math.max(0, this.player.swingCd - dt);
      if (this.player.swingAnim > 0) this.player.swingAnim = Math.max(0, this.player.swingAnim - dt);
      if (this.player.dashCd > 0) this.player.dashCd = Math.max(0, this.player.dashCd - dt);

      this.movePlayer(dt, mv);
      this.updateCarts(dt);

      // Collect Data-Pips (+2 Luck)
      for (const pip of this.pips) {
        if (pip.collected) continue;
        if (Math.hypot(this.player.u - pip.u, (this.player.v - pip.v) * 0.5625) < 0.032) {
          pip.collected = true;
          this.api.addLuck(2);
          window.Verona.audio.playMathClick();
          this.spawnParticles(pip.u, pip.v, '#00f59b', 4);
        }
      }

      // Check 4 Corner EMP Nodes
      for (const emp of this.empNodes) {
        if (!emp.active) continue;
        if (Math.hypot(this.player.u - emp.u, (this.player.v - emp.v) * 0.5625) < 0.042) {
          emp.active = false;
          this.empTimer = 6.0;
          this.api.addLuck(15);
          window.Verona.audio.playSwarmBuzz();
          window.Verona.audio.playDroneStun();
          this.rings.push({ u: emp.u, v: emp.v, r: 0.01, maxR: 0.55, color: '#00e5ff', life: 0.7, maxLife: 0.7 });
          this.spawnParticles(emp.u, emp.v, '#00e5ff', 24);
          this.addFloat(emp.u, emp.v - 0.05, '⚡ EMP WAVE 6s! SMASH CARTS!', '#00e5ff');
          for (const c of this.carts) {
            if (c.respawnTimer <= 0) {
              const tmpC = c.curC; const tmpR = c.curR;
              c.curC = c.toC; c.curR = c.toR;
              c.toC = tmpC; c.toR = tmpR;
              c.dc = -c.dc; c.dr = -c.dr;
            }
          }
        }
      }

      // Check Hacker Spaces A & B
      for (const hs of this.hackerSpaces) {
        if (hs.reentryCooldown > 0) hs.reentryCooldown = Math.max(0, hs.reentryCooldown - dt);
        if (!hs.hacked && hs.reentryCooldown <= 0) {
          if (Math.hypot(this.player.u - hs.u, (this.player.v - hs.v) * 0.5625) < 0.038) {
            this.openHackModal(hs);
            break;
          }
        }
      }

      // Check Central Vault Elevator Hatch -> 1s Glitch Transition to Room 4 (3D)
      if (this.vaultUnlocked && !this.exiting) {
        const vc = tileCenter(7, 4);
        if (Math.hypot(this.player.u - vc.u, (this.player.v - vc.v) * 0.5625) < 0.045) {
          this.exiting = true;
          this.api.onRoom3Complete();
        }
      }

      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        r.r = r.maxR * (1 - r.life / r.maxLife);
        if (r.life <= 0) this.rings.splice(i, 1);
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
        f.v -= 0.032 * dt;
        if (f.life <= 0) this.floats.splice(i, 1);
      }
    }

    // ==================== RENDERER ====================

    getBgRect(w, h) {
      const imgAspect = this.bgLoaded ? this.bgImg.width / this.bgImg.height : 16 / 9;
      const viewAspect = w / h;
      let dw, dh, ox, oy;
      if (viewAspect > imgAspect) {
        dw = w; dh = w / imgAspect; ox = 0; oy = (h - dh) * 0.5;
      } else {
        dh = h; dw = h * imgAspect; ox = (w - dw) * 0.5; oy = 0;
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

      // 1. Pixel-Aligned Wide-Corridor Ink-and-Crosshatch Hedge Maze Background
      if (this.bgLoaded) {
        ctx.drawImage(this.bgImg, bg.ox, bg.oy, bg.dw, bg.dh);
      }

      // 2. Collectible Glowing Data-Pips
      ctx.save();
      for (const pip of this.pips) {
        if (pip.collected) continue;
        ctx.fillStyle = 'rgba(0, 245, 155, 0.85)';
        ctx.shadowColor = '#00f59b';
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(toX(pip.u), toY(pip.v), 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Four Corner EMP Nodes
      for (const emp of this.empNodes) {
        if (!emp.active) continue;
        const ex = toX(emp.u);
        const ey = toY(emp.v);
        const pulse = 1 + Math.sin(this.time * 7) * 0.2;
        ctx.save();
        ctx.strokeStyle = '#00e5ff';
        ctx.fillStyle = 'rgba(0, 229, 255, 0.24)';
        ctx.lineWidth = 2.8;
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(ex, ey, 16 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.font = 'bold 9.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#a8f8ff';
        ctx.fillText('EMP', ex, ey - 20);
        ctx.restore();
      }

      // 4. Two Interactive Hacker Spaces (West & East Alcoves)
      for (const hs of this.hackerSpaces) {
        const hx = toX(hs.u);
        const hy = toY(hs.v);
        const pulse = 1 + Math.sin(this.time * 6) * 0.1;
        const col = hs.hacked ? '#00f59b' : hs.id === 'A' ? '#00e5ff' : '#ffcc33';
        ctx.save();
        ctx.fillStyle = hs.hacked ? 'rgba(0, 245, 155, 0.22)' : 'rgba(0, 229, 255, 0.16)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.shadowColor = col;
        ctx.shadowBlur = 16;
        const rw = 48 * (hs.hacked ? 1 : pulse);
        const rh = 38 * (hs.hacked ? 1 : pulse);
        ctx.fillRect(hx - rw / 2, hy - rh / 2, rw, rh);
        ctx.strokeRect(hx - rw / 2, hy - rh / 2, rw, rh);
        ctx.shadowBlur = 0;
        ctx.font = '900 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = col;
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 5;
        ctx.fillText(hs.hacked ? `${hs.label} ✓` : hs.label, hx, hy - 25);
        ctx.restore();
      }

      // 5. Central Vault Elevator Hatch
      const vc = tileCenter(7, 4);
      const cx = toX(vc.u);
      const cy = toY(vc.v);
      const doneCount = this.hackerSpaces.filter((h) => h.hacked).length;
      const hatchCol = this.vaultUnlocked ? '#00e5ff' : '#ff2e5b';
      const hatchPulse = this.vaultUnlocked ? 1 + Math.sin(this.time * 8) * 0.14 : 1;
      ctx.save();
      ctx.strokeStyle = hatchCol;
      ctx.fillStyle = this.vaultUnlocked ? 'rgba(0, 229, 255, 0.24)' : 'rgba(255, 46, 91, 0.12)';
      ctx.lineWidth = this.vaultUnlocked ? 4 : 2.4;
      ctx.shadowColor = hatchCol;
      ctx.shadowBlur = this.vaultUnlocked ? 24 : 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 34 * hatchPulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = '900 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = this.vaultUnlocked ? '#ffcc33' : '#ff9cb2';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 5;
      ctx.fillText(this.vaultUnlocked ? '★ VAULT OPEN — STEP IN! ★' : `VAULT LOCKED (${doneCount}/2)`, cx, cy + 48);
      ctx.restore();

      // 6. Diegetic Guiding Floor Arrow
      const px = toX(this.player.u);
      const py = toY(this.player.v);
      let guideU = vc.u;
      let guideV = vc.v;
      let guideCol = '#ffcc33';
      if (!this.vaultUnlocked) {
        const remaining = this.hackerSpaces.filter((h) => !h.hacked);
        if (remaining.length > 0) {
          remaining.sort((a, b) =>
            Math.hypot(a.u - this.player.u, a.v - this.player.v) - Math.hypot(b.u - this.player.u, b.v - this.player.v)
          );
          guideU = remaining[0].u;
          guideV = remaining[0].v;
          guideCol = '#00e5ff';
        }
      }
      const gx = toX(guideU);
      const gy = toY(guideV);
      if (Math.hypot(gx - px, gy - py) > 52) {
        const gAng = Math.atan2(gy - py, gx - px);
        ctx.save();
        ctx.translate(px + Math.cos(gAng) * 38, py + Math.sin(gAng) * 38);
        ctx.rotate(gAng);
        ctx.fillStyle = guideCol;
        ctx.globalAlpha = 0.65 + Math.sin(this.time * 8) * 0.3;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-5, -7);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-5, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 7. Autonomous Golf Carts
      const cartScale = Math.max(0.24, Math.min(0.38, bg.dw / 3900));
      for (const c of this.carts) {
        if (c.respawnTimer > 0) continue;
        this.drawGolfCart(ctx, toX(c.u), toY(c.v), c, cartScale);
      }

      // 8. Animated 4-Frame Juliet Sprite
      this.drawJulietSprite(ctx, px, py);

      // 9. EMP Rings, Particles, Rain & Floating Callouts
      for (const sr of this.rings) {
        ctx.save();
        ctx.strokeStyle = sr.color;
        ctx.globalAlpha = Math.max(0, sr.life / sr.maxLife);
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(toX(sr.u), toY(sr.v), sr.r * bg.dw, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(toX(p.u), toY(p.v), p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = 'rgba(170, 225, 255, 0.2)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (const r of this.rain) {
        const rx = r.x * w;
        const ry = r.y * h;
        const rl = r.len * h;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - rl * 0.2, ry + rl);
      }
      ctx.stroke();
      ctx.restore();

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

    drawGolfCart(ctx, x, y, c, scale) {
      const isEmp = this.empTimer > 0;
      const sputter = isEmp && Math.floor(this.time * 16) % 2 === 0;
      const headColor = isEmp ? '#00e5ff' : c.color;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(c.angle - Math.PI / 2);

      if (!sputter) {
        const coneLen = 78;
        const grad = ctx.createLinearGradient(0, 20, 0, 20 + coneLen);
        grad.addColorStop(0, isEmp ? 'rgba(0, 229, 255, 0.45)' : c.role === 'chaser' ? 'rgba(255, 46, 91, 0.42)' : c.role === 'ambusher' ? 'rgba(255, 157, 28, 0.38)' : 'rgba(217, 184, 92, 0.32)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-12, 22);
        ctx.lineTo(12, 22);
        ctx.lineTo(36, 22 + coneLen);
        ctx.lineTo(-36, 22 + coneLen);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 22, 34, 0, 0, Math.PI * 2);
      ctx.fill();

      if (this.cartLoaded) {
        const cw = this.cartImg.width * scale;
        const ch = this.cartImg.height * scale;
        if (isEmp) {
          ctx.shadowColor = '#00e5ff';
          ctx.shadowBlur = 16;
        }
        ctx.drawImage(this.cartImg, -cw / 2, -ch / 2, cw, ch);
      }

      ctx.fillStyle = headColor;
      ctx.shadowColor = headColor;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(-8, 22, 3, 0, Math.PI * 2);
      ctx.arc(8, 22, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (isEmp) {
        ctx.save();
        ctx.strokeStyle = sputter ? '#ffffff' : '#00e5ff';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(x, y, 28, this.time * 6, this.time * 6 + Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawJulietSprite(ctx, x, y) {
      const p = this.player;
      const flash = p.invuln > 0 && Math.floor(this.time * 18) % 2 === 0;
      let frameIdx = 0;
      if (p.swingAnim > 0) frameIdx = 3;
      else if (p.moving) frameIdx = Math.floor(p.walkPhase) % 2 === 0 ? 1 : 2;
      const idleBob = p.moving ? 0 : Math.sin(this.time * 4.5) * 1.8;
      const spriteSize = 62;

      ctx.save();
      ctx.translate(x, y);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 18, 17, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const ringCol = flash ? '#ffffff' : this.empTimer > 0 ? '#00e5ff' : '#00f59b';
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = ringCol;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.ellipse(0, 17, 16, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (this.spriteLoaded) {
        ctx.save();
        ctx.translate(0, idleBob - 8);
        if (Math.cos(p.facing) >= 0) ctx.scale(-1, 1);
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

      ctx.restore();
    }
  }

  window.Verona.Room3Maze = Room3Maze;
})();
