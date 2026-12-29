# Working on Life Lab

Six browser simulations of emergent complexity, each driven by a small JSON genome. `README.md` says what it is.

## Layout
- `index.html`: the deliverable, one static file. Built by `tools/build.py` from `src/`; never edit it by hand.
- `dist/artifact.html`: the same page without the document skeleton, for embedding.
- `src/page.css`, `src/body.html`, `src/shell.js`: the shared shell (tabs, loop, genome bar, gamepad, kiosk).
- `src/sims/*.js`: one file per simulation, registered with `LifeLab.register(...)`. Contract: `docs/contract.md`.
- `docs/research/`: notes on the systems and on breeding genomes.

## Rules
- A static page. The only network request is for two web fonts, and the page must look fine without them.
- Canvas 2D or WebGL2 only. Target 60 fps at 1280×800 on a handheld's integrated graphics; `?scale=` lowers the load.
- Work from papers and published formulas: no copied GPL code, no third-party assets.
- Every simulation must look alive within 5 seconds of a random genome, unattended.

## Verify
`python3 tools/build.py && node tools/smoke.cjs` builds, opens each tab headless, and fails on console errors or a frozen
canvas. It needs Playwright.
