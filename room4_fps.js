(function () {
  window.Verona = window.Verona || {};

  // Helper: Crisp black ink wireframe outline for dark ink-and-crosshatch low-poly 3D
  function addInkEdges(mesh, color = 0x050811) {
    const edges = new THREE.EdgesGeometry(mesh.geometry);
    const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color }));
    mesh.add(line);
    return line;
  }

  class Room4FPS {
    constructor(container, gameAPI) {
      this.container = container;
      this.api = gameAPI;
      this.active = false;
      this.disposed = false;

      // Turn & Scoring State
      this.score = 0;
      this.targetScore = 150;
      this.turn = 1;
      this.maxTurns = 4;

      // Phase: tee_aim | tee_charge | flight | sky_jump | racetrack | loop_de_loop | fall_score | tally | victory | defeat
      this.phase = 'tee_aim';
      this.phaseTimer = 0;
      this.time = 0;

      // FPS Tee Aim & Power
      this.aimYaw = 0;        // -0.34 .. +0.34 rad
      this.aimPitch = 0.62;   // real lofted golf iron/driver angle (~35.5 deg) for dramatic hangtime!
      this.power = 0;         // 0..1
      this.powerDir = 1;
      this.steadyBoost = false;
      this.clubSwingAnim = 0;

      // Flight & Bounce Ball State
      this.ballPos = null;
      this.ballVel = null;
      this.flightTime = 0;
      this.bounceCount = 0;
      this.rollTimer = 0;
      this.lastPowerPct = 0;
      this.hitCup = null;

      // Sky-Jump State (ball sprouts arms & legs and jumps up to the sky racetrack!)
      this.jumpStart = null;
      this.jumpEnd = null;
      this.jumpElapsed = 0;
      this.jumpDuration = 1.25;

      // Elevated Sky-Racetrack + 360° Vertical Loop-de-Loop!
      this.skyY = 32;
      this.trackX = 0;          // elevated directly above the driving range sky!
      this.loopZ = -68;         // Z coordinate where the vertical 360° loop-de-loop starts
      this.loopRadius = 11.5;   // radius of the loop-de-loop
      this.loopShiftX = 4.2;    // smooth sideways corkscrew offset so exit clears entry cleanly
      this.trackEndZ = -126;    // ramp edge where golf ball drops back to the floor!

      this.runnerX = 0;         // local lane offset (-4.6 .. +4.6)
      this.runnerZ = 0;
      this.trackSpeed = 28;
      this.inLoop = false;
      this.loopDone = false;
      this.loopProgress = 0;    // 0..1 around full 360° loop
      this.runRingsCollected = 0;
      this.runRingPoints = 0;
      this.steerLeft = false;
      this.steerRight = false;
      this.slowHitTimer = 0;
      this.boostTimer = 0;

      // Fall-to-Ground & Victory Pose Celebration State
      this.fallStart = null;
      this.fallTarget = null;
      this.fallElapsed = 0;
      this.fallDuration = 1.15;
      this.celebrateElapsed = 0;
      this.celebrateCountDur = 1.25;
      this.celebrateHoldDur = 1.05;
      this.celebrateTargetPts = 0;
      this.celebrateShownPts = 0;
      this.celebrateBaseScore = 0;
      this.celebrateCupPts = 0;
      this.celebrateRingPts = 0;
      this.celebrateFinishedCount = false;

      // 3D Objects
      this.cups = [];
      this.collectors = [];
      this.bounceRings = [];
      this.trackRings = [];
      this.loopRings = [];
      this.trackBarriers = [];
      this.trackBoosts = [];
      this.shatterShards = [];
      this.trajDots = [];
      this.landingRing = null;

      // Touch / Mouse Drag
      this.dragActive = false;
      this.dragLastX = 0;
      this.boundHandlers = {};

      // DOM Cache
      this.elScore = document.getElementById('r4-score-val');
      this.elTurn = document.getElementById('r4-turn-val');
      this.elScoreBar = document.getElementById('r4-score-fill');
      this.elTelemetry = document.getElementById('r4-telemetry');
      this.elTelPower = document.getElementById('r4-tel-power');
      this.elTelDist = document.getElementById('r4-tel-dist');
      this.elTelRings = document.getElementById('r4-tel-rings');
      this.elBanner = document.getElementById('r4-banner');

      this.elTeeControls = document.getElementById('r4-tee-controls');
      this.elPowerFill = document.getElementById('r4-power-fill');
      this.elDriveBtn = document.getElementById('r4-drive-btn');
      this.elSteadyBtn = document.getElementById('r4-steady-btn');

      this.elRaceControls = document.getElementById('r4-race-controls');
      this.elLeftBtn = document.getElementById('r4-steer-left');
      this.elRightBtn = document.getElementById('r4-steer-right');

      this.elVictoryModal = document.getElementById('r4-victory-modal');
      this.elDefeatModal = document.getElementById('r4-defeat-modal');
      this.elDefeatScore = document.getElementById('r4-defeat-score');
    }

    mount() {
      if (typeof THREE === 'undefined') {
        this.api.showComms('SYSTEM WARNING', 'Three.js CDN failed to load. Check internet connection.');
        return false;
      }

      this.container.innerHTML = '';
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x070b16);
      this.scene.fog = new THREE.FogExp2(0x070b16, 0.0052);

      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera = new THREE.PerspectiveCamera(66, w / h, 0.1, 280);

      this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h);
      this.container.appendChild(this.renderer.domElement);

      this.buildLights();
      this.buildRangeEnvironment();
      this.buildFloorCups();
      this.buildDroneCollectors();
      this.buildTybalt();
      this.buildDriverViewmodel();
      this.buildTrajectoryPreview();
      this.buildGolfBallAndRunner();
      this.buildElevatedSkyRacetrack();
      this.bindInputs();

      this.active = true;
      this.resetMatch();
      return true;
    }

    resetMatch() {
      this.score = 0;
      this.turn = 1;
      this.steadyBoost = false;
      this.clearShatterShards();
      this.resetCollectors();
      if (this.tybaltGroup) this.tybaltGroup.visible = true;
      if (this.elVictoryModal) this.elVictoryModal.classList.add('hidden');
      if (this.elDefeatModal) this.elDefeatModal.classList.add('hidden');
      this.enterTeeMode('AIM FOR A FLOOR CUP (10–50 PTS) & HOLD TO DRIVE!');
      this.updateHUD();
      // Light poppy 80s alt-rock Christmas soundtrack!
      window.Verona.audio.startPoppy80sChristmas();
    }

    buildLights() {
      const hemi = new THREE.HemisphereLight(0xaad8ff, 0x1a1220, 1.1);
      this.scene.add(hemi);

      const dir = new THREE.DirectionalLight(0xfff4e6, 0.85);
      dir.position.set(20, 65, 25);
      this.scene.add(dir);

      const tybaltLight = new THREE.PointLight(0xff2e5b, 2.0, 110);
      tybaltLight.position.set(0, 18, -118);
      this.scene.add(tybaltLight);

      const skyLight = new THREE.PointLight(0x00e5ff, 1.5, 120);
      skyLight.position.set(0, this.skyY + 16, -68);
      this.scene.add(skyLight);
    }

    buildRangeEnvironment() {
      // Long dark charcoal/navy driving range floor (extends past z = -140!)
      const floorGeo = new THREE.PlaneGeometry(74, 175, 8, 16);
      const floorMat = new THREE.MeshLambertMaterial({ color: 0x0b1422, flatShading: true });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(0, 0, -72);
      this.scene.add(floor);

      // Crisp emerald/cyan fairway gridlines
      const grid = new THREE.GridHelper(160, 32, 0x00f59b, 0x152840);
      grid.position.set(0, 0.04, -72);
      this.scene.add(grid);

      // Tee Box Pad
      const teePad = new THREE.Mesh(
        new THREE.BoxGeometry(6.4, 0.24, 4.4),
        new THREE.MeshLambertMaterial({ color: 0x102b28, flatShading: true })
      );
      teePad.position.set(0, 0.12, 0);
      addInkEdges(teePad, 0x00f59b);
      this.scene.add(teePad);

      // Flanking Low-Poly Server Monoliths lining both sides of the long driving range
      const monoGeo = new THREE.BoxGeometry(3.8, 20, 4.6);
      const stripGeo = new THREE.BoxGeometry(0.35, 17, 0.35);
      for (let i = 0; i < 9; i++) {
        const z = -16 - i * 13.5;
        [-24, 24].forEach((x, side) => {
          const isCapulet = (i + side) % 2 === 0;
          const mono = new THREE.Mesh(
            monoGeo,
            new THREE.MeshLambertMaterial({
              color: isCapulet ? 0x22101a : 0x0e1f2e,
              flatShading: true
            })
          );
          mono.position.set(x, 10, z);
          addInkEdges(mono, 0x050811);
          this.scene.add(mono);

          const strip = new THREE.Mesh(
            stripGeo,
            new THREE.MeshBasicMaterial({ color: isCapulet ? 0xff2e5b : 0x00e5ff })
          );
          strip.position.set(x < 0 ? 1.95 : -1.95, 0, 0);
          mono.add(strip);
        });
      }

      // Far Backstop Firewall behind Tybalt
      const backWall = new THREE.Mesh(
        new THREE.BoxGeometry(52, 24, 2.2),
        new THREE.MeshLambertMaterial({ color: 0x1c0f19, flatShading: true })
      );
      backWall.position.set(0, 12, -138);
      addInkEdges(backWall, 0xff2e5b);
      this.scene.add(backWall);
    }

    buildFloorCups() {
      // 4 REAL FLOOR GOLF CUPS placed further downrange (scores 10 to 50 based on cup!)
      const specs = [
        {
          id: 'near',
          label: 'NEAR CUP • 10 PTS',
          pts: 10,
          x: -7.5,
          z: -48,
          catchR: 5.4,
          color: 0x00f59b,
          trackBoost: false
        },
        {
          id: 'mid',
          label: 'MID CUP • 20 PTS',
          pts: 20,
          x: 7.4,
          z: -72,
          catchR: 5.2,
          color: 0x00e5ff,
          trackBoost: false
        },
        {
          id: 'far',
          label: 'FAR CUP • 35 PTS',
          pts: 35,
          x: -6.2,
          z: -96,
          catchR: 5.0,
          color: 0xffcc33,
          trackBoost: true
        },
        {
          id: 'tybalt',
          label: 'TYBALT CUP • 50 PTS',
          pts: 50,
          x: 0,
          z: -118,
          catchR: 5.0,
          color: 0xff2e5b,
          trackBoost: true
        }
      ];

      this.cups = specs.map((s) => {
        const group = new THREE.Group();
        group.position.set(s.x, 0.06, s.z);

        // Low-poly illuminated putting green pad on the floor
        const greenMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(s.catchR, s.catchR + 0.6, 0.16, 12),
          new THREE.MeshLambertMaterial({ color: 0x0d2b24, flatShading: true })
        );
        addInkEdges(greenMesh, s.color);
        group.add(greenMesh);

        // Glowing Neon Outer Target Ring flat on the floor
        const outerRing = new THREE.Mesh(
          new THREE.RingGeometry(s.catchR - 0.35, s.catchR + 0.1, 18),
          new THREE.MeshBasicMaterial({ color: s.color, side: THREE.DoubleSide })
        );
        outerRing.rotation.x = -Math.PI / 2;
        outerRing.position.y = 0.1;
        group.add(outerRing);

        // Sunken Dark Golf Cup Hole in the center of the green
        const cupHole = new THREE.Mesh(
          new THREE.CylinderGeometry(1.75, 1.75, 0.22, 12),
          new THREE.MeshBasicMaterial({ color: 0x04070d })
        );
        cupHole.position.y = 0.03;
        group.add(cupHole);

        const cupRim = new THREE.Mesh(
          new THREE.RingGeometry(1.65, 2.0, 14),
          new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
        );
        cupRim.rotation.x = -Math.PI / 2;
        cupRim.position.y = 0.14;
        group.add(cupRim);

        // Tall Golf Pin Flagstick rising from the floor cup
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.09, 8.2, 6),
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        pole.position.set(0, 4.1, 0);
        group.add(pole);

        const flag = new THREE.Mesh(
          new THREE.ConeGeometry(1.55, 3.2, 3),
          new THREE.MeshBasicMaterial({ color: s.color })
        );
        flag.rotation.z = -Math.PI / 2;
        flag.position.set(1.6, 7.2, 0);
        group.add(flag);

        // Crisp floating 3D points sign above the flag
        const signCanvas = document.createElement('canvas');
        signCanvas.width = 256;
        signCanvas.height = 64;
        const sctx = signCanvas.getContext('2d');
        sctx.fillStyle = 'rgba(7, 11, 20, 0.9)';
        sctx.fillRect(4, 4, 248, 56);
        sctx.strokeStyle = '#' + s.color.toString(16).padStart(6, '0');
        sctx.lineWidth = 4;
        sctx.strokeRect(4, 4, 248, 56);
        sctx.fillStyle = '#ffffff';
        sctx.font = '900 22px sans-serif';
        sctx.textAlign = 'center';
        sctx.textBaseline = 'middle';
        sctx.fillText(s.label, 128, 34);

        const tex = new THREE.CanvasTexture(signCanvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
        sprite.scale.set(9.2, 2.3, 1);
        sprite.position.set(0, 10.6, 0);
        group.add(sprite);

        this.scene.add(group);
        return { ...s, group, baseR: s.catchR, flag };
      });
    }

    buildDroneCollectors() {
      // 3 Low-Poly Hovering 3D Drone Ball Collectors patrolling across the driving range fairway!
      const specs = [
        { x: -12, z: -37, minX: -16.5, maxX: 16.5, dir: 1, speed: 7.5 },
        { x: 11,  z: -60, minX: -16.5, maxX: 16.5, dir: -1, speed: 8.8 },
        { x: -9,  z: -84, minX: -16.5, maxX: 16.5, dir: 1, speed: 9.6 }
      ];

      this.collectors = specs.map((sp) => {
        const g = new THREE.Group();
        g.position.set(sp.x, 0.95, sp.z);

        // Main low-poly hovering chassis
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 1.1, 2.4),
          new THREE.MeshLambertMaterial({ color: 0x122236, flatShading: true })
        );
        addInkEdges(body, 0x00e5ff);
        g.add(body);

        // Glowing top ball-hopper dome
        const dome = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.82, 0),
          new THREE.MeshBasicMaterial({ color: 0x00e5ff, wireframe: true })
        );
        dome.position.y = 1.05;
        g.add(dome);

        // Front spinning gold/emerald ball-sweeper roller bar (+X in local space!)
        const roller = new THREE.Mesh(
          new THREE.CylinderGeometry(0.36, 0.36, 2.5, 6),
          new THREE.MeshLambertMaterial({ color: 0xffcc33, flatShading: true })
        );
        roller.rotation.x = Math.PI / 2;
        roller.position.set(1.85, -0.35, 0);
        addInkEdges(roller, 0x050811);
        g.add(roller);

        // Twin glowing headlights on front
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
        const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.4), eyeMat);
        eyeL.position.set(1.62, 0.15, -0.7);
        const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.4), eyeMat);
        eyeR.position.set(1.62, 0.15, 0.7);
        g.add(eyeL);
        g.add(eyeR);

        // 4 Hover-rotor corner rings
        const rotorMat = new THREE.MeshBasicMaterial({ color: 0x00f59b, side: THREE.DoubleSide });
        const rotorGeo = new THREE.RingGeometry(0.35, 0.52, 8);
        [[-1.4, -1.1], [-1.4, 1.1], [1.2, -1.1], [1.2, 1.1]].forEach(([rx, rz]) => {
          const rot = new THREE.Mesh(rotorGeo, rotorMat);
          rot.rotation.x = -Math.PI / 2;
          rot.position.set(rx, -0.42, rz);
          g.add(rot);
        });

        // Subtle glowing cyan sweeper cone flat on the turf ahead
        const coneMat = new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide
        });
        const cone = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.6), coneMat);
        cone.rotation.x = -Math.PI / 2;
        cone.position.set(3.2, -0.82, 0);
        g.add(cone);

        this.scene.add(g);
        return {
          ...sp,
          homeZ: sp.z,
          homeX: sp.x,
          group: g,
          roller,
          dome,
          eyeMat,
          coneMat,
          chasing: false
        };
      });
    }

    resetCollectors() {
      this.collectors.forEach((c) => {
        c.x = c.homeX;
        c.z = c.homeZ;
        c.chasing = false;
        c.eyeMat.color.setHex(0x00e5ff);
        c.coneMat.color.setHex(0x00e5ff);
        c.group.position.set(c.x, 0.95, c.z);
      });
    }

    spawnBounceRing(x, z, colorHex = 0x00f59b) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.4, 0.85, 14),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.16, z);
      this.scene.add(ring);
      this.bounceRings.push({ mesh: ring, age: 0, dur: 0.42 });
    }

    updateCollectors(dt) {
      const lowBall =
        this.phase === 'flight' &&
        this.ballPos &&
        this.bounceCount > 0 &&
        this.ballPos.y <= 3.0;

      for (const c of this.collectors) {
        c.roller.rotation.y += dt * 12;
        c.dome.rotation.y += dt * 2.6;

        // If a grounded/bouncing ball is nearby, zoom in to collect it!
        let intercepting = false;
        if (lowBall) {
          const distToBall = Math.hypot(this.ballPos.x - c.x, this.ballPos.z - c.z);
          if (distToBall < 24) {
            intercepting = true;
            const dx = this.ballPos.x - c.x;
            const dz = this.ballPos.z - c.z;
            const d = Math.hypot(dx, dz) || 1;
            const chaseSpd = c.speed * 1.65;
            c.x += (dx / d) * chaseSpd * dt;
            c.z += (dz / d) * chaseSpd * dt;
            c.group.rotation.y = Math.atan2(-dz, dx);
          }
        }

        c.chasing = intercepting;
        c.eyeMat.color.setHex(intercepting ? 0xff9d1c : 0x00e5ff);
        c.coneMat.color.setHex(intercepting ? 0xff9d1c : 0x00e5ff);

        if (!intercepting) {
          // Return smoothly toward patrol lane Z and cruise left-right
          c.z += (c.homeZ - c.z) * Math.min(1, dt * 2.5);
          c.x += c.dir * c.speed * dt;
          if (c.x >= c.maxX) { c.x = c.maxX; c.dir = -1; }
          else if (c.x <= c.minX) { c.x = c.minX; c.dir = 1; }
          c.group.rotation.y = c.dir > 0 ? 0 : Math.PI;
        }

        c.group.position.set(c.x, 0.95 + Math.sin(this.time * 5 + c.homeZ) * 0.16, c.z);
      }
    }

    buildTybalt() {
      const g = new THREE.Group();
      g.position.set(0, 0, -128);

      const legs = new THREE.Mesh(
        new THREE.CylinderGeometry(2.0, 2.6, 6.4, 6),
        new THREE.MeshLambertMaterial({ color: 0x1b1522, flatShading: true })
      );
      legs.position.y = 3.2;
      addInkEdges(legs, 0x050811);
      g.add(legs);

      const torso = new THREE.Mesh(
        new THREE.CylinderGeometry(3.8, 2.2, 6.8, 6),
        new THREE.MeshLambertMaterial({ color: 0x7c1028, flatShading: true })
      );
      torso.position.y = 9.6;
      addInkEdges(torso, 0x050811);
      g.add(torso);

      const shoulders = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 1.9, 3.0),
        new THREE.MeshLambertMaterial({ color: 0xffcc33, flatShading: true })
      );
      shoulders.position.y = 12.6;
      addInkEdges(shoulders, 0x050811);
      g.add(shoulders);

      const helm = new THREE.Mesh(
        new THREE.IcosahedronGeometry(2.2, 0),
        new THREE.MeshLambertMaterial({ color: 0x161b28, flatShading: true })
      );
      helm.position.y = 15.2;
      addInkEdges(helm, 0x050811);
      g.add(helm);

      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.75, 1.8),
        new THREE.MeshBasicMaterial({ color: 0xff2e5b })
      );
      visor.position.set(0, 15.2, 1.4);
      g.add(visor);

      this.tybaltCore = new THREE.Mesh(
        new THREE.OctahedronGeometry(2.6, 0),
        new THREE.MeshBasicMaterial({ color: 0xff2e5b, wireframe: true })
      );
      this.tybaltCore.position.set(0, 20.4, 0);
      g.add(this.tybaltCore);

      this.tybaltGroup = g;
      this.scene.add(g);
    }

    buildDriverViewmodel() {
      this.viewmodel = new THREE.Group();

      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.038, 1.05, 6),
        new THREE.MeshLambertMaterial({ color: 0x223044, flatShading: true })
      );
      shaft.rotation.x = Math.PI * 0.36;
      shaft.rotation.z = 0.16;
      shaft.position.set(0.46, -0.38, -0.68);
      addInkEdges(shaft, 0x050811);
      this.viewmodel.add(shaft);

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.16, 0.3),
        new THREE.MeshLambertMaterial({ color: 0x12262e, flatShading: true })
      );
      head.position.set(0.36, -0.62, -1.04);
      addInkEdges(head, 0x00f59b);
      this.viewmodel.add(head);

      const face = new THREE.Mesh(
        new THREE.BoxGeometry(0.25, 0.05, 0.24),
        new THREE.MeshBasicMaterial({ color: 0x00f59b })
      );
      face.position.set(0.36, -0.55, -1.04);
      this.viewmodel.add(face);

      this.camera.add(this.viewmodel);
      this.scene.add(this.camera);
    }

    buildTrajectoryPreview() {
      const dotGeo = new THREE.OctahedronGeometry(0.22, 0);
      for (let i = 0; i < 28; i++) {
        const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x00f59b }));
        dot.visible = false;
        this.scene.add(dot);
        this.trajDots.push(dot);
      }

      // Glowing Floor Landing Reticle showing exactly where your lofted shot will drop!
      this.landingRing = new THREE.Mesh(
        new THREE.RingGeometry(1.2, 1.8, 16),
        new THREE.MeshBasicMaterial({ color: 0x00f59b, side: THREE.DoubleSide })
      );
      this.landingRing.rotation.x = -Math.PI / 2;
      this.landingRing.position.y = 0.22;
      this.landingRing.visible = false;
      this.scene.add(this.landingRing);
    }

    buildGolfBallAndRunner() {
      this.ballGroup = new THREE.Group();

      const sphere = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.62, 1),
        new THREE.MeshLambertMaterial({ color: 0xf4f9ff, flatShading: true })
      );
      addInkEdges(sphere, 0x1b2b3a);
      this.ballGroup.add(sphere);

      // Tiny bouncy low-poly arms, legs, sneakers & visor (sprout after dropping in a floor cup!)
      this.limbsGroup = new THREE.Group();
      this.limbsGroup.visible = false;

      const ballVisor = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.22, 0.24),
        new THREE.MeshBasicMaterial({ color: 0x00e5ff })
      );
      ballVisor.position.set(0, 0.14, -0.55);
      this.limbsGroup.add(ballVisor);

      const limbMat = new THREE.MeshLambertMaterial({ color: 0x00f59b, flatShading: true });
      const shoeMat = new THREE.MeshLambertMaterial({ color: 0xffcc33, flatShading: true });

      this.armL = new THREE.Group();
      this.armL.position.set(-0.66, 0.05, 0);
      const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.18), limbMat);
      armLMesh.position.y = -0.22;
      addInkEdges(armLMesh, 0x050811);
      this.armL.add(armLMesh);
      this.limbsGroup.add(this.armL);

      this.armR = new THREE.Group();
      this.armR.position.set(0.66, 0.05, 0);
      const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.18), limbMat);
      armRMesh.position.y = -0.22;
      addInkEdges(armRMesh, 0x050811);
      this.armR.add(armRMesh);
      this.limbsGroup.add(this.armR);

      this.legL = new THREE.Group();
      this.legL.position.set(-0.25, -0.54, 0);
      const legLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.58, 0.2), limbMat);
      legLMesh.position.y = -0.25;
      addInkEdges(legLMesh, 0x050811);
      const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.4), shoeMat);
      shoeL.position.set(0, -0.54, -0.08);
      addInkEdges(shoeL, 0x050811);
      this.legL.add(legLMesh);
      this.legL.add(shoeL);
      this.limbsGroup.add(this.legL);

      this.legR = new THREE.Group();
      this.legR.position.set(0.25, -0.54, 0);
      const legRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.58, 0.2), limbMat);
      legRMesh.position.y = -0.25;
      addInkEdges(legRMesh, 0x050811);
      const shoeR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.4), shoeMat);
      shoeR.position.set(0, -0.54, -0.08);
      addInkEdges(shoeR, 0x050811);
      this.legR.add(legRMesh);
      this.legR.add(shoeR);
      this.limbsGroup.add(this.legR);

      this.ballGroup.add(this.limbsGroup);
      this.scene.add(this.ballGroup);

      // Floating 3D Rising Score Number Sprite shown above the running ball man on victory landing!
      this.scoreCanvas = document.createElement('canvas');
      this.scoreCanvas.width = 320;
      this.scoreCanvas.height = 140;
      this.scoreCtx = this.scoreCanvas.getContext('2d');
      this.scoreTex = new THREE.CanvasTexture(this.scoreCanvas);
      this.scoreSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.scoreTex, transparent: true }));
      this.scoreSprite.scale.set(5.4, 2.35, 1);
      this.scoreSprite.visible = false;
      this.scene.add(this.scoreSprite);
    }

    drawScoreSprite(val, done = false, subText = '') {
      const ctx = this.scoreCtx;
      if (!ctx) return;
      ctx.clearRect(0, 0, 320, 140);

      // Subtle dark neon pill backdrop
      ctx.fillStyle = 'rgba(7, 12, 22, 0.84)';
      ctx.strokeStyle = done ? '#ffcc33' : '#00f59b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(14, 10, 292, 118, 22) : ctx.rect(14, 10, 292, 118);
      ctx.fill();
      ctx.stroke();

      // Big rising score number
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 66px sans-serif';
      ctx.fillStyle = done ? '#ffcc33' : '#00f59b';
      ctx.fillText(`+${val}`, 160, 56);

      // Breakdown label underneath
      ctx.font = '800 18px sans-serif';
      ctx.fillStyle = '#e8f6ff';
      ctx.fillText(subText || 'SHOT SCORE', 160, 104);

      this.scoreTex.needsUpdate = true;
    }

    buildElevatedSkyRacetrack() {
      // Floating Neon Sky-Racetrack high above the driving range (y = skyY) WITH ONE FULL 360° LOOP-DE-LOOP!
      const sy = this.skyY;
      const trackMat = new THREE.MeshLambertMaterial({ color: 0x0e182c, flatShading: true });
      const railLMat = new THREE.MeshBasicMaterial({ color: 0xff2e5b });
      const railRMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });

      this.skyTrackGroup = new THREE.Group();

      // Segment 1: Entry Straight (z: +4 -> loopZ = -68, width 11)
      const len1 = Math.abs(this.loopZ - 4);
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.5, len1), trackMat);
      deck1.position.set(0, sy - 0.25, 4 - len1 / 2);
      addInkEdges(deck1, 0x00e5ff);
      this.skyTrackGroup.add(deck1);

      [-5.7, 5.7].forEach((rx, idx) => {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.8, len1), idx === 0 ? railLMat : railRMat);
        r.position.set(rx, sy + 0.4, 4 - len1 / 2);
        this.skyTrackGroup.add(r);
      });

      // Segment 2: FULL 360° VERTICAL LOOP-DE-LOOP (24 flat-shaded glowing segments at z = loopZ!)
      const R = this.loopRadius;
      const loopCenterY = sy + R;
      const segCount = 24;
      const segLen = (2 * Math.PI * R) / segCount + 0.35;
      const segGeo = new THREE.BoxGeometry(6.8, 0.45, segLen);
      const loopMat = new THREE.MeshLambertMaterial({ color: 0x16243d, flatShading: true });

      for (let i = 0; i < segCount; i++) {
        const frac = i / segCount;
        const theta = -Math.PI / 2 + frac * Math.PI * 2;
        const sx = frac * this.loopShiftX;
        const py = loopCenterY + Math.sin(theta) * R;
        const pz = this.loopZ - Math.cos(theta) * R;

        const seg = new THREE.Mesh(segGeo, loopMat);
        seg.position.set(sx, py, pz);
        // Tangent orientation around the vertical loop!
        seg.rotation.x = -(theta + Math.PI / 2);
        addInkEdges(seg, i % 2 === 0 ? 0xffcc33 : 0x00e5ff);
        this.skyTrackGroup.add(seg);
      }

      // Segment 3: Exit Ramp Straight (z: loopZ -> trackEndZ = -126, shifted by loopShiftX)
      const len3 = Math.abs(this.trackEndZ - this.loopZ);
      const deck3 = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.5, len3), trackMat);
      deck3.position.set(this.loopShiftX, sy - 0.25, this.loopZ - len3 / 2);
      addInkEdges(deck3, 0xffcc33);
      this.skyTrackGroup.add(deck3);

      [-5.7, 5.7].forEach((rx, idx) => {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.8, len3), idx === 0 ? railLMat : railRMat);
        r.position.set(this.loopShiftX + rx, sy + 0.4, this.loopZ - len3 / 2);
        this.skyTrackGroup.add(r);
      });

      // Glowing drop-off launch strip at the end of the sky track!
      const dropLip = new THREE.Mesh(
        new THREE.BoxGeometry(11.6, 0.65, 1.4),
        new THREE.MeshBasicMaterial({ color: 0xffcc33 })
      );
      dropLip.position.set(this.loopShiftX, sy + 0.1, this.trackEndZ);
      this.skyTrackGroup.add(dropLip);

      this.scene.add(this.skyTrackGroup);

      this.trackDynamicGroup = new THREE.Group();
      this.scene.add(this.trackDynamicGroup);
    }

    populateSkyTrackItems(hasBoostPads) {
      while (this.trackDynamicGroup.children.length > 0) {
        const c = this.trackDynamicGroup.children.pop();
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      }
      this.trackRings = [];
      this.loopRings = [];
      this.trackBarriers = [];
      this.trackBoosts = [];

      const sy = this.skyY;
      const lanes = [-3.2, 0, 3.2];
      const ringGeo = new THREE.TorusGeometry(1.15, 0.22, 6, 10);
      const barGeo = new THREE.BoxGeometry(2.5, 2.0, 1.1);
      const boostGeo = new THREE.BoxGeometry(2.8, 0.14, 4.0);

      // 5 Gold Rings + barriers on Entry Straight (z: -14 .. -58)
      for (let i = 0; i < 5; i++) {
        const z = -14 - i * 11;
        const laneIdx = (i + 1) % 3;
        const lx = lanes[laneIdx];
        const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffcc33 }));
        ring.position.set(lx, sy + 1.55, z);
        addInkEdges(ring, 0x553300);
        this.trackDynamicGroup.add(ring);
        this.trackRings.push({ mesh: ring, x: lx, z, seg: 1, collected: false });

        if (i === 1 || i === 3) {
          const bx = lanes[(laneIdx + 1) % 3];
          const bar = new THREE.Mesh(
            barGeo,
            new THREE.MeshLambertMaterial({ color: 0x7c1028, flatShading: true })
          );
          bar.position.set(bx, sy + 1.0, z + 4);
          addInkEdges(bar, 0xff2e5b);
          this.trackDynamicGroup.add(bar);
          this.trackBarriers.push({ mesh: bar, x: bx, z: z + 4, seg: 1, hit: false });
        }

        if (hasBoostPads && i === 2) {
          const pad = new THREE.Mesh(boostGeo, new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
          pad.position.set(lx, sy + 0.08, z + 5);
          this.trackDynamicGroup.add(pad);
          this.trackBoosts.push({ x: lx, z: z + 5, seg: 1, used: false });
        }
      }

      // 3 Floating Gold Rings INSIDE the 360° Vertical Loop-de-Loop!
      const R = this.loopRadius - 1.5;
      const loopCenterY = sy + this.loopRadius;
      [0.25, 0.5, 0.75].forEach((frac) => {
        const theta = -Math.PI / 2 + frac * Math.PI * 2;
        const rx = frac * this.loopShiftX;
        const ry = loopCenterY + Math.sin(theta) * R;
        const rz = this.loopZ - Math.cos(theta) * R;
        const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffcc33 }));
        ring.position.set(rx, ry, rz);
        ring.rotation.x = -(theta + Math.PI / 2);
        addInkEdges(ring, 0x553300);
        this.trackDynamicGroup.add(ring);
        this.loopRings.push({ mesh: ring, frac, collected: false });
      });

      // 2 Final Gold Rings on Exit Straight before the Drop-Off Ramp (z: -88, -108)
      for (let i = 0; i < 2; i++) {
        const z = -88 - i * 18;
        const lx = lanes[i === 0 ? 1 : 2];
        const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffcc33 }));
        ring.position.set(this.loopShiftX + lx, sy + 1.55, z);
        addInkEdges(ring, 0x553300);
        this.trackDynamicGroup.add(ring);
        this.trackRings.push({ mesh: ring, x: lx, z, seg: 3, collected: false });
      }
    }

    // ==================== INPUT BINDINGS ====================

    bindInputs() {
      const dom = this.renderer.domElement;

      const onPointerDown = (e) => {
        if (!this.active) return;
        window.Verona.audio.ensure();
        window.Verona.audio.startPoppy80sChristmas();
        if (this.phase === 'tee_aim') {
          this.dragActive = true;
          this.dragLastX = e.clientX;
        } else if (this.phase === 'racetrack') {
          if (e.clientX < window.innerWidth * 0.5) this.steerLeft = true;
          else this.steerRight = true;
        }
      };

      const onPointerMove = (e) => {
        if (!this.active) return;
        if (this.phase === 'tee_aim' && this.dragActive) {
          const dx = e.clientX - this.dragLastX;
          this.dragLastX = e.clientX;
          const sens = this.steadyBoost ? 0.002 : 0.0034;
          this.aimYaw = Math.max(-0.34, Math.min(0.34, this.aimYaw - dx * sens));
        }
      };

      const onPointerUp = () => {
        this.dragActive = false;
        this.steerLeft = false;
        this.steerRight = false;
        if (this.phase === 'tee_charge') {
          this.launchTeeShot();
        }
      };

      const onDriveDown = (e) => {
        if (!this.active || this.phase !== 'tee_aim') return;
        e.preventDefault();
        e.stopPropagation();
        window.Verona.audio.ensure();
        window.Verona.audio.startPoppy80sChristmas();
        this.startCharge();
      };

      const onSteadyClick = (e) => {
        if (!this.active || this.phase !== 'tee_aim') return;
        e.preventDefault();
        e.stopPropagation();
        window.Verona.audio.ensure();
        this.activateSteadyBoost();
      };

      const onLeftDown = (e) => { e.preventDefault(); e.stopPropagation(); this.steerLeft = true; };
      const onLeftUp = () => { this.steerLeft = false; };
      const onRightDown = (e) => { e.preventDefault(); e.stopPropagation(); this.steerRight = true; };
      const onRightUp = () => { this.steerRight = false; };

      const onKeyDown = (e) => {
        if (!this.active) return;
        if (e.code === 'Space' && !e.repeat && this.phase === 'tee_aim') {
          e.preventDefault();
          window.Verona.audio.ensure();
          window.Verona.audio.startPoppy80sChristmas();
          this.startCharge();
        } else if (e.code === 'KeyE' && this.phase === 'tee_aim') {
          this.activateSteadyBoost();
        }
      };
      const onKeyUp = (e) => {
        if (!this.active) return;
        if (e.code === 'Space' && this.phase === 'tee_charge') {
          e.preventDefault();
          this.launchTeeShot();
        }
      };

      const onVictoryNext = () => {
        if (!this.active) return;
        window.Verona.audio.playUnlock();
        if (this.elVictoryModal) this.elVictoryModal.classList.add('hidden');
        this.api.onRoom4Victory();
      };

      const onDefeatRetry = () => {
        if (!this.active) return;
        window.Verona.audio.playHack();
        this.resetMatch();
      };

      dom.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      if (this.elDriveBtn) this.elDriveBtn.addEventListener('pointerdown', onDriveDown);
      if (this.elSteadyBtn) this.elSteadyBtn.addEventListener('pointerdown', onSteadyClick);
      if (this.elLeftBtn) {
        this.elLeftBtn.addEventListener('pointerdown', onLeftDown);
        this.elLeftBtn.addEventListener('pointerup', onLeftUp);
        this.elLeftBtn.addEventListener('pointerleave', onLeftUp);
      }
      if (this.elRightBtn) {
        this.elRightBtn.addEventListener('pointerdown', onRightDown);
        this.elRightBtn.addEventListener('pointerup', onRightUp);
        this.elRightBtn.addEventListener('pointerleave', onRightUp);
      }

      const vicBtn = document.getElementById('r4-btn-room5');
      const retryBtn = document.getElementById('r4-btn-retry');
      if (vicBtn) vicBtn.addEventListener('click', onVictoryNext);
      if (retryBtn) retryBtn.addEventListener('click', onDefeatRetry);

      this.boundHandlers = {
        dom, onPointerDown, onPointerMove, onPointerUp, onKeyDown, onKeyUp,
        onDriveDown, onSteadyClick, onLeftDown, onLeftUp, onRightDown, onRightUp,
        vicBtn, onVictoryNext, retryBtn, onDefeatRetry
      };
    }

    // ==================== PHASE FLOW ====================

    showBanner(text, color = '#ffcc33') {
      if (!this.elBanner) return;
      this.elBanner.textContent = text;
      this.elBanner.style.color = color;
      this.elBanner.classList.remove('hidden');
    }

    hideBanner() {
      if (this.elBanner) this.elBanner.classList.add('hidden');
    }

    enterTeeMode(msg = '') {
      this.phase = 'tee_aim';
      this.power = 0;
      this.powerDir = 1;
      this.hitCup = null;
      this.inLoop = false;
      this.loopDone = false;
      this.limbsGroup.visible = false;
      if (this.scoreSprite) this.scoreSprite.visible = false;
      this.ballGroup.visible = true;
      this.ballGroup.position.set(0, 0.62, -1.8);
      this.ballGroup.rotation.set(0, 0, 0);
      this.armL.rotation.set(0, 0, 0);
      this.armR.rotation.set(0, 0, 0);
      this.legL.rotation.set(0, 0, 0);
      this.legR.rotation.set(0, 0, 0);
      this.viewmodel.visible = true;

      this.camera.position.set(0, 3.2, 3.4);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(-0.08, this.aimYaw, 0);

      if (this.elTeeControls) this.elTeeControls.classList.remove('hidden');
      if (this.elRaceControls) this.elRaceControls.classList.add('hidden');
      if (this.elTelemetry) this.elTelemetry.classList.add('hidden');
      if (this.elPowerFill) this.elPowerFill.style.width = '0%';

      this.updateCupScales();
      this.updateHUD();
      if (msg) this.showBanner(msg, '#00f59b');
      else this.hideBanner();
    }

    activateSteadyBoost() {
      if (this.steadyBoost) return;
      if (this.api.state.luck < 25) {
        this.showBanner('NEED 25% LUCK FOR WIDE-CUP STEADY AIM!', '#ff9d1c');
        return;
      }
      this.api.state.luck = Math.max(0, this.api.state.luck - 25);
      this.steadyBoost = true;
      window.Verona.audio.playLuck();
      this.updateCupScales();
      this.showBanner('★ STEADY AIM ACTIVE — FLOOR CUPS WIDENED! ★', '#ffcc33');
      this.updateHUD();
    }

    updateCupScales() {
      const mult = this.steadyBoost ? 1.32 : 1.0;
      this.cups.forEach((c) => {
        c.catchR = c.baseR * mult;
        c.group.scale.set(mult, 1, mult);
      });
    }

    startCharge() {
      this.phase = 'tee_charge';
      this.power = 0;
      this.powerDir = 1;
      window.Verona.audio.playBackswing();
      this.showBanner('HOLD TO AIM LANDING RING ONTO A FLOOR CUP!', '#ffcc33');
    }

    getLaunchVelocity(powerVal) {
      // Calibrated for long, high-hangtime golf arcs reaching z=-48 (Near) to z=-118 (Tybalt Core)!
      const speed = 21 + powerVal * 22.5;
      const vx = -Math.sin(this.aimYaw) * Math.cos(this.aimPitch) * speed;
      const vy = Math.sin(this.aimPitch) * speed;
      const vz = -Math.cos(this.aimYaw) * Math.cos(this.aimPitch) * speed;
      return new THREE.Vector3(vx, vy, vz);
    }

    launchTeeShot() {
      this.phase = 'flight';
      this.flightTime = 0;
      this.bounceCount = 0;
      this.rollTimer = 0;
      this.clubSwingAnim = 1.0;
      this.lastPowerPct = Math.round(this.power * 100);

      this.ballPos = new THREE.Vector3(0, 0.72, -1.8);
      this.ballVel = this.getLaunchVelocity(this.power);
      this.trajDots.forEach((d) => { d.visible = false; });
      if (this.landingRing) this.landingRing.visible = false;

      if (this.elTeeControls) this.elTeeControls.classList.add('hidden');
      if (this.elTelemetry) this.elTelemetry.classList.remove('hidden');
      if (this.elTelPower) this.elTelPower.textContent = `${this.lastPowerPct}%`;
      if (this.elTelDist) this.elTelDist.textContent = '0.00s';
      if (this.elTelRings) this.elTelRings.textContent = '0';

      window.Verona.audio.playGolfStrike(this.power > 0.7);
      this.hideBanner();
    }

    triggerCupLanded(cup) {
      this.hitCup = cup;
      this.steadyBoost = false;
      this.updateCupScales();
      this.api.addLuck(20);

      window.Verona.audio.playCupDrop();
      window.Verona.audio.playHoleClink();

      // Sprout arms & legs and JUMP HIGH INTO THE SKY onto the Elevated Sky-Racetrack!
      this.phase = 'sky_jump';
      this.jumpElapsed = 0;
      this.jumpStart = new THREE.Vector3(cup.x, 0.8, cup.z);
      this.jumpEnd = new THREE.Vector3(0, this.skyY + 1.15, 2);
      this.limbsGroup.visible = true;
      this.viewmodel.visible = false;

      this.populateSkyTrackItems(!!cup.trackBoost);
      window.Verona.audio.playSkyJump();
      this.showBanner(`★ ${cup.label}! SKY JUMP TO RING-DASH TRACK! ★`, '#ffcc33');
    }

    enterSkyRacetrack() {
      this.phase = 'racetrack';
      this.runnerX = 0;
      this.runnerZ = 2;
      this.inLoop = false;
      this.loopDone = false;
      this.loopProgress = 0;
      this.runRingsCollected = 0;
      this.runRingPoints = 0;
      this.slowHitTimer = 0;
      this.boostTimer = 0;
      this.trackSpeed = this.hitCup && this.hitCup.trackBoost ? 31 : 27;

      if (this.elRaceControls) this.elRaceControls.classList.remove('hidden');
      this.showBanner('GRAB RINGS & HIT THE 360° LOOP-DE-LOOP!', '#ffcc33');
    }

    enterFallToGround() {
      this.phase = 'fall_score';
      if (this.elRaceControls) this.elRaceControls.classList.add('hidden');
      this.steerLeft = false;
      this.steerRight = false;

      // Arc cleanly from the sky-racetrack lip down onto the wide-open center floor (x=0, z=-42) in front of ALL walls!
      const worldX = this.loopShiftX + this.runnerX;
      this.fallStart = new THREE.Vector3(worldX, this.skyY + 1.2, this.trackEndZ);
      this.fallTarget = new THREE.Vector3(0, 1.12, -42);
      this.fallElapsed = 0;
      this.fallDuration = 1.15;
      window.Verona.audio.playDash();
      this.showBanner('DROPPING TO CENTER FLOOR!', '#00e5ff');
    }

    startVictoryLandingPose() {
      this.phase = 'celebrate';
      this.celebrateElapsed = 0;
      this.celebrateCupPts = this.hitCup ? this.hitCup.pts : 10; // exact 10, 20, 35, or 50 based on cup!
      this.celebrateRingPts = this.runRingPoints;
      this.celebrateTargetPts = this.celebrateCupPts + this.celebrateRingPts;
      this.celebrateShownPts = 0;
      this.celebrateBaseScore = this.score;
      this.celebrateFinishedCount = false;

      // Position ball-man dead-center on the open floor facing the camera!
      this.ballGroup.position.set(0, 1.12, -42);
      this.ballGroup.rotation.set(0, Math.PI, 0);
      this.legL.rotation.set(0, 0, 0);
      this.legR.rotation.set(0, 0, 0);

      // Frame camera cleanly in front of him with zero walls obstructing
      this.camera.position.set(0, 2.75, -33.8);
      this.camera.lookAt(0, 2.15, -42);

      // Celebratory floor rings & rising floating score counter directly above his head!
      this.spawnBounceRing(0, -42, 0xffcc33);
      this.spawnBounceRing(0, -42, 0x00f59b);
      window.Verona.audio.playTurfBounce(1);

      if (this.scoreSprite) {
        this.scoreSprite.visible = true;
        this.scoreSprite.position.set(0, 3.6, -42);
        this.drawScoreSprite(0, false, `CUP +${this.celebrateCupPts} • RINGS +${this.celebrateRingPts}`);
      }

      this.showBanner(
        `CUP +${this.celebrateCupPts} PTS + RINGS +${this.celebrateRingPts} PTS!`,
        '#ffcc33'
      );
    }

    advanceTurnOrEnd() {
      if (this.score >= this.targetScore) {
        this.triggerVictory();
        return;
      }
      if (this.turn >= this.maxTurns) {
        this.phase = 'defeat';
        if (this.elTeeControls) this.elTeeControls.classList.add('hidden');
        if (this.elRaceControls) this.elRaceControls.classList.add('hidden');
        if (this.elDefeatScore) this.elDefeatScore.textContent = `${this.score} / ${this.targetScore}`;
        if (this.elDefeatModal) this.elDefeatModal.classList.remove('hidden');
        window.Verona.audio.playHurt();
        return;
      }
      this.turn++;
      this.enterTeeMode(`TURN ${this.turn}/${this.maxTurns} — LINE UP YOUR NEXT GOLF SHOT!`);
    }

    triggerVictory() {
      if (this.phase === 'victory') return;
      this.phase = 'victory';
      if (this.elTeeControls) this.elTeeControls.classList.add('hidden');
      if (this.elRaceControls) this.elRaceControls.classList.add('hidden');
      if (this.elTelemetry) this.elTelemetry.classList.add('hidden');
      this.hideBanner();

      this.viewmodel.visible = false;
      this.ballGroup.visible = false;
      if (this.scoreSprite) this.scoreSprite.visible = false;
      this.camera.position.set(0, 12, -88);
      this.camera.lookAt(0, 11, -128);

      if (this.tybaltGroup) this.tybaltGroup.visible = false;
      this.spawnShatterExplosion(new THREE.Vector3(0, 11, -128));

      window.Verona.audio.playCoreShatter();
      const flash = document.getElementById('shatter-flash');
      if (flash) {
        flash.classList.add('active');
        setTimeout(() => flash.classList.remove('active'), 420);
      }

      setTimeout(() => {
        if (!this.active || this.disposed) return;
        if (this.elVictoryModal) this.elVictoryModal.classList.remove('hidden');
      }, 750);
    }

    spawnShatterExplosion(origin) {
      this.clearShatterShards();
      const colors = [0xff2e5b, 0xffcc33, 0x00e5ff, 0x00f59b];
      const geo = new THREE.TetrahedronGeometry(1.3, 0);
      for (let i = 0; i < 30; i++) {
        const mesh = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({ color: colors[i % colors.length], wireframe: i % 3 === 0 })
        );
        mesh.position.copy(origin);
        this.scene.add(mesh);
        this.shatterShards.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 38,
            Math.random() * 26 + 5,
            (Math.random() - 0.5) * 38
          ),
          rot: new THREE.Vector3(Math.random() * 7, Math.random() * 7, Math.random() * 7)
        });
      }
    }

    clearShatterShards() {
      for (const s of this.shatterShards) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
      }
      this.shatterShards = [];
    }

    // ==================== UPDATE & RENDER LOOP ====================

    updateHUD() {
      if (this.elScore) this.elScore.textContent = `${this.score} / ${this.targetScore}`;
      if (this.elTurn) this.elTurn.textContent = `${this.turn} / ${this.maxTurns}`;
      if (this.elScoreBar) {
        this.elScoreBar.style.width = `${Math.min(100, (this.score / this.targetScore) * 100)}%`;
      }
      if (this.elSteadyBtn) {
        this.elSteadyBtn.textContent = this.steadyBoost ? 'STEADY ON ✓' : 'STEADY (25% LUCK)';
        this.elSteadyBtn.classList.toggle('active', this.steadyBoost);
      }
    }

    updateTrajectoryDots() {
      const previewPower = this.phase === 'tee_charge' ? this.power : 0.52;
      const v0 = this.getLaunchVelocity(previewPower);
      const g = -13.5;
      const start = new THREE.Vector3(0, 0.72, -1.8);
      const totalHang = (v0.y + Math.sqrt(v0.y * v0.y + 2 * 13.5 * 0.6)) / 13.5;

      const landX = start.x + v0.x * totalHang;
      const landZ = start.z + v0.z * totalHang;

      // Highlight golden if landing spot is inside any floor cup!
      let onCup = false;
      for (const c of this.cups) {
        if (Math.hypot(landX - c.x, landZ - c.z) <= c.catchR + 0.6) {
          onCup = true;
          break;
        }
      }
      const col = onCup ? 0xffcc33 : 0x00f59b;

      for (let i = 0; i < this.trajDots.length; i++) {
        const f = (i + 1) / (this.trajDots.length + 1);
        const t = f * totalHang;
        const px = start.x + v0.x * t;
        const py = start.y + v0.y * t + 0.5 * g * t * t;
        const pz = start.z + v0.z * t;
        const dot = this.trajDots[i];
        dot.position.set(px, Math.max(0.25, py), pz);
        dot.material.color.setHex(col);
        dot.visible = true;
      }

      if (this.landingRing) {
        this.landingRing.visible = true;
        this.landingRing.position.set(landX, 0.22, landZ);
        this.landingRing.material.color.setHex(col);
        const sc = 1 + Math.sin(this.time * 8) * 0.14;
        this.landingRing.scale.set(sc, sc, 1);
      }
    }

    update(dt, input) {
      if (!this.active || this.disposed) return;
      this.time += dt;

      if (this.tybaltCore) {
        this.tybaltCore.rotation.y += dt * 1.8;
        this.tybaltCore.rotation.x += dt * 0.9;
      }
      if (this.tybaltGroup && this.tybaltGroup.visible) {
        this.tybaltGroup.position.y = Math.sin(this.time * 2.4) * 0.5;
      }
      this.cups.forEach((c, idx) => {
        if (c.flag) c.flag.rotation.y = Math.sin(this.time * 5 + idx) * 0.25;
      });
      this.updateCollectors(dt);

      // Update bounce impact rings
      for (let i = this.bounceRings.length - 1; i >= 0; i--) {
        const br = this.bounceRings[i];
        br.age += dt;
        const p = br.age / br.dur;
        if (p >= 1) {
          this.scene.remove(br.mesh);
          br.mesh.geometry.dispose();
          br.mesh.material.dispose();
          this.bounceRings.splice(i, 1);
        } else {
          const s = 1 + p * 4.2;
          br.mesh.scale.set(s, s, 1);
          br.mesh.material.opacity = 1 - p;
        }
      }

      // Phase 1A: FPS Tee Aim & Power Charge
      if (this.phase === 'tee_aim' || this.phase === 'tee_charge') {
        const steer = (input.moveX || 0) + (input.turnRight ? 0.8 : 0) - (input.turnLeft ? 0.8 : 0);
        if (Math.abs(steer) > 0.08 && this.phase === 'tee_aim') {
          this.aimYaw = Math.max(-0.34, Math.min(0.34, this.aimYaw - steer * 0.48 * dt));
        }
        this.camera.rotation.y = this.aimYaw;
        this.camera.rotation.x = -0.08;

        if (this.phase === 'tee_charge') {
          this.power += this.powerDir * 0.62 * dt;
          if (this.power >= 1) { this.power = 1; this.powerDir = -1; }
          else if (this.power <= 0) { this.power = 0; this.powerDir = 1; }
          if (this.elPowerFill) this.elPowerFill.style.width = `${(this.power * 100).toFixed(1)}%`;
        }

        if (this.viewmodel) {
          this.viewmodel.rotation.x = this.phase === 'tee_charge' ? -this.power * 0.55 : Math.sin(this.time * 2.5) * 0.025;
          this.viewmodel.rotation.z = this.phase === 'tee_charge' ? -this.power * 0.3 : 0;
        }
        this.updateTrajectoryDots();
      }

      // Phase 1B: Long Lofted Golf Flight with Hangtime, Multi-Bounce, Turf Roll & Drone Collectors!
      if (this.phase === 'flight' && this.ballPos && this.ballVel) {
        this.flightTime += dt;
        if (this.clubSwingAnim > 0) {
          this.clubSwingAnim = Math.max(0, this.clubSwingAnim - dt * 4);
          this.viewmodel.rotation.x = this.clubSwingAnim * 0.7;
        }

        // Apply gravity while airborne, or smooth turf rolling friction on the fairway
        if (this.ballPos.y > 0.66 || this.ballVel.y > 0.2) {
          this.ballVel.y += -13.5 * dt;
        } else {
          this.ballPos.y = 0.65;
          this.ballVel.y = 0;
          this.ballVel.x *= Math.pow(0.28, dt);
          this.ballVel.z *= Math.pow(0.28, dt);
          this.rollTimer += dt;
        }

        this.ballPos.addScaledVector(this.ballVel, dt);
        this.ballGroup.position.copy(this.ballPos);
        this.ballGroup.rotation.x -= dt * (this.bounceCount === 0 ? 10 : 6);

        // Smooth scenic golf camera tracking the high hangtime arc & bounces!
        const camFollowZ = Math.max(this.ballPos.z + 18, Math.min(3.4, this.ballPos.z * 0.45 + 4));
        const camFollowY = 3.4 + Math.max(0, this.ballPos.y * 0.36);
        this.camera.position.lerp(new THREE.Vector3(this.ballPos.x * 0.4, camFollowY, camFollowZ), Math.min(1, dt * 4.5));
        this.camera.lookAt(this.ballPos.x * 0.78, Math.max(1.2, this.ballPos.y * 0.75), this.ballPos.z);

        if (this.elTelDist) {
          this.elTelDist.textContent = `${this.flightTime.toFixed(2)}s / ${Math.round(Math.abs(this.ballPos.z) * 2.2)}Y`;
        }

        // 1. Check interaction with patrolling 3D Drone Ball Collectors!
        let collectedByDrone = false;
        for (const col of this.collectors) {
          const horizD = Math.hypot(this.ballPos.x - col.x, this.ballPos.z - col.z);
          if (horizD < 2.9 && this.ballPos.y <= 2.4) {
            if (this.ballVel.y < -5.5 && this.ballPos.y > 1.2) {
              // Trick-shot ROOF BOUNCE off a drone! Super-bounce forward + bonus +10 pts!
              this.ballVel.y = Math.abs(this.ballVel.y) * 0.78 + 5;
              this.ballVel.z *= 1.08;
              this.bounceCount++;
              this.score += 10;
              this.updateHUD();
              window.Verona.audio.playDroneClang();
              window.Verona.audio.playRingChime(3);
              this.spawnBounceRing(col.x, col.z, 0xffcc33);
              this.showBanner('★ DRONE ROOF BOUNCE! +10 BONUS PTS! ★', '#ffcc33');
              if (this.score >= this.targetScore) {
                this.triggerVictory();
                return;
              }
            } else {
              // Drone Ball Collector scoops up the low/rolling ball!
              collectedByDrone = true;
              window.Verona.audio.playDroneClang();
              window.Verona.audio.playGlitch();
              this.spawnBounceRing(col.x, col.z, 0xff2e5b);
              this.ballGroup.visible = false;
              this.phase = 'tally';
              this.phaseTimer = 1.4;
              this.showBanner('DRONE COLLECTOR SCOOPED YOUR BALL! — NEXT TURN', '#ff9d1c');
              break;
            }
          }
        }
        if (this.phase === 'flight' && !collectedByDrone) {
          // 2. Check Cup Drop whenever ball is near floor height (direct drop, bounce-in, OR roll-in!)
          if (this.ballPos.y <= 1.85) {
            let landedCup = null;
            for (const c of this.cups) {
              const dCup = Math.hypot(this.ballPos.x - c.x, this.ballPos.z - c.z);
              // Gentle green slope funnel toward cup hole when rolling across the green
              if (dCup <= c.catchR + 2.2 && this.bounceCount > 0) {
                this.ballVel.x += ((c.x - this.ballPos.x) / (dCup || 1)) * 12 * dt;
                this.ballVel.z += ((c.z - this.ballPos.z) / (dCup || 1)) * 12 * dt;
              }
              if (dCup <= c.catchR + 0.65 && this.ballPos.y <= 1.3) {
                landedCup = c;
                break;
              }
            }
            if (landedCup) {
              this.triggerCupLanded(landedCup);
            }
          }
        }

        // 3. Fairway Ground Bounce Mechanics!
        if (this.phase === 'flight' && this.ballPos.y <= 0.65 && this.ballVel.y < -0.5) {
          this.ballPos.y = 0.65;
          this.bounceCount++;
          const impactVy = Math.abs(this.ballVel.y);
          if (impactVy > 2.4 && this.bounceCount <= 4) {
            this.ballVel.y = impactVy * 0.52;
            this.ballVel.x *= 0.74;
            this.ballVel.z *= 0.74;
            window.Verona.audio.playTurfBounce(this.bounceCount);
            this.spawnBounceRing(this.ballPos.x, this.ballPos.z, 0x00f59b);
          } else {
            this.ballVel.y = 0;
          }
        }

        // 4. Wall / Backstop bounce (far firewall bounces ball back onto range!)
        if (this.phase === 'flight' && this.ballPos.z <= -135 && this.ballVel.z < 0) {
          this.ballPos.z = -135;
          this.ballVel.z *= -0.55;
          window.Verona.audio.playRicochet(1);
        }
        if (this.phase === 'flight' && Math.abs(this.ballPos.x) >= 21.5) {
          this.ballPos.x = Math.sign(this.ballPos.x) * 21.5;
          this.ballVel.x *= -0.6;
          window.Verona.audio.playRicochet(1);
        }

        // 5. Ball stopped rolling without dropping in a cup -> next turn!
        const horizSpeed = Math.hypot(this.ballVel.x, this.ballVel.z);
        if (this.phase === 'flight' && this.bounceCount > 0 && this.ballPos.y <= 0.68 && (horizSpeed < 1.1 || this.rollTimer > 2.4)) {
          window.Verona.audio.playHurt();
          this.phase = 'tally';
          this.phaseTimer = 1.25;
          this.showBanner(`STOPPED AFTER ${this.bounceCount} BOUNCE${this.bounceCount > 1 ? 'S' : ''} — NEXT TURN!`, '#ff9d1c');
        }
      }

      // Phase 2A: Sprout Arms & Legs + SKY JUMP up to Elevated Sky-Racetrack!
      if (this.phase === 'sky_jump' && this.jumpStart && this.jumpEnd) {
        this.jumpElapsed += dt;
        const f = Math.min(1, this.jumpElapsed / this.jumpDuration);
        const px = this.jumpStart.x + (this.jumpEnd.x - this.jumpStart.x) * f;
        const pz = this.jumpStart.z + (this.jumpEnd.z - this.jumpStart.z) * f;
        const py = this.jumpStart.y + (this.jumpEnd.y - this.jumpStart.y) * f + Math.sin(f * Math.PI) * 18;

        this.ballGroup.position.set(px, py, pz);
        this.ballGroup.rotation.set(0, f * Math.PI * 2, 0);
        // Excited mid-air pumping arms & legs!
        this.armL.rotation.x = Math.sin(this.time * 24) * 1.1;
        this.armR.rotation.x = -Math.sin(this.time * 24) * 1.1;
        this.legL.rotation.x = -Math.sin(this.time * 24) * 0.9;
        this.legR.rotation.x = Math.sin(this.time * 24) * 0.9;

        this.camera.position.lerp(new THREE.Vector3(px * 0.6, py + 4.2, pz + 11.5), Math.min(1, dt * 6));
        this.camera.lookAt(px, py, pz - 4);

        if (f >= 1) {
          this.enterSkyRacetrack();
        }
      }

      // Phase 2B: Elevated Sky-Racetrack with Gold Rings + ONE FULL 360° VERTICAL LOOP-DE-LOOP!
      if (this.phase === 'racetrack') {
        if (this.slowHitTimer > 0) this.slowHitTimer = Math.max(0, this.slowHitTimer - dt);
        if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);

        // Rotate all floating gold rings
        this.trackRings.forEach((r) => { if (!r.collected) r.mesh.rotation.y += dt * 3.2; });
        this.loopRings.forEach((r) => { if (!r.collected) r.mesh.rotation.z += dt * 3.2; });

        const runCycle = this.time * (this.boostTimer > 0 ? 28 : 21);
        this.armL.rotation.x = Math.sin(runCycle) * 1.05;
        this.armR.rotation.x = -Math.sin(runCycle) * 1.05;
        this.legL.rotation.x = -Math.sin(runCycle) * 1.15;
        this.legR.rotation.x = Math.sin(runCycle) * 1.15;

        if (!this.inLoop) {
          // Steering on straight sky-track segments (Entry Seg 1 & Exit Seg 3)
          const steerAxis =
            (this.steerRight ? 1 : 0) - (this.steerLeft ? 1 : 0) +
            (input.moveX || 0) +
            (input.turnRight ? 1 : 0) - (input.turnLeft ? 1 : 0);
          const clampedSteer = Math.max(-1, Math.min(1, steerAxis));
          this.runnerX = Math.max(-4.5, Math.min(4.5, this.runnerX + clampedSteer * 13 * dt));

          const curSpd = this.trackSpeed * (this.boostTimer > 0 ? 1.35 : this.slowHitTimer > 0 ? 0.62 : 1.0);
          this.runnerZ -= curSpd * dt;

          const baseOffsetX = this.loopDone ? this.loopShiftX : 0;
          const worldX = baseOffsetX + this.runnerX;
          const bounceY = Math.abs(Math.sin(runCycle)) * 0.3;

          this.ballGroup.position.set(worldX, this.skyY + 1.15 + bounceY, this.runnerZ);
          this.ballGroup.rotation.set(0, 0, -clampedSteer * 0.24);

          this.camera.position.set(baseOffsetX + this.runnerX * 0.45, this.skyY + 4.4, this.runnerZ + 9.2);
          this.camera.lookAt(worldX * 0.6 + baseOffsetX * 0.4, this.skyY + 1.6, this.runnerZ - 18);

          // Collect straight-track gold rings
          const curSeg = this.loopDone ? 3 : 1;
          for (const r of this.trackRings) {
            if (r.collected || r.seg !== curSeg) continue;
            if (Math.abs(this.runnerZ - r.z) < 2.0 && Math.abs(this.runnerX - r.x) < 1.95) {
              r.collected = true;
              r.mesh.visible = false;
              this.runRingsCollected++;
              this.runRingPoints += 5;
              this.api.addLuck(4);
              window.Verona.audio.playRingChime(this.runRingsCollected);
              if (this.elTelRings) this.elTelRings.textContent = `${this.runRingsCollected}/10`;
            }
          }

          // Boost Pads & Barriers
          for (const pad of this.trackBoosts) {
            if (!pad.used && pad.seg === curSeg && Math.abs(this.runnerZ - pad.z) < 2.2 && Math.abs(this.runnerX - pad.x) < 1.9) {
              pad.used = true;
              this.boostTimer = 1.4;
              window.Verona.audio.playDash();
            }
          }
          for (const b of this.trackBarriers) {
            if (!b.hit && b.seg === curSeg && Math.abs(this.runnerZ - b.z) < 1.5 && Math.abs(this.runnerX - b.x) < 1.8) {
              b.hit = true;
              b.mesh.visible = false;
              this.slowHitTimer = 0.65;
              window.Verona.audio.playDroneClang();
            }
          }

          // Enter the 360° Vertical Loop-de-Loop!
          if (!this.loopDone && this.runnerZ <= this.loopZ) {
            this.inLoop = true;
            this.loopProgress = 0;
            this.runnerX = 0;
            window.Verona.audio.playLoopWhoosh();
            this.showBanner('★ 360° LOOP-DE-LOOP!! ★', '#00e5ff');
          }

          // Launch off the end of the sky track -> Fall to the ground!
          if (this.loopDone && this.runnerZ <= this.trackEndZ) {
            this.enterFallToGround();
          }
        } else {
          // Running smoothly around the FULL 360° VERTICAL LOOP-DE-LOOP!
          this.loopProgress += dt / 1.55;
          const frac = Math.min(1, this.loopProgress);
          const theta = -Math.PI / 2 + frac * Math.PI * 2;
          const R = this.loopRadius - 1.15;
          const loopCenterY = this.skyY + this.loopRadius;

          const lx = frac * this.loopShiftX;
          const ly = loopCenterY + Math.sin(theta) * R;
          const lz = this.loopZ - Math.cos(theta) * R;

          this.ballGroup.position.set(lx, ly, lz);
          // Rotate runner upside-down cleanly along the inside of the vertical loop!
          this.ballGroup.rotation.set(-(theta + Math.PI / 2), 0, 0);

          // Dramatic side-chase camera framing the entire 360° vertical loop!
          const camTarget = new THREE.Vector3(lx + 11.5, loopCenterY + 2, this.loopZ + 16);
          this.camera.position.lerp(camTarget, Math.min(1, dt * 5));
          this.camera.lookAt(lx, ly, lz);

          // Collect the 3 golden rings inside the loop-de-loop!
          for (const lr of this.loopRings) {
            if (!lr.collected && Math.abs(frac - lr.frac) < 0.08) {
              lr.collected = true;
              lr.mesh.visible = false;
              this.runRingsCollected++;
              this.runRingPoints += 5;
              this.api.addLuck(5);
              window.Verona.audio.playRingChime(this.runRingsCollected);
              if (this.elTelRings) this.elTelRings.textContent = `${this.runRingsCollected}/10`;
            }
          }

          if (this.loopProgress >= 1) {
            this.inLoop = false;
            this.loopDone = true;
            this.runnerZ = this.loopZ - 1.5;
            this.runnerX = 0;
            this.showBanner('LOOP CLEARED! SPRINT OFF THE RAMP!', '#00f59b');
          }
        }

        if (this.elTelDist) this.elTelDist.textContent = this.inLoop ? 'LOOP 360°' : `${Math.round(Math.abs(this.runnerZ))} M`;
      }

      // Phase 2C: Fall smoothly from Sky-Racetrack down onto the Wide-Open Center Floor (x=0, z=-42)!
      if (this.phase === 'fall_score' && this.fallStart && this.fallTarget) {
        this.fallElapsed += dt;
        const f = Math.min(1, this.fallElapsed / this.fallDuration);
        const ease = 1 - Math.pow(1 - f, 2);
        const px = this.fallStart.x + (this.fallTarget.x - this.fallStart.x) * ease;
        const pz = this.fallStart.z + (this.fallTarget.z - this.fallStart.z) * ease;
        // Parabolic dive arc landing cleanly at fallTarget.y
        const py = this.fallStart.y * (1 - f * f) + this.fallTarget.y * (f * f) + Math.sin(f * Math.PI) * 5.5;

        this.ballGroup.position.set(px, py, pz);
        this.ballGroup.rotation.set(0, Math.PI * f * 3, 0);
        this.armL.rotation.set(Math.sin(this.time * 28) * 1.1, 0, -0.5);
        this.armR.rotation.set(-Math.sin(this.time * 28) * 1.1, 0, 0.5);

        // Smoothly sweep camera right in front of the landing spotlight!
        const desiredCam = new THREE.Vector3(px * 0.4, Math.max(2.75, py * 0.55 + 2.2), pz + 8.5);
        this.camera.position.lerp(desiredCam, Math.min(1, dt * 6));
        this.camera.lookAt(px, Math.max(1.8, py), pz);

        if (f >= 1) {
          this.startVictoryLandingPose();
        }
      }

      // Phase 2D: Victorious Arm-Raised Celebration Centered in View + Rising Score Counter Overhead!
      if (this.phase === 'celebrate') {
        this.celebrateElapsed += dt;
        const countFrac = Math.min(1, this.celebrateElapsed / this.celebrateCountDur);
        const eased = 1 - Math.pow(1 - countFrac, 2);
        const nextVal = Math.round(eased * this.celebrateTargetPts);

        // Victorious arms raised high overhead in triumphant V-pose + joyful bounce!
        const hop = Math.abs(Math.sin(this.celebrateElapsed * 9)) * 0.28;
        const armPump = Math.sin(this.celebrateElapsed * 14) * 0.14;
        this.ballGroup.position.set(0, 1.12 + hop, -42);
        this.ballGroup.rotation.set(0, Math.PI + Math.sin(this.celebrateElapsed * 5) * 0.12, 0);
        this.armL.rotation.set(0, 0, -(Math.PI * 0.84 + armPump));
        this.armR.rotation.set(0, 0, Math.PI * 0.84 + armPump);
        this.legL.rotation.set(0, 0, 0.08);
        this.legR.rotation.set(0, 0, -0.08);

        // Keep him dead-center in camera view
        this.camera.position.lerp(new THREE.Vector3(0, 2.75, -33.6), Math.min(1, dt * 8));
        this.camera.lookAt(0, 2.25, -42);

        // Update animated rising score number floating directly above his head!
        if (nextVal !== this.celebrateShownPts) {
          if (nextVal - this.celebrateShownPts >= 2 || nextVal === this.celebrateTargetPts) {
            window.Verona.audio.playMathClick();
          }
          this.celebrateShownPts = nextVal;
          this.score = this.celebrateBaseScore + this.celebrateShownPts;
          this.updateHUD();
          this.drawScoreSprite(
            this.celebrateShownPts,
            countFrac >= 1,
            `CUP +${this.celebrateCupPts} • RINGS +${this.celebrateRingPts}`
          );
        }

        if (this.scoreSprite) {
          this.scoreSprite.position.set(0, 3.55 + Math.sin(this.celebrateElapsed * 6) * 0.1, -42);
          const popScale = countFrac >= 1 ? 1.1 + Math.sin(this.celebrateElapsed * 12) * 0.04 : 0.92 + countFrac * 0.18;
          this.scoreSprite.scale.set(5.4 * popScale, 2.35 * popScale, 1);
        }

        if (!this.celebrateFinishedCount && countFrac >= 1) {
          this.celebrateFinishedCount = true;
          this.score = this.celebrateBaseScore + this.celebrateTargetPts;
          this.updateHUD();
          this.drawScoreSprite(
            this.celebrateTargetPts,
            true,
            `CUP +${this.celebrateCupPts} • RINGS +${this.celebrateRingPts}`
          );
          window.Verona.audio.playUnlock();
          window.Verona.audio.playHoleClink();
          this.spawnBounceRing(0, -42, 0xffcc33);
        }

        if (this.celebrateElapsed >= this.celebrateCountDur + this.celebrateHoldDur) {
          if (this.scoreSprite) this.scoreSprite.visible = false;
          this.advanceTurnOrEnd();
        }
      }

      // Brief Tally pause between turns
      if (this.phase === 'tally') {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.advanceTurnOrEnd();
        }
      }

      // Animate Tybalt Shatter Shards on Victory
      if (this.shatterShards.length > 0) {
        for (const s of this.shatterShards) {
          s.vel.y -= 28 * dt;
          s.mesh.position.addScaledVector(s.vel, dt);
          s.mesh.rotation.x += s.rot.x * dt;
          s.mesh.rotation.y += s.rot.y * dt;
        }
      }

      this.renderer.render(this.scene, this.camera);
    }

    onResize() {
      if (!this.renderer || !this.camera) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    dispose() {
      this.active = false;
      this.disposed = true;
      this.hideBanner();
      if (this.elTeeControls) this.elTeeControls.classList.add('hidden');
      if (this.elRaceControls) this.elRaceControls.classList.add('hidden');
      if (this.elTelemetry) this.elTelemetry.classList.add('hidden');
      if (this.elVictoryModal) this.elVictoryModal.classList.add('hidden');
      if (this.elDefeatModal) this.elDefeatModal.classList.add('hidden');

      const h = this.boundHandlers;
      if (h.dom) {
        h.dom.removeEventListener('pointerdown', h.onPointerDown);
        window.removeEventListener('pointermove', h.onPointerMove);
        window.removeEventListener('pointerup', h.onPointerUp);
        window.removeEventListener('keydown', h.onKeyDown);
        window.removeEventListener('keyup', h.onKeyUp);
        if (this.elDriveBtn) this.elDriveBtn.removeEventListener('pointerdown', h.onDriveDown);
        if (this.elSteadyBtn) this.elSteadyBtn.removeEventListener('pointerdown', h.onSteadyClick);
        if (this.elLeftBtn) {
          this.elLeftBtn.removeEventListener('pointerdown', h.onLeftDown);
          this.elLeftBtn.removeEventListener('pointerup', h.onLeftUp);
          this.elLeftBtn.removeEventListener('pointerleave', h.onLeftUp);
        }
        if (this.elRightBtn) {
          this.elRightBtn.removeEventListener('pointerdown', h.onRightDown);
          this.elRightBtn.removeEventListener('pointerup', h.onRightUp);
          this.elRightBtn.removeEventListener('pointerleave', h.onRightUp);
        }
        if (h.vicBtn) h.vicBtn.removeEventListener('click', h.onVictoryNext);
        if (h.retryBtn) h.retryBtn.removeEventListener('click', h.onDefeatRetry);
      }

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
