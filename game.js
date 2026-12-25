(function () {
  const V = window.Verona;
  const WORLD_W = V.WORLD_W;
  const WORLD_H = V.WORLD_H;

  // DOM References
  const canvas = document.getElementById('game2d');
  const ctx = canvas.getContext('2d');
  const game3dEl = document.getElementById('game3d');
  const fpsOverlay = document.getElementById('fps-overlay');
  const hudEl = document.getElementById('hud');
  const controlsLayer = document.getElementById('controls-layer');
  const actions2d = document.getElementById('actions-2d');
  const actions3d = document.getElementById('actions-3d');
  const aimHint = document.getElementById('aim-hint');

  const titleScreen = document.getElementById('title-screen');
  const upgradeModal = document.getElementById('upgrade-modal');
  const choiceModal = document.getElementById('choice-modal');
  const endScreen = document.getElementById('end-screen');
  const gameoverScreen = document.getElementById('gameover-screen');
  const glitchOverlay = document.getElementById('glitch-transition');
  const rotateOverlay = document.getElementById('rotate-overlay');
  const damageFlash = document.getElementById('damage-flash');
  const commsBanner = document.getElementById('comms-banner');

  // Shared Persistent Game State across all 5 rooms (2D & 3D)
  const state = {
    hp: 100,
    maxHp: 100,
    armor: 40,
    maxArmor: 60,
    luck: 0,
    balls: 3,
    maxBalls: 3,
    ballRechargeTimer: 0,
    upgrades: [],
    room: 1,
    ricochetHits: 0,
    elapsedTime: 0,
    roomsCleared: 0,
    muted: false,
    luckSlowTimer: 0,
    hackSlowTimer: 0,
    endingChoice: null,
    status: 'title' // title | playing | upgrade | transition | choice | victory | gameover
  };

  // Runtime 2D Room State
  let roomData = null;
  let room1 = null;
  let room2 = null;
  let room3 = null;
  let room4 = null;
  let room5 = null;
  let mode = '2d'; // 'room1' | 'room2' | 'room3' | 'room5' | '2d' | '3d'

  // Custom Animated 4-Frame Player Sprite Sheet (derived from golfer sketch)
  const playerSpriteImg = new Image();
  let playerSpriteLoaded = false;
  playerSpriteImg.onload = () => {
    playerSpriteLoaded = true;
  };
  playerSpriteImg.src = 'player_sprite.png';

  let player = null;
  let balls = [];
  let enemyBullets = [];
  let particles = [];
  let floatingTexts = [];
  let sandClouds = [];
  let swingArcs = [];
  let hackPulses = [];
  let rainDrops = [];

  // Viewport transform for crisp centered 1200x660 arena
  let viewScale = 1;
  let viewOffX = 0;
  let viewOffY = 0;
  let screenShake = 0;
  let commsTimer = 0;
  let roomTime = 0;

  // Input State
  const keys = {};
  const joy = { active: false, id: null, dx: 0, dy: 0, cx: 0, cy: 0 };
  const aim = { active: false, id: null, mode: null, startX: 0, startY: 0, angle: 0, power: 0 };

  function hasUpgrade(id) {
    return state.upgrades.some((u) => u.id === id);
  }

  function addLuck(amount) {
    state.luck = Math.min(100, Math.round(state.luck + amount));
  }

  function showComms(sender, text, duration = 6.2) {
    document.getElementById('comms-sender').textContent = sender;
    document.getElementById('comms-text').textContent = text;
    commsBanner.classList.remove('hidden');
    commsTimer = duration;
  }

  function hideComms() {
    commsBanner.classList.add('hidden');
    commsTimer = 0;
  }

  function addFloatText(x, y, text, color = '#00f59b') {
    floatingTexts.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
  }

  function spawnParticles(x, y, color, count = 10, speed = 130) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: 2 + Math.random() * 3,
        color,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65
      });
    }
  }

  function damagePlayer(rawAmount) {
    if (state.status !== 'playing') return;
    if (player && player.invulnTimer > 0) return;

    let dmg = rawAmount;
    if (state.armor > 0) {
      const absorbed = Math.min(state.armor, Math.ceil(dmg * 0.65));
      state.armor = Math.max(0, state.armor - absorbed);
      dmg = Math.max(1, dmg - absorbed);
    }
    state.hp = Math.max(0, state.hp - dmg);
    if (player) player.invulnTimer = 0.55;
    screenShake = Math.max(screenShake, 8);
    V.audio.playHurt();

    damageFlash.classList.add('hit');
    setTimeout(() => damageFlash.classList.remove('hit'), 180);

    if (state.hp <= 0) {
      triggerGameOver();
    }
  }

  function onEliminationReward() {
    if (hasUpgrade('kinetic_putter')) {
      state.hp = Math.min(state.maxHp, state.hp + 10);
      state.balls = Math.min(state.maxBalls, state.balls + 1);
      if (mode === '2d' && player) {
        addFloatText(player.x, player.y - 26, '+10 HP +1 BALL', '#00f59b');
      }
    }
  }

  // Orientation & Resize
  function checkOrientation() {
    const portrait = window.innerHeight > window.innerWidth;
    rotateOverlay.classList.toggle('hidden', !portrait);
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    viewScale = Math.min(w / WORLD_W, h / WORLD_H);
    viewOffX = (w - WORLD_W * viewScale) * 0.5;
    viewOffY = (h - WORLD_H * viewScale) * 0.5;

    checkOrientation();
    if (room4) room4.onResize();
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - viewOffX) / viewScale,
      y: (sy - viewOffY) / viewScale
    };
  }

  // Reset full run state back to Room 1
  function resetRunState() {
    if (room1) room1.unmount();
    if (room2) room2.unmount();
    if (room3) room3.unmount();
    if (room5) room5.unmount();
    if (room4) {
      room4.dispose();
      room4 = null;
    }
    state.hp = 100;
    state.armor = 40;
    state.luck = 0;
    state.balls = 3;
    state.ballRechargeTimer = 0;
    state.upgrades = [];
    state.room = 1;
    state.ricochetHits = 0;
    state.elapsedTime = 0;
    state.roomsCleared = 0;
    state.luckSlowTimer = 0;
    state.hackSlowTimer = 0;
    state.endingChoice = null;
    state.status = 'playing';

    titleScreen.classList.add('hidden');
    upgradeModal.classList.add('hidden');
    choiceModal.classList.add('hidden');
    endScreen.classList.add('hidden');
    gameoverScreen.classList.add('hidden');
    glitchOverlay.classList.add('hidden');

    loadRoom(1);
  }

  function retryCurrentRoom() {
    if (room4) {
      room4.dispose();
      room4 = null;
    }
    state.hp = state.maxHp;
    state.armor = Math.max(state.armor, 30);
    state.balls = state.maxBalls;
    state.luckSlowTimer = 0;
    state.hackSlowTimer = 0;
    state.status = 'playing';
    gameoverScreen.classList.add('hidden');
    loadRoom(state.room);
  }

  function loadRoom(roomNum) {
    state.room = roomNum;
    state.status = 'playing';
    state.balls = state.maxBalls;
    state.luckSlowTimer = 0;
    state.hackSlowTimer = 0;
    roomTime = 0;
    aim.active = false;

    // Auto-Caddie Shield upgrade restores +15 Armor on entering each room
    if (hasUpgrade('auto_caddie') && roomNum > 2) {
      state.armor = Math.min(state.maxArmor, state.armor + 15);
    }

    hudEl.classList.remove('hidden');

    if (roomNum === 1) {
      // Mount Room 1: Turn-Based Golf & MercUI2o Dialogue Encounter
      mode = 'room1';
      if (room2) room2.unmount();
      if (room4) {
        room4.dispose();
        room4 = null;
      }
      game3dEl.classList.add('hidden');
      fpsOverlay.classList.add('hidden');
      controlsLayer.classList.add('hidden');
      canvas.classList.remove('hidden');
      hideComms();

      document.getElementById('hud-room-title').textContent = 'ROOM 1/5 — THE C ApUl@s PRO-AM GATE';
      document.getElementById('hud-objective-text').textContent = 'Talk to MercUI2o or Sink a Hole-in-One!';

      if (!room1) {
        room1 = new V.Room1Golf({
          state,
          addLuck,
          onRoom1Complete: () => {
            openUpgradeModal(1);
          }
        });
      }
      room1.mount();
      return;
    }

    if (room1) room1.unmount();
    if (room2 && roomNum !== 2) room2.unmount();
    if (room3 && roomNum !== 3) room3.unmount();
    if (room5 && roomNum !== 5) room5.unmount();

    if (roomNum === 2) {
      // Mount Room 2: The Balcony Conservatory (Isometric Dodge, Math Hack & NUR5-E Pop-Up)
      mode = 'room2';
      if (room4) {
        room4.dispose();
        room4 = null;
      }
      game3dEl.classList.add('hidden');
      fpsOverlay.classList.add('hidden');
      canvas.classList.remove('hidden');
      controlsLayer.classList.remove('hidden');
      actions3d.classList.add('hidden');
      actions2d.classList.remove('hidden');
      aimHint.textContent = 'DRAG / SWING AT DRONES • HACK TERMINAL • PUTT CUP';

      if (!room2) {
        room2 = new V.Room2Conservatory({
          state,
          hasUpgrade,
          addLuck,
          damagePlayer,
          showComms,
          onRoom2Complete: () => {
            openUpgradeModal(2);
          }
        });
      }
      room2.mount();
      return;
    }

    if (roomNum === 3) {
      // Mount Room 3: The Back Nine Gauntlet (Pac-Man Hedge Maze + Autonomous Golf Carts)
      mode = 'room3';
      if (room4) {
        room4.dispose();
        room4 = null;
      }
      game3dEl.classList.add('hidden');
      fpsOverlay.classList.add('hidden');
      canvas.classList.remove('hidden');
      controlsLayer.classList.remove('hidden');
      actions3d.classList.add('hidden');
      actions2d.classList.remove('hidden');
      aimHint.textContent = 'HACK WEST & EAST SPACES • GRAB CORNER EMP • SWING CARTS';

      if (!room3) {
        room3 = new V.Room3Maze({
          state,
          hasUpgrade,
          addLuck,
          damagePlayer,
          showComms,
          onEliminationReward,
          onRoom3Complete: () => {
            room3.unmount();
            state.roomsCleared = Math.max(state.roomsCleared, 3);
            triggerGlitchToRoom4();
          }
        });
      }
      room3.mount();
      return;
    }

    controlsLayer.classList.remove('hidden');

    const hasDash = hasUpgrade('sand_wedge_dash');
    document.getElementById('btn-dash-2d').classList.toggle('hidden', !hasDash);
    document.getElementById('btn-dash-3d').classList.toggle('hidden', !hasDash);

    if (roomNum === 4) {
      // Mount Room 4: Low-Poly 3D Server Crypt Range & Ring-Dash Racetrack (Three.js)
      mode = '3d';
      canvas.classList.add('hidden');
      controlsLayer.classList.add('hidden');
      game3dEl.classList.remove('hidden');
      fpsOverlay.classList.remove('hidden');
      hideComms();

      document.getElementById('hud-room-title').textContent = 'ROOM 4/5 — SERVER CRYPT RANGE (3D)';
      document.getElementById('hud-objective-text').textContent = 'Score 150 PTS in 4 Turns to Shatter Tybalt!';

      room4 = new V.Room4FPS(game3dEl, {
        state,
        hasUpgrade,
        addLuck,
        damagePlayer,
        showComms,
        onEliminationReward,
        onRoom4Victory: handleRoom4Victory
      });
      room4.mount();
      return;
    }

    if (roomNum === 5) {
      // Mount Room 5: The Vault Tomb (Visual 3x3 Sliding-Tile Hacking Puzzle + Hand-Drawn Payoff)
      mode = 'room5';
      if (room4) {
        room4.dispose();
        room4 = null;
      }
      game3dEl.classList.add('hidden');
      fpsOverlay.classList.add('hidden');
      controlsLayer.classList.add('hidden');
      canvas.classList.remove('hidden');
      hideComms();

      if (!room5) {
        room5 = new V.Room5Vault({
          state,
          hasUpgrade,
          addLuck,
          showComms,
          onRoom5Choice: (choice) => {
            if (room5 && room5.elPayoffOverlay) {
              room5.elPayoffOverlay.classList.add('hidden');
              room5.elPayoffOverlay.classList.remove('visible');
            }
            state.roomsCleared = 5;
            finishWithEnding(choice);
          }
        });
      }
      room5.mount();
      return;
    }

    // Mount 2D Top-Down Mode (Rooms 1, 2, 3, 5)
    mode = '2d';
    if (room4) {
      room4.dispose();
      room4 = null;
    }
    game3dEl.classList.add('hidden');
    fpsOverlay.classList.add('hidden');
    canvas.classList.remove('hidden');
    actions3d.classList.add('hidden');
    actions2d.classList.remove('hidden');
    aimHint.textContent = 'DRAG RIGHT TO AIM & BANK SMART-BALL';

    roomData = V.buildRoom(roomNum);
    player = {
      x: roomData.spawn.x,
      y: roomData.spawn.y,
      r: 16,
      facing: 0,
      moving: false,
      walkPhase: 0,
      swingAnim: 0,
      speed: 220,
      swingCd: 0,
      hackCd: 0,
      dashCd: 0,
      dashTimer: 0,
      dashVx: 0,
      dashVy: 0,
      invulnTimer: 0.4
    };

    // Initialize enemy runtime fields
    roomData.enemies.forEach((e) => {
      e.patrolIdx = 0;
      e.vx = 0;
      e.vy = 0;
      e.facing = 0;
      e.empTimer = 0;
      e.stunTimer = 0;
      e.blindTimer = 0;
      e.hitFlash = 0;
      e.alerted = false;
      e.shootTimer = e.fireCooldown || 1.4;
    });

    balls = [];
    enemyBullets = [];
    particles = [];
    floatingTexts = [];
    sandClouds = [];
    swingArcs = [];
    hackPulses = [];

    // Initialize rain particles for Room 3
    rainDrops = [];
    if (roomData.theme === 'rain') {
      for (let i = 0; i < 85; i++) {
        rainDrops.push({
          x: Math.random() * WORLD_W,
          y: Math.random() * WORLD_H,
          len: 14 + Math.random() * 14,
          speed: 440 + Math.random() * 200
        });
      }
    }

    document.getElementById('hud-room-title').textContent = roomData.name;
    updateRoomObjectiveHUD();

    if (roomData.comms) {
      showComms(roomData.comms.sender, roomData.comms.text, 6.8);
    }
  }

  function handleRoom4Victory() {
    if (room4) {
      room4.dispose();
      room4 = null;
    }
    state.roomsCleared = Math.max(state.roomsCleared, 4);
    loadRoom(5);
  }

  function triggerGlitchToRoom4() {
    state.status = 'transition';
    V.audio.playGlitch();
    document.getElementById('glitch-title').textContent = 'UPLINKING // SERVER CRYPT 3D';
    document.getElementById('glitch-sub').textContent = 'MOUNTING THREE.JS CYBERDECK VISOR...';
    glitchOverlay.classList.remove('hidden');
    setTimeout(() => {
      glitchOverlay.classList.add('hidden');
      loadRoom(4);
    }, 1000);
  }

  function openUpgradeModal(completedRoomNum) {
    state.status = 'upgrade';
    state.roomsCleared = Math.max(state.roomsCleared, completedRoomNum);
    aim.active = false;
    V.audio.playUnlock();

    const list = V.UPGRADES_BY_ROOM[completedRoomNum] || [];
    const container = document.getElementById('upgrade-cards');
    document.getElementById('upgrade-eyebrow').textContent = `ROOM ${completedRoomNum}/5 CLEARED // RIG CALIBRATION`;
    container.innerHTML = '';

    list.forEach((upg) => {
      const card = document.createElement('button');
      card.className = 'upgrade-card';
      card.innerHTML = `
        <span class="upgrade-tag">${upg.tag}</span>
        <h3>${upg.name}</h3>
        <p>${upg.desc}</p>
      `;
      card.addEventListener('click', () => {
        V.audio.playHack();
        state.upgrades.push(upg);
        if (upg.id === 'auto_caddie') {
          state.armor = Math.min(state.maxArmor, state.armor + 15);
        }
        upgradeModal.classList.add('hidden');
        if (completedRoomNum === 3) {
          triggerGlitchToRoom4();
        } else {
          loadRoom(completedRoomNum + 1);
        }
      });
      container.appendChild(card);
    });

    upgradeModal.classList.remove('hidden');
  }

  function openFinalChoiceModal() {
    state.status = 'choice';
    state.roomsCleared = 5;
    aim.active = false;
    V.audio.playUnlock();
    choiceModal.classList.remove('hidden');
  }

  function finishWithEnding(choice) {
    state.endingChoice = choice;
    state.status = 'victory';
    choiceModal.classList.add('hidden');
    hudEl.classList.add('hidden');
    controlsLayer.classList.add('hidden');
    hideComms();
    V.audio.playUnlock();

    const titleEl = document.getElementById('end-title');
    const eyebrowEl = document.getElementById('end-eyebrow');
    const epilogueEl = document.getElementById('end-epilogue');

    if (choice === 'expose') {
      eyebrowEl.textContent = 'ENDING 01 // TRUTH PROTOCOL EXECUTED';
      titleEl.textContent = 'BOTH FAMILIES EXPOSED';
      epilogueEl.textContent =
        'You broadcast Tybalt\'s kill-switch and both families\' blood-feud logs across every billboard and feed in Verona. By dawn, the C ApUl@s and M12GUIs syndicates crumble under public outrage—and Romeo & Juliet walk out of the Vault Tomb into a city finally free of their feud.';
    } else {
      eyebrowEl.textContent = 'ENDING 02 // GHOST PROTOCOL EXECUTED';
      titleEl.textContent = 'GONE INTO THE NIGHT';
      epilogueEl.textContent =
        'You rewrite the country club\'s biometric servers so Juliet and Romeo flatline cleanly on paper while the vault doors hiss open. Leaving the C ApUl@s and M12GUIs fighting over empty records, the two slip out into the cool midnight rain together.';
    }

    document.getElementById('end-stats').innerHTML = `
      <div class="stat-box"><div class="sb-val">${formatTime(state.elapsedTime)}</div><div class="sb-lbl">Clear Time</div></div>
      <div class="stat-box"><div class="sb-val">${state.roomsCleared}/5</div><div class="sb-lbl">Rooms Cleared</div></div>
      <div class="stat-box"><div class="sb-val">${state.ricochetHits}</div><div class="sb-lbl">Ricochet Hits</div></div>
      <div class="stat-box"><div class="sb-val">${state.upgrades.length}</div><div class="sb-lbl">Upgrades</div></div>
    `;

    const pills = document.getElementById('end-upgrades');
    pills.innerHTML = state.upgrades.length
      ? state.upgrades.map((u) => `<span class="upgrade-pill">${u.name}</span>`).join('')
      : '<span class="upgrade-pill">Pure Skill Run</span>';

    endScreen.classList.remove('hidden');
  }

  function triggerGameOver() {
    state.status = 'gameover';
    aim.active = false;
    document.getElementById('gameover-desc').textContent =
      `Neutralized in Room ${state.room}/5 after ${formatTime(state.elapsedTime)} (${state.ricochetHits} bank hits).`;
    gameoverScreen.classList.remove('hidden');
  }

  function formatTime(sec) {
    const mins = Math.floor(sec / 60);
    const rem = Math.floor(sec % 60);
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  // ==================== 2D PHYSICS & COLLISION ====================

  function getActiveSolidRects() {
    if (!roomData) return [];
    const list = roomData.walls.slice();
    if (roomData.gateLaser && roomData.gateLaser.active) {
      list.push(roomData.gateLaser);
    }
    return list;
  }

  function resolveCircleAABB(ent, rect) {
    const closestX = Math.max(rect.x, Math.min(ent.x, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(ent.y, rect.y + rect.h));
    const dx = ent.x - closestX;
    const dy = ent.y - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq < ent.r * ent.r) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = ent.r - dist;
        ent.x += (dx / dist) * push;
        ent.y += (dy / dist) * push;
      } else {
        // Center inside rect — push out nearest face
        const leftPen = Math.abs(ent.x - rect.x);
        const rightPen = Math.abs(rect.x + rect.w - ent.x);
        const topPen = Math.abs(ent.y - rect.y);
        const botPen = Math.abs(rect.y + rect.h - ent.y);
        const m = Math.min(leftPen, rightPen, topPen, botPen);
        if (m === leftPen) ent.x = rect.x - ent.r;
        else if (m === rightPen) ent.x = rect.x + rect.w + ent.r;
        else if (m === topPen) ent.y = rect.y - ent.r;
        else ent.y = rect.y + rect.h + ent.r;
      }
      return true;
    }
    return false;
  }

  function pointInRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  function isInSandTrap(x, y) {
    if (!roomData || !roomData.sandTraps) return false;
    for (const s of roomData.sandTraps) {
      const nx = (x - s.x) / s.rx;
      const ny = (y - s.y) / s.ry;
      if (nx * nx + ny * ny <= 1) return true;
    }
    return false;
  }

  // Exact ray-vs-AABB intersection for crisp ricochet dotted preview line
  function raycastRects(ox, oy, dx, dy, maxDist, rects) {
    let bestT = maxDist;
    let bestNx = 0;
    let bestNy = 0;
    let hit = false;

    for (const r of rects) {
      let tmin = 0;
      let tmax = bestT;
      let nx = 0;
      let ny = 0;

      if (Math.abs(dx) < 1e-8) {
        if (ox < r.x || ox > r.x + r.w) continue;
      } else {
        let tx1 = (r.x - ox) / dx;
        let tx2 = (r.x + r.w - ox) / dx;
        let sign = -1;
        if (tx1 > tx2) {
          const tmp = tx1;
          tx1 = tx2;
          tx2 = tmp;
          sign = 1;
        }
        if (tx1 > tmin) {
          tmin = tx1;
          nx = sign;
          ny = 0;
        }
        tmax = Math.min(tmax, tx2);
        if (tmin > tmax) continue;
      }

      if (Math.abs(dy) < 1e-8) {
        if (oy < r.y || oy > r.y + r.h) continue;
      } else {
        let ty1 = (r.y - oy) / dy;
        let ty2 = (r.y + r.h - oy) / dy;
        let sign = -1;
        if (ty1 > ty2) {
          const tmp = ty1;
          ty1 = ty2;
          ty2 = tmp;
          sign = 1;
        }
        if (ty1 > tmin) {
          tmin = ty1;
          nx = 0;
          ny = sign;
        }
        tmax = Math.min(tmax, ty2);
        if (tmin > tmax) continue;
      }

      if (tmin > 1 && tmin < bestT) {
        bestT = tmin;
        bestNx = nx;
        bestNy = ny;
        hit = true;
      }
    }

    return { hit, t: bestT, nx: bestNx, ny: bestNy };
  }

  function computeRicochetPreview(startX, startY, angle) {
    const rects = getActiveSolidRects();
    const maxBounces = hasUpgrade('bank_shot') ? 3 : 2;
    let ox = startX;
    let oy = startY;
    let dx = Math.cos(angle);
    let dy = Math.sin(angle);
    let remaining = 980;

    const points = [{ x: ox, y: oy }];
    const bouncePoints = [];

    for (let seg = 0; seg <= maxBounces && remaining > 10; seg++) {
      const res = raycastRects(ox, oy, dx, dy, remaining, rects);
      const hx = ox + dx * res.t;
      const hy = oy + dy * res.t;
      points.push({ x: hx, y: hy });
      if (!res.hit) break;

      bouncePoints.push({ x: hx, y: hy });
      remaining -= res.t;
      if (res.nx !== 0) dx = -dx;
      if (res.ny !== 0) dy = -dy;
      ox = hx + res.nx * 2;
      oy = hy + res.ny * 2;
    }

    return { points, bouncePoints };
  }

  // ==================== 2D ACTIONS ====================

  function fireSmartBall2D(angle, isCrit = false) {
    if (!player || state.status !== 'playing') return;
    if (!isCrit && state.balls <= 0) {
      addFloatText(player.x, player.y - 24, 'RECHARGING BALL...', '#ff9d1c');
      return;
    }
    if (!isCrit) state.balls = Math.max(0, state.balls - 1);

    player.facing = angle;
    player.swingAnim = 0.28;
    const speed = isCrit ? 760 : 610;
    const maxBounces = hasUpgrade('bank_shot') ? 3 : 2;

    balls.push({
      x: player.x + Math.cos(angle) * 24,
      y: player.y + Math.sin(angle) * 24,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: isCrit ? 9 : 7,
      bounces: 0,
      maxBounces,
      isCrit,
      passedSand: false,
      loft: 0,
      life: 2.8,
      trail: []
    });

    V.audio.playPutt(isCrit);
    spawnParticles(player.x + Math.cos(angle) * 18, player.y + Math.sin(angle) * 18, isCrit ? '#ffcc33' : '#00f59b', 8, 120);
  }

  function triggerSwing2D() {
    if (!player || state.status !== 'playing' || player.swingCd > 0) return;
    player.swingCd = 0.45;
    player.swingAnim = 0.28;
    V.audio.playSwing();

    const angle = aim.active ? aim.angle : player.facing;
    const range = 74;
    swingArcs.push({ x: player.x, y: player.y, angle, r: range, life: 0.22, maxLife: 0.22 });

    const hasTitanium = hasUpgrade('titanium_driver');
    const armorShred = hasTitanium ? 2 : 1;

    // Knock back & damage enemies in melee arc
    roomData.enemies.forEach((e) => {
      if (e.hp <= 0) return;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= range + e.r) {
        const angToE = Math.atan2(dy, dx);
        let diff = Math.abs(angToE - angle);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff <= 1.15 || dist < 34) {
          const prevArmor = e.armor;
          if (e.armor > 0) {
            e.armor = Math.max(0, e.armor - armorShred);
            addFloatText(e.x, e.y - 24, `ARMOR -${prevArmor - e.armor}`, '#00e5ff');
          } else if (hasTitanium) {
            e.stunTimer = Math.max(e.stunTimer, 2.0);
            addFloatText(e.x, e.y - 24, 'STUNNED!', '#ffcc33');
          }
          const dmg = hasTitanium ? 28 : 20;
          damageEnemy2D(e, dmg, false);
          if (e.speed > 0 && dist > 1) {
            e.vx += (dx / dist) * 340;
            e.vy += (dy / dist) * 340;
          }
          addLuck(8);
        }
      }
    });

    // Deflect nearby enemy bullets!
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      if (Math.hypot(b.x - player.x, b.y - player.y) < range + 8) {
        spawnParticles(b.x, b.y, '#00f59b', 6, 110);
        enemyBullets.splice(i, 1);
      }
    }
  }

  function triggerHack2D() {
    if (!player || state.status !== 'playing' || player.hackCd > 0) return;
    const baseCd = hasUpgrade('ghost_firmware') ? 2.35 : 3.35;
    player.hackCd = baseCd;
    state.hackSlowTimer = hasUpgrade('overclocked_visor') ? 1.2 : 0.6;
    V.audio.playHack();

    const pulseRadius = 210;
    hackPulses.push({ x: player.x, y: player.y, r: 16, maxR: pulseRadius, life: 0.42, maxLife: 0.42 });

    let hackedAny = false;

    // Hack nearby interactables
    roomData.interactables.forEach((obj) => {
      if (!obj.canHack) return;
      const dist = Math.hypot(obj.x - player.x, obj.y - player.y);
      if (dist <= pulseRadius + obj.r) {
        activateInteractable(obj, false);
        hackedAny = true;
      }
    });

    // Disrupt nearby enemies
    roomData.enemies.forEach((e) => {
      if (e.hp <= 0) return;
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      if (dist <= pulseRadius + e.r) {
        e.empTimer = Math.max(e.empTimer, 2.6);
        addFloatText(e.x, e.y - 22, 'HACKED 2.6s', '#00e5ff');
        spawnParticles(e.x, e.y, '#00e5ff', 10, 120);
        hackedAny = true;
      }
    });

    // Also allow hacking the foreground Drone Caddy Ball Sweeper to pause it
    if (roomData.sweeperDrone) {
      const sd = roomData.sweeperDrone;
      if (Math.hypot(sd.x - player.x, sd.y - player.y) <= pulseRadius + sd.r) {
        sd.empTimer = Math.max(sd.empTimer, 3.5);
        addFloatText(sd.x, sd.y - 34, 'SWEEPER PAUSED 3.5s', '#00e5ff');
        spawnParticles(sd.x, sd.y, '#00e5ff', 12, 120);
        hackedAny = true;
      }
    }

    if (hackedAny) {
      addLuck(20);
      addFloatText(player.x, player.y - 28, 'HACK +20 LUCK', '#00e5ff');
    }
  }

  function triggerDash2D() {
    if (!player || state.status !== 'playing' || !hasUpgrade('sand_wedge_dash') || player.dashCd > 0) return;
    player.dashCd = 2.4;
    player.dashTimer = 0.2;
    player.invulnTimer = 0.32;

    const mv = getMoveInput();
    const angle = Math.hypot(mv.x, mv.y) > 0.15 ? Math.atan2(mv.y, mv.x) : player.facing;
    player.dashVx = Math.cos(angle) * 680;
    player.dashVy = Math.sin(angle) * 680;

    // Leave blinding neon sand cloud
    sandClouds.push({ x: player.x, y: player.y, r: 78, life: 3.6, maxLife: 3.6 });
    V.audio.playDash();
    spawnParticles(player.x, player.y, '#ffcc33', 14, 150);
  }

  function advanceToNextRoom() {
    if (state.status !== 'playing') return;
    V.audio.playLuck();
    state.luck = 0;

    if (state.room === 1) {
      if (room1) room1.unmount();
      state.roomsCleared = Math.max(state.roomsCleared, 1);
      loadRoom(2);
    } else if (state.room === 2) {
      if (room2) room2.unmount();
      state.roomsCleared = Math.max(state.roomsCleared, 2);
      loadRoom(3);
    } else if (state.room === 3) {
      if (room3) room3.unmount();
      state.roomsCleared = Math.max(state.roomsCleared, 3);
      triggerGlitchToRoom4();
    } else if (state.room === 4) {
      handleRoom4Victory();
    } else if (state.room === 5) {
      if (room5) {
        room5.triggerPayoffReveal();
      } else {
        openFinalChoiceModal();
      }
    }
  }

  function triggerLuck2D() {
    advanceToNextRoom();
  }

  function activateInteractable(obj, viaBall, bounces = 0) {
    if (obj.type === 'valve') {
      // Room 3 Sprinkler Valve: freezes electric water lanes & stalls carts!
      obj.active = true;
      roomData.lanesFrozenTimer = 9.0;
      roomData.enemies.forEach((e) => {
        if (e.kind === 'cart' && e.hp > 0) {
          e.empTimer = Math.max(e.empTimer, 4.5);
          addFloatText(e.x, e.y - 24, 'CART STALLED!', '#00e5ff');
        }
      });
      V.audio.playUnlock();
      addFloatText(obj.x, obj.y - 22, 'LANES FROZEN!', '#00e5ff');
      spawnParticles(obj.x, obj.y, '#00e5ff', 16, 160);
      addLuck(15);
      return;
    }

    if (obj.active) return;
    obj.active = true;
    V.audio.playUnlock();
    spawnParticles(obj.x, obj.y, '#00f59b', 18, 160);

    if (viaBall && bounces > 0) {
      state.ricochetHits++;
      addLuck(28);
      addFloatText(obj.x, obj.y - 26, 'TRICK BANK! +28 LUCK', '#ffcc33');
    } else {
      addLuck(18);
      addFloatText(obj.x, obj.y - 22, 'ACTIVATED!', '#00f59b');
    }

    // Room-specific objective evaluation
    if (roomData.num === 1) {
      if (roomData.gateLaser && roomData.gateLaser.active) {
        roomData.gateLaser.active = false;
        roomData.exit.unlocked = true;
        showComms('CYBERDECK // GATE BREACHED', 'Gate lasers disabled! Head through to the Clubhouse Terrace Door.');
      }
    } else if (roomData.num === 2) {
      const done = roomData.interactables.filter((i) => i.type === 'relay' && i.active).length;
      if (done >= 3) {
        roomData.exit.unlocked = true;
        showComms('CYBERDECK // ELEVATOR UNLOCKED', 'All 3 Relay Chimes synced! Board the Back Nine Elevator on the east wall.');
      }
    } else if (roomData.num === 3) {
      const done = roomData.interactables.filter((i) => i.type === 'override' && i.active).length;
      if (done >= 2) {
        roomData.exit.unlocked = true;
        showComms('CYBERDECK // VAULT ELEVATOR LIVE', 'Both Override Terminals active! Step into the Vault Elevator for Penthouse 3D uplink.');
      }
    }
    updateRoomObjectiveHUD();
  }

  function updateRoomObjectiveHUD() {
    if (!roomData) return;
    const objEl = document.getElementById('hud-objective-text');
    if (roomData.num === 1) {
      objEl.textContent = roomData.exit.unlocked ? roomData.exitObjectiveText : roomData.objectiveText;
    } else if (roomData.num === 2) {
      const c = roomData.interactables.filter((i) => i.type === 'relay' && i.active).length;
      objEl.textContent = roomData.exit.unlocked
        ? roomData.exitObjectiveText
        : `Activate 3 Relay Nodes / Brass Chimes (${c}/3)`;
    } else if (roomData.num === 3) {
      const c = roomData.interactables.filter((i) => i.type === 'override' && i.active).length;
      objEl.textContent = roomData.exit.unlocked
        ? roomData.exitObjectiveText
        : `Activate 2 Override Terminals (${c}/2) • Hack Valves to Freeze Lanes`;
    } else if (roomData.num === 5) {
      objEl.textContent = roomData.holeFlag.sunk ? roomData.exitObjectiveText : roomData.objectiveText;
    }
  }

  function damageEnemy2D(e, amount, isCrit = false) {
    if (e.hp <= 0) return;
    let finalDmg = amount;
    if (e.armor > 0 && !isCrit) {
      finalDmg = Math.max(6, Math.round(amount * 0.55));
      e.armor = Math.max(0, e.armor - 1);
      V.audio.playHit(true);
    } else {
      V.audio.playHit(false);
    }
    e.hp -= finalDmg;
    e.hitFlash = 0.16;
    addFloatText(e.x, e.y - 16, `-${finalDmg}${isCrit ? ' CRIT!' : ''}`, isCrit ? '#ffcc33' : '#ff5e82');
    spawnParticles(e.x, e.y, isCrit ? '#ffcc33' : '#ff2e5b', 8, 120);

    if (e.hp <= 0) {
      spawnParticles(e.x, e.y, '#00e5ff', 18, 180);
      addLuck(12);
      onEliminationReward();
    }
  }

  function detonateBall2D(x, y) {
    V.audio.playExplosion();
    spawnParticles(x, y, '#ff9d1c', 22, 220);
    hackPulses.push({ x, y, r: 10, maxR: 92, life: 0.3, maxLife: 0.3, color: '#ff9d1c' });
    roomData.enemies.forEach((e) => {
      if (e.hp > 0 && Math.hypot(e.x - x, e.y - y) <= 92 + e.r) {
        damageEnemy2D(e, 26, false);
      }
    });
  }

  // ==================== 2D UPDATE LOOP ====================

  function getMoveInput() {
    let x = 0;
    let y = 0;
    if (keys['KeyW'] || keys['ArrowUp']) y -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) y += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) x -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) x += 1;
    if (joy.active) {
      x += joy.dx;
      y += joy.dy;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  function update2D(rawDt) {
    if (!roomData || !player) return;

    let timeScale = 1.0;
    if (state.luckSlowTimer > 0) timeScale = Math.min(timeScale, 0.38);
    if (state.hackSlowTimer > 0) timeScale = Math.min(timeScale, 0.42);
    const dt = rawDt * timeScale;
    roomTime += dt;

    if (roomData.num === 5 && !roomData.holeFlag.sunk) {
      V.audio.playSiren();
    }

    // Cooldowns
    if (player.swingCd > 0) player.swingCd = Math.max(0, player.swingCd - rawDt);
    if (player.swingAnim > 0) player.swingAnim = Math.max(0, player.swingAnim - rawDt);
    if (player.hackCd > 0) player.hackCd = Math.max(0, player.hackCd - rawDt);
    if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - rawDt);
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - rawDt);

    // Move Player (snappy even during slow-mo)
    const mv = getMoveInput();
    player.moving = false;
    if (player.dashTimer > 0) {
      player.dashTimer -= rawDt;
      player.x += player.dashVx * rawDt;
      player.y += player.dashVy * rawDt;
      player.moving = true;
    } else if (Math.hypot(mv.x, mv.y) > 0.05) {
      player.x += mv.x * player.speed * rawDt;
      player.y += mv.y * player.speed * rawDt;
      player.moving = true;
      player.walkPhase += rawDt * 9.5;
      if (!aim.active) {
        player.facing = Math.atan2(mv.y, mv.x);
      }
    }

    const solidRects = getActiveSolidRects();
    solidRects.forEach((r) => resolveCircleAABB(player, r));

    // Room 3: Electric Water Lanes hazard
    if (roomData.waterLanes) {
      if (roomData.lanesFrozenTimer > 0) {
        roomData.lanesFrozenTimer = Math.max(0, roomData.lanesFrozenTimer - dt);
      } else {
        roomData.waterLanes.forEach((lane) => {
          const cycle = (roomTime + lane.phaseOffset) % 5.4;
          const electrified = cycle >= 3.6;
          if (electrified && pointInRect(player.x, player.y, lane)) {
            damagePlayer(12);
          }
        });
      }
    }

    // Update Foreground Drone Caddy Ball Sweeper (Room 1)
    if (roomData.sweeperDrone) {
      const sd = roomData.sweeperDrone;
      if (sd.empTimer > 0) {
        sd.empTimer = Math.max(0, sd.empTimer - dt);
      } else {
        sd.x += sd.dir * sd.speed * dt;
        if (sd.x >= sd.maxX) {
          sd.x = sd.maxX;
          sd.dir = -1;
        } else if (sd.x <= sd.minX) {
          sd.x = sd.minX;
          sd.dir = 1;
        }
        sd.y = sd.baseY + Math.sin(roomTime * 2.4) * 18;
        sd.rollerAngle += dt * 11;
      }
    }

    // Update Sand Clouds
    for (let i = sandClouds.length - 1; i >= 0; i--) {
      sandClouds[i].life -= dt;
      if (sandClouds[i].life <= 0) sandClouds.splice(i, 1);
    }

    // Room 5: Pursuing Security Drone reinforcements from clubhouse behind player
    if (roomData.num === 5 && !roomData.holeFlag.sunk) {
      roomData.spawnTimer -= dt;
      const liveChasers = roomData.enemies.filter((e) => e.pursuer && e.hp > 0).length;
      if (roomData.spawnTimer <= 0 && liveChasers < 4) {
        roomData.spawnTimer = 4.6;
        roomData.enemies.push({
          id: `chase_${Math.random()}`,
          kind: 'drone',
          x: 64,
          y: 220 + Math.random() * 280,
          r: 17,
          hp: 40,
          maxHp: 40,
          armor: 0,
          speed: 132,
          pursuer: true,
          fireCooldown: 1.35,
          shootTimer: 1.2,
          alertRadius: 900,
          vx: 0,
          vy: 0,
          facing: 0,
          empTimer: 0,
          stunTimer: 0,
          blindTimer: 0,
          hitFlash: 0
        });
      }
    }

    // Update Enemies
    const alertMult = hasUpgrade('ghost_firmware') ? 0.65 : 1.0;
    roomData.enemies.forEach((e) => {
      if (e.hp <= 0) return;
      if (e.hitFlash > 0) e.hitFlash -= dt;

      // Apply knockback velocity decay
      if (Math.abs(e.vx) + Math.abs(e.vy) > 1) {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx *= Math.pow(0.02, dt);
        e.vy *= Math.pow(0.02, dt);
      }

      // Check blinding sand cloud
      for (const sc of sandClouds) {
        if (Math.hypot(e.x - sc.x, e.y - sc.y) < sc.r + e.r) {
          e.blindTimer = Math.max(e.blindTimer, 1.5);
        }
      }

      if (e.empTimer > 0) {
        e.empTimer -= dt;
        return;
      }
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        return;
      }
      if (e.blindTimer > 0) {
        e.blindTimer -= dt;
      }

      const slowFactor = isInSandTrap(e.x, e.y) ? 0.5 : 1.0;
      const dxP = player.x - e.x;
      const dyP = player.y - e.y;
      const distP = Math.hypot(dxP, dyP);

      // Movement logic
      if (e.pursuer) {
        if (distP > 36) {
          e.facing = Math.atan2(dyP, dxP);
          e.x += Math.cos(e.facing) * e.speed * slowFactor * dt;
          e.y += Math.sin(e.facing) * e.speed * slowFactor * dt;
        }
      } else if (e.patrol && e.patrol.length > 0 && e.speed > 0) {
        const target = e.patrol[e.patrolIdx];
        const dx = target.x - e.x;
        const dy = target.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 10) {
          e.patrolIdx = (e.patrolIdx + 1) % e.patrol.length;
        } else {
          const ang = Math.atan2(dy, dx);
          e.x += Math.cos(ang) * e.speed * slowFactor * dt;
          e.y += Math.sin(ang) * e.speed * slowFactor * dt;
          e.facing = ang;
        }
      }

      if (e.kind !== 'drone') {
        solidRects.forEach((r) => resolveCircleAABB(e, r));
      }

      // Drone sweeping cone vision (Room 2)
      let canSeePlayer = false;
      const effectiveRadius = (e.alertRadius || 230) * alertMult;
      if (e.blindTimer <= 0 && distP <= effectiveRadius) {
        if (e.kind === 'drone' && !e.pursuer) {
          e.sweepAngle = e.facing + Math.sin(roomTime * 2.1) * 0.55;
          const angToP = Math.atan2(dyP, dxP);
          let diff = Math.abs(angToP - e.sweepAngle);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff <= (e.coneHalfAngle || 0.42) && distP <= (e.coneRange || 215) * alertMult) {
            canSeePlayer = true;
          }
        } else {
          // Line of sight check via raycast
          const los = raycastRects(e.x, e.y, dxP / (distP || 1), dyP / (distP || 1), distP, solidRects);
          if (!los.hit) canSeePlayer = true;
        }
      }

      e.alerted = canSeePlayer;
      if (canSeePlayer) {
        if (e.kind === 'turret') e.facing = Math.atan2(dyP, dxP);
        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          e.shootTimer = e.fireCooldown || 1.5;
          const aimA = Math.atan2(dyP, dxP);
          enemyBullets.push({
            x: e.x + Math.cos(aimA) * (e.r + 4),
            y: e.y + Math.sin(aimA) * (e.r + 4),
            vx: Math.cos(aimA) * (e.kind === 'cart' ? 355 : 310),
            vy: Math.sin(aimA) * (e.kind === 'cart' ? 355 : 310),
            r: 5,
            dmg: e.kind === 'cart' ? 13 : 9,
            color: e.kind === 'drone' ? '#ff9d1c' : '#ff2e5b',
            life: 2.6
          });
        }
      }

      // Contact collision damage (armored carts & chasers)
      if (distP < e.r + player.r - 2) {
        damagePlayer(e.kind === 'cart' ? 14 : 9);
      }
    });

    // Update Smart-Golf Balls (Sub-stepped crisp ricochet physics)
    const bankBonus = hasUpgrade('bank_shot') ? 0.25 : 0.12;
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      b.life -= dt;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 14) b.trail.shift();

      const steps = 4;
      const stepDt = dt / steps;
      let remove = b.life <= 0;
      let hitFinal = false;

      for (let s = 0; s < steps && !remove; s++) {
        const nextX = b.x + b.vx * stepDt;
        const nextY = b.y + b.vy * stepDt;

        // Check wall bounce X then Y
        let bounced = false;
        for (const r of solidRects) {
          if (nextX + b.r > r.x && nextX - b.r < r.x + r.w && b.y + b.r > r.y && b.y - b.r < r.y + r.h) {
            b.vx = -b.vx;
            bounced = true;
            break;
          }
        }
        if (!bounced) b.x = nextX;

        let bouncedY = false;
        for (const r of solidRects) {
          if (b.x + b.r > r.x && b.x - b.r < r.x + r.w && nextY + b.r > r.y && nextY - b.r < r.y + r.h) {
            b.vy = -b.vy;
            bouncedY = true;
            break;
          }
        }
        if (!bouncedY) b.y = nextY;

        if (bounced || bouncedY) {
          b.bounces++;
          V.audio.playRicochet(b.bounces);
          spawnParticles(b.x, b.y, b.isCrit ? '#ffcc33' : '#00f59b', 6, 110);
          if (b.bounces > b.maxBounces) {
            remove = true;
            hitFinal = true;
            break;
          }
        }

        // Check Interactable targets (Breaker, Brass Chimes, Override Terminals)
        for (const obj of roomData.interactables) {
          if (!obj.canBall || obj.active) continue;
          if (Math.hypot(b.x - obj.x, b.y - obj.y) <= b.r + obj.r + 4) {
            activateInteractable(obj, true, b.bounces);
            hitFinal = true;
            if (!b.isCrit) {
              remove = true;
              break;
            }
          }
        }
        if (remove) break;

        // Track lofted shot flying OVER the sand trap
        const overSand = isInSandTrap(b.x, b.y);
        if (overSand) {
          b.passedSand = true;
          b.loft = Math.min(1, (b.loft || 0) + stepDt * 7.5);
        } else {
          b.loft = Math.max(0, (b.loft || 0) - stepDt * 5.0);
        }

        // Foreground Drone Caddy Ball Sweeper catches/sweeps stray low balls passing through it
        if (roomData.sweeperDrone && roomData.sweeperDrone.empTimer <= 0 && (b.loft || 0) < 0.35) {
          const sd = roomData.sweeperDrone;
          if (Math.hypot(b.x - sd.x, b.y - sd.y) <= sd.r + b.r) {
            sd.sweptCount = Math.min(5, sd.sweptCount + 1);
            V.audio.playRicochet(2);
            spawnParticles(b.x, b.y, '#00e5ff', 10, 130);
            addFloatText(sd.x, sd.y - 36, 'BALL SWEPT!', '#00e5ff');
            state.balls = Math.min(state.maxBalls, state.balls + 1);
            remove = true;
            break;
          }
        }

        // Room 1: Shot lands OVER the Sand Trap onto the Pro-Am Green!
        if (roomData.num === 1 && roomData.greenZone && roomData.pinFlag && !roomData.pinFlag.reached) {
          const gz = roomData.greenZone;
          const gx = (b.x - gz.x) / gz.rx;
          const gy = (b.y - gz.y) / gz.ry;
          if (gx * gx + gy * gy <= 1) {
            roomData.pinFlag.reached = true;
            if (roomData.gateLaser) roomData.gateLaser.active = false;
            roomData.exit.unlocked = true;
            V.audio.playUnlock();
            addLuck(35);
            spawnParticles(b.x, b.y, '#00f59b', 28, 220);
            spawnParticles(roomData.pinFlag.x, roomData.pinFlag.y, '#ffcc33', 18, 180);
            addFloatText(
              b.x,
              b.y - 26,
              b.passedSand ? 'OVER THE SAND TRAP! ON THE GREEN!' : 'ON THE GREEN! GATE OPEN!',
              '#ffcc33'
            );
            updateRoomObjectiveHUD();
            showComms(
              'CYBERDECK // GREAT SHOT!',
              'Clean approach onto the Pro-Am Green! Gate lasers are offline — head to the Terrace Door!'
            );
            remove = true;
            break;
          }
        }

        // Check Room 5 18th Hole Flag Cup!
        if (roomData.num === 5 && roomData.holeFlag && !roomData.holeFlag.sunk) {
          const cup = roomData.holeFlag;
          const dCup = Math.hypot(b.x - cup.x, b.y - cup.y);
          // Subtle magnetic green funnel near the cup
          if (dCup < cup.r + 36) {
            b.vx += ((cup.x - b.x) / (dCup || 1)) * 900 * stepDt;
            b.vy += ((cup.y - b.y) / (dCup || 1)) * 900 * stepDt;
          }
          if (dCup <= cup.r + b.r) {
            cup.sunk = true;
            roomData.skiff.forcefield = false;
            if (b.bounces > 0) state.ricochetHits++;
            updateRoomObjectiveHUD();
            spawnParticles(cup.x, cup.y, '#ffcc33', 32, 240);
            addFloatText(cup.x, cup.y - 26, 'HOLE IN ONE! FORCEFIELD DOWN!', '#ffcc33');
            remove = true;
            setTimeout(() => {
              if (state.status === 'playing' && roomData && roomData.num === 5) {
                openFinalChoiceModal();
              }
            }, 650);
            break;
          }
        }

        // Check Enemy hits
        for (const e of roomData.enemies) {
          if (e.hp <= 0) continue;
          if (Math.hypot(b.x - e.x, b.y - e.y) <= b.r + e.r) {
            const baseDmg = b.isCrit ? 52 : 26;
            const dmg = Math.round(baseDmg * (1 + b.bounces * bankBonus));
            damageEnemy2D(e, dmg, b.isCrit);

            if (hasUpgrade('emp_dimples')) {
              e.empTimer = Math.max(e.empTimer, 2.0);
              addFloatText(e.x, e.y - 34, 'EMP 2s', '#00e5ff');
            }
            if (b.bounces > 0) {
              state.ricochetHits++;
              addLuck(22);
              addFloatText(e.x, e.y - 44, `BANK x${b.bounces}!`, '#ffcc33');
            } else {
              addLuck(10);
            }
            hitFinal = true;
            if (!b.isCrit) {
              remove = true;
              break;
            }
          }
        }
      }

      if (remove) {
        if (hasUpgrade('explosive_tee') && hitFinal) {
          detonateBall2D(b.x, b.y);
        }
        balls.splice(i, 1);
      }
    }

    // Update Enemy Bullets
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      let remove = b.life <= 0;
      for (const r of solidRects) {
        if (pointInRect(b.x, b.y, r)) {
          spawnParticles(b.x, b.y, b.color, 4, 80);
          remove = true;
          break;
        }
      }
      if (!remove && Math.hypot(b.x - player.x, b.y - player.y) < b.r + player.r - 2) {
        damagePlayer(b.dmg);
        remove = true;
      }
      if (remove) enemyBullets.splice(i, 1);
    }

    // Update Visual FX
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= rawDt;
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const t = floatingTexts[i];
      t.life -= rawDt;
      t.y -= 28 * rawDt;
      if (t.life <= 0) floatingTexts.splice(i, 1);
    }
    for (let i = swingArcs.length - 1; i >= 0; i--) {
      swingArcs[i].life -= rawDt;
      if (swingArcs[i].life <= 0) swingArcs.splice(i, 1);
    }
    for (let i = hackPulses.length - 1; i >= 0; i--) {
      const hp = hackPulses[i];
      hp.life -= rawDt;
      hp.r = hp.maxR * (1 - hp.life / hp.maxLife);
      if (hp.life <= 0) hackPulses.splice(i, 1);
    }
    rainDrops.forEach((rd) => {
      rd.x -= rd.speed * 0.25 * rawDt;
      rd.y += rd.speed * rawDt;
      if (rd.y > WORLD_H) {
        rd.y = 50;
        rd.x = Math.random() * (WORLD_W + 150);
      }
    });

    // Check Exit Trigger (Rooms 1, 2, 3)
    if (roomData.exit && roomData.exit.unlocked) {
      const dExit = Math.hypot(player.x - roomData.exit.x, player.y - roomData.exit.y);
      if (dExit <= roomData.exit.r + player.r * 0.5) {
        openUpgradeModal(roomData.num);
      }
    }
  }

  // ==================== 2D RENDERER ====================

  function draw2D() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // Full-bleed midnight background & subtle fairway grid
    ctx.fillStyle = roomData && roomData.theme === 'escape' ? '#120a08' : '#050b16';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    let sx = 0;
    let sy = 0;
    if (screenShake > 0.2) {
      sx = (Math.random() - 0.5) * screenShake;
      sy = (Math.random() - 0.5) * screenShake;
    }
    ctx.translate(viewOffX + sx, viewOffY + sy);
    ctx.scale(viewScale, viewScale);

    if (!roomData) {
      ctx.restore();
      return;
    }

    // Arena turf base
    const turfColors = {
      capulet: '#071422',
      conservatory: '#061a1d',
      rain: '#06111e',
      escape: '#150d0c'
    };
    ctx.fillStyle = turfColors[roomData.theme] || '#071422';
    ctx.fillRect(18, 72, WORLD_W - 36, WORLD_H - 90);

    // Neon Fairway Gridlines
    ctx.strokeStyle =
      roomData.theme === 'escape'
        ? 'rgba(255, 157, 28, 0.13)'
        : roomData.theme === 'conservatory'
        ? 'rgba(0, 229, 255, 0.11)'
        : 'rgba(0, 245, 155, 0.1)';
    ctx.lineWidth = 1;
    for (let gx = 60; gx < WORLD_W; gx += 60) {
      ctx.beginPath();
      ctx.moveTo(gx, 72);
      ctx.lineTo(gx, WORLD_H - 18);
      ctx.stroke();
    }
    for (let gy = 120; gy < WORLD_H; gy += 60) {
      ctx.beginPath();
      ctx.moveTo(18, gy);
      ctx.lineTo(WORLD_W - 18, gy);
      ctx.stroke();
    }

    // Room 3 yardage markers
    if (roomData.theme === 'rain') {
      ctx.fillStyle = 'rgba(0, 245, 155, 0.22)';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('100 YDS', 375, 102);
      ctx.fillText('200 YDS', 655, 102);
      ctx.fillText('300 YDS', 950, 102);
    }

    // Room 1 Tee Box & Pro-Am Green (with Pin Flag)
    if (roomData.num === 1) {
      if (roomData.teeBox) {
        const tb = roomData.teeBox;
        ctx.save();
        ctx.fillStyle = 'rgba(0, 245, 155, 0.1)';
        ctx.strokeStyle = 'rgba(255, 204, 51, 0.55)';
        ctx.lineWidth = 2;
        ctx.fillRect(tb.x, tb.y, tb.w, tb.h);
        ctx.strokeRect(tb.x, tb.y, tb.w, tb.h);
        // Gold tee markers
        ctx.fillStyle = '#ffcc33';
        ctx.beginPath();
        ctx.arc(tb.x + tb.w - 14, tb.y + 22, 5, 0, Math.PI * 2);
        ctx.arc(tb.x + tb.w - 14, tb.y + tb.h - 22, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 204, 51, 0.72)';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('TEE BOX', tb.x + tb.w / 2, tb.y + 16);
        ctx.restore();
      }
      if (roomData.greenZone) {
        const gz = roomData.greenZone;
        ctx.save();
        ctx.fillStyle = roomData.pinFlag && roomData.pinFlag.reached
          ? 'rgba(0, 245, 155, 0.28)'
          : 'rgba(0, 245, 155, 0.16)';
        ctx.strokeStyle = '#00f59b';
        ctx.lineWidth = 3;
        ctx.shadowColor = '#00f59b';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.ellipse(gz.x, gz.y, gz.rx, gz.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Inner putting fringe ring
        ctx.strokeStyle = 'rgba(0, 245, 155, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.ellipse(gz.x, gz.y, gz.rx * 0.65, gz.ry * 0.65, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#00f59b';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(gz.label || 'GREEN', gz.x, gz.y - gz.ry + 24);
        ctx.restore();
      }
      if (roomData.pinFlag) {
        const pin = roomData.pinFlag;
        const pulse = 1 + Math.sin(roomTime * 6) * 0.14;
        ctx.save();
        ctx.fillStyle = pin.reached ? '#00f59b' : '#050b14';
        ctx.strokeStyle = '#ffcc33';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pin.x, pin.y, 13 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Flagpole & waving neon pennant
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(pin.x, pin.y);
        ctx.lineTo(pin.x, pin.y - 46);
        ctx.stroke();

        const wave = Math.sin(roomTime * 8) * 4;
        ctx.fillStyle = pin.reached ? '#00f59b' : '#ff2e5b';
        ctx.beginPath();
        ctx.moveTo(pin.x, pin.y - 46);
        ctx.lineTo(pin.x + 28, pin.y - 37 + wave);
        ctx.lineTo(pin.x, pin.y - 28);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffcc33';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pin.reached ? 'GREEN REACHED ✓' : 'LAND SHOT ON GREEN', pin.x, pin.y + 30);
        ctx.restore();
      }
    }

    // Room 5 18th Green & Emergency Siren Beams
    if (roomData.num === 5) {
      // Sweeping amber/crimson emergency siren beams from clubhouse (left)
      const sirenAngle = Math.sin(roomTime * 3.2) * 0.55;
      const grad = ctx.createRadialGradient(40, 360, 10, 40, 360, 620);
      grad.addColorStop(0, 'rgba(255, 140, 20, 0.28)');
      grad.addColorStop(1, 'rgba(255, 46, 91, 0)');
      ctx.save();
      ctx.translate(40, 360);
      ctx.rotate(sirenAngle);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 620, -0.35, 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 18th Green oval
      const gz = roomData.greenZone;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 245, 155, 0.14)';
      ctx.strokeStyle = '#00f59b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(gz.x, gz.y, gz.rx, gz.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(0, 245, 155, 0.45)';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('18TH GREEN', gz.x, gz.y - gz.ry + 22);
      ctx.restore();
    }

    // Glowing Sand Traps
    if (roomData.sandTraps) {
      roomData.sandTraps.forEach((s) => {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 196, 70, 0.16)';
        ctx.strokeStyle = 'rgba(255, 204, 51, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 204, 51, 0.45)';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SAND TRAP', s.x, s.y + 4);
        ctx.restore();
      });
    }

    // Room 3: Pulsing Electric Sprinkler Water Lanes
    if (roomData.waterLanes) {
      const frozen = roomData.lanesFrozenTimer > 0;
      roomData.waterLanes.forEach((lane) => {
        const cycle = (roomTime + lane.phaseOffset) % 5.4;
        const warning = !frozen && cycle >= 2.6 && cycle < 3.6;
        const shock = !frozen && cycle >= 3.6;

        ctx.save();
        if (frozen) {
          ctx.fillStyle = 'rgba(130, 240, 255, 0.24)';
          ctx.strokeStyle = '#8ef5ff';
        } else if (shock) {
          ctx.fillStyle = 'rgba(0, 229, 255, 0.38)';
          ctx.strokeStyle = '#ffffff';
        } else if (warning) {
          ctx.fillStyle = 'rgba(255, 180, 40, 0.26)';
          ctx.strokeStyle = '#ffcc33';
        } else {
          ctx.fillStyle = 'rgba(0, 120, 210, 0.15)';
          ctx.strokeStyle = 'rgba(0, 229, 255, 0.3)';
        }
        ctx.fillRect(lane.x, lane.y, lane.w, lane.h);
        ctx.lineWidth = shock ? 3 : 1.5;
        ctx.strokeRect(lane.x, lane.y, lane.w, lane.h);

        if (shock) {
          // Animated electric zig-zag bolt down the lane
          ctx.strokeStyle = '#80ffff';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          let lx = lane.x + lane.w * 0.5;
          ctx.moveTo(lx, lane.y + 10);
          for (let ly = lane.y + 40; ly < lane.y + lane.h - 10; ly += 38) {
            ctx.lineTo(lx + (Math.random() - 0.5) * 34, ly);
          }
          ctx.stroke();
        }
        ctx.fillStyle = frozen ? '#b8fbff' : shock ? '#ffffff' : warning ? '#ffcc33' : 'rgba(0,229,255,0.6)';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(frozen ? 'FROZEN SAFE' : shock ? 'HIGH VOLTAGE!' : warning ? 'CHARGING...' : 'WATER LANE', lane.x + lane.w / 2, lane.y + 22);
        ctx.restore();
      });
    }

    // Diegetic Floor Guides (cables, bank hints, pulsing arrows)
    drawGuides();

    // Room 2 Centerpiece: Juliet & Romeo Holo-Projection
    if (roomData.holo) {
      drawRomeoJulietHolo(roomData.holo);
    }

    // Walls & Obstacles
    roomData.walls.forEach((wObj) => drawWall(wObj));

    // Room 1 Gate Laser Barrier
    if (roomData.gateLaser && roomData.gateLaser.active) {
      const gl = roomData.gateLaser;
      const pulse = 0.65 + Math.sin(roomTime * 14) * 0.35;
      ctx.save();
      ctx.fillStyle = `rgba(255, 46, 91, ${0.32 * pulse})`;
      ctx.fillRect(gl.x, gl.y, gl.w, gl.h);
      ctx.strokeStyle = '#ff2e5b';
      ctx.lineWidth = 3;
      for (let lx = gl.x + 3; lx <= gl.x + gl.w - 3; lx += 5) {
        ctx.beginPath();
        ctx.moveTo(lx, gl.y);
        ctx.lineTo(lx, gl.y + gl.h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Exit Zone (Rooms 1, 2, 3)
    if (roomData.exit) {
      drawExitZone(roomData.exit);
    }

    // Room 5: 18th Hole Flag & Hover-Skiff with Romeo & Juliet
    if (roomData.num === 5) {
      drawRoom5Extraction();
    }

    // Interactables (RFID, Breaker, Chimes, Valves, Overrides)
    roomData.interactables.forEach((obj) => drawInteractable(obj));

    // Blinding Sand Clouds
    sandClouds.forEach((sc) => {
      const alpha = Math.min(1, sc.life / sc.maxLife) * 0.48;
      ctx.save();
      ctx.fillStyle = `rgba(255, 204, 70, ${alpha})`;
      ctx.strokeStyle = `rgba(255, 220, 110, ${alpha * 1.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, sc.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Hack Pulses & Explosions
    hackPulses.forEach((hp) => {
      const a = Math.max(0, hp.life / hp.maxLife);
      ctx.save();
      ctx.strokeStyle = hp.color || '#00e5ff';
      ctx.globalAlpha = a;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, hp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // Swing Arcs
    swingArcs.forEach((sa) => {
      const a = Math.max(0, sa.life / sa.maxLife);
      ctx.save();
      ctx.strokeStyle = hasUpgrade('titanium_driver') ? '#ffcc33' : '#00f59b';
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(sa.x, sa.y, sa.r * 0.82, sa.angle - 1.0, sa.angle + 1.0);
      ctx.stroke();
      ctx.restore();
    });

    // Enemies
    roomData.enemies.forEach((e) => {
      if (e.hp > 0) drawEnemy2D(e);
    });

    // Dotted Ricochet Aim Preview Line
    if (aim.active && player) {
      const preview = computeRicochetPreview(player.x, player.y, aim.angle);
      ctx.save();
      ctx.strokeStyle = state.luck >= 100 ? '#ffcc33' : '#00f59b';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -roomTime * 45;
      ctx.shadowColor = state.luck >= 100 ? '#ffcc33' : '#00f59b';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      preview.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Glow rings at each wall bounce point
      preview.bouncePoints.forEach((bp, idx) => {
        ctx.fillStyle = idx === 0 ? '#00e5ff' : '#ffcc33';
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, 6, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Smart-Golf Balls (with lofted arc shadow & scale when flying over a sand trap!)
    balls.forEach((b) => {
      const loft = b.loft || 0;
      const liftY = loft * 22;
      const drawR = b.r * (1 + loft * 0.55);

      ctx.save();
      if (b.trail.length > 1) {
        ctx.strokeStyle = b.isCrit ? 'rgba(255, 204, 51, 0.7)' : 'rgba(0, 245, 155, 0.55)';
        ctx.lineWidth = b.isCrit ? 6 : 4;
        ctx.beginPath();
        b.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      }
      // Ground shadow when lofting over sand trap
      if (loft > 0.04) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y + 6, b.r * 1.05, b.r * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = b.isCrit ? '#fff2aa' : '#ffffff';
      ctx.shadowColor = b.isCrit ? '#ffcc33' : '#00f59b';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(b.x, b.y - liftY, drawR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Enemy Bullets
    enemyBullets.forEach((b) => {
      ctx.save();
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Player (Netrunner-Golfer Token)
    if (player) drawPlayer2D();

    // Foreground Drone Caddy Ball Sweeper (drawn on top in the foreground!)
    if (roomData.sweeperDrone) {
      drawSweeperDrone(roomData.sweeperDrone);
    }

    // Particles
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Room 3 Rain Overlay
    if (roomData.theme === 'rain') {
      ctx.save();
      ctx.strokeStyle = 'rgba(120, 225, 255, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      rainDrops.forEach((rd) => {
        ctx.moveTo(rd.x, rd.y);
        ctx.lineTo(rd.x - rd.len * 0.25, rd.y + rd.len);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Floating Combat / Objective Text
    floatingTexts.forEach((ft) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });

    ctx.restore();
  }

  function drawGuides() {
    if (!roomData.guides) return;
    roomData.guides.forEach((g) => {
      if (g.type === 'cable') {
        const src = roomData.interactables.find((i) => i.id === g.id);
        const lit = (src && src.active) || (g.id === 'greenPin' && roomData.pinFlag && roomData.pinFlag.reached);
        ctx.save();
        ctx.strokeStyle = lit ? '#00f59b' : 'rgba(255, 46, 91, 0.25)';
        ctx.lineWidth = lit ? 3 : 2;
        ctx.setLineDash([8, 6]);
        ctx.lineDashOffset = lit ? -roomTime * 40 : 0;
        ctx.beginPath();
        ctx.moveTo(g.from.x, g.from.y);
        ctx.lineTo(g.to.x, g.to.y);
        ctx.stroke();
        ctx.restore();
      } else if (g.type === 'fairwayArc') {
        const reached = roomData.pinFlag && roomData.pinFlag.reached;
        ctx.save();
        ctx.strokeStyle = reached ? 'rgba(0, 245, 155, 0.25)' : 'rgba(255, 204, 51, 0.45)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 10]);
        ctx.lineDashOffset = -roomTime * 42;
        ctx.beginPath();
        ctx.moveTo(g.from.x, g.from.y);
        ctx.quadraticCurveTo(g.ctrl.x, g.ctrl.y, g.to.x, g.to.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255, 204, 51, 0.72)';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('LOFT OVER SAND TRAP →', g.ctrl.x, g.ctrl.y + 42);
        ctx.restore();
      } else if (g.type === 'bankHint') {
        ctx.save();
        ctx.strokeStyle = g.color;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        g.points.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.restore();
      } else if (g.type === 'arrowPath') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 204, 51, 0.35)';
        ctx.lineWidth = 4;
        ctx.setLineDash([14, 14]);
        ctx.lineDashOffset = -roomTime * 60;
        ctx.beginPath();
        g.points.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.restore();
      }
    });

    // Pulsing diegetic floor arrow pointing toward unlocked Exit or active Objectives
    if (player) {
      let target = null;
      let arrowColor = '#00f59b';
      if (roomData.exit && roomData.exit.unlocked) {
        target = roomData.exit;
        arrowColor = '#00f59b';
      } else if (roomData.num === 1 && roomData.pinFlag && !roomData.pinFlag.reached) {
        target = roomData.pinFlag;
        arrowColor = '#ffcc33';
      } else if (roomData.num === 5 && roomData.holeFlag && !roomData.holeFlag.sunk) {
        target = roomData.holeFlag;
        arrowColor = '#ffcc33';
      } else {
        const nextObj = roomData.interactables.find((i) => !i.active && i.type !== 'valve');
        if (nextObj) {
          target = nextObj;
          arrowColor = '#00e5ff';
        }
      }

      if (target) {
        const dx = target.x - player.x;
        const dy = target.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 65) {
          const ang = Math.atan2(dy, dx);
          const ax = player.x + Math.cos(ang) * 44;
          const ay = player.y + Math.sin(ang) * 44;
          const pulse = 0.55 + Math.sin(roomTime * 7) * 0.4;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = arrowColor;
          ctx.globalAlpha = pulse;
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
    }
  }

  function drawWall(w) {
    ctx.save();
    if (w.style === 'fountain') {
      ctx.fillStyle = '#182538';
      ctx.strokeStyle = '#ffcc33';
      ctx.lineWidth = 3;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);

      // Glowing marble water ripples inside fountain
      const cx = w.x + w.w / 2;
      const cy = w.y + w.h / 2;
      ctx.fillStyle = 'rgba(0, 229, 255, 0.25)';
      ctx.fillRect(w.x + 12, w.y + 12, w.w - 24, w.h - 24);
      const ripple = 14 + ((roomTime * 22) % 34);
      ctx.strokeStyle = 'rgba(0, 245, 155, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, ripple, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffcc33';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MARBLE FOUNTAIN', cx, cy + 4);
    } else if (w.style === 'hedge') {
      ctx.fillStyle = '#0a3326';
      ctx.strokeStyle = '#00f59b';
      ctx.lineWidth = 2;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    } else if (w.style === 'glass') {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.16)';
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    } else if (w.style === 'booth') {
      ctx.fillStyle = '#251422';
      ctx.strokeStyle = '#ff2e5b';
      ctx.lineWidth = 2.5;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    } else if (w.style === 'cart') {
      ctx.fillStyle = '#1f1629';
      ctx.strokeStyle = '#ffcc33';
      ctx.lineWidth = 2;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = '#ffcc33';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(w.label || 'CART', w.x + w.w / 2, w.y + w.h / 2 + 4);
    } else if (w.style === 'holoCore') {
      ctx.fillStyle = '#112233';
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    } else {
      ctx.fillStyle = '#131d2f';
      ctx.strokeStyle = roomData.theme === 'escape' ? '#ff9d1c' : '#ff2e5b';
      ctx.lineWidth = 1.8;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    }
    ctx.restore();
  }

  function drawRomeoJulietHolo(holo) {
    ctx.save();
    const pulse = 0.7 + Math.sin(roomTime * 4) * 0.25;
    ctx.strokeStyle = `rgba(0, 229, 255, ${0.5 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(holo.x, holo.y, holo.r, 0, Math.PI * 2);
    ctx.stroke();

    // Juliet hologram (C ApUl@s crimson/gold)
    ctx.fillStyle = 'rgba(255, 46, 91, 0.75)';
    ctx.beginPath();
    ctx.arc(holo.x - 16, holo.y - 6, 9, 0, Math.PI * 2);
    ctx.fill();
    // Romeo hologram (M12GUIs cyan)
    ctx.fillStyle = 'rgba(0, 229, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(holo.x + 16, holo.y - 6, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9cb2';
    ctx.fillText('JULIET', holo.x - 24, holo.y - 22);
    ctx.fillStyle = '#7bf2ff';
    ctx.fillText('ROMEO', holo.x + 24, holo.y - 22);
    ctx.fillStyle = 'rgba(255, 204, 51, 0.75)';
    ctx.fillText('HOLO-INTERCEPT', holo.x, holo.y + 44);
    ctx.restore();
  }

  function drawInteractable(obj) {
    ctx.save();
    const pulse = 1 + Math.sin(roomTime * 6) * 0.12;
    let color = '#00e5ff';
    if (obj.active) color = '#00f59b';
    else if (obj.type === 'breaker' || obj.type === 'relay') color = '#ffcc33';
    else if (obj.type === 'override') color = '#ff2e5b';

    ctx.fillStyle = obj.active ? 'rgba(0, 245, 155, 0.25)' : 'rgba(10, 20, 35, 0.85)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.8;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(obj.x, obj.y, obj.r * (obj.active ? 1 : pulse), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(obj.active ? 'ACTIVE ✓' : obj.label, obj.x, obj.y - obj.r - 8);
    ctx.restore();
  }

  function drawExitZone(exit) {
    ctx.save();
    const color = exit.unlocked ? '#00f59b' : '#ff2e5b';
    const pulse = exit.unlocked ? 1 + Math.sin(roomTime * 7) * 0.12 : 1;
    ctx.fillStyle = exit.unlocked ? 'rgba(0, 245, 155, 0.22)' : 'rgba(255, 46, 91, 0.14)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = exit.unlocked ? 18 : 6;
    ctx.beginPath();
    ctx.arc(exit.x, exit.y, exit.r * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(exit.label, exit.x, exit.y - 4);
    ctx.font = 'bold 9.5px sans-serif';
    ctx.fillText(exit.unlocked ? 'STEP IN →' : 'LOCKED', exit.x, exit.y + 11);
    ctx.restore();
  }

  function drawRoom5Extraction() {
    const cup = roomData.holeFlag;
    const skiff = roomData.skiff;

    // 18th Hole Glowing Cup + Waving Flag
    ctx.save();
    const pulse = 1 + Math.sin(roomTime * 8) * 0.15;
    ctx.fillStyle = cup.sunk ? '#00f59b' : '#050b14';
    ctx.strokeStyle = '#ffcc33';
    ctx.lineWidth = 3.5;
    ctx.shadowColor = '#ffcc33';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(cup.x, cup.y, cup.r * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Flagpole & fluttering neon pennant
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cup.x, cup.y);
    ctx.lineTo(cup.x, cup.y - 54);
    ctx.stroke();

    const wave = Math.sin(roomTime * 10) * 5;
    ctx.fillStyle = '#ff2e5b';
    ctx.beginPath();
    ctx.moveTo(cup.x, cup.y - 54);
    ctx.lineTo(cup.x + 34, cup.y - 44 + wave);
    ctx.lineTo(cup.x, cup.y - 34);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffcc33';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cup.sunk ? '18TH HOLE SUNK!' : 'PUTT BALL HERE!', cup.x, cup.y + 42);
    ctx.restore();

    // Hover-Skiff with Romeo & Juliet waving
    ctx.save();
    const bob = Math.sin(roomTime * 4) * 5;
    const sx = skiff.x;
    const sy = skiff.y + bob;

    // Skiff hull
    ctx.fillStyle = '#152238';
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 44, 72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Thruster glow
    ctx.fillStyle = 'rgba(0, 229, 255, 0.5)';
    ctx.beginPath();
    ctx.arc(sx, sy + 68, 12, 0, Math.PI * 2);
    ctx.fill();

    // Juliet (crimson/gold) & Romeo (cyan) waving arms!
    const waveArm = Math.sin(roomTime * 11) * 7;
    // Juliet
    ctx.fillStyle = '#ff2e5b';
    ctx.beginPath();
    ctx.arc(sx - 10, sy - 18, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffcc33';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx - 16, sy - 18);
    ctx.lineTo(sx - 28, sy - 26 + waveArm);
    ctx.stroke();

    // Romeo
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath();
    ctx.arc(sx + 10, sy + 18, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7bf2ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx + 4, sy + 18);
    ctx.lineTo(sx - 10, sy + 10 - waveArm);
    ctx.stroke();

    // Skiff Forcefield Dome (drops when 18th hole is sunk!)
    if (skiff.forcefield) {
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.8)';
      ctx.fillStyle = 'rgba(0, 229, 255, 0.14)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(sx, sy, 58, 86, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = '#eef7ff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOVER-SKIFF', sx, sy - 86);
    ctx.restore();
  }

  function drawEnemy2D(e) {
    ctx.save();

    // Room 2 Drone sweeping vision cone
    if (e.kind === 'drone' && !e.pursuer && e.empTimer <= 0 && e.stunTimer <= 0) {
      const alertMult = hasUpgrade('ghost_firmware') ? 0.65 : 1.0;
      const range = (e.coneRange || 215) * alertMult;
      const half = e.coneHalfAngle || 0.42;
      ctx.fillStyle = e.alerted ? 'rgba(255, 46, 91, 0.28)' : 'rgba(255, 157, 28, 0.16)';
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.arc(e.x, e.y, range, e.sweepAngle - half, e.sweepAngle + half);
      ctx.closePath();
      ctx.fill();
    }

    ctx.translate(e.x, e.y);
    ctx.rotate(e.facing);

    const stunned = e.empTimer > 0 || e.stunTimer > 0;
    const baseFill = e.hitFlash > 0 ? '#ffffff' : stunned ? '#0b3545' : e.kind === 'cart' ? '#3a1420' : '#261224';
    const strokeCol = stunned ? '#00e5ff' : e.kind === 'drone' ? '#ff9d1c' : '#ff2e5b';

    if (e.kind === 'cart') {
      // Armored Security Golf Cart
      ctx.fillStyle = baseFill;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.5;
      ctx.fillRect(-22, -16, 44, 32);
      ctx.strokeRect(-22, -16, 44, 32);
      // Headlights
      ctx.fillStyle = '#ffcc33';
      ctx.fillRect(19, -11, 5, 6);
      ctx.fillRect(19, 5, 5, 6);
    } else if (e.kind === 'turret') {
      // Laser-Turret Bollard
      ctx.fillStyle = baseFill;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = strokeCol;
      ctx.fillRect(4, -3, 15, 6);
    } else if (e.kind === 'drone') {
      // Surveillance / Pursuit Drone diamond
      ctx.fillStyle = baseFill;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(e.r + 3, 0);
      ctx.lineTo(0, e.r - 2);
      ctx.lineTo(-e.r, 0);
      ctx.lineTo(0, -e.r + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Caddie-Bot
      ctx.fillStyle = baseFill;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffcc33';
      ctx.fillRect(6, -6, 6, 12);
    }
    ctx.restore();

    // Enemy HP bar & armor pips
    const barW = 32;
    const hpRatio = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(e.x - barW / 2, e.y - e.r - 12, barW, 4);
    ctx.fillStyle = stunned ? '#00e5ff' : '#ff2e5b';
    ctx.fillRect(e.x - barW / 2, e.y - e.r - 12, barW * hpRatio, 4);

    if (e.armor > 0) {
      for (let a = 0; a < e.armor; a++) {
        ctx.fillStyle = '#00e5ff';
        ctx.fillRect(e.x - barW / 2 + a * 8, e.y - e.r - 18, 6, 4);
      }
    }
  }

  function drawSweeperDrone(sd) {
    const paused = sd.empTimer > 0;
    const hover = Math.sin(roomTime * 6) * 3.5;
    ctx.save();
    ctx.translate(sd.x, sd.y);

    // Foreground ground shadow to give elevated depth
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 24, 42, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, hover);

    // Sweeping front light cone
    if (!paused) {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
      ctx.beginPath();
      ctx.moveTo(sd.dir * 26, -16);
      ctx.lineTo(sd.dir * 82, -32);
      ctx.lineTo(sd.dir * 82, 32);
      ctx.lineTo(sd.dir * 26, 16);
      ctx.closePath();
      ctx.fill();
    }

    // Wide spinning Ball-Sweeper Roller Drum in front
    const rx = sd.dir * 30;
    ctx.fillStyle = '#0d2638';
    ctx.strokeStyle = paused ? '#668899' : '#00f59b';
    ctx.lineWidth = 2.2;
    ctx.fillRect(rx - 6, -24, 12, 48);
    ctx.strokeRect(rx - 6, -24, 12, 48);

    // Animated rotating sweeper bristles along roller
    ctx.strokeStyle = '#ffcc33';
    ctx.lineWidth = 2;
    for (let k = 0; k < 5; k++) {
      const by = -20 + (((k * 10) + (sd.rollerAngle * 8)) % 42);
      ctx.beginPath();
      ctx.moveTo(rx - 5, by);
      ctx.lineTo(rx + 5, by);
      ctx.stroke();
    }

    // Drone Caddy Chassis Body
    ctx.fillStyle = paused ? '#1b2c38' : '#10243a';
    ctx.strokeStyle = paused ? '#77aabb' : '#00e5ff';
    ctx.lineWidth = 2.8;
    ctx.shadowColor = paused ? 'transparent' : '#00e5ff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-26, -20, 52, 40, 10) : ctx.rect(-26, -20, 52, 40);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Twin glowing hover-rotor rings on corners
    const rotorPulse = 0.5 + Math.sin(roomTime * 20) * 0.5;
    ctx.strokeStyle = `rgba(0, 245, 155, ${0.4 + rotorPulse * 0.5})`;
    ctx.lineWidth = 2;
    [[-22, -20], [-22, 20], [18, -20], [18, 20]].forEach(([px, py]) => {
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Collected ball hopper basket in center
    ctx.fillStyle = 'rgba(255, 204, 51, 0.22)';
    ctx.strokeStyle = '#ffcc33';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-14, -10, 24, 20);
    ctx.strokeRect(-14, -10, 24, 20);
    // Tiny swept golf balls visible in basket
    for (let i = 0; i < Math.max(2, sd.sweptCount); i++) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-8 + (i % 3) * 6, -4 + Math.floor(i / 3) * 8, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Label
    ctx.fillStyle = paused ? '#8fb8c8' : '#7bf2ff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(paused ? 'SWEEPER PAUSED' : 'DRONE CADDY BALL SWEEPER', 0, -30);

    ctx.restore();
  }

  function drawPlayer2D() {
    const aimAngle = aim.active ? aim.angle : player.facing;
    const flashHit = player.invulnTimer > 0 && Math.floor(roomTime * 20) % 2 === 0;

    let frameIdx = 0;
    if (player.swingAnim > 0) frameIdx = 3;
    else if (player.moving) frameIdx = Math.floor(player.walkPhase) % 2 === 0 ? 1 : 2;
    const idleBob = player.moving ? 0 : Math.sin(roomTime * 4.5) * 2;
    const spriteSize = 76;

    ctx.save();
    ctx.translate(player.x, player.y);

    // Soft ground shadow & neon foot ring
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 24, 21, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    const ringCol = flashHit ? '#ffffff' : state.luck >= 100 ? '#ffcc33' : '#00f59b';
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = ringCol;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.ellipse(0, 23, 20, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Animated 4-frame golfer sprite (flips cleanly left/right)
    if (playerSpriteLoaded) {
      ctx.save();
      ctx.translate(0, idleBob - 10);
      if (Math.cos(aimAngle) >= 0) ctx.scale(-1, 1);
      ctx.drawImage(
        playerSpriteImg,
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
    } else {
      ctx.fillStyle = '#122c3c';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small glowing directional aim chevron
    ctx.save();
    ctx.rotate(aimAngle);
    ctx.fillStyle = '#00e5ff';
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(31, 0);
    ctx.lineTo(23, -4.5);
    ctx.lineTo(25, 0);
    ctx.lineTo(23, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  // ==================== HUD SYNC ====================

  function updateHUD() {
    document.getElementById('hud-hp-fill').style.width = `${(state.hp / state.maxHp) * 100}%`;
    document.getElementById('hud-hp-text').textContent = Math.ceil(state.hp);

    // Armor pips (6 pips = 60 max armor)
    const pipsEl = document.getElementById('hud-armor-pips');
    const totalPips = 6;
    if (pipsEl.children.length !== totalPips) {
      pipsEl.innerHTML = '';
      for (let i = 0; i < totalPips; i++) {
        const d = document.createElement('div');
        d.className = 'armor-pip';
        pipsEl.appendChild(d);
      }
    }
    for (let i = 0; i < totalPips; i++) {
      const pip = pipsEl.children[i];
      const rem = state.armor - i * 10;
      pip.className = rem >= 10 ? 'armor-pip filled' : rem > 0 ? 'armor-pip partial' : 'armor-pip';
    }
    document.getElementById('hud-armor-text').textContent = Math.ceil(state.armor);

    // Balls
    const ballsEl = document.getElementById('hud-balls');
    if (ballsEl.children.length !== state.maxBalls) {
      ballsEl.innerHTML = '';
      for (let i = 0; i < state.maxBalls; i++) {
        const d = document.createElement('div');
        d.className = 'ball-dot';
        ballsEl.appendChild(d);
      }
    }
    for (let i = 0; i < state.maxBalls; i++) {
      ballsEl.children[i].className = i < state.balls ? 'ball-dot ready' : 'ball-dot';
    }

    // Luck meter + Luck buttons (always enabled to advance rooms)
    document.getElementById('hud-luck-fill').style.width = `${state.luck}%`;
    document.getElementById('hud-luck-text').textContent = `${state.luck}%`;
    document.querySelector('.luck-group').classList.toggle('ready', state.luck >= 100);
    document.getElementById('btn-luck-2d').disabled = false;
    document.getElementById('btn-luck-3d').disabled = false;

    // Timer
    document.getElementById('hud-timer').textContent = formatTime(state.elapsedTime);

    // 2D Action button cooldown bars
    if (mode === '2d' && player) {
      const hackBase = hasUpgrade('ghost_firmware') ? 2.35 : 3.35;
      document.getElementById('cd-hack-2d').style.height = `${Math.min(100, (player.hackCd / hackBase) * 100)}%`;
      document.getElementById('cd-swing-2d').style.height = `${Math.min(100, (player.swingCd / 0.45) * 100)}%`;
    }
  }

  // ==================== INPUT BINDINGS ====================

  function bindInputs() {
    // Title / Modals / HUD buttons
    document.getElementById('btn-start').addEventListener('click', () => {
      V.audio.ensure();
      V.audio.startGrungeBeat();
      V.audio.playUnlock();
      resetRunState();
    });

    document.getElementById('btn-play-again').addEventListener('click', () => {
      V.audio.playUnlock();
      resetRunState();
    });

    document.getElementById('btn-retry-room').addEventListener('click', () => {
      V.audio.playHack();
      retryCurrentRoom();
    });

    document.getElementById('btn-restart-full').addEventListener('click', () => {
      V.audio.playUnlock();
      resetRunState();
    });

    document.querySelectorAll('.choice-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        finishWithEnding(btn.dataset.choice);
      });
    });

    const muteBtn = document.getElementById('btn-mute');
    muteBtn.addEventListener('click', () => {
      state.muted = !state.muted;
      V.audio.setMuted(state.muted);
      muteBtn.textContent = state.muted ? 'MUTE' : 'SFX';
      muteBtn.classList.toggle('muted', state.muted);
    });

    // 2D Action Buttons (pointerdown for zero-latency mobile response)
    const bindTap = (id, fn) => {
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        V.audio.ensure();
        fn();
      });
    };

    bindTap('btn-swing-2d', () => {
      if (mode === 'room2' && room2) room2.triggerSwingAction();
      else if (mode === 'room3' && room3) room3.triggerSwingAction();
      else triggerSwing2D();
    });
    bindTap('btn-hack-2d', () => {
      if (mode === 'room2' && room2) room2.triggerHackAction();
      else if (mode === 'room3' && room3) room3.triggerHackAction();
      else triggerHack2D();
    });
    bindTap('btn-dash-2d', () => {
      if (mode === 'room2' && room2) room2.triggerDashAction(getMoveInput());
      else if (mode === 'room3' && room3) room3.triggerDashAction(getMoveInput());
      else triggerDash2D();
    });
    bindTap('btn-luck-2d', triggerLuck2D);
    bindTap('btn-luck-r1', advanceToNextRoom);
    bindTap('btn-luck-r4', advanceToNextRoom);
    bindTap('btn-luck-r5', advanceToNextRoom);

    bindTap('btn-fire-3d', () => room4 && room4.fire(false));
    bindTap('btn-visor-3d', () => room4 && room4.toggleVisor());
    bindTap('btn-luck-3d', advanceToNextRoom);
    bindTap('btn-dash-3d', () => {
      if (room4) {
        const mv = getMoveInput();
        room4.triggerDash(mv.x, mv.y);
      }
    });

    // Virtual Joystick (Touch + Mouse support)
    const joyZone = document.getElementById('joystick-zone');
    const joyKnob = document.getElementById('joystick-knob');
    const maxRadius = 38;

    const updateJoy = (clientX, clientY) => {
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      joy.dx = dx / maxRadius;
      joy.dy = dy / maxRadius;
      joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    };

    const resetJoy = () => {
      joy.active = false;
      joy.id = null;
      joy.dx = 0;
      joy.dy = 0;
      joyKnob.style.transform = 'translate(0px, 0px)';
    };

    joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      V.audio.ensure();
      if (joy.id === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        joy.active = true;
        joy.id = t.identifier;
        updateJoy(t.clientX, t.clientY);
      }
    }, { passive: false });

    joyZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joy.id) {
          updateJoy(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    joyZone.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === joy.id) resetJoy();
      }
    });
    joyZone.addEventListener('touchcancel', resetJoy);

    // 2D Canvas Drag-to-Aim Sling/Putt (Touch on right half + Desktop mouse click-drag)
    canvas.addEventListener('touchstart', (e) => {
      if (mode !== '2d' || state.status !== 'playing') return;
      e.preventDefault();
      V.audio.ensure();
      for (const t of e.changedTouches) {
        if (t.clientX >= window.innerWidth * 0.32 && !aim.active) {
          aim.active = true;
          aim.id = t.identifier;
          aim.mode = 'touch';
          aim.startX = t.clientX;
          aim.startY = t.clientY;
          aim.power = 0;
          const wp = screenToWorld(t.clientX, t.clientY);
          if (player) aim.angle = Math.atan2(wp.y - player.y, wp.x - player.x);
          break;
        }
      }
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
      if (mode !== '2d' || !aim.active || aim.mode !== 'touch') return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === aim.id) {
          const dx = t.clientX - aim.startX;
          const dy = t.clientY - aim.startY;
          const dist = Math.hypot(dx, dy);
          aim.power = dist;
          if (dist > 10) {
            aim.angle = Math.atan2(dy, dx);
          } else if (player) {
            const wp = screenToWorld(t.clientX, t.clientY);
            aim.angle = Math.atan2(wp.y - player.y, wp.x - player.x);
          }
          break;
        }
      }
    }, { passive: false });

    const endTouchAim = (e) => {
      if (!aim.active || aim.mode !== 'touch') return;
      for (const t of e.changedTouches) {
        if (t.identifier === aim.id) {
          aim.active = false;
          aim.id = null;
          if (mode === '2d' && state.status === 'playing') {
            fireSmartBall2D(aim.angle, false);
          }
          break;
        }
      }
    };
    canvas.addEventListener('touchend', endTouchAim);
    canvas.addEventListener('touchcancel', () => {
      if (aim.mode === 'touch') {
        aim.active = false;
        aim.id = null;
      }
    });

    // Desktop Mouse Drag-to-Aim on 2D canvas
    canvas.addEventListener('mousedown', (e) => {
      if (mode !== '2d' || state.status !== 'playing' || e.button !== 0) return;
      V.audio.ensure();
      aim.active = true;
      aim.mode = 'mouse';
      const wp = screenToWorld(e.clientX, e.clientY);
      if (player) aim.angle = Math.atan2(wp.y - player.y, wp.x - player.x);
    });

    window.addEventListener('mousemove', (e) => {
      if (mode !== '2d' || !aim.active || aim.mode !== 'mouse' || !player) return;
      const wp = screenToWorld(e.clientX, e.clientY);
      aim.angle = Math.atan2(wp.y - player.y, wp.x - player.x);
    });

    window.addEventListener('mouseup', (e) => {
      if (mode !== '2d' || !aim.active || aim.mode !== 'mouse' || e.button !== 0) return;
      aim.active = false;
      if (state.status === 'playing') {
        fireSmartBall2D(aim.angle, false);
      }
    });

    // Keyboard Fallback Controls (WASD + Space/E/Q/Shift)
    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      if (state.status !== 'playing') return;
      V.audio.ensure();

      if (e.code === 'Space') {
        if (mode === 'room1' || mode === '3d' || mode === 'room5') return; // Handled by dedicated room modules
        e.preventDefault();
        if (mode === 'room2' && room2) room2.triggerSwingAction();
        else if (mode === 'room3' && room3) room3.triggerSwingAction();
        else if (mode === '2d') triggerSwing2D();
      } else if (e.code === 'KeyE') {
        if (mode === 'room1' || mode === '3d' || mode === 'room5') return;
        if (mode === 'room2' && room2) room2.triggerHackAction();
        else if (mode === 'room3' && room3) room3.triggerHackAction();
        else if (mode === '2d') triggerHack2D();
      } else if (e.code === 'Escape') {
        if (mode === 'room2' && room2 && room2.phase === 'math_hack') room2.closeMathHack();
        else if (mode === 'room3' && room3 && room3.hackingSpace) room3.closeHackModal(false);
      } else if (e.code === 'KeyQ') {
        if (mode === 'room1' && room1 && room1.jumbleActive) return;
        advanceToNextRoom();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (mode === 'room1' || mode === '3d' || mode === 'room5') return;
        if (mode === 'room2' && room2) room2.triggerDashAction(getMoveInput());
        else if (mode === 'room3' && room3) room3.triggerDashAction(getMoveInput());
        else if (mode === '2d') triggerDash2D();
      }
    });

    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
    });

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 80));
  }

  // ==================== MASTER ANIMATION LOOP ====================

  let lastTime = performance.now();

  function tick(now) {
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (state.status === 'playing') {
      state.elapsedTime += rawDt;

      // Rechargeable Smart-Golf Balls (so players never deadlock!)
      if (state.balls < state.maxBalls) {
        state.ballRechargeTimer += rawDt;
        if (state.ballRechargeTimer >= 1.9) {
          state.ballRechargeTimer = 0;
          state.balls++;
        }
      } else {
        state.ballRechargeTimer = 0;
      }

      if (state.luckSlowTimer > 0) state.luckSlowTimer = Math.max(0, state.luckSlowTimer - rawDt);
      if (state.hackSlowTimer > 0) state.hackSlowTimer = Math.max(0, state.hackSlowTimer - rawDt);
      if (screenShake > 0) screenShake = Math.max(0, screenShake - rawDt * 26);

      if (commsTimer > 0) {
        commsTimer -= rawDt;
        if (commsTimer <= 0) hideComms();
      }

      if (mode === 'room1' && room1) {
        room1.update(rawDt);
        room1.draw(ctx, window.innerWidth, window.innerHeight);
      } else if (mode === 'room2' && room2) {
        room2.update(rawDt, getMoveInput());
        room2.draw(ctx, window.innerWidth, window.innerHeight);
      } else if (mode === 'room3' && room3) {
        room3.update(rawDt, getMoveInput());
        room3.draw(ctx, window.innerWidth, window.innerHeight);
      } else if (mode === 'room5' && room5) {
        room5.update(rawDt);
        room5.draw(ctx, window.innerWidth, window.innerHeight);
      } else if (mode === '2d') {
        update2D(rawDt);
        draw2D();
      } else if (mode === '3d' && room4) {
        const mv = getMoveInput();
        room4.update(rawDt, {
          moveX: mv.x,
          moveY: mv.y,
          turnLeft: !!keys['ArrowLeft'],
          turnRight: !!keys['ArrowRight']
        });
      }

      updateHUD();
    } else if (mode === 'room1' && room1) {
      room1.draw(ctx, window.innerWidth, window.innerHeight);
    } else if (mode === 'room2' && room2) {
      room2.draw(ctx, window.innerWidth, window.innerHeight);
    } else if (mode === 'room3' && room3) {
      room3.draw(ctx, window.innerWidth, window.innerHeight);
    } else if (mode === 'room5' && room5) {
      room5.draw(ctx, window.innerWidth, window.innerHeight);
    } else if (mode === '2d' && roomData) {
      draw2D();
    }

    requestAnimationFrame(tick);
  }

  // Boot
  bindInputs();
  resizeCanvas();
  requestAnimationFrame(tick);

  // Expose minimal debug/testing hook on window.Verona for clean verification
  V._debug = {
    state,
    loadRoom,
    openUpgradeModal,
    openFinalChoiceModal,
    triggerGlitchToRoom4,
    getRoomData: () => roomData,
    getPlayer: () => player,
    getRoom4: () => room4
  };
})();
