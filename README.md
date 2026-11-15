# Life Lab

Six small universes in one static HTML page: original simulations of emergent complexity in the
Conway's-Game-of-Life lineage, each driven by a compact JSON genome you can **like, mutate and
breed**, with a kiosk "drift" mode that makes the whole page a screensaver.

Open `index.html` in any browser (works offline; two sims need WebGL2). Keyboard, touch and
gamepad controls — press **I** for the about panel of the current world.

| World | System | The twist |
|---|---|---|
| Embers | Conway's Game of Life | cells carry a heritable hue: births inherit blended parent color, so lineages are visible as drifting tints over fading ash |
| Lagoon | Lenia (continuous CA) | a slow "climate" field modulates growth μ/σ across space, so species migrate and the pool never converges |
| Primordium | Particle life | asymmetric attraction matrix as genome; breeding aligns species rows before crossover |
| Mycelium | Physarum transport networks | two species with a trophic trail matrix — braided, competing vein networks |
| Alembic | Gray-Scott reaction-diffusion | feed/kill varies across a drifting climate map; growth fronts glow, field is relief-shaded |
| Drift | Boids ecology | per-boid genomes, energy, food and predators: natural selection you can watch, clades visible as color |

Build: `python3 tools/build.py` (composes `index.html` and `dist/artifact.html` from `src/`).
Verify: `node tools/smoke.cjs` (headless; writes screenshots to `shots/`).

Research notes that shaped the designs: `docs/research/landscape.md` (systems, known-good
parameters, rendering techniques) and `docs/research/breeding.md` (genome/breeding design,
Electric Sheep → Picbreeder → ASAL lineage). Sim module contract: `docs/contract.md`.
