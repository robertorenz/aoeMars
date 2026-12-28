# Ares Dominion

A real-time strategy game about conquering Mars, in the tradition of the classic age-building RTS games.
Gather resources, raise a base, advance through four ages, and take the planet from whoever is already there.

**Play it now: https://robertorenz.github.io/aoeMars/**

![Terran forces hold their base against the Vorr](docs/battle.jpg)

![The start screen](docs/title.jpg)

## Play locally

Open `index.html` in Chrome, Edge or Firefox. There is nothing to install, no build step and no server.
The game needs WebGL (hardware acceleration), which is on by default.

## The two sides

| | Terran Expedition | The Vorr |
|---|---|---|
| Who | Human astronauts and their machines | Native two-headed beasts |
| Worker | Colonist | Skitterling |
| Anti-heavy infantry | Shock Trooper | Twinmaw |
| Ranged infantry | Marine | Acid Spitter |
| Scout | Scout Rover | Dust Stalker |
| Heavy | Ares Tank | Twin Ravager |
| Siege | Mortar Crawler | Quaker |
| Titan | Titan Walker | Gemini Colossus |
| Strength | Range, towers | Health, speed, melee damage |

## Resources

- **Food**: sunfruit bushes, dunebacks (hunt them), and fields.
- **Wood**: five native tree species in scarlet, orange and yellow.
- **Rock**: for walls, towers and headquarters.
- **Precious metals**: gold, platinum and iridium. The richest veins sit in craters guarded by feral two-headed beasts.

From the second age, headquarters can trade one resource for another.

## How to win

Destroy every rival headquarters, barracks and factory, or build a Terraformer (Vorr: World Heart) and hold it for five minutes.

## Controls

| Input | Action |
|---|---|
| Left click, drag | Select one or many |
| Double-click | Select all of that type on screen |
| Right click | Move, gather, attack, build, repair, or set a gathering point |
| Shift + order | Queue orders |
| Arrow keys, screen edges, middle drag | Scroll |
| Wheel | Zoom |
| Q W E R T / A S D F G / Z X C V B | Command panel buttons |
| A, then click | Attack-move |
| `.` / `,` | Next idle worker / whole army |
| H | Headquarters |
| Shift + 1–9, then 1–9 | Save and recall a group |
| Space | Jump to the last event |
| P / Esc / F1 | Pause / menu / help |

Touch works too: tap to select, tap a target to give the order, drag to scroll, pinch to zoom.

## What is in the game

- Procedural planets: mountain ranges, carved passes, craters and forests. The same planet number always gives the same map.
- Fair starts: every base gets the same resources nearby and a walkable route to every rival.
- 14 trainable units, 12 buildings per side, 16 technologies, four ages.
- Unit counters, armour, high-ground bonus, splash damage, walls and gates, repair, fog of war, dust storms.
- One to three computer rivals at three difficulty levels.
- Autosave every minute, plus manual save.
- All models, textures and sounds are generated in code. There are no image or audio files.

## Code layout

| File | Purpose |
|---|---|
| `js/data.js` | Every balance number: units, buildings, technologies, ages, difficulty. Start here to tune the game. |
| `js/map.js` | Planet generator |
| `js/path.js` | A* pathfinding |
| `js/sim.js` | Game rules, 20 steps a second, no graphics |
| `js/ai.js` | Computer opponent |
| `js/models.js` | All 3D models and their animation |
| `js/render.js` | Three.js renderer, fog of war, particles, picking |
| `js/ui.js` | HUD, input, minimap, dialogs |
| `js/audio.js` | Synthesised sound |
| `js/main.js` | Start screen, game loop, camera, saving |
| `lib/three.min.js` | Three.js r159 (MIT licence) |

## Tests

The simulation runs without a browser, so the tests play complete AI-versus-AI matches:

```
node test/run.js        # maps plus 6 matches, in parallel
node test/run.js 12     # more matches, for balance checks
```

They verify that every map is playable, that no unit or resource count goes wrong, and that a saved match loads back identically.
