[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/2091608355-hub/makefun-survival-dewdrop-hollow/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/2091608355-hub/makefun-survival-dewdrop-hollow/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

# Dewdrop Hollow — a tiny survival tale

You are **Pip**, a small amber fox keeping the last warm valley alive.
Gather by day, build before dark, and survive **3 nights** to see the dawn.

## Play it

Static files only — no server code, no network, no libraries.

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Or open `game/index.html` directly in desktop Chrome.

## Controls

- **WASD / arrow keys** — move Pip
- **Click / Space** — gather the nearest tree, rock, berry bush or grass tuft; attack the nearest creature
- **E** — eat a berry (+28 hunger, +6 health)
- **1–4** — pick a build, then click the ground near Pip to place it
- **P** — pause · **M** — sound on/off · **R** — restart after game over / win

## What is in the game

- **A character** — Pip, an amber fox with a green scarf, drawn in code
- **A day / night world** — a 100-second day cycle: morning, dusk, night with stars and fireflies, then dawn; the sun/moon dial and the clock bar show the time
- **Health and hunger** — both shown as bars at the top left; hunger drains faster at night, starving hurts, eating berries and resting by a fire or shelter heals
- **A small inventory** — wood, stone, berries and fibre, shown in slots at the bottom
- **Gathering** — chop trees for wood, mine rocks for stone, pick berry bushes, pull grass tufts for fibre; cleared spots regrow elsewhere
- **Building** — Campfire (light and warmth, shade wisps keep away), Fence (blocks thorn pups), Berry Patch (grows berries you can harvest by walking over it), Shelter (rest to heal)
- **Threats on screen** — shade wisps, thorn pups and, from night 3, a thorn brute; they spawn at night, chase Pip, and burn off at dawn
- **Sound** — all effects are synthesised with WebAudio; nothing is downloaded
- **Score** — gathering, building, defeating creatures and surviving nights all add up

## Win / lose

Survive to the dawn of Day 4 and Pip wins. If health reaches zero, the night takes Pip — try again.

## Originality

Everything here — the valley, Pip, the wisps, the art, the sounds and the name — was made for this game. No copied assets, no cloned game.

## Hand it in

`main.ts` is the hand-in program (Node 22, standard library only). It copies `game/` and `screenshots/` into the output directory and writes `dossier.json` with the vendored make.fun library (`vendor/makefun-game.ts`, the kit's own copy, unchanged).

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Files

| Path | What it is |
| --- | --- |
| `game/index.html` | Page, HUD and overlays |
| `game/style.css` | HUD, inventory, build bar and panels |
| `game/game.js` | The whole game: world, day/night, gathering, building, enemies, sound |
| `main.ts` | Hand-in program |
| `vendor/makefun-game.ts` | make.fun kit library, unchanged |
| `screenshots/` | Real screenshots from a live browser run |
| `LICENSE` | MIT |

## License

MIT — see `LICENSE`.





























