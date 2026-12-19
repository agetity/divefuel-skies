# Divefuel Skies

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/agetity/divefuel-skies/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/agetity/divefuel-skies/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

**Your engine only burns climbing — dive steep to refill the tank.**

Divefuel Skies is a chase-view flight game built around one rule: fuel is
burned only while climbing under power, and a steep dive ram-feeds air
through the intakes to refill the tank. Level flight neither burns nor
refills, but speed bleeds away — so the fast line between rings is a chain
of climb-dive arcs. The dive is your petrol station.

## What's inside

- **8 named routes**, each a chain of 6 target rings between two runways —
  **48 rings** in total (Amber Valley, River Bend, Pine Ridge, Lake
  Crossing, Town Circuit, Canyon Gate, Snowline Run, Dusk Patrol)
- **6 named planes** with different speed / agility / tank / burn / refill
  stats (Sparrow, Kestrel, Albatross, Viper, Mule, Comet)
- **16 feats** judged from real flight stats and log history
- **3 modes**: Route Run, Free Flight, Storm Run (gusting crosswind and
  turbulence)
- A **persistent flight log** (localStorage, in-memory fallback)
- Takeoff roll, ring threading with a lit next-ring and direction arrow,
  glide-slope landing at the destination strip, stall and low-fuel
  warnings, crash/failure states, result screen with score and feats
- Canvas 2D pseudo-3D terrain: patchwork fields, a snaking river, a lake,
  pine slopes, a rooftop town, snowline ridges and clouds — no images,
  no libraries, no network requests

## Controls

- `↑` / `W` climb (burns fuel) · `↓` / `S` dive (refills fuel)
- `←` `→` / `A` `D` roll · `Shift` / `Space` throttle
- Drag the mouse to steer · `M` mute
- Title: `←` `→` route, `↑` `↓` plane, `1`–`3` mode, `Enter` take off
- Result: `Enter` next route, `R` fly again, `T` title

## Run it

Serve `game/` with any static file server and open `index.html`
(ES modules need http, not `file://`). Entry program: `node main.ts`
with `MAKEFUN_OUTPUT_DIR` set outside the grader.

Entered in [Make the best flight game](https://make.fun/c/best-flight-game-20261219-1200) on make.fun.
