(function () {
  window.Verona = window.Verona || {};

  // World logical size for all 2D rooms
  const WORLD_W = 1200;
  const WORLD_H = 660;

  // Post-Room Upgrades (Rooms 1, 2, 3)
  const UPGRADES_BY_ROOM = {
    1: [
      {
        id: 'bank_shot',
        name: 'Bank-Shot Capacitor',
        tag: 'RICOCHET RIG',
        desc: '+1 ricochet bounce and +25% damage per bounce across 2D & 3D.'
      },
      {
        id: 'ghost_firmware',
        name: 'Ghost Firmware',
        tag: 'STEALTH DECK',
        desc: '-30% hack cooldown, faster 3D visor lock, and smaller enemy alert radius.'
      },
      {
        id: 'titanium_driver',
        name: 'Titanium Driver',
        tag: 'MELEE IMPACT',
        desc: 'Driver SWING stuns unarmored foes (2s) and shreds +1 extra armor pip.'
      }
    ],
    2: [
      {
        id: 'emp_dimples',
        name: 'EMP Dimples',
        tag: 'SMART-BALL MOD',
        desc: 'Smart-Golf Balls disable electronics (turrets, drones, pylons, carts) for 2s on hit.'
      },
      {
        id: 'auto_caddie',
        name: 'Auto-Caddie Shield',
        tag: 'DEFENSE DRONE',
        desc: 'Restores +15 Armor immediately and upon entering every new room.'
      },
      {
        id: 'overclocked_visor',
        name: 'Overclocked Visor',
        tag: 'CHRONO OPTICS',
        desc: 'Doubles slow-mo duration during Quickhacks and Room 4 3D Visor mode.'
      }
    ],
    3: [
      {
        id: 'explosive_tee',
        name: 'Explosive Tee Shot',
        tag: 'ORDNANCE CORE',
        desc: 'Smart-Balls detonate in a neon shockwave blast on final impact in 2D & 3D.'
      },
      {
        id: 'kinetic_putter',
        name: 'Kinetic Putter',
        tag: 'SIPHON FRAME',
        desc: 'Eliminations and disabled pylons restore +10 HP and refund 1 Smart-Ball.'
      },
      {
        id: 'sand_wedge_dash',
        name: 'Sand-Wedge Dash',
        tag: 'EVASION RIG',
        desc: 'Unlocks DASH (Shift) quick evade that leaves a blinding neon sand cloud.'
      }
    ]
  };

  function makePerimeter() {
    return [
      { x: 0, y: 54, w: WORLD_W, h: 18, style: 'iron' },
      { x: 0, y: WORLD_H - 18, w: WORLD_W, h: 18, style: 'iron' },
      { x: 0, y: 54, w: 18, h: WORLD_H - 54, style: 'iron' },
      { x: WORLD_W - 18, y: 54, w: 18, h: WORLD_H - 54, style: 'iron' }
    ];
  }

  function buildRoom(roomNum) {
    if (roomNum === 1) {
      return {
        num: 1,
        name: 'ROOM 1/5 — PRO-AM GATE',
        subtitle: 'The C ApUl@s Pro-Am Gate',
        theme: 'capulet',
        spawn: { x: 165, y: 380 },
        teeBox: { x: 95, y: 315, w: 135, h: 130 },
        greenZone: { x: 895, y: 380, rx: 155, ry: 138, label: 'PRO-AM GREEN' },
        pinFlag: { x: 915, y: 380, r: 22, reached: false },
        sweeperDrone: {
          x: 540,
          y: 525,
          baseY: 525,
          minX: 205,
          maxX: 965,
          dir: 1,
          speed: 145,
          r: 32,
          rollerAngle: 0,
          empTimer: 0,
          sweptCount: 0
        },
        objectiveText: 'Hit a Smart-Ball OVER the Sand Trap onto the Green!',
        exitObjectiveText: 'On the Green! Gate Open — Reach the Terrace Door',
        exit: { x: 1095, y: 155, r: 44, label: 'TERRACE DOOR', unlocked: false },
        gateLaser: { x: 980, y: 74, w: 16, h: 162, active: true },
        walls: [
          ...makePerimeter(),
          // Marble Fountain tucked in upper-center courtyard (keeps fairway open!)
          { x: 475, y: 112, w: 110, h: 86, style: 'fountain', label: 'FOUNTAIN' },
          // Parked Side Golf Cart (upper-left)
          { x: 145, y: 115, w: 108, h: 52, style: 'cart', label: 'CADDIE CART' },
          // Guard Booth enclosure (upper-right, open at top for optional bank shot)
          { x: 745, y: 128, w: 20, h: 96, style: 'booth' },
          { x: 745, y: 206, w: 130, h: 20, style: 'booth' },
          { x: 855, y: 128, w: 20, h: 98, style: 'booth' },
          // Terrace lower wall so player passes the Gate Laser
          { x: 980, y: 236, w: 202, h: 22, style: 'iron' }
        ],
        sandTraps: [
          { x: 525, y: 380, rx: 130, ry: 95 }
        ],
        interactables: [
          {
            id: 'rfid',
            type: 'terminal',
            x: 199,
            y: 196,
            r: 20,
            label: 'RFID [OPTIONAL HACK]',
            active: false,
            canHack: true,
            canBall: false
          },
          {
            id: 'breaker',
            type: 'breaker',
            x: 810,
            y: 168,
            r: 18,
            label: 'BREAKER [BONUS]',
            active: false,
            canHack: true,
            canBall: true
          }
        ],
        guides: [
          // Clear fairway shot guide arcing over the Sand Trap onto the Green
          { type: 'fairwayArc', from: { x: 195, y: 380 }, ctrl: { x: 525, y: 270 }, to: { x: 915, y: 380 } },
          // Power cable from Green Pin to Gate Laser
          { type: 'cable', from: { x: 915, y: 380 }, to: { x: 988, y: 155 }, id: 'greenPin' }
        ],
        enemies: [
          {
            id: 'caddie1',
            kind: 'caddie',
            x: 665,
            y: 155,
            r: 16,
            hp: 30,
            maxHp: 30,
            armor: 0,
            speed: 60,
            patrol: [{ x: 635, y: 145 }, { x: 635, y: 255 }],
            fireCooldown: 2.9,
            alertRadius: 180
          }
        ],
        comms: {
          sender: 'CYBERDECK // PRO-AM TEE-OFF',
          text: 'Drag on the right (or click-drag) to loft a Smart-Ball OVER the Sand Trap onto the glowing Green! Watch the Drone Caddy Ball Sweeper cruising in the foreground.'
        }
      };
    }

    if (roomNum === 2) {
      return {
        num: 2,
        name: 'ROOM 2/5 — BALCONY CONSERVATORY',
        subtitle: 'The Balcony Conservatory',
        theme: 'conservatory',
        spawn: { x: 105, y: 360 },
        objectiveText: 'Activate 3 Relay Nodes / Brass Chimes (0/3)',
        exitObjectiveText: 'Elevator Unlocked! Board Back Nine Elevator',
        exit: { x: 1095, y: 360, r: 42, label: 'BACK NINE ELEVATOR', unlocked: false },
        holo: { x: 585, y: 360, r: 58 },
        walls: [
          ...makePerimeter(),
          // Central holo pedestal core (balls can bounce off it!)
          { x: 561, y: 336, w: 48, h: 48, style: 'holoCore' },
          // Glass conservatory botanical planters
          { x: 270, y: 175, w: 135, h: 24, style: 'glass' },
          { x: 270, y: 525, w: 135, h: 24, style: 'glass' },
          { x: 765, y: 175, w: 135, h: 24, style: 'glass' },
          { x: 765, y: 525, w: 135, h: 24, style: 'glass' },
          // Side glass columns
          { x: 430, y: 315, w: 24, h: 90, style: 'glass' },
          { x: 716, y: 315, w: 24, h: 90, style: 'glass' }
        ],
        sandTraps: [],
        interactables: [
          {
            id: 'node1',
            type: 'relay',
            x: 205,
            y: 125,
            r: 22,
            label: 'CHIME NODE A',
            active: false,
            canHack: true,
            canBall: true
          },
          {
            id: 'node2',
            type: 'relay',
            x: 585,
            y: 120,
            r: 22,
            label: 'CHIME NODE B',
            active: false,
            canHack: true,
            canBall: true
          },
          {
            id: 'node3',
            type: 'relay',
            x: 585,
            y: 590,
            r: 22,
            label: 'CHIME NODE C',
            active: false,
            canHack: true,
            canBall: true
          }
        ],
        guides: [
          { type: 'cable', from: { x: 205, y: 125 }, to: { x: 1095, y: 360 }, id: 'node1' },
          { type: 'cable', from: { x: 585, y: 120 }, to: { x: 1095, y: 360 }, id: 'node2' },
          { type: 'cable', from: { x: 585, y: 590 }, to: { x: 1095, y: 360 }, id: 'node3' }
        ],
        enemies: [
          {
            id: 'drone1',
            kind: 'drone',
            x: 390,
            y: 255,
            r: 17,
            hp: 40,
            maxHp: 40,
            armor: 0,
            speed: 105,
            patrol: [{ x: 220, y: 255 }, { x: 920, y: 255 }],
            coneRange: 215,
            coneHalfAngle: 0.42,
            sweepAngle: 0,
            fireCooldown: 0.9,
            alertRadius: 215
          },
          {
            id: 'drone2',
            kind: 'drone',
            x: 780,
            y: 465,
            r: 17,
            hp: 40,
            maxHp: 40,
            armor: 0,
            speed: 105,
            patrol: [{ x: 920, y: 465 }, { x: 220, y: 465 }],
            coneRange: 215,
            coneHalfAngle: 0.42,
            sweepAngle: Math.PI,
            fireCooldown: 0.9,
            alertRadius: 215
          },
          {
            id: 'guard_con',
            kind: 'caddie',
            x: 960,
            y: 220,
            r: 17,
            hp: 55,
            maxHp: 55,
            armor: 2,
            speed: 82,
            patrol: [{ x: 960, y: 150 }, { x: 960, y: 560 }],
            fireCooldown: 1.5,
            alertRadius: 230
          }
        ],
        comms: {
          sender: 'INTERCEPT // JULIET (C ApUl@s) & ROMEO (M12GUIs)',
          text: '"Tybalt planted a kill-switch in the Penthouse Server Crypt—he\'s burning BOTH families tonight! Unlock the Back Nine Elevator!"'
        }
      };
    }

    if (roomNum === 3) {
      return {
        num: 3,
        name: 'ROOM 3/5 — BACK NINE GAUNTLET',
        subtitle: 'The Back Nine Gauntlet',
        theme: 'rain',
        spawn: { x: 95, y: 365 },
        objectiveText: 'Activate 2 Override Terminals (0/2) — Hack Valves to Freeze Lanes',
        exitObjectiveText: 'Vault Elevator Live! Step In for Penthouse 3D Uplink',
        exit: { x: 1095, y: 360, r: 44, label: 'VAULT ELEVATOR', unlocked: false },
        walls: [
          ...makePerimeter(),
          // Hedge Maze Alcove (upper-left with trick-shot bank corridor into Override A)
          { x: 165, y: 245, w: 185, h: 22, style: 'hedge' },
          { x: 350, y: 155, w: 22, h: 112, style: 'hedge' },
          { x: 165, y: 145, w: 22, h: 100, style: 'hedge' },
          // Driving range bay dividers
          { x: 190, y: 470, w: 145, h: 22, style: 'hedge' },
          { x: 585, y: 295, w: 95, h: 24, style: 'iron' },
          { x: 890, y: 245, w: 95, h: 24, style: 'iron' }
        ],
        sandTraps: [
          { x: 255, y: 560, rx: 95, ry: 42 }
        ],
        waterLanes: [
          { x: 465, y: 74, w: 72, h: 566, phaseOffset: 0 },
          { x: 760, y: 74, w: 72, h: 566, phaseOffset: 2.2 }
        ],
        lanesFrozenTimer: 0,
        interactables: [
          {
            id: 'overrideA',
            type: 'override',
            x: 265,
            y: 168,
            r: 22,
            label: 'OVERRIDE A',
            active: false,
            canHack: true,
            canBall: true
          },
          {
            id: 'overrideB',
            type: 'override',
            x: 945,
            y: 540,
            r: 22,
            label: 'OVERRIDE B',
            active: false,
            canHack: true,
            canBall: true
          },
          {
            id: 'valve1',
            type: 'valve',
            x: 410,
            y: 445,
            r: 20,
            label: 'SPRINKLER VALVE [HACK]',
            active: false,
            canHack: true,
            canBall: false
          },
          {
            id: 'valve2',
            type: 'valve',
            x: 705,
            y: 155,
            r: 20,
            label: 'SPRINKLER VALVE [HACK]',
            active: false,
            canHack: true,
            canBall: false
          }
        ],
        guides: [
          { type: 'bankHint', points: [{ x: 395, y: 168 }, { x: 330, y: 74 }, { x: 265, y: 168 }], color: 'rgba(0, 245, 155, 0.38)' },
          { type: 'cable', from: { x: 265, y: 168 }, to: { x: 1095, y: 360 }, id: 'overrideA' },
          { type: 'cable', from: { x: 945, y: 540 }, to: { x: 1095, y: 360 }, id: 'overrideB' }
        ],
        enemies: [
          {
            id: 'cart1',
            kind: 'cart',
            x: 635,
            y: 145,
            r: 22,
            hp: 75,
            maxHp: 75,
            armor: 3,
            speed: 118,
            patrol: [{ x: 635, y: 135 }, { x: 635, y: 575 }],
            fireCooldown: 1.4,
            alertRadius: 270
          },
          {
            id: 'cart2',
            kind: 'cart',
            x: 940,
            y: 450,
            r: 22,
            hp: 75,
            maxHp: 75,
            armor: 3,
            speed: 115,
            patrol: [{ x: 940, y: 135 }, { x: 940, y: 560 }],
            fireCooldown: 1.5,
            alertRadius: 270
          },
          {
            id: 'turret_r3',
            kind: 'turret',
            x: 410,
            y: 255,
            r: 15,
            hp: 45,
            maxHp: 45,
            armor: 1,
            speed: 0,
            fireCooldown: 1.6,
            alertRadius: 255
          }
        ],
        comms: {
          sender: 'CYBERDECK // BACK NINE RANGE',
          text: 'Electric sprinkler lanes surging! Hack Sprinkler Valves to freeze lanes & stall armored carts. Bank or hack both Override Terminals!'
        }
      };
    }

    // Room 5: The 18th Hole Escape
    return {
      num: 5,
      name: 'ROOM 5/5 — 18TH HOLE ESCAPE',
      subtitle: 'The 18th Hole Escape',
      theme: 'escape',
      spawn: { x: 185, y: 360 },
      objectiveText: 'Sprint to the Green & SINK 1 PUTT into the 18th Hole Flag!',
      exitObjectiveText: 'FORCEFIELD DOWN! Extracting on Skiff...',
      greenZone: { x: 945, y: 360, rx: 120, ry: 175 },
      holeFlag: { x: 955, y: 360, r: 26, sunk: false },
      skiff: { x: 1110, y: 360, forcefield: true },
      walls: [
        ...makePerimeter(),
        // Fairway cover barriers for tactical weaving & bank shots
        { x: 350, y: 185, w: 26, h: 120, style: 'iron' },
        { x: 350, y: 415, w: 26, h: 120, style: 'iron' },
        { x: 615, y: 270, w: 30, h: 180, style: 'booth' },
        { x: 780, y: 120, w: 26, h: 115, style: 'iron' },
        { x: 780, y: 485, w: 26, h: 115, style: 'iron' }
      ],
      sandTraps: [
        { x: 495, y: 165, rx: 75, ry: 44 },
        { x: 495, y: 550, rx: 75, ry: 44 },
        { x: 775, y: 360, rx: 52, ry: 68 }
      ],
      interactables: [],
      guides: [
        { type: 'arrowPath', points: [{ x: 230, y: 360 }, { x: 490, y: 360 }, { x: 740, y: 235 }, { x: 955, y: 360 }] }
      ],
      spawnTimer: 3.5,
      enemies: [
        {
          id: 'chase1',
          kind: 'drone',
          x: 75,
          y: 230,
          r: 17,
          hp: 45,
          maxHp: 45,
          armor: 0,
          speed: 132,
          pursuer: true,
          fireCooldown: 1.2,
          alertRadius: 900
        },
        {
          id: 'chase2',
          kind: 'drone',
          x: 75,
          y: 490,
          r: 17,
          hp: 45,
          maxHp: 45,
          armor: 0,
          speed: 128,
          pursuer: true,
          fireCooldown: 1.35,
          alertRadius: 900
        },
        {
          id: 'bollard_e1',
          kind: 'turret',
          x: 690,
          y: 165,
          r: 15,
          hp: 40,
          maxHp: 40,
          armor: 1,
          speed: 0,
          fireCooldown: 1.5,
          alertRadius: 270
        },
        {
          id: 'bollard_e2',
          kind: 'turret',
          x: 690,
          y: 555,
          r: 15,
          hp: 40,
          maxHp: 40,
          armor: 1,
          speed: 0,
          fireCooldown: 1.5,
          alertRadius: 270
        }
      ],
      comms: {
        sender: 'ROMEO & JULIET // EXTRACTION SKIFF',
        text: '"Drones are right behind you! Reach the 18th green and sink ONE Smart-Ball into the glowing flag cup to drop our skiff forcefield!"'
      }
    };
  }

  window.Verona.WORLD_W = WORLD_W;
  window.Verona.WORLD_H = WORLD_H;
  window.Verona.UPGRADES_BY_ROOM = UPGRADES_BY_ROOM;
  window.Verona.buildRoom = buildRoom;
})();
