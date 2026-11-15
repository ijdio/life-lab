# life-lab

Six small universes: original browser simulations of emergent complexity (Conway lineage), each driven
by a compact JSON genome you can like, mutate and breed. Sibling of `~/Dev/flame-lab` (fractal flames)
and `~/Dev/fire-flock` (crowd-bred screensaver); shares their spirit and control conventions.

## Layout
- `index.html`: the deliverable. One static file, no build step to *use* it — open it offline.
  Built by `tools/build.py` from `src/`; never edit `index.html` by hand.
- `dist/artifact.html`: same page without the document skeleton, for publishing as a claude.ai artifact.
- `src/page.css`, `src/body.html`, `src/shell.js`: the shared shell (tabs, loop, genome bar, gamepad, kiosk).
- `src/sims/*.js`: one file per simulation, registered via `LifeLab.register(...)`. Contract: `docs/contract.md`.
- `docs/research/`: persisted research notes on the emergence-sim landscape and breeding/genome design.
- `shots/`: small review screenshots, committed on purpose.

## Rules
- Pure static page: no network requests at runtime (Google Fonts may fail offline — fallbacks must look fine).
- Canvas2D or WebGL2 only. Target: 60 fps at 1280×800 on Set (Radeon 890M); degrade via `?scale=`.
- Clean-room: implement from papers and published formulas, no copied GPL code, no third-party assets.
- Every sim must satisfy the genome API (`randomGenome`/`mutate`/`crossover`) and look alive within
  5 seconds of a random genome, unattended.
- No AI attribution in commits or files.

## Verify
`python3 tools/build.py && node tools/smoke.cjs` — builds, opens each tab headless, fails on console
errors or a frozen canvas, writes screenshots to `shots/`.
