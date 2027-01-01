# Ares Dominion

A real-time strategy game about conquering Mars, in the tradition of the classic age-building RTS games.
Gather resources, raise a base, advance through four ages, and take the planet from whoever is already there.

**Play it now: https://robertorenz.github.io/aoeMars/**

![A Helion base fights off a Covenant attack](docs/battle.jpg)

| A dust storm crosses the map | Night, with the solar arrays dark |
|---|---|
| ![A wall of dust reaching a base](docs/storm.jpg) | ![A base lit by its own windows and headlights](docs/night.jpg) |

![The start screen](docs/title.jpg)

## Play locally

Open `index.html` in Chrome, Edge or Firefox. There is nothing to install, no build step and no server.
The game needs WebGL (hardware acceleration), which is on by default.

## The three sides

| | Helion Extraction | Verdant Covenant | The Quorum |
|---|---|---|---|
| Who | A mining megacorp | An eco-cult and its two-headed beasts | Nine machine minds |
| Economy | **Credit**: borrow 200 metals, owe 230. 30% of delivered metals repays it, the rest grows 10% each dawn, and too much debt cuts power | **Living ground**: buildings turn sand green, and it feeds you. Explosions burn it away | **Compute** instead of food: made from spare power, never gathered |
| Best conditions | Night | Inside dust storms | Clear daylight (25% more solar) |
| Worker | Colonist | Skitterling | Servitor |
| Breaker | Shock Trooper | Twinmaw | Splicer |
| Ranged | Marine | Acid Spitter | Needler |
| Scout | Scout Rover | Dust Stalker | Skimmer |
| Heavy | Ares Tank | Twin Ravager | Bulwark |
| Siege | Mortar Crawler | Quaker | Orb Lobber |
| Titan | Titan Walker | Gemini Colossus | Arbiter |
| Super-unit | **Motherlode**: Mass Driver shoots through everything in a line | **Mother Canopy**: Red Wind calls a storm that blinds and heals | **The Ninth Vote**: Fork splits it into five fast shards |
| Also | Trades resources from the start | Barely slowed by dust | Top 30% of health is a shield that recharges |

**What beats what:** breakers beat heavy units and titans, heavy units beat ranged infantry, and ranged infantry beats breakers.
Scouts hunt ranged units and siege, and cut tubes. Siege beats buildings.

## Power and air

- Buildings that touch, or are joined by tubes, share one power network. Drag to draw a tube line, or select a building and press **Connect to the grid**.
- A network short of power feeds life support first, then defences, then production, then research. An unpowered building still works, at 35% speed.
- Solar stops at night and fades in dust. Batteries carry the day's surplus into the night. Reactors run all day, and explode when destroyed.
- Infantry and workers carry two minutes of air, and refill near powered habitats and relays. Without air they move and shoot more slowly.
- Tubes are fragile. Cut one and the base behind it goes dark.

## Sols and storms

A Martian day (sol) lasts four minutes. Night shortens everyone's sight except Helion's.
Dust storms are walls that cross the map: inside one, units see less, infantry slows down and solar power drops.
The minimap shows the storm, and a countdown shows when it reaches your base.

## Resources

- **Food**: sunfruit bushes, dunebacks (hunt them), and fields. The Quorum uses compute instead.
- **Wood**: five native tree species in scarlet, orange and yellow.
- **Rock**: for walls, towers, tubes and headquarters.
- **Precious metals**: gold, platinum and iridium. The richest veins sit in craters guarded by feral two-headed beasts.

From the second age, headquarters can trade one resource for another.

## How to win

Destroy every rival headquarters, barracks and factory, or build your wonder (Terraformer, World Heart or World Engine) and run it for five minutes at full power.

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
| E | Super-unit ability |
| V | Second page of buildings: power and defence |
| `.` / `,` | Next idle worker / whole army |
| H | Headquarters |
| Shift + 1–9, then 1–9 | Save and recall a group |
| Space | Jump to the last event |
| P / M / Esc / F1 | Pause / sound / menu / help |

Touch works too: tap to select, tap a target to give the order, drag to scroll, pinch to zoom.

## What is in the game

- Procedural planets: mountain ranges, carved passes, craters and forests. The same planet number always gives the same map.
- Fair starts: every base gets the same resources nearby and a walkable route to every rival.
- 24 trainable units including three super-units, up to 17 buildings per side, 16 technologies, four ages.
- Unit counters, armour, high-ground bonus, splash damage, walls and gates, repair, fog of war.
- Mars gravity for debris, scorch marks that stay, shield ripples, flickering brownouts, camera shake that fades with distance.
- Spoken unit lines with subtitles, using only voices installed on your computer. Both can be turned off in the menu.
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
| `js/atmos.js` | Day, night and dust storms |
| `js/grid.js` | Power networks, air, and automatic tube routing |
| `js/ai.js` | Computer opponent |
| `js/models.js`, `js/models2.js` | All 3D models and their animation |
| `js/render.js` | Three.js renderer, fog of war, particles, picking |
| `js/ui.js` | HUD, input, minimap, dialogs |
| `js/audio.js` | Synthesised sound |
| `js/voice.js` | Unit lines and subtitles |
| `js/main.js` | Start screen, game loop, camera, saving |
| `lib/three.min.js` | Three.js r159 (MIT licence) |

## Tests

The simulation runs without a browser, so the tests play complete AI-versus-AI matches:

```
node test/run.js        # rules, counters, maps and 7 matches, in parallel
node test/run.js 12     # more matches, for balance checks
```

`test/systems.test.js` checks weather, the grid, each economy, every ability, and that all 27 counter pairings hold at two army sizes.
`test/sim.test.js` checks that every map is playable, that no unit or resource count goes wrong, and that a saved match loads back identically.
