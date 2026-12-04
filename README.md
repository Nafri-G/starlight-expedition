# starlight-expedition

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Nafri-G/starlight-expedition/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Nafri-G/starlight-expedition/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Umbra Telegraph** — a short noncombat space exploration game. Pilot a fork-nosed
survey tug through one hand-drawn planetary system, scan signals inside the
planets' eclipse shadows, and reconstruct an evacuation pilot's last route.
Every scan changes the chart: a finding opens a new lane or reveals a
fallback, and the puzzle is how the signal changes the way home.

Start at Harbor with 42 Fuel and 96 mission seconds. Scan one of Milkglass or
Kiln (always open), then Sable and Far Umbra inside their shadow windows, and
transmit the three seals back at Harbor. Lantern hides a reserve-cell pod
(+10 Fuel) for the longer outer route. Fuel and time make every leg a decision:
the direct route wins at 4 Fuel / 43s, the outer route at 16 Fuel / 23s. Run
out of fuel and the one-use tow drags you home; run out of time and the
expedition ends.

## Run it

```sh
node serve.ts
```

Then open http://127.0.0.1:8080/ in desktop Chrome. No build step, no network,
no dependencies — every file the game loads lives under `game/`.

## Controls

- Click a named site (or Tab to a site button, Enter to select) to preview a leg
- Space — launch the previewed leg (a departure below the known return cost asks twice)
- E — scan (only inside a site's shadow window)
- W — wait for the next shadow opening (costs time, never fuel)
- Arrow keys — cycle the site selection
- Enter — transmit the three seals at Harbor
- R — restart (asks once while a run is live)

## Files

- `game/` — the playable game: `index.html`, `style.css`, `src/` (config, world,
  ship, scan, log, expedition, render, main)
- `screenshots/` — three 1280×480 JPEGs captured from live play
- `main.ts` — the Node 22 entrypoint: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` with the kit's `buildDossier`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
- `serve.ts` — loopback static server for local play
- `tools/playtest.mjs` — the Chromium playtest (both routes, tow, time-loss,
  invalid actions, viewports) and screenshot capture

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
