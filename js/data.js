/* All balance data: factions, ages, units, buildings, technologies.
   Change numbers here; nothing else in the game hard-codes them. */
(function (M) {
  'use strict';

  M.RES = ['food', 'wood', 'rock', 'metal'];
  M.RES_NAME = { food: 'Food', wood: 'Wood', rock: 'Rock', metal: 'Precious metals' };
  M.START = { food: 200, wood: 220, rock: 120, metal: 100 };
  M.POP_MAX = 120;

  /* Team colours. The first is always the human player. */
  M.COLORS = [
    { name: 'Teal', hex: 0x12b5ab, css: '#12b5ab' },
    { name: 'Crimson', hex: 0xd8232f, css: '#d8232f' },
    { name: 'Gold', hex: 0xf4c020, css: '#f4c020' },
    { name: 'Azure', hex: 0x2f7fe6, css: '#2f7fe6' }
  ];

  M.FACTIONS = {
    terra: {
      name: 'Terran Expedition', short: 'Terrans', worker: 'colonist', scout: 'rover',
      blurb: 'Astronauts, rovers and war machines. Longer range and tougher towers.',
      ages: ['Landing Age', 'Outpost Age', 'Colony Age', 'Dominion Age']
    },
    vorr: {
      name: 'The Vorr', short: 'Vorr', worker: 'skitter', scout: 'stalker',
      blurb: 'Native two-headed beasts. More health, more speed, brutal up close.',
      ages: ['Waking Age', 'Brood Age', 'Swarm Age', 'Dominion Age']
    }
  };

  /* Cost and time to ENTER each age. */
  M.AGES = [
    null,
    { cost: { food: 400 }, time: 50 },
    { cost: { food: 700, metal: 200 }, time: 65 },
    { cost: { food: 900, metal: 600 }, time: 80 }
  ];

  /* Units.
     spd tiles/s | rng 0 = melee | rof seconds between hits | arm vs melee, prc vs ranged
     bonus: extra damage against a class | at: building role that trains it */
  M.UNITS = {
    /* ---- Terran Expedition ---- */
    colonist: { f: 'terra', role: 'worker', name: 'Colonist', at: 'hq', age: 0, cost: { food: 50 }, time: 12, hp: 40, spd: 1.75, atk: 3, rng: 0, rof: 1.3, arm: 0, prc: 0, sight: 6, pop: 1, r: .26, h: 1.0, cls: ['infantry', 'worker'], desc: 'Gathers resources, builds and repairs.' },
    trooper: { f: 'terra', role: 'melee', name: 'Shock Trooper', at: 'barracks', age: 0, cost: { food: 55, wood: 20 }, time: 14, hp: 75, spd: 1.8, atk: 8, rng: 0, rof: 1.2, arm: 1, prc: 1, sight: 6, pop: 1, r: .3, h: 1.1, cls: ['infantry'], bonus: { heavy: 14, titan: 12, building: 3 }, desc: 'Plasma lance. Strong against vehicles and large beasts.' },
    marine: { f: 'terra', role: 'ranged', name: 'Marine', at: 'barracks', age: 1, cost: { wood: 25, metal: 40 }, time: 15, hp: 42, spd: 1.8, atk: 6, rng: 5.5, rof: 1.4, arm: 0, prc: 0, sight: 8, pop: 1, r: .27, h: 1.0, cls: ['infantry', 'ranged'], bonus: { infantry: 2 }, proj: 'laser', desc: 'Laser rifle. Cuts down infantry from a distance.' },
    rover: { f: 'terra', role: 'scout', name: 'Scout Rover', at: 'factory', age: 1, cost: { food: 80, wood: 20 }, time: 15, hp: 85, spd: 3.4, atk: 6, rng: 0, rof: 1.2, arm: 0, prc: 2, sight: 10, pop: 1, r: .42, h: .8, cls: ['light', 'machine'], bonus: { ranged: 7, siege: 14, worker: 2 }, desc: 'Fast six-wheeler. Explores, and hunts ranged units and siege.' },
    tank: { f: 'terra', role: 'heavy', name: 'Ares Tank', at: 'factory', age: 2, cost: { food: 70, metal: 85 }, time: 22, hp: 170, spd: 2.2, atk: 15, rng: 4, rof: 1.7, arm: 2, prc: 3, sight: 7, pop: 2, r: .55, h: 1.0, cls: ['heavy', 'machine'], bonus: { ranged: 4, building: 6 }, proj: 'shell', desc: 'Armoured backbone of the expedition. Fears plasma lances.' },
    mortar: { f: 'terra', role: 'siege', name: 'Mortar Crawler', at: 'factory', age: 2, cost: { wood: 160, metal: 110 }, time: 28, hp: 75, spd: 1.35, atk: 34, rng: 9.5, minR: 2.5, rof: 4.2, arm: 0, prc: 5, sight: 9, pop: 3, r: .55, h: 1.1, cls: ['siege', 'machine'], bonus: { building: 95 }, proj: 'bomb', splash: 1.4, blast: 1, desc: 'Long-range siege. Levels buildings; helpless up close.' },
    mech: { f: 'terra', role: 'titan', name: 'Titan Walker', at: 'factory', age: 3, cost: { food: 200, metal: 240 }, time: 36, hp: 430, spd: 1.55, atk: 26, rng: 5, rof: 1.3, arm: 3, prc: 4, sight: 9, pop: 4, r: .75, h: 2.6, cls: ['titan', 'machine'], bonus: { building: 18 }, proj: 'shell', splash: .8, desc: 'Towering bipedal war machine with twin cannons.' },

    /* ---- The Vorr ---- */
    skitter: { f: 'vorr', role: 'worker', name: 'Skitterling', at: 'hq', age: 0, cost: { food: 50 }, time: 12, hp: 42, spd: 1.85, atk: 3, rng: 0, rof: 1.3, arm: 0, prc: 0, sight: 6, pop: 1, r: .26, h: .7, cls: ['infantry', 'worker'], desc: 'Six-legged gatherer. Harvests, builds and mends.' },
    twinmaw: { f: 'vorr', role: 'melee', name: 'Twinmaw', at: 'barracks', age: 0, cost: { food: 65, wood: 15 }, time: 15, hp: 92, spd: 1.9, atk: 8, rng: 0, rof: 1.2, arm: 1, prc: 0, sight: 6, pop: 1, r: .32, h: 1.25, cls: ['infantry'], bonus: { heavy: 12, titan: 12, building: 3 }, desc: 'Two-headed brute. One head bites while the other watches.' },
    spitter: { f: 'vorr', role: 'ranged', name: 'Acid Spitter', at: 'barracks', age: 1, cost: { wood: 30, metal: 35 }, time: 15, hp: 48, spd: 1.8, atk: 6.5, rng: 5, rof: 1.5, arm: 0, prc: 0, sight: 8, pop: 1, r: .29, h: .95, cls: ['infantry', 'ranged'], bonus: { infantry: 2 }, proj: 'acid', desc: 'Lobs corrosive bile. Melts infantry from a distance.' },
    stalker: { f: 'vorr', role: 'scout', name: 'Dust Stalker', at: 'factory', age: 1, cost: { food: 85, wood: 10 }, time: 15, hp: 88, spd: 3.6, atk: 6, rng: 0, rof: 1.1, arm: 0, prc: 2, sight: 10, pop: 1, r: .4, h: .8, cls: ['light', 'beast'], bonus: { ranged: 7, siege: 14, worker: 2 }, desc: 'Lean pack hunter. Explores, and runs down ranged units and siege.' },
    ravager: { f: 'vorr', role: 'heavy', name: 'Twin Ravager', at: 'factory', age: 2, cost: { food: 90, metal: 70 }, time: 22, hp: 215, spd: 2.6, atk: 15, rng: 0, rof: 1.4, arm: 2, prc: 3, sight: 7, pop: 2, r: .55, h: 1.25, cls: ['heavy', 'beast'], bonus: { ranged: 5, building: 7 }, desc: 'Two-headed charger with plated hide. Fears lances and claws.' },
    quaker: { f: 'vorr', role: 'siege', name: 'Quaker', at: 'factory', age: 2, cost: { wood: 150, metal: 115 }, time: 28, hp: 95, spd: 1.4, atk: 32, rng: 9, minR: 2.5, rof: 4.2, arm: 0, prc: 5, sight: 9, pop: 3, r: .58, h: 1.2, cls: ['siege', 'beast'], bonus: { building: 95 }, proj: 'boulder', splash: 1.4, blast: 1, desc: 'Hurls molten boulders over mountains. Helpless up close.' },
    gemini: { f: 'vorr', role: 'titan', name: 'Gemini Colossus', at: 'factory', age: 3, cost: { food: 260, metal: 200 }, time: 36, hp: 560, spd: 1.7, atk: 30, rng: 0, rof: 1.5, arm: 3, prc: 4, sight: 9, pop: 4, r: .8, h: 2.7, cls: ['titan', 'beast'], bonus: { building: 22 }, splash: 1.3, desc: 'Ancient two-headed giant. Each blow shakes everything nearby.' },

    /* ---- Wildlife ---- */
    duneback: { f: 'wild', role: 'prey', name: 'Duneback', age: 0, hp: 26, spd: 1.5, atk: 0, rng: 0, rof: 9, arm: 0, prc: 0, sight: 4, pop: 0, r: .4, h: .8, cls: ['beast'], food: 150, desc: 'Docile grazer. Send workers to hunt it for food.' },
    feral: { f: 'wild', role: 'guard', name: 'Feral Twinmaw', age: 0, hp: 85, spd: 2.0, atk: 7, rng: 0, rof: 1.3, arm: 0, prc: 0, sight: 5, pop: 0, r: .34, h: 1.25, cls: ['infantry', 'beast'], loot: 40, desc: 'Wild two-headed predator guarding precious metals. Drops metals when slain.' }
  };

  /* Buildings are shared roles; each faction has its own name and model. */
  M.BUILDINGS = {
    house: { name: { terra: 'Habitat Dome', vorr: 'Burrow' }, size: 2, hp: 550, cost: { wood: 35 }, time: 14, age: 0, pop: 8, sight: 4, h: 1.2, desc: 'Raises your population limit by 8.' },
    depot: { name: { terra: 'Extraction Depot', vorr: 'Gullet Pit' }, size: 2, hp: 600, cost: { wood: 80 }, time: 16, age: 0, sight: 5, h: 1.3, drop: ['wood', 'rock', 'metal'], desc: 'Drop-off for wood, rock and precious metals. Place it beside the resource.' },
    bio: { name: { terra: 'Bio Lab', vorr: 'Spore Garden' }, size: 2, hp: 600, cost: { wood: 80 }, time: 16, age: 0, sight: 5, h: 1.3, drop: ['food'], desc: 'Drop-off for food, with crop research. Place it beside fruit or fields.' },
    farm: { name: { terra: 'Hydroponic Field', vorr: 'Fungus Bed' }, size: 2, hp: 200, cost: { wood: 55 }, time: 9, age: 0, sight: 2, h: .4, flat: 1, food: 260, reseed: 40, desc: 'Endless food for one worker. Replants itself for 40 wood.' },
    barracks: { name: { terra: 'Barracks', vorr: 'Spawning Pit' }, size: 3, hp: 1200, cost: { wood: 150 }, time: 28, age: 0, sight: 6, h: 1.6, desc: 'Trains infantry and ranged troops.' },
    factory: { name: { terra: 'Vehicle Bay', vorr: 'Beast Den' }, size: 3, hp: 1300, cost: { wood: 160, rock: 40 }, time: 32, age: 1, sight: 6, h: 2.2, desc: 'Produces scouts, heavy units, siege and titans.' },
    lab: { name: { terra: 'Research Lab', vorr: 'Mind Shrine' }, size: 3, hp: 1000, cost: { wood: 120, metal: 60 }, time: 28, age: 1, sight: 6, h: 2.2, desc: 'Researches weapons, armour and engines.' },
    tower: { name: { terra: 'Sentry Turret', vorr: 'Spine Tower' }, size: 1, hp: 950, cost: { wood: 40, rock: 110 }, time: 26, age: 1, sight: 9, h: 2.3, atk: 9, rng: 7.5, rof: 1.3, proj: 'laser', bonus: { light: 3 }, desc: 'Automated defence. Fires on any enemy in range.' },
    wall: { name: { terra: 'Barrier Wall', vorr: 'Tusk Wall' }, size: 1, hp: 800, cost: { rock: 6 }, time: 5, age: 0, sight: 2, h: 1, desc: 'Drag to draw a line of wall. Close off mountain passes.' },
    gate: { name: { terra: 'Laser Gate', vorr: 'Membrane Gate' }, size: 1, hp: 900, cost: { rock: 25 }, time: 8, age: 0, sight: 3, h: 1.4, desc: 'Lets your own units through a wall and nobody else.' },
    hq: { name: { terra: 'Command Lander', vorr: 'Hive Heart' }, size: 4, hp: 2600, cost: { wood: 320, rock: 200 }, time: 70, age: 2, pop: 10, sight: 10, h: 3.2, drop: ['food', 'wood', 'rock', 'metal'], atk: 8, rng: 6.5, rof: 1.5, proj: 'laser', desc: 'Trains workers, advances the age, accepts every resource.' },
    wonder: { name: { terra: 'Terraformer', vorr: 'World Heart' }, size: 5, hp: 5000, cost: { wood: 900, rock: 700, metal: 900 }, time: 150, age: 3, sight: 10, h: 6, desc: 'Hold it for five minutes to claim Mars and win the game.' }
  };
  M.BUILD_ORDER = ['house', 'depot', 'bio', 'farm', 'barracks', 'factory', 'lab', 'tower', 'wall', 'gate', 'hq', 'wonder'];
  M.BUILD_ARM = { arm: 1, prc: 5 };
  M.WONDER_TIME = 300;

  /* Technologies. fx receives the team's modifier record. */
  M.TECHS = {
    suits: { at: 'hq', age: 0, icon: 'boot', cost: { food: 75, wood: 50 }, time: 25, name: { terra: 'Cargo Exosuits', vorr: 'Stronger Mandibles' }, desc: 'Workers carry 5 more and move 10% faster.', fx: m => { m.carry += 5; m.workerSpd *= 1.1; } },
    saws: { at: 'depot', age: 0, icon: 'saw', cost: { food: 100, wood: 50 }, time: 25, name: { terra: 'Plasma Saws', vorr: 'Serrated Claws' }, desc: 'Gather wood 20% faster.', fx: m => { m.g.wood *= 1.2; } },
    drills: { at: 'depot', age: 1, icon: 'drill', cost: { food: 120, wood: 80 }, time: 28, name: { terra: 'Core Drills', vorr: 'Acid Glands' }, desc: 'Mine rock and precious metals 20% faster.', fx: m => { m.g.rock *= 1.2; m.g.metal *= 1.2; } },
    saws2: { at: 'depot', age: 2, req: 'saws', icon: 'saw', cost: { food: 180, wood: 120 }, time: 35, name: { terra: 'Fusion Cutters', vorr: 'Razor Forelimbs' }, desc: 'Gather wood a further 20% faster.', fx: m => { m.g.wood *= 1.2; } },
    drills2: { at: 'depot', age: 2, req: 'drills', icon: 'drill', cost: { food: 220, wood: 150 }, time: 35, name: { terra: 'Deep Core Lasers', vorr: 'Molten Bile' }, desc: 'Mine rock and precious metals a further 20% faster.', fx: m => { m.g.rock *= 1.2; m.g.metal *= 1.2; } },
    crops: { at: 'bio', age: 0, icon: 'leaf', cost: { food: 60, wood: 80 }, time: 25, name: { terra: 'Gene-Spliced Crops', vorr: 'Rich Spores' }, desc: 'Fields hold 120 more food. Gather food 10% faster.', fx: m => { m.farm += 120; m.g.food *= 1.1; } },
    crops2: { at: 'bio', age: 2, req: 'crops', icon: 'leaf', cost: { food: 150, wood: 160 }, time: 35, name: { terra: 'Orbital Sunlamps', vorr: 'Glowing Mycelium' }, desc: 'Fields hold 180 more food. Gather food 15% faster.', fx: m => { m.farm += 180; m.g.food *= 1.15; } },
    weapons1: { at: 'lab', age: 1, icon: 'blade', cost: { food: 150, metal: 50 }, time: 35, name: { terra: 'Focused Optics', vorr: 'Sharpened Fangs' }, desc: 'All combat units deal 15% more damage.', fx: m => { m.atk += .15; } },
    armor1: { at: 'lab', age: 1, icon: 'shield', cost: { food: 120, metal: 60 }, time: 35, name: { terra: 'Ceramic Plating', vorr: 'Thick Hide' }, desc: 'All combat units gain +1 armour.', fx: m => { m.arm += 1; } },
    towers: { at: 'lab', age: 1, icon: 'target', cost: { wood: 120, rock: 100 }, time: 35, name: { terra: 'Targeting Grid', vorr: 'Watching Eyes' }, desc: 'Towers and headquarters gain +4 damage and +1 range.', fx: m => { m.towerAtk += 4; m.towerRng += 1; } },
    weapons2: { at: 'lab', age: 2, req: 'weapons1', icon: 'blade', cost: { food: 250, metal: 150 }, time: 45, name: { terra: 'Pulse Capacitors', vorr: 'Venom Sacs' }, desc: 'All combat units deal a further 15% damage.', fx: m => { m.atk += .15; } },
    armor2: { at: 'lab', age: 2, req: 'armor1', icon: 'shield', cost: { food: 220, metal: 170 }, time: 45, name: { terra: 'Reactive Armour', vorr: 'Stone Scales' }, desc: 'All combat units gain a further +1 armour.', fx: m => { m.arm += 1; } },
    range: { at: 'lab', age: 2, icon: 'range', cost: { wood: 200, metal: 120 }, time: 40, name: { terra: 'Long Barrels', vorr: 'Pressure Glands' }, desc: 'Ranged and siege units gain +1 range.', fx: m => { m.rng += 1; } },
    engines: { at: 'lab', age: 2, icon: 'gauge', cost: { food: 200, metal: 120 }, time: 40, name: { terra: 'Fusion Reactors', vorr: 'Adrenal Surge' }, desc: 'Scouts, heavy units, siege and titans move 15% faster.', fx: m => { m.bigSpd *= 1.15; } },
    weapons3: { at: 'lab', age: 3, req: 'weapons2', icon: 'blade', cost: { food: 400, metal: 300 }, time: 55, name: { terra: 'Antimatter Rounds', vorr: 'Living Fire' }, desc: 'All combat units deal a further 20% damage.', fx: m => { m.atk += .2; } },
    armor3: { at: 'lab', age: 3, req: 'armor2', icon: 'shield', cost: { food: 380, metal: 320 }, time: 55, name: { terra: 'Phase Shields', vorr: 'Iridium Carapace' }, desc: 'All combat units gain a further +2 armour.', fx: m => { m.arm += 2; } }
  };

  /* Resource nodes. rate = units gathered per second by one worker. */
  M.NODES = {
    tree: { res: 'wood', amt: 120, rate: .68, name: 'Martian tree' },
    fruit: { res: 'food', amt: 160, rate: .76, name: 'Sunfruit bush' },
    rock: { res: 'rock', amt: 380, rate: .62, name: 'Rock outcrop' },
    metal: { res: 'metal', amt: 650, rate: .62, name: 'Precious metal vein' },
    carcass: { res: 'food', amt: 150, rate: .95, name: 'Duneback carcass' }
  };
  M.FARM_RATE = .64;

  /* Exchange at headquarters, from the second age. */
  M.TRADES = [
    { id: 'mf', give: 'metal', n: 100, get: 'food', m: 85 }, { id: 'mw', give: 'metal', n: 100, get: 'wood', m: 85 },
    { id: 'rm', give: 'rock', n: 100, get: 'metal', m: 70 }, { id: 'wm', give: 'wood', n: 100, get: 'metal', m: 60 }
  ];
  M.TREES = [
    { key: 'ember', name: 'Emberwood' }, { key: 'sunspire', name: 'Sunspire' }, { key: 'coral', name: 'Coral fan' },
    { key: 'parasol', name: 'Crimson parasol' }, { key: 'frond', name: 'Flamefrond' }
  ];

  M.LEVELS = {
    easy: { name: 'Easy', gather: .75, workers: 22, wave: 5, grow: 1.25, cap: 12, first: 480, gap: 210, queue: 1, tempo: 1.7 },
    normal: { name: 'Normal', gather: 1, workers: 40, wave: 8, grow: 1.35, cap: 22, first: 360, gap: 150, queue: 1, tempo: 1 },
    hard: { name: 'Hard', gather: 1.2, workers: 54, wave: 10, grow: 1.45, cap: 32, first: 270, gap: 110, queue: 2, tempo: .7 }
  };
  M.SIZES = { small: 76, medium: 100, large: 128 };

  M.costText = c => M.RES.filter(r => c[r]).map(r => `${c[r]} ${M.RES_NAME[r].toLowerCase()}`).join(', ');
})(globalThis.MARS = globalThis.MARS || {});
