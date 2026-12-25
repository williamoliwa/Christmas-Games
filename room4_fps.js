(function () {
  window.Verona = window.Verona || {};

  class Room4FPS {
    constructor(container, gameAPI) {
      this.container = container;
      this.api = gameAPI;
      this.active = false;
      this.disposed = false;

      this.vaultRadius = 19.5;
      this.vaultHeight = 10;
      this.playerHeight = 1.75;

      // Camera / player transform
      this.playerPos = null;
      this.yaw = 0;
      this.pitch = 0;
      this.bobPhase = 0;

      // Visor / Slow-mo / Lock-on
      this.visorActive = false;
      this.visorEnergy = 1.0;
      this.hackTarget = null;
      this.hackProgress = 0;

      // Dash / sand cloud in 3D
      this.dashTimer = 0;
      this.dashCooldown = 0;
      this.dashDir = null;
      this.blindTimer = 0;

      // Viewmodel animation
      this.fireAnim = 0;
      this.fireCooldown = 0;

      // Entities
      this.balls = [];
      this.enemyBolts = [];
      this.friendlyBolts = [];
      this.explosions = [];
      this.pylons = [];
      this.turrets = [];
      this.tybalt = null;
      this.defeated = false;

      // Look touch / mouse drag state
      this.lookTouchId = null;
      this.lookLastX = 0;
      this.lookLastY = 0;
      this.mouseDragging = false;
      this.mouseDragMoved = false;

      this.boundHandlers = {};
    }

    mount() {
      if (typeof THREE === 'undefined') {
        this.api.showComms('SYSTEM WARNING', 'Three.js CDN failed to load. Check internet connection.');
        return false;
      }

      this.container.innerHTML = '';
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x07040d);
      this.scene.fog = new THREE.FogExp2(0x07040d, 0.022);

      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 90);
      this.playerPos = new THREE.Vector3(0, this.playerHeight, 14.5);
      this.yaw = 0;
      this.pitch = 0;

      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h);
      this.container.appendChild(this.renderer.domElement);

      this.buildLights();
      this.buildVaultEnvironment();
      this.buildViewmodel();
      this.buildPylonsAndTurrets();
      this.buildTybalt();
      this.bindLookInput();

      this.active = true;
      this.updateBossHUD();
      this.api.showComms(
        'TYBALT // PENTHOUSE SERVER CRYPT',
        '"Welcome to the Server Crypt, Netrunner! My Shield Pylons & Auto-Turrets will scrub your signal!"'
      );
      return true;
    }

    buildLights() {
      const hemi = new THREE.HemisphereLight(0x88bbee, 0x261214, 0.9);
      this.scene.add(hemi);

      const crimsonLight = new THREE.PointLight(0xff2e5b, 2.2, 34);
      crimsonLight.position.set(-10, 6.5, -6);
      this.scene.add(crimsonLight);

      const cyanLight = new THREE.PointLight(0x00e5ff, 2.2, 34);
      cyanLight.position.set(10, 6.5, -6);
      this.scene.add(cyanLight);

      const goldLight = new THREE.PointLight(0xffcc33, 1.5, 28);
      goldLight.position.set(0, 8.2, 6);
      this.scene.add(goldLight);
    }

    buildVaultEnvironment() {
      const R = this.vaultRadius;
      const H = this.vaultHeight;

      // Dark Mahogany Octadecagon Floor
      const floorGeo = new THREE.CircleGeometry(R + 0.5, 24);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0x231116,
        roughness: 0.55,
        metalness: 0.25,
        flatShading: true
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      this.scene.add(floor);

      // Glowing Emerald & Gold Fairway Floor Rings
      [4.5, 9.5, 14.5, 18.8].forEach((rad, i) => {
        const ringGeo = new THREE.RingGeometry(rad - 0.08, rad + 0.08, 36);
        const ringMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x00f59b : 0xffcc33,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.45
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.02;
        this.scene.add(ring);
      });

      // Ceiling Dome Ring
      const ceilGeo = new THREE.CircleGeometry(R + 0.5, 24);
      const ceilMat = new THREE.MeshStandardMaterial({
        color: 0x0b0e18,
        roughness: 0.8,
        flatShading: true
      });
      const ceil = new THREE.Mesh(ceilGeo, ceilMat);
      ceil.rotation.x = Math.PI / 2;
      ceil.position.y = H;
      this.scene.add(ceil);

      // Circular Glass & Mahogany Perimeter Wall
      const wallGeo = new THREE.CylinderGeometry(R, R, H, 24, 1, true);
      const wallMat = new THREE.MeshStandardMaterial({
        color: 0x161b2a,
        roughness: 0.35,
        metalness: 0.5,
        side: THREE.BackSide,
        flatShading: true
      });
      const wall = new THREE.Mesh(wallGeo, wallMat);
      wall.position.y = H / 2;
      this.scene.add(wall);

      // 16 Vertical Neon Crimson / Cyan Server Racks around the Circular Vault
      const rackGeo = new THREE.BoxGeometry(1.7, H - 0.8, 1.1);
      const stripGeo = new THREE.BoxGeometry(0.18, H - 1.6, 0.14);
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const isCapulet = i % 2 === 0;
        const rx = Math.sin(ang) * (R - 0.7);
        const rz = Math.cos(ang) * (R - 0.7);

        const rackMat = new THREE.MeshStandardMaterial({
          color: isCapulet ? 0x261018 : 0x0f1f2b,
          roughness: 0.45,
          metalness: 0.4,
          flatShading: true
        });
        const rack = new THREE.Mesh(rackGeo, rackMat);
        rack.position.set(rx, H / 2, rz);
        rack.lookAt(0, H / 2, 0);
        this.scene.add(rack);

        const stripMat = new THREE.MeshBasicMaterial({
          color: isCapulet ? 0xff2e5b : 0x00e5ff
        });
        const stripL = new THREE.Mesh(stripGeo, stripMat);
        stripL.position.set(-0.55, 0, 0.56);
        rack.add(stripL);

        const stripR = new THREE.Mesh(stripGeo, stripMat);
        stripR.position.set(0.55, 0, 0.56);
        rack.add(stripR);
      }

      // Central Server Data Core Pedestal (cover + iconic centerpiece)
      const coreGroup = new THREE.Group();
      const baseMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(2.0, 2.4, 1.1, 8),
        new THREE.MeshStandardMaterial({ color: 0x2d161b, flatShading: true, metalness: 0.4 })
      );
      baseMesh.position.y = 0.55;
      coreGroup.add(baseMesh);

      this.coreCrystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.15, 0),
        new THREE.MeshBasicMaterial({ color: 0xffcc33, wireframe: true })
      );
      this.coreCrystal.position.y = 3.2;
      coreGroup.add(this.coreCrystal);
      this.scene.add(coreGroup);
    }

    buildViewmodel() {
      this.viewmodel = new THREE.Group();
      // Stylized Cyber-Golf Smart-Launcher / Driver in bottom-right corner
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.042, 0.78, 6),
        new THREE.MeshStandardMaterial({ color: 0x1b2838, metalness: 0.7, roughness: 0.3, flatShading: true })
      );
      shaft.rotation.x = Math.PI * 0.42;
      shaft.position.set(0.38, -0.34, -0.58);
      this.viewmodel.add(shaft);

      // Glowing Smart-Ball Launcher Barrel / Driver Head
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.14, 0.28),
        new THREE.MeshStandardMaterial({ color: 0x102a2e, metalness: 0.6, roughness: 0.25, flatShading: true })
      );
      head.position.set(0.36, -0.25, -0.92);
      this.viewmodel.add(head);

      this.vmGlowStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.155, 0.035, 0.24),
        new THREE.MeshBasicMaterial({ color: 0x00f59b })
      );
      this.vmGlowStrip.position.set(0.36, -0.21, -0.92);
      this.viewmodel.add(this.vmGlowStrip);

      // Loaded neon golf ball in cradle
      this.vmBall = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.042, 0),
        new THREE.MeshBasicMaterial({ color: 0x00f59b })
      );
      this.vmBall.position.set(0.36, -0.17, -0.95);
      this.viewmodel.add(this.vmBall);

      this.camera.add(this.viewmodel);
      this.scene.add(this.camera);
    }

    buildPylonsAndTurrets() {
      // 2 Rotating Red-Laser Shield Pylons
      const pylonCoords = [
        new THREE.Vector3(-9.5, 0, -4.5),
        new THREE.Vector3(9.5, 0, -4.5)
      ];

      pylonCoords.forEach((pos, idx) => {
        const group = new THREE.Group();
        group.position.copy(pos);

        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x3b101d,
          emissive: 0x770922,
          flatShading: true
        });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 3.6, 6), bodyMat);
        body.position.y = 1.8;
        group.add(body);

        const coreMat = new THREE.MeshBasicMaterial({ color: 0xff2e5b });
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), coreMat);
        core.position.y = 4.1;
        group.add(core);

        const wireMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          wireframe: true,
          transparent: true,
          opacity: 0.12
        });
        const wireShell = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 4.8, 8), wireMat);
        wireShell.position.y = 2.4;
        group.add(wireShell);

        this.scene.add(group);

        // Red laser beam connecting Pylon to Tybalt
        const beamMat = new THREE.LineBasicMaterial({ color: 0xff2e5b });
        const beamGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(pos.x, 4.1, pos.z),
          new THREE.Vector3(0, 2.2, -10)
        ]);
        const beamLine = new THREE.Line(beamGeo, beamMat);
        this.scene.add(beamLine);

        this.pylons.push({
          id: `pylon_${idx}`,
          kind: 'pylon',
          label: `SHIELD PYLON ${idx + 1}`,
          group,
          bodyMat,
          core,
          coreMat,
          wireMat,
          beamLine,
          pos: new THREE.Vector3(pos.x, 2.6, pos.z),
          radius: 1.4,
          hp: 55,
          disabled: false,
          empTimer: 0
        });
      });

      // 2 Ceiling Auto-Turrets
      const turretCoords = [
        new THREE.Vector3(-8.5, 8.6, 4.5),
        new THREE.Vector3(8.5, 8.6, 4.5)
      ];

      turretCoords.forEach((pos, idx) => {
        const group = new THREE.Group();
        group.position.copy(pos);

        const mount = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.6, 1.4, 6),
          new THREE.MeshStandardMaterial({ color: 0x1d2536, flatShading: true })
        );
        mount.position.y = 0.7;
        group.add(mount);

        const headMat = new THREE.MeshStandardMaterial({
          color: 0x45121e,
          emissive: 0x660b1f,
          flatShading: true
        });
        const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), headMat);
        group.add(head);

        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2e5b });
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.75), eyeMat);
        eye.position.set(0, -0.1, 0.55);
        head.add(eye);

        const wireMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          wireframe: true,
          transparent: true,
          opacity: 0.12
        });
        const wireShell = new THREE.Mesh(new THREE.SphereGeometry(1.25, 8, 6), wireMat);
        group.add(wireShell);

        this.scene.add(group);

        this.turrets.push({
          id: `turret_${idx}`,
          kind: 'turret',
          label: `AUTO-TURRET ${idx + 1}`,
          group,
          head,
          headMat,
          eyeMat,
          wireMat,
          pos: pos.clone(),
          radius: 1.3,
          hp: 50,
          hacked: false, // when hacked, flips to cyan & shoots Tybalt!
          empTimer: 0,
          fireCooldown: 1.6 + idx * 0.7
        });
      });
    }

    buildTybalt() {
      const group = new THREE.Group();
      group.position.set(0, 0, -10.5);

      // Armored Cyber-Golfer Body
      const torsoMat = new THREE.MeshStandardMaterial({
        color: 0x7c1028,
        emissive: 0x330410,
        metalness: 0.5,
        roughness: 0.35,
        flatShading: true
      });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 1.9, 6), torsoMat);
      torso.position.y = 1.5;
      group.add(torso);

      // Gold shoulder armor
      const shoulderMat = new THREE.MeshStandardMaterial({
        color: 0xffcc33,
        metalness: 0.7,
        roughness: 0.25,
        flatShading: true
      });
      const shoulders = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.38, 0.65), shoulderMat);
      shoulders.position.y = 2.25;
      group.add(shoulders);

      // Cyber helmet & crimson visor
      const helm = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.46, 0),
        new THREE.MeshStandardMaterial({ color: 0x161924, flatShading: true })
      );
      helm.position.y = 2.8;
      group.add(helm);

      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.18, 0.45),
        new THREE.MeshBasicMaterial({ color: 0xff2e5b })
      );
      visor.position.set(0, 2.82, 0.28);
      group.add(visor);

      // Cyber Driver-Blade Weapon
      const club = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 1.95, 0.16),
        new THREE.MeshBasicMaterial({ color: 0xffcc33 })
      );
      club.position.set(1.05, 1.85, 0.35);
      club.rotation.z = -0.35;
      group.add(club);

      // Crimson Hex Shield Sphere (visible while >= 1 Pylon is active)
      const shieldMat = new THREE.MeshBasicMaterial({
        color: 0xff2e5b,
        wireframe: true,
        transparent: true,
        opacity: 0.55
      });
      const shieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(2.05, 1), shieldMat);
      shieldMesh.position.y = 1.85;
      group.add(shieldMesh);

      this.scene.add(group);

      this.tybalt = {
        group,
        torsoMat,
        shieldMesh,
        shieldMat,
        club,
        hp: 260,
        maxHp: 260,
        orbitAngle: Math.PI,
        orbitDir: 1,
        dashTimer: 0,
        dashCooldown: 2.8,
        fireCooldown: 1.5,
        empTimer: 0,
        hitFlash: 0,
        radius: 1.35
      };
    }

    bindLookInput() {
      const dom = this.renderer.domElement;

      const onTouchStart = (e) => {
        if (!this.active) return;
        for (const t of e.changedTouches) {
          if (t.clientX >= window.innerWidth * 0.36 && this.lookTouchId === null) {
            this.lookTouchId = t.identifier;
            this.lookLastX = t.clientX;
            this.lookLastY = t.clientY;
            break;
          }
        }
      };

      const onTouchMove = (e) => {
        if (!this.active || this.lookTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouchId) {
            const dx = t.clientX - this.lookLastX;
            const dy = t.clientY - this.lookLastY;
            this.lookLastX = t.clientX;
            this.lookLastY = t.clientY;
            this.yaw -= dx * 0.0052;
            this.pitch = Math.max(-0.55, Math.min(0.65, this.pitch - dy * 0.0042));
            break;
          }
        }
      };

      const onTouchEnd = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouchId) {
            this.lookTouchId = null;
          }
        }
      };

      const onMouseDown = (e) => {
        if (!this.active || e.button !== 0) return;
        this.mouseDragging = true;
        this.mouseDragMoved = false;
        this.lookLastX = e.clientX;
        this.lookLastY = e.clientY;
      };

      const onMouseMove = (e) => {
        if (!this.active || !this.mouseDragging) return;
        const dx = e.clientX - this.lookLastX;
        const dy = e.clientY - this.lookLastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.mouseDragMoved = true;
        this.lookLastX = e.clientX;
        this.lookLastY = e.clientY;
        this.yaw -= dx * 0.0048;
        this.pitch = Math.max(-0.55, Math.min(0.65, this.pitch - dy * 0.0038));
      };

      const onMouseUp = (e) => {
        if (!this.active || e.button !== 0) return;
        const wasClick = this.mouseDragging && !this.mouseDragMoved;
        this.mouseDragging = false;
        if (wasClick) {
          this.fire(false);
        }
      };

      dom.addEventListener('touchstart', onTouchStart, { passive: true });
      dom.addEventListener('touchmove', onTouchMove, { passive: true });
      dom.addEventListener('touchend', onTouchEnd, { passive: true });
      dom.addEventListener('touchcancel', onTouchEnd, { passive: true });
      dom.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);

      this.boundHandlers = {
        dom,
        onTouchStart,
        onTouchMove,
        onTouchEnd,
        onMouseDown,
        onMouseMove,
        onMouseUp
      };
    }

    onResize() {
      if (!this.renderer || !this.camera) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    toggleVisor() {
      if (!this.active || this.defeated) return;
      if (!this.visorActive && this.visorEnergy < 0.15) return;
      this.visorActive = !this.visorActive;
      window.Verona.audio.playHack();
      const fpsOv = document.getElementById('fps-overlay');
      const btn = document.getElementById('btn-visor-3d');
      if (fpsOv) fpsOv.classList.toggle('visor-on', this.visorActive);
      if (btn) btn.classList.toggle('active', this.visorActive);
    }

    triggerDash(moveX, moveY) {
      if (!this.active || !this.api.hasUpgrade('sand_wedge_dash') || this.dashCooldown > 0) return;
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const dir = new THREE.Vector3();
      if (Math.abs(moveX) + Math.abs(moveY) > 0.1) {
        dir.addScaledVector(right, moveX).addScaledVector(forward, -moveY).normalize();
      } else {
        dir.copy(forward);
      }
      this.dashDir = dir;
      this.dashTimer = 0.22;
      this.dashCooldown = 2.6;
      this.blindTimer = 2.2;
      window.Verona.audio.playDash();
      this.spawnExplosion(this.playerPos.clone().setY(1.0), 0xffcc33, 2.8);
    }

    fire(isLuckShot = false) {
      if (!this.active || this.defeated) return;
      if (!isLuckShot && this.fireCooldown > 0) return;

      // If visor is active and locked onto a hackable target, tapping FIRE finishes the hack immediately!
      if (!isLuckShot && this.visorActive && this.hackTarget && this.hackProgress > 0.2) {
        this.completeHack(this.hackTarget);
        this.fireCooldown = 0.25;
        return;
      }

      const state = this.api.state;

      // Close-range Titanium Driver melee strike if Tybalt is right in front of player
      if (!isLuckShot && this.tybalt) {
        const tyPos = this.tybalt.group.position;
        const dist = Math.hypot(tyPos.x - this.playerPos.x, tyPos.z - this.playerPos.z);
        if (dist < 4.2) {
          this.fireAnim = 1.0;
          this.fireCooldown = 0.35;
          window.Verona.audio.playSwing();
          const dmg = this.api.hasUpgrade('titanium_driver') ? 32 : 20;
          if (this.api.hasUpgrade('titanium_driver')) {
            this.tybalt.empTimer = Math.max(this.tybalt.empTimer, 1.8);
          }
          this.damageTybalt(dmg, false, true);
          this.spawnExplosion(tyPos.clone().setY(1.8), 0x00f59b, 1.8);
          return;
        }
      }

      if (!isLuckShot && state.balls <= 0) return;
      if (!isLuckShot) {
        state.balls = Math.max(0, state.balls - 1);
      }

      this.fireAnim = 1.0;
      this.fireCooldown = 0.24;
      window.Verona.audio.playPutt(isLuckShot);

      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      const spawnPos = this.playerPos.clone().addScaledVector(dir, 0.9);
      spawnPos.y -= 0.14;

      const ballColor = isLuckShot ? 0xffcc33 : 0x00f59b;
      const mesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(isLuckShot ? 0.24 : 0.18, 0),
        new THREE.MeshBasicMaterial({ color: ballColor })
      );
      mesh.position.copy(spawnPos);
      this.scene.add(mesh);

      const maxBounces = this.api.hasUpgrade('bank_shot') ? 3 : 2;
      this.balls.push({
        mesh,
        pos: spawnPos,
        vel: dir.multiplyScalar(isLuckShot ? 44 : 33),
        bounces: 0,
        maxBounces,
        isCrit: isLuckShot,
        life: 3.5
      });
    }

    triggerLuckShot() {
      if (!this.active || this.defeated || this.api.state.luck < 100) return;
      this.api.state.luck = 0;
      this.api.state.luckSlowTimer = 1.4;
      window.Verona.audio.playLuck();
      this.fire(true);
    }

    activePylonCount() {
      return this.pylons.filter((p) => !p.disabled).length;
    }

    completeHack(target) {
      if (!target) return;
      window.Verona.audio.playHack();
      this.hackTarget = null;
      this.hackProgress = 0;
      this.api.addLuck(26);

      if (target.kind === 'pylon' && !target.disabled) {
        target.disabled = true;
        target.bodyMat.color.setHex(0x0d2b38);
        target.bodyMat.emissive.setHex(0x004455);
        target.coreMat.color.setHex(0x00e5ff);
        target.beamLine.visible = false;
        this.spawnExplosion(target.pos, 0x00e5ff, 3.0);
        window.Verona.audio.playUnlock();
        this.api.onEliminationReward();
        this.updateBossHUD();
      } else if (target.kind === 'turret' && !target.hacked) {
        target.hacked = true;
        target.headMat.color.setHex(0x0f2f3f);
        target.headMat.emissive.setHex(0x005577);
        target.eyeMat.color.setHex(0x00e5ff);
        target.fireCooldown = 0.35;
        this.spawnExplosion(target.pos, 0x00e5ff, 2.4);
        window.Verona.audio.playUnlock();
        this.api.onEliminationReward();
      }
    }

    damageTybalt(amount, isCrit = false, isMelee = false) {
      if (!this.tybalt || this.defeated) return;
      const pylonsLeft = this.activePylonCount();
      let mult = 1.0;
      if (pylonsLeft === 2) mult = isCrit ? 0.55 : 0.16;
      else if (pylonsLeft === 1) mult = isCrit ? 0.85 : 0.55;

      const finalDmg = Math.max(4, Math.round(amount * mult * (isCrit ? 1.85 : 1.0)));
      this.tybalt.hp = Math.max(0, this.tybalt.hp - finalDmg);
      this.tybalt.hitFlash = 0.18;
      window.Verona.audio.playHit(pylonsLeft > 0 && !isCrit);
      this.updateBossHUD();

      if (this.tybalt.hp <= 0) {
        this.handleBossDefeated();
      }
    }

    handleBossDefeated() {
      if (this.defeated) return;
      this.defeated = true;
      this.visorActive = false;
      const fpsOv = document.getElementById('fps-overlay');
      if (fpsOv) fpsOv.classList.remove('visor-on');
      window.Verona.audio.playExplosion();
      window.Verona.audio.playUnlock();
      this.spawnExplosion(this.tybalt.group.position.clone().setY(2.0), 0xffcc33, 6.5);
      this.tybalt.group.visible = false;
      this.pylons.forEach((p) => { p.beamLine.visible = false; });

      // Core-shatter flash + transition to Room 5
      const flash = document.getElementById('shatter-flash');
      if (flash) flash.classList.add('active');
      setTimeout(() => {
        if (flash) flash.classList.remove('active');
        this.api.onRoom4Victory();
      }, 950);
    }

    spawnExplosion(pos, colorHex, maxScale = 2.6) {
      const mesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.55, 0),
        new THREE.MeshBasicMaterial({ color: colorHex, wireframe: true, transparent: true, opacity: 0.9 })
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.explosions.push({ mesh, age: 0, dur: 0.38, maxScale });
    }

    updateBossHUD() {
      if (!this.tybalt) return;
      const hpFill = document.getElementById('boss-hp-fill');
      const badge = document.getElementById('boss-shield-badge');
      const hint = document.getElementById('boss-hint');
      if (hpFill) {
        hpFill.style.width = `${Math.max(0, (this.tybalt.hp / this.tybalt.maxHp) * 100)}%`;
      }
      const pylonsLeft = this.activePylonCount();
      if (badge) {
        if (pylonsLeft > 0) {
          badge.textContent = `SHIELDED (${pylonsLeft} PYLON${pylonsLeft > 1 ? 'S' : ''})`;
          badge.className = 'shield-on';
        } else {
          badge.textContent = 'SHIELD DOWN — VULNERABLE!';
          badge.className = 'shield-off';
        }
      }
      if (hint) {
        hint.textContent = pylonsLeft > 0
          ? 'TIP: Toggle VISOR to slow time & hack glowing Shield Pylons or Ceiling Turrets'
          : 'Tybalt exposed! Bank Smart-Balls off vault walls or fire LUCK crit shots!';
      }
    }

    update(rawDt, input) {
      if (!this.active || this.disposed) return;

      // Visor energy management
      const visorDur = this.api.hasUpgrade('overclocked_visor') ? 9.0 : 4.5;
      if (this.visorActive) {
        this.visorEnergy = Math.max(0, this.visorEnergy - rawDt / visorDur);
        if (this.visorEnergy <= 0) {
          this.toggleVisor();
        }
      } else {
        this.visorEnergy = Math.min(1, this.visorEnergy + rawDt * 0.28);
      }

      // Time scale for Visor or Luck slow-mo
      let timeScale = 1.0;
      if (this.visorActive) timeScale = Math.min(timeScale, 0.34);
      if (this.api.state.luckSlowTimer > 0) timeScale = Math.min(timeScale, 0.35);
      const dt = rawDt * timeScale;

      if (this.fireCooldown > 0) this.fireCooldown -= rawDt;
      if (this.dashCooldown > 0) this.dashCooldown -= rawDt;
      if (this.blindTimer > 0) this.blindTimer -= rawDt;
      if (this.fireAnim > 0) this.fireAnim = Math.max(0, this.fireAnim - rawDt * 4.5);

      // Desktop arrow key look support
      if (input.turnLeft) this.yaw += 2.2 * rawDt;
      if (input.turnRight) this.yaw -= 2.2 * rawDt;

      // Player movement (always snappy even during visor slow-mo!)
      const moveSpeed = 9.4;
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

      if (this.dashTimer > 0 && this.dashDir) {
        this.dashTimer -= rawDt;
        this.playerPos.addScaledVector(this.dashDir, 24 * rawDt);
      } else {
        const moveVec = new THREE.Vector3();
        moveVec.addScaledVector(right, input.moveX);
        moveVec.addScaledVector(forward, -input.moveY);
        if (moveVec.lengthSq() > 0.01) {
          moveVec.normalize();
          this.playerPos.addScaledVector(moveVec, moveSpeed * rawDt);
          this.bobPhase += rawDt * 11;
        }
      }

      // Keep player inside circular vault & outside central pedestal
      const distFromCenter = Math.hypot(this.playerPos.x, this.playerPos.z);
      if (distFromCenter > this.vaultRadius - 1.5) {
        const s = (this.vaultRadius - 1.5) / distFromCenter;
        this.playerPos.x *= s;
        this.playerPos.z *= s;
      } else if (distFromCenter < 3.0 && distFromCenter > 0.001) {
        const s = 3.0 / distFromCenter;
        this.playerPos.x *= s;
        this.playerPos.z *= s;
      }

      // Apply camera transform
      this.camera.position.set(
        this.playerPos.x,
        this.playerHeight + Math.sin(this.bobPhase) * 0.04,
        this.playerPos.z
      );
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;

      // Animate viewmodel
      if (this.viewmodel) {
        this.viewmodel.position.set(
          Math.cos(this.bobPhase * 0.5) * 0.014,
          Math.sin(this.bobPhase) * 0.016 - this.fireAnim * 0.04,
          this.fireAnim * 0.13
        );
        this.viewmodel.rotation.x = this.fireAnim * 0.35;
        const isLuckReady = this.api.state.luck >= 100;
        this.vmGlowStrip.material.color.setHex(isLuckReady ? 0xffcc33 : this.visorActive ? 0x00e5ff : 0x00f59b);
        this.vmBall.visible = this.api.state.balls > 0 || isLuckReady;
        this.vmBall.material.color.setHex(isLuckReady ? 0xffcc33 : 0x00f59b);
      }

      if (this.coreCrystal) {
        this.coreCrystal.rotation.y += dt * 1.1;
        this.coreCrystal.rotation.x += dt * 0.5;
      }

      // Update Visor Wireframe Highlights & Lock-on Hacking
      this.updateVisorLockOn(rawDt);

      // Update Pylons, Turrets, Tybalt, Projectiles
      if (!this.defeated) {
        this.updateTybalt(dt);
        this.updatePylons(dt);
        this.updateTurrets(dt);
      }
      this.updateBalls(dt);
      this.updateBolts(dt);
      this.updateExplosions(rawDt);

      this.renderer.render(this.scene, this.camera);
    }

    updateVisorLockOn(rawDt) {
      const lockRing = document.getElementById('hack-lock-ring');
      const lockArc = document.getElementById('hack-lock-arc');
      const lockLabel = document.getElementById('hack-lock-label');

      // Wireframe shell opacity
      const wireOpacity = this.visorActive ? 0.85 : 0.1;
      this.pylons.forEach((p) => {
        p.wireMat.opacity = p.disabled ? 0.05 : wireOpacity;
        p.wireMat.color.setHex(this.visorActive ? 0x00e5ff : 0xff2e5b);
      });
      this.turrets.forEach((t) => {
        t.wireMat.opacity = t.hacked ? 0.08 : wireOpacity;
        t.wireMat.color.setHex(this.visorActive ? 0x00e5ff : 0xff9d1c);
      });

      if (!this.visorActive || this.defeated) {
        this.hackTarget = null;
        this.hackProgress = 0;
        if (lockRing) lockRing.classList.remove('visible');
        return;
      }

      // Find hackable pylon or turret closest to crosshair ray
      const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      const candidates = [
        ...this.pylons.filter((p) => !p.disabled),
        ...this.turrets.filter((t) => !t.hacked)
      ];

      let best = null;
      let bestDot = 0.91; // generous lock-on cone (~24 deg) for mobile friendliness
      for (const c of candidates) {
        const toTarget = c.pos.clone().sub(this.camera.position).normalize();
        const d = camDir.dot(toTarget);
        if (d > bestDot) {
          bestDot = d;
          best = c;
        }
      }

      if (best) {
        if (this.hackTarget !== best) {
          this.hackTarget = best;
          this.hackProgress = 0;
        }
        let hackSpeed = 1.35;
        if (this.api.hasUpgrade('ghost_firmware')) hackSpeed *= 1.35;
        if (this.api.hasUpgrade('overclocked_visor')) hackSpeed *= 1.35;
        this.hackProgress = Math.min(1, this.hackProgress + rawDt * hackSpeed);

        if (lockRing) lockRing.classList.add('visible');
        if (lockArc) lockArc.style.strokeDashoffset = `${176 * (1 - this.hackProgress)}`;
        if (lockLabel) lockLabel.textContent = `HACKING ${best.label}...`;

        if (this.hackProgress >= 1) {
          this.completeHack(best);
          if (lockRing) lockRing.classList.remove('visible');
        }
      } else {
        this.hackTarget = null;
        this.hackProgress = 0;
        if (lockRing) lockRing.classList.remove('visible');
      }
    }

    updateTybalt(dt) {
      const t = this.tybalt;
      if (!t) return;

      if (t.hitFlash > 0) {
        t.hitFlash -= dt;
        t.torsoMat.emissive.setHex(t.hitFlash > 0 ? 0xffffff : 0x330410);
      }

      const pylonsLeft = this.activePylonCount();
      t.shieldMesh.visible = pylonsLeft > 0;
      if (t.shieldMesh.visible) {
        t.shieldMesh.rotation.y += dt * 1.4;
        t.shieldMat.opacity = pylonsLeft === 2 ? 0.6 : 0.3;
      }

      if (t.empTimer > 0) {
        t.empTimer -= dt;
        t.torsoMat.emissive.setHex(0x0088aa);
        return;
      }

      // Orbit & dash movement around circular crypt
      t.dashCooldown -= dt;
      if (t.dashCooldown <= 0) {
        t.dashTimer = 0.55;
        t.dashCooldown = 3.2;
        t.orbitDir = Math.random() < 0.5 ? -1 : 1;
      }

      const angularSpeed = t.dashTimer > 0 ? 2.0 : 0.62;
      if (t.dashTimer > 0) t.dashTimer -= dt;
      t.orbitAngle += angularSpeed * t.orbitDir * dt;

      const radius = 10.2 + Math.sin(t.orbitAngle * 2) * 2.2;
      t.group.position.x = Math.sin(t.orbitAngle) * radius;
      t.group.position.z = Math.cos(t.orbitAngle) * radius;
      t.group.lookAt(this.playerPos.x, 0, this.playerPos.z);

      // Fire crimson cyber-ball bursts at player (paused if blinded by Sand-Wedge Dash)
      if (this.blindTimer <= 0) {
        t.fireCooldown -= dt;
        if (t.fireCooldown <= 0) {
          t.fireCooldown = pylonsLeft === 0 ? 1.55 : 1.95;
          const origin = t.group.position.clone().setY(2.1);
          const toPlayer = this.playerPos.clone().sub(origin).normalize();
          this.spawnEnemyBolt(origin, toPlayer, 18.5, 11, 0xff2e5b);
        }
      }
    }

    updatePylons(dt) {
      const tyPos = this.tybalt ? this.tybalt.group.position : new THREE.Vector3();
      this.pylons.forEach((p) => {
        if (p.disabled) return;
        p.core.rotation.y += dt * 2.2;
        if (p.empTimer > 0) {
          p.empTimer -= dt;
          p.beamLine.visible = false;
        } else {
          p.beamLine.visible = true;
          const arr = p.beamLine.geometry.attributes.position.array;
          arr[0] = p.pos.x;
          arr[1] = 4.1;
          arr[2] = p.pos.z;
          arr[3] = tyPos.x;
          arr[4] = 2.0;
          arr[5] = tyPos.z;
          p.beamLine.geometry.attributes.position.needsUpdate = true;
        }
      });
    }

    updateTurrets(dt) {
      const tyPos = this.tybalt ? this.tybalt.group.position.clone().setY(2.0) : new THREE.Vector3();
      this.turrets.forEach((t) => {
        if (t.empTimer > 0) {
          t.empTimer -= dt;
          return;
        }
        if (t.hacked) {
          // Flipped! Aim & fire cyan bolts at Tybalt
          t.head.lookAt(tyPos);
          t.fireCooldown -= dt;
          if (t.fireCooldown <= 0) {
            t.fireCooldown = 1.05;
            const dir = tyPos.clone().sub(t.pos).normalize();
            const mesh = new THREE.Mesh(
              new THREE.SphereGeometry(0.18, 6, 6),
              new THREE.MeshBasicMaterial({ color: 0x00e5ff })
            );
            mesh.position.copy(t.pos);
            this.scene.add(mesh);
            this.friendlyBolts.push({ mesh, pos: t.pos.clone(), vel: dir.multiplyScalar(28), life: 2.5 });
          }
        } else if (this.blindTimer <= 0) {
          t.head.lookAt(this.playerPos);
          t.fireCooldown -= dt;
          const slowMod = this.api.hasUpgrade('ghost_firmware') ? 1.35 : 1.0;
          if (t.fireCooldown <= 0) {
            t.fireCooldown = 2.2 * slowMod;
            const dir = this.playerPos.clone().sub(t.pos).normalize();
            this.spawnEnemyBolt(t.pos.clone(), dir, 17, 8, 0xff9d1c);
          }
        }
      });
    }

    spawnEnemyBolt(origin, dir, speed, damage, colorHex) {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      mesh.position.copy(origin);
      this.scene.add(mesh);
      this.enemyBolts.push({ mesh, pos: origin.clone(), vel: dir.clone().multiplyScalar(speed), damage, life: 3.5 });
    }

    updateBalls(dt) {
      const R = this.vaultRadius - 0.6;
      const bankBonus = this.api.hasUpgrade('bank_shot') ? 0.25 : 0.12;

      for (let i = this.balls.length - 1; i >= 0; i--) {
        const b = this.balls[i];
        b.life -= dt;
        b.pos.addScaledVector(b.vel, dt);
        b.mesh.position.copy(b.pos);
        b.mesh.rotation.x += dt * 10;
        b.mesh.rotation.y += dt * 10;

        let remove = b.life <= 0;
        let hitSomething = false;

        // Check circular vault wall bounce
        const radial = Math.hypot(b.pos.x, b.pos.z);
        if (radial >= R) {
          const nx = -b.pos.x / radial;
          const nz = -b.pos.z / radial;
          const dot = b.vel.x * nx + b.vel.z * nz;
          if (dot < 0) {
            b.vel.x -= 2 * dot * nx;
            b.vel.z -= 2 * dot * nz;
            b.pos.x = (b.pos.x / radial) * (R - 0.1);
            b.pos.z = (b.pos.z / radial) * (R - 0.1);
            b.bounces++;
            window.Verona.audio.playRicochet(b.bounces);
            if (b.bounces > b.maxBounces) remove = true;
          }
        }

        // Floor / ceiling bounce
        if (b.pos.y <= 0.25 && b.vel.y < 0) {
          b.pos.y = 0.25;
          b.vel.y *= -0.95;
          b.bounces++;
          window.Verona.audio.playRicochet(b.bounces);
          if (b.bounces > b.maxBounces) remove = true;
        } else if (b.pos.y >= this.vaultHeight - 0.4 && b.vel.y > 0) {
          b.pos.y = this.vaultHeight - 0.4;
          b.vel.y *= -0.95;
          b.bounces++;
          window.Verona.audio.playRicochet(b.bounces);
          if (b.bounces > b.maxBounces) remove = true;
        }

        // Check hit against Pylons
        for (const p of this.pylons) {
          if (p.disabled) continue;
          const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
          if (d < p.radius + 0.3 && b.pos.y < 5.0) {
            hitSomething = true;
            const dmg = Math.round((b.isCrit ? 60 : 28) * (1 + b.bounces * bankBonus));
            p.hp -= dmg;
            if (this.api.hasUpgrade('emp_dimples')) p.empTimer = 2.0;
            if (b.bounces > 0) {
              this.api.state.ricochetHits++;
              this.api.addLuck(22);
            } else {
              this.api.addLuck(10);
            }
            this.spawnExplosion(b.pos, 0x00e5ff, 1.8);
            if (p.hp <= 0) {
              this.completeHack(p);
            } else {
              window.Verona.audio.playHit(false);
            }
            remove = true;
            break;
          }
        }

        // Check hit against Turrets
        if (!remove) {
          for (const t of this.turrets) {
            if (t.hacked) continue;
            if (b.pos.distanceTo(t.pos) < t.radius + 0.35) {
              hitSomething = true;
              const dmg = Math.round((b.isCrit ? 55 : 28) * (1 + b.bounces * bankBonus));
              t.hp -= dmg;
              if (this.api.hasUpgrade('emp_dimples')) t.empTimer = 2.2;
              if (b.bounces > 0) {
                this.api.state.ricochetHits++;
                this.api.addLuck(22);
              }
              this.spawnExplosion(b.pos, 0xff9d1c, 1.8);
              if (t.hp <= 0) {
                this.completeHack(t);
              } else {
                window.Verona.audio.playHit(false);
              }
              remove = true;
              break;
            }
          }
        }

        // Check hit against Tybalt
        if (!remove && this.tybalt && !this.defeated) {
          const tyCenter = this.tybalt.group.position.clone().setY(1.9);
          if (b.pos.distanceTo(tyCenter) < this.tybalt.radius + 0.45) {
            hitSomething = true;
            const dmg = Math.round((b.isCrit ? 58 : 30) * (1 + b.bounces * bankBonus));
            if (this.api.hasUpgrade('emp_dimples')) this.tybalt.empTimer = 2.0;
            if (b.bounces > 0) {
              this.api.state.ricochetHits++;
              this.api.addLuck(24);
            } else {
              this.api.addLuck(12);
            }
            this.damageTybalt(dmg, b.isCrit);
            this.spawnExplosion(b.pos, b.isCrit ? 0xffcc33 : 0x00f59b, b.isCrit ? 3.2 : 2.0);
            remove = true;
          }
        }

        if (remove) {
          // Explosive Tee Shot AoE on final impact!
          if (this.api.hasUpgrade('explosive_tee') && (hitSomething || b.bounces > b.maxBounces)) {
            this.spawnExplosion(b.pos, 0xff9d1c, 4.2);
            window.Verona.audio.playExplosion();
            if (this.tybalt && !this.defeated) {
              const d = b.pos.distanceTo(this.tybalt.group.position.clone().setY(1.8));
              if (d < 5.5) this.damageTybalt(24, false);
            }
            this.pylons.forEach((p) => {
              if (!p.disabled && b.pos.distanceTo(p.pos) < 5.0) {
                p.hp -= 24;
                if (p.hp <= 0) this.completeHack(p);
              }
            });
          }
          this.scene.remove(b.mesh);
          b.mesh.geometry.dispose();
          b.mesh.material.dispose();
          this.balls.splice(i, 1);
        }
      }
    }

    updateBolts(dt) {
      // Enemy bolts -> player
      for (let i = this.enemyBolts.length - 1; i >= 0; i--) {
        const b = this.enemyBolts[i];
        b.life -= dt;
        b.pos.addScaledVector(b.vel, dt);
        b.mesh.position.copy(b.pos);

        let remove = b.life <= 0 || Math.hypot(b.pos.x, b.pos.z) > this.vaultRadius;
        if (!remove && this.dashTimer <= 0 && b.pos.distanceTo(this.playerPos) < 1.05) {
          this.api.damagePlayer(b.damage);
          remove = true;
        }
        if (remove) {
          this.scene.remove(b.mesh);
          b.mesh.geometry.dispose();
          b.mesh.material.dispose();
          this.enemyBolts.splice(i, 1);
        }
      }

      // Hacked turret friendly bolts -> Tybalt
      for (let i = this.friendlyBolts.length - 1; i >= 0; i--) {
        const b = this.friendlyBolts[i];
        b.life -= dt;
        b.pos.addScaledVector(b.vel, dt);
        b.mesh.position.copy(b.pos);

        let remove = b.life <= 0 || Math.hypot(b.pos.x, b.pos.z) > this.vaultRadius;
        if (!remove && this.tybalt && !this.defeated) {
          const tyCenter = this.tybalt.group.position.clone().setY(1.9);
          if (b.pos.distanceTo(tyCenter) < 1.65) {
            this.damageTybalt(14, false);
            this.spawnExplosion(b.pos, 0x00e5ff, 1.3);
            remove = true;
          }
        }
        if (remove) {
          this.scene.remove(b.mesh);
          b.mesh.geometry.dispose();
          b.mesh.material.dispose();
          this.friendlyBolts.splice(i, 1);
        }
      }
    }

    updateExplosions(rawDt) {
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const ex = this.explosions[i];
        ex.age += rawDt;
        const p = ex.age / ex.dur;
        if (p >= 1) {
          this.scene.remove(ex.mesh);
          ex.mesh.geometry.dispose();
          ex.mesh.material.dispose();
          this.explosions.splice(i, 1);
        } else {
          const s = 0.5 + p * ex.maxScale;
          ex.mesh.scale.set(s, s, s);
          ex.mesh.material.opacity = 1 - p;
        }
      }
    }

    dispose() {
      this.active = false;
      this.disposed = true;
      this.visorActive = false;

      const fpsOv = document.getElementById('fps-overlay');
      if (fpsOv) fpsOv.classList.remove('visor-on');
      const btn = document.getElementById('btn-visor-3d');
      if (btn) btn.classList.remove('active');

      // Remove input listeners
      if (this.boundHandlers.dom) {
        const h = this.boundHandlers;
        h.dom.removeEventListener('touchstart', h.onTouchStart);
        h.dom.removeEventListener('touchmove', h.onTouchMove);
        h.dom.removeEventListener('touchend', h.onTouchEnd);
        h.dom.removeEventListener('touchcancel', h.onTouchEnd);
        h.dom.removeEventListener('mousedown', h.onMouseDown);
        window.removeEventListener('mousemove', h.onMouseMove);
        window.removeEventListener('mouseup', h.onMouseUp);
      }

      // Cleanly dispose all Three.js geometries, materials, and WebGLRenderer
      if (this.scene) {
        this.scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
      }
      if (this.renderer) {
        this.renderer.dispose();
        if (this.renderer.domElement && this.renderer.domElement.parentNode) {
          this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
        }
      }
      this.container.innerHTML = '';
      this.scene = null;
      this.renderer = null;
      this.camera = null;
    }
  }

  window.Verona.Room4FPS = Room4FPS;
})();
