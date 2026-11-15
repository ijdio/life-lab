# Sketches: where this goes next

Working notes, 2026-11-15. Life Lab v1 is six genome-driven emergence sims in one static page.
These are the sketched directions beyond v1, informed by `research/landscape.md` and
`research/breeding.md`, and by where fire-flock is headed (crowd-bred ambient art).

## The thesis
Conway's Life is beautiful because the *rules* are tiny and the *consequences* are not. The
fractal-flame work (flame-lab, fire-flock) breeds **images**; Life Lab breeds **laws of physics**.
The genome never describes what you see — it describes how the world behaves, and what you see
is what that world does. That indirection is the aesthetic bet: mutation feels like moving to a
neighboring universe, not editing a picture.

## v1 designs (shipped here)
Each sim pairs a canonical system with one honest twist that keeps it alive unattended:
climate fields over Lenia and Gray-Scott (rules vary across space, so nothing converges),
heritable hue over pure Conway (visible genetic drift at zero dynamical cost), a trophic
matrix over two-species Physarum, matrix-as-genome particle life with row-aligned crossover,
and a boids ecology where selection — not the genome — tunes behavior.

## Next: cross-system ecology (the gap nobody fills)
Research found almost no work coupling *different* substrate systems. Candidates, cheapest first:
1. **Physarum feeding Gray-Scott**: agent trails set the feed rate F. Veins become rivers of
   mitosis. Both halves already exist in v1 (Mycelium + Alembic share the trail/field shapes).
2. **Sandpile pacing**: an abelian sandpile running invisibly, its power-law avalanches used as
   the event clock for perturbations (nutrient bursts, predator spawns). Natural 1/f rhythm for
   a screensaver instead of uniform randomness.
3. **Lenia as prey**: Lenia mass is the food field for Drift's boids. Creatures graze creatures.

## Next: evolution inside the artwork
- **Per-lineage particle matrices**: particles carry their own matrix row, copied with noise when
  clusters split — real speciation instead of one global law. (Research: no prior art found.)
- **Rule-space MAP-Elites in a Worker**: ~50 lines; behavioral descriptors = activity level +
  spatial entropy from a 64×64 thumbnail. The "random" button then samples a quality-diversity
  archive of known-good genomes instead of raw parameter space. This is ASAL's idea with cheap
  stand-ins for CLIP.
- **Auto-curation for kiosk mode**: same thumbnail metrics, used to veto dead/saturated children
  before they reach the screen (breeding.md: test ~200 steps in a low-res shadow run).

## Fire-flock convergence
Life Lab worlds are a natural third flock beside flames and places: same harness contract
(genome API, votes, autoplay, tiers). The expensive sims (Lenia, Gray-Scott) would move to
WebGPU compute there; the server breeds across everyone's likes. The v1 page is the bake-off
nursery: which of the six holds attention for 10 unattended minutes on Set?

## SteamOS packaging
Mirror flame-lab/viewer: a `life.sh` kiosk launcher (Flatpak Chrome, `--kiosk`,
`file://…/index.html?kiosk=1`) as a non-Steam shortcut, Steam "Exit game" handled by profile
pkill. Later: grid art + install.sh like fire-flock's `dist-steamos`.

## Open questions for Ian
- Which of the six earns deeper investment (WebGPU port, bigger worlds)?
- Is "breeding laws, not images" worth making the headline interaction (lineage tree UI,
  genome bank browser), or does v1's like/mutate/breed loop suffice?
- Two-player idea: each person seeds a lineage (Embers hue / Mycelium species), watch whose
  descendants persist. Worth a prototype?
