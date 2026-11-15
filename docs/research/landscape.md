# Research: emergent-complexity systems for real-time browser rendering

Compiled 2026-11-15 from web research (sources cited per section; [src] = checked against the
primary source during research, unmarked = community defaults). Companion: `breeding.md`.

# Emergence lab: research notes on emergent-complexity systems for real-time browser rendering

**Scope.** These notes cover systems beyond plain Game of Life, sized for a 1280x800 Radeon 890M target running WebGL2 at 60fps.

**Provenance.** Values marked **[src]** I checked against the primary or original source during this research. Unmarked values are widely used community defaults that I knew already and did not re-check against a primary source.

---

## 0. WebGL2 baseline (applies to every grid system)

- **Ping-pong framebuffers.** Use two textures and swap read and write targets each step. Run N sim steps per rendered frame; decoupling sim rate from frame rate is the main tuning knob.
- **Float render targets.** Rendering into `RGBA16F`/`RGBA32F` needs `EXT_color_buffer_float`. Linear filtering of 32F textures needs `OES_texture_float_linear`. Additive blending into 32F targets needs `EXT_float_blend`; 16F blending works with `EXT_color_buffer_float` alone. Check all three at startup, and fall back to 16F for trail and accumulation buffers.
- **Simulation resolution.** Simulate at half resolution (640x400) and upscale with bilinear filtering plus a light blur or bloom. Most of these fields are smooth, so you get roughly 4x the compute budget for almost no visual cost.
- **No compute shaders in WebGL2.** For agent systems, store agent state in float textures, update it with a fragment pass, and splat with `gl.POINTS` (read the agent texture in the vertex shader via `gl_VertexID` + `texelFetch`) under additive blending. Scatter writes and atomics are not available, so design every system to "pull" rather than "push".
- **GPU budget.** The 890M is 16 RDNA3.5 compute units, roughly 6 TFLOPS fp32. A 640x400 grid with 500 texture fetches per cell is about 130M fetches per step; several such steps per frame are realistic.

---

## 1. Lenia (Bert Chan)

**Mechanism.** A continuous-state, continuous-space, continuous-time cellular automaton. Each step:

```
U = K * A              (convolution with a normalized ring kernel)
A <- clip(A + (1/T)·G(U), 0, 1)
```

**Kernel** [src]
- Built from a radial *core* function `K_C(r)`, r in [0,1]:
  - exponential: `exp(4 − 4/(4r(1−r)))`
  - polynomial: `(4r(1−r))^4`
  - rectangular: `1` on [1/4, 3/4]
- Multi-ring *shells* with peaks β = (β₁…β_B): `K_S(r) = β_⌊Br⌋ · K_C(Br mod 1)`. Normalize so the kernel sums to 1.

**Growth function** [src]
- Gaussian: `G(u) = 2·exp(−(u−μ)²/2σ²) − 1`
- Polynomial: `2·(1−(u−μ)²/9σ²)^4 − 1` inside μ±3σ, otherwise −1

**Known-good parameters**
- **Orbium** (the canonical glider): **R=13, T=10, μ=0.15, σ=0.015** (paper: 0.016), **β=[1]**, exponential core. The paper shows Orbium is invariant across R=9–55 and T=4–2560; larger R and T give smoother, less dense creatures. [src]
- **Life in Lenia** sits in a thin "complex river" band of the μ–σ map, between a homogeneous desert (class 1), a cyclic savannah (class 2) and a chaotic forest (class 3). Roughly μ 0.1–0.35 with σ ≈ μ/10 to μ/7. [src]
- **Paraptera** at μ=0.3 has σ windows as narrow as 0.0393–0.0515, so tiny σ changes switch between distinct species. [src]
- **Multi-ring β** such as (1, ½, ⅔) gives larger, metameric, rotating creatures (Helicium, Gyrogeminium). Exact parameters are in the `animals.json` file in Chakazul/Lenia.

**Beauty.** Soft-edged, translucent "microbes" with internal structure. A diverging palette on A, or a cosine palette indexed by A with U or G mixed into hue, shows halo and nucleus. Showing the growth field G (negative cool, positive warm) looks gorgeous on its own.

**Performance**
- Direct convolution at R=13 is about 530 taps per cell. Put the kernel weights in a uniform array or texture and skip zero taps.
- At 640x400 that is about 136M taps per step: 2–4 steps per frame is feasible on the 890M.
- FFT is the standard choice on CPU/CUDA but is a lot of work in WebGL2 and only pays off above R≈30.
- CPU typed arrays cannot do this at 60fps beyond about 128².
- Use R=8–13 at half resolution.
- **Seeding.** Random patches die out. Seed known patterns (Orbium is a 20x20 RLE in Chan's repo) or seed noise blobs and let them sort.

**Extensions worth knowing**
- **Multi-channel Lenia:** cross-channel kernels give ecosystems of cells.
- **Flow-Lenia:** mass-conserving through "reintegration tracking", and supports per-cell parameters, so different species can coexist and evolve. [src]
- **Particle Lenia** (Mordvintsev 2022): the same idea as particles with energy minimization. [src]

**Sources**
- https://arxiv.org/abs/1812.05433 (paper; HTML at arxiv.org/html/1812.05433v3)
- https://chakazul.github.io/lenia.html and https://github.com/Chakazul/Lenia
- https://arxiv.org/abs/2212.07906 (Flow-Lenia)
- https://google-research.github.io/self-organising-systems/particle-lenia/

## 2. SmoothLife (Stephan Rafler, 2011)

**Mechanism.** Each cell measures two fillings:
- inner disk filling `m` (radius rᵢ)
- outer ring filling `n` (rᵢ < r < rₐ, with **rₐ = 3rᵢ**)

The new state is `s(n,m) = σ₂(n, σ_m(b₁,d₁,m), σ_m(b₂,d₂,m))`, built from smooth logistic steps:
- `σ₁(x,a) = 1/(1+exp(−(x−a)·4/α))`
- `σ_m(x,y,m) = x(1−σ₁(m,.5)) + y·σ₁(m,.5)`

So the birth interval [b₁,b₂] applies when m is low and the death/survival interval [d₁,d₂] when m is high. The ring edges are anti-aliased with a 1-pixel ramp. [src]

**Known-good parameters.** The glider: **rₐ=21, b₁=0.278, b₂=0.365, d₁=0.267, d₂=0.445, αₙ=0.028, α_m=0.147**. [src]
- **Smooth time** `f += dt·(2s−1)` gives a *different* zoo: the same parameters do not produce the same gliders. Community shaders typically use dt 0.05–0.3 and retune b and d. [src]

**Beauty.** Crisp, bubble-like gliders, worms and pulsing rings. It reads as "harder-edged Lenia".

**Performance.** Two disk sums at rₐ=21 means about 1400 taps per cell, which is heavy. Options:
- simulate at rₐ≈10–12 on a 512² grid, or
- compute the disk sums as a cheap blur pyramid (box/Gaussian approximation; it looks fine once smoothed).

**Sources**
- https://arxiv.org/abs/1111.1567
- https://www.shadertoy.com/results?query=smoothlife

## 3. Multi-Neighborhood CA (Slackermanz, 2014)

**Mechanism**
- Several neighborhoods (solid disks, rings, or arbitrary binary ring masks) each produce a *mean* value.
- An ordered list of interval rules (`if avg[i] ∈ [lo,hi] → set alive/dead`) is applied, and **the last matching rule wins**.
- In the continuous variant, rules add or subtract increments instead of overwriting. [src]

**Known-good rule** (Slackermanz's basic example) [src]
- Neighborhoods: N0 = ring r 4–7, N1 = disk r 3

| Neighborhood | Interval | Sets cell to |
|---|---|---|
| N0 | [0.210, 0.220] | 1 |
| N0 | [0.350, 0.500] | 0 |
| N0 | [0.750, 0.850] | 0 |
| N1 | [0.100, 0.280] | 0 |
| N1 | [0.430, 0.550] | 1 |
| N0 | [0.120, 0.150] | 0 |

- A variant with the same neighborhoods uses birth N0 [0.185, 0.200] and N1 [0.445, 0.680].
- Larger evolved rules use 4 neighborhoods at r 11–16.

**Tips** [src]
- Stable solitons come from a wide birth range on a *small* neighborhood paired with a larger ring that handles death at low densities.
- Apply small neighborhoods first and large ones last, so the large structure isn't erased.
- Sparse masks degenerate into chaos.
- Rules are found by random mutation with checkpoints, a natural "evolve live" mechanic.
- "Compound" MNCA (tatasz) uses a condition neighborhood to choose between two full rule sets.

**Beauty.** The richest zoo per FLOP: cells with membranes, mitosis, worms, solitons, and colonies that look like microscopy. A binary state needs a trail or decay buffer to look soft.

**Performance.** About 200–800 taps per cell. Packing up to 4 binary or continuous layers into RGBA cuts fetch cost. Run at half resolution and keep r ≤ 8 for several steps per frame.

**Sources**
- https://slackermanz.com/understanding-multiple-neighborhood-cellular-automata/
- https://tatasz.github.io/compound_ca
- https://github.com/Slackermanz/VulkanAutomata

## 4. Particle Life / Clusters (Ventrella; Tom Mohr)

**Mechanism**
- N particles of K types (typically 4–8), with an asymmetric K×K attraction matrix `a[i][j]` ∈ [−1, 1].
- Ventrella's *Clusters* uses piecewise-linear force fields (r1, r2, f1 ≤ 0, f2 of either sign), per-species "view horizons", and per-species response delays of 0–5 steps that create rhythmic locomotion. [src]
- Because the forces are asymmetric (not equal and opposite), you get chasers, rotors and self-propelled "organisms".

**Mohr's force** (r normalized by rmax, β=0.3):
```
F = r<β ? (r/β − 1)                          // universal short-range repulsion
        : a·(1 − |2r − 1 − β| / (1 − β))     // triangular profile, peak at r = (1+β)/2
```

**Mohr's integration** [src]
- `v *= friction^(60·dt)`, normalized to 60fps
- `v += Σ F · rmax · forceFactor · dt`
- then `x += v·dt` on a wrapped unit torus
- All velocities are updated before any positions move.
- Spatial grid with cell size = rmax, scanning the 3x3 neighboring cells.

**Known-good parameters**
- Mohr's defaults [src]: rmax=0.02 (unit world), friction=0.85, force=1, dt=0.02, 6 types, 10k particles.
- Common JS ports: rmax ≈ 0.1 of world width with about 1–3k particles, friction half-life ≈ 0.04 s (`v *= 0.5^(dt/t½)`), forceFactor ≈ 10.
- **Cell-like structures:**
  - A strong positive self-attraction diagonal (type sticks to itself) with a weakly positive ring partner gives membranes around a core.
  - Asymmetric pairs (a[i][j] > 0, a[j][i] < 0) create motility.
  - Matrices with a few large |a| values in sparse cycles (a "snake" pattern) give worms and chains.
- **Particle density matters most.** Aim for about 10–30 neighbors within rmax. High friction (half-life 0.02–0.05 s) gives crisp, settled organisms; low friction gives soup.

**Beauty.** Additive point sprites with per-type hue, small soft disks (3–6 px), and a trail buffer at about 0.9 decay. Motion blur turns organisms into comets.

**Performance**
- CPU: typed arrays with a grid hash handle about 5–10k particles at 60fps in a JS main thread.
- GPU: brute-force O(N²) in a fragment shader handles 4–8k particles (16–64M pair evaluations per step), which is easy on the 890M. A GPU grid needs a counting sort, which is awkward in WebGL2.
- Recommended: 3–6k particles, brute force on the GPU.

**Sources**
- https://ventrella.com/Clusters/intro.html
- https://github.com/tom-mohr/particle-life (Physics.java, PhysicsSettings.java)
- https://particle-life.com

## 5. Physarum transport networks (Jeff Jones)

**Mechanism.** Agents (1–15% of pixels) live on a trail map. Each agent per step:
1. Samples three sensors (FL, F, FR) at sensor offset SO and angle ±SA.
2. Steers: if F is greatest, go straight; if F is least, turn RA randomly left or right; otherwise turn toward the stronger side.
3. Moves step size SS.
4. Deposits depT.

Then the map is diffused with a 3x3 mean filter and decayed multiplicatively. In the original model, agents are updated in random order and blocked moves are not deposited. [src]

**Jones' typical values** [src]
- SA 45°, RA 45°, SO 5–9 px, SW 1, SS 1 px
- depT 5, diffusion damping 0.1, population 1–15%

**Aesthetic regimes**
- **SA = RA:** the network contracts and minimises (clean veins). [src]
- **RA < SA:** stronger contraction, fewer and thicker veins. [src]
- **RA > SA:** spontaneous branching, giving dense reticulated or coral meshes. [src]
- **SA 22.5°, RA 45°, SO 9:** a classic fine web. [src]
- **SA 60°, RA 60°:** minimising networks. **SA 90°, RA 45°:** the network breaks into islands and spots. [src]
- **Larger SO** gives coarser lacunae and thicker paths. Below SO≈3 no complex patterns form. [src]
- **Decay:** 0.9–0.95 gives soft cloudy nebulae; 0.98–0.995 gives persistent filigree.
- **Artist practice** (Sage Jenson): drop collision blocking, which gives prettier patterns; add multiple species that avoid each other's trails; add "contagion" waves. [src]

**Beauty.** Glowing veins. Map the trail value through `1 − exp(−k·trail)` (tone mapping) and then a palette. Black background with a gold/teal or magenta/cyan ramp. Several species with mutual repulsion give braided territories.

**Performance**
- 250k–1M agents is feasible: agent textures (e.g. 1024² RGBA32F holding pos.xy, heading, species), a fragment-shader update pass, a point-splat deposit with `blendFunc(ONE, ONE)`, and a separable blur plus decay.
- Agents sample the trail texture with linear filtering.
- Collisions need scatter and are impossible in WebGL2; skip them.

**Sources**
- https://doi.org/10.1007/s11047-010-9223-z (Jones 2010/11, *Natural Computing*)
- https://cargocollective.com/sagejenson/physarum
- https://arxiv.org/pdf/2305.12244

## 6. Gray-Scott reaction-diffusion

**Mechanism**
```
A' = A + (Dₐ∇²A − AB² + f(1−A))·Δt
B' = B + (D_b∇²B + AB² − (k+f)B)·Δt
```
- Karl Sims' defaults: **Dₐ=1.0, D_b=0.5, Δt=1.0**. [src]
- 3x3 Laplacian: center −1, edge neighbors 0.2, diagonals 0.05. [src]
- Start from A=1, B=0, and seed small B=1 patches.

**F/k map** (Pearson classes, Munafo's xmorphia) [src]

| Class | (F, k) | Appearance |
|---|---|---|
| α | 0.010, 0.047 | spiral wavelets |
| β | 0.026, 0.051 | waves with sudden voids |
| γ | 0.022, 0.051 | worms with instability |
| δ | 0.042, 0.059 | hexagonal negative spots |
| ε | 0.018, 0.055 | chaotic mitosis spots |
| ζ | 0.026, 0.059 | stable symmetric mitosis |
| θ | 0.030, 0.057 | rings growing into labyrinth |
| ι | 0.046, 0.0594 | interacting negatons |
| κ | 0.050–0.058, 0.063 | coral / hedgerow mazes |
| λ | 0.026–0.034, 0.061–0.065 | solitons dividing into a hex grid |
| μ | 0.046–0.058, 0.065 | worms ending in parallel stripes |

- Sims' named presets: **mitosis 0.0367/0.0649**, **coral 0.0545/0.062**. [src]
- Soap bubbles: F=0.090, k=0.059. [src]
- **The interesting band is narrow:** roughly k 0.045–0.07 and F 0.01–0.09, hugging the saddle-node boundary.
- **Live variety:** a *spatially varying* F/k map across the screen, or slow drift of F/k over time, keeps the screensaver alive. Without it, many regimes freeze into stable states.

**Beauty / colorization**
- Index a palette by B, or by `A − B`.
- Fake 3D: compute the gradient of B as a normal, apply Lambert or specular shading, which gives an "embossed coral" look.
- Map ∂B/∂t (new minus old) to emissive glow so the growth fronts shimmer.

**Performance.** Very cheap: 9 taps per step. Run 8–20 steps per frame at full 1280x800. Use RG32F, because half-float drifts at small f values; if you must use 16F, store A and B carefully.

**Sources**
- https://www.karlsims.com/rd.html
- https://mrob.com/pub/comp/xmorphia/ (and `pearson-classes.html`)
- Pearson 1993, *Science* 261:189

## 7. Cheap and gorgeous discrete systems

**Cyclic CA (Griffeath).** k colors on a wheel. A cell advances to color (c+1) mod k when at least T neighbors within range R already have that color. Low T gives spirals, high T freezes into blocks, intermediate T gives turbulence. In 2D the end state is "demons" (rotating cycles) that emit spirals and consume everything. [src]
- **Rule table (Range/Threshold/States/Neighborhood)** [src]:
  - **313:** R1/T3/C3/Moore
  - **Cyclic Spirals:** R3/T5/C8/Moore
  - **Perfect Spirals:** R1/T3/C4/Moore and R1/T1/C24/Moore
  - **Classic CCA:** R1/T1/C14/von Neumann
- **Beauty:** a cosine palette over phase c/k gives instant Belousov–Zhabotinsky-style spirals. Moore R3 spirals are round; von Neumann spirals are squarish.
- **Performance:** trivial, runs at full resolution with several steps per frame.

**Greenberg–Hastings / excitable media.** Only the resting state 0 updates by contact; the other states advance automatically. Gives cleaner spiral waves, and adding refractory length changes the wavelength.

**Brian's Brain** (Silverman). Three states: off → on when exactly 2 Moore neighbors are on; on → dying; dying → off. It never settles; there is constant glider spray. Render with a trail buffer and emissive "on" cells.

**Abelian sandpile.** A cell with 4 or more grains gives one to each of its 4 neighbors.
- GPU "pull" form: each cell counts its neighbors with ≥4 grains and computes its own next value; no atomics. [src]
- Dropping a big pile at the center, or computing the group identity, produces fractal mandalas. [src]
- Color by grain count 0–3, using 4 palette stops.
- Convergence is slow (about N² steps for a large pile), so run 50–200 steps per frame.
- Self-organized criticality: continuous random drops give avalanche flashes. Render the topple count with decay.

**Multi-scale Turing patterns (McCabe).** Several activator/inhibitor blur pairs at different radii. At each pixel the scale with the smallest |activator − inhibitor| decides whether the value goes up or down. Produces diatom- and organic-looking nested structure. [src] Blur pyramids (mipmaps or separable Gaussian) make it cheap in WebGL2.

**Sources**
- https://en.wikipedia.org/wiki/Cyclic_cellular_automaton
- https://www.math.ucdavis.edu/~gravner/papers/fgg.pdf
- https://nullprogram.com/blog/2020/04/30/
- https://rreusser.github.io/notebooks/multiscale-turing-patterns

## 8. Boids with ecology and visible evolution

**Mechanism.** Reynolds' three rules (separation, alignment, cohesion), plus:
- an energy budget (metabolism, plus movement cost ∝ speed²)
- food (a regrowing resource field, e.g. a diffusing texture)
- predators
- reproduction at an energy threshold, with mutation of a genome

**Genome options**
- **Cheap, readable:** the weights of the three rules, perception radius and angle, max speed, size, and fear-of-predator weight.
- **Richer:** small neural-network brains (E-BOIDS, NEAT-based Bloid Sim). In E-BOIDS, schooling emerges from selection rather than being coded in. [src]

**What makes evolution visible**
- Map genome to color (e.g. hue = speed gene, saturation = cohesion gene). Clades then appear as color drifts.
- Use a tight speed/size tradeoff so arms races show up as visible body change.
- Run predator/prey Lotka–Volterra population cycles over about 30–120 s.
- Food in patchy, slowly moving blobs selects for flocking within minutes.

**Performance.** 2–5k boids on a CPU spatial grid, or GPU brute force. Reproduction and death need compaction, so keep a fixed pool with an alive flag. Doing ecology bookkeeping on the CPU with Float32Arrays is simplest.

**Sources**
- https://bura.brunel.ac.uk/bitstream/2438/809/1/EBOIDS.pdf
- https://arxiv.org/pdf/2409.13254
- https://github.com/LiquidFun/BoppieEvolution

## 9. Rendering and aesthetic techniques

- **Trail and decay buffers.** Each frame `trail = trail·decay + splat`, with decay 0.85–0.98. Use a 16F target, because 8-bit buffers leave stuck ghost residue (values never reach 0) and banding. Alternatively subtract a small epsilon each frame.
- **Additive glow / bloom.** Additive blending of sprites, then a cheap bloom: downsample a mip chain, blur, add back. Dual-Kawase blur is about 5 passes at decreasing resolution and is iGPU friendly.
- **Tone mapping.** Accumulated density is unbounded, so use `1 − exp(−k·x)`, Reinhard `x/(1+x)` or ACES before the palette. Log-density mapping (as in fractal flames) works for particle histograms.
- **Cosine palettes (Inigo Quilez).** `col(t) = a + b·cos(2π(c·t + d))`. Classic sets:
  - rainbow: a = b = (.5,.5,.5), c = (1,1,1), d = (0,.33,.67)
  - warm: d = (0,.1,.2)
  - c = (1,1,.5), d = (.8,.9,.3)
  - c = (1,.7,.4), d = (0,.15,.2)
  - c = (2,1,0), d = (.5,.2,.25)
  - a = (.8,.5,.4), b = (.2,.4,.2), c = (2,1,1), d = (0,.25,.25)

  Animate d slowly for hue drift. Index by state plus a secondary field (gradient magnitude, age, ∂/∂t) for depth.
- **Dithering.** Add ±0.5/255 of blue noise or interleaved-gradient noise before 8-bit output. This removes banding on the dark gradients that dominate ambient pieces.
- **Gradient-normal shading.** Treat a scalar field as a height map and light it. Gray-Scott, Lenia and MNCA become "wet" and 3D-looking.
- **Upscaling.** Simulate at half resolution, use bilinear filtering, optionally a smoothstep threshold for crisp anti-aliased edges (the signed-distance-like look). Unsharp-mask after upscaling.

---

## Opportunities for original twists

1. **Coupled heterogeneous layers.** Couple two systems that are rarely joined:
   - physarum agents depositing the *feed rate F* of a Gray-Scott field, or
   - Lenia creatures whose mass is the food for particle-life organisms.

   Cross-system ecology is underexplored outside research code.
2. **Spatially varying rules as terrain.** Flow-Lenia localizes parameters per cell. A cheap analogue is a slow-noise "climate map" over μ/σ (Lenia), F/k (Gray-Scott) or thresholds (MNCA). Species then migrate across biome boundaries, so the screensaver never converges.
3. **Live interactive evolution without a human.** Slackermanz evolves MNCA rules by mutation plus checkpointing. Automate it on screen with a fitness proxy (activity entropy or count of moving blobs), mutating rules in regions and letting the best regions expand. The rules themselves visibly evolve.
4. **Particle life with heredity.** Particles carry their own matrix row and copy it, with noise, when clusters split. Almost every particle-life demo uses one global matrix, so per-lineage matrices give real speciation.
5. **Phase-colored excitable media on Lenia.** Run a cyclic-CA phase field on top of Lenia mass: creatures emit spiral waves that steer other creatures. This combines the two cheapest gorgeous systems.
6. **Sandpile criticality as an event source.** Use sandpile avalanches (power-law sized) to perturb another system: bursts of nutrient or predator spawns. You get natural 1/f pacing for an ambient piece instead of uniform randomness.
7. **Many-species physarum with a trophic matrix.** Each species is attracted to or repelled by the others' trails via a particle-life-style asymmetric matrix. Braided, chasing vein networks are rarely shown.

---

**Gaps in what I could verify**
- Mohr's exact accelerator code was not fetched; the triangular β=0.3 force is the widely ported form.
- Slackermanz's neighborhood radii are inferred from his image filenames (e.g. `r7r4_ring`).
- The cosine palette constants and the Brian's Brain and Greenberg–Hastings rules are standard values I did not check against a source this session.
