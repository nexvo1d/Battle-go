# هروب القصر — Palace Escape

لعبة منصات سينمائية ثنائية الأبعاد للهاتف والكمبيوتر، بخمس مراحل، تعمل في المتصفح وتُثبَّت كتطبيق (PWA) وتعمل دون اتصال بعد أول تحميل.
A cinematic 2D platformer for phones and PCs: five levels, touch and keyboard, Arabic and English, offline after the first load.

Everything (characters, art, sounds, music, levels) is original and generated in code: there are no image or sound files to download.

## Run it

Needs Node.js 20 or newer.

```bash
npm install
npm run dev        # dev server; open the printed URL (also on your phone over the same Wi-Fi)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
npm test           # unit tests + a bot that plays all five levels to the end
npm run e2e        # browser checks (needs `npm run preview` running and Playwright installed)
```

## Put it online (static hosting)

`npm run build`, then upload the **contents of `dist/`** to any static host:

- **GitHub Pages**: push `dist/` to a `gh-pages` branch (or use a Pages workflow) and enable Pages.
- **Netlify / Cloudflare Pages**: drag and drop the `dist` folder, or set build command `npm run build` and output folder `dist`.

Paths are relative (`base: './'`), so it works from a sub-folder too. The site must be served over **HTTPS** for offline mode and "Add to Home Screen" to work.

## Controls

| Action | Touch | Keyboard |
|---|---|---|
| Move | ◀ ▶ (hold to run) | ← → / A D |
| Jump / climb | ⤒ | ↑ / W / Space |
| Crouch / let go of a ledge | ▼ | ↓ / S |
| Attack | ⚔ | X / J |
| Parry (in a fight) / careful step | 🛡 / 👣 | Z / K / Shift |
| Pause | ⏸ | P / Esc |

Button size and opacity, language, sound, music and screen shake are in Settings.

## Project layout

```
src/config.ts         all tuning: speeds, gravity, jump distances, ledge-grab margins, combat timing, trap cycles
src/sim/              the game rules, no graphics (deterministic, fixed 1/120 s steps)
  grid.ts             tile collisions (no tunnelling at any frame rate)
  player.ts           hero state machine: idle walk run crouch jump fall hang climb combat hurt dead
  guard.ts            guard AI: wait watch approach attack block hurt dead (line of sight, no walking into pits)
  combat.ts           windup / strike / recovery, reach, parry window, invulnerability
  traps.ts            loose floors, spikes, slicers, gates, doors, pressure plates
  world.ts            one level in play: items, checkpoints, respawn, events
src/levels/           level1.ts … level5.ts (data), parse.ts (map reader + validation)
src/game/             Phaser scene, procedural pixel art (art.ts, pose.ts)
src/ui/               HTML menus/HUD (ui.ts), touch + keyboard (controls.ts), texts ar/en (i18n.ts)
src/core/             save.ts (local save, survives corrupted data), audio.ts (synthesised sound)
public/               manifest, service worker (offline), icons
tests/                mechanics tests, save tests, and a bot that finishes every level
e2e/                  Playwright browser checks (desktop + phone sizes, multi-touch, rotate, background)
```

## Editing levels

Each level is a file in `src/levels/` with a `map` (array of equal-length strings, one character per 16 px tile) and a `legend` for the objects that need settings. Floors are normally 4 rows apart (1 stone row + 3 rows of air): that is what the jumps are tuned for.

| Char | Meaning |
|---|---|
| `#` | stone (solid) |
| space | air |
| `@` | hero start |
| `X` | exit door (put it on the floor) |
| `C` | checkpoint (heals, saves) |
| `L` | loose floor (shakes, then falls) |
| `^` | spikes (default timing) |
| `!` | potion (+1 heart) · `+` big flask (+1 max heart) |
| `k` | key · `D` locked door (needs a key) |
| `s` | sword |
| `g` `f` `B` | guard: normal, fast, boss |

Anything else is defined in the level's `legend`, for example:

```ts
legend: {
  p: { type: 'plate', gates: ['A'] },          // pressure plate that opens gate A for good
  q: { type: 'plate', gates: ['B'], hold: 5 }, // opens gate B for 5 seconds
  A: { type: 'gate', id: 'A' },                // a gate (grows down from this tile to the floor)
  G: { type: 'gate', id: 'B' },
  a: { type: 'hint', id: 'move' },             // a tutorial hint shown when the hero walks past
  v: { type: 'slicer', offset: 0.7 },          // blade with its own timing
  h: { type: 'guard', kind: 'fast', face: -1 },
}
```

Legend entries win over the built-in characters. The parser refuses a map with no start, no exit, an unknown character or a plate pointing at a missing gate, and `npm test` lists the error. After changing a level, update its scripted solution in `tests/solutions.ts` so the bot proves it can still be finished. Level order is in `src/levels/index.ts`.

## What was tested

- `npm test`: 39 tests. Movement at very low frame rates and at 30 vs 144 fps (no falling through floors or walls), jump distances, coyote time and jump buffer, ledge grab/climb near corners and blocked climbs, fall damage, crouch passages, every trap, gates never crushing, keys/doors, checkpoint respawn, combat timing and parries, guard sight through walls and pits, corrupted saves. A bot plays all five levels in a row to the ending.
- `npm run e2e` in headless Chromium (Playwright) at 1366×860, 1024×768 and phone sizes 844×390, 667×375, 932×430, 800×360: menus, pause, death and retry, level change, save and Continue after reload, English switch, corrupted save, multi-touch (run + jump together), finger lift and touch cancel, going to background and back, portrait → landscape.

**Not tested**: real phones (iPhone Safari, Android Chrome) and real touch hardware; whether the sound actually sounds good; "Add to Home Screen" and offline mode on a device. These need a try on a real phone.
