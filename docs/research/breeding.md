# Breeding, genomes and evolutionary search for emergent-complexity sims

Research notes, 2026-11-15. Scope: JSON-genome sims (CA, particle, agent) with like/mutate/breed on a handheld, one canvas at a time, gamepad input.

## 1. Electric Sheep (Draves, 1999–)
**How it works.** Each sheep is a flam3 genome of about 130 parameters (xforms, variations, colours, motion), rendered to a looping clip. Viewers vote up or down with the arrow keys. Votes are the fitness: well-rated sheep live longer and are more likely to mate, and ignored or down-voted sheep die out of the flock. The server makes children three ways: at random, by mutation, or by crossover of two parents. Humans also submit hand-made genomes (the Apophysis community), and "shepherds" can steer mating by hand. Clips are morphed edge-to-edge, so the flock plays as one continuous stream. Draves's own conclusion in the 2005 case study: the system works as an *amplifier of its collaborators' creativity* more than as a GA optimizing a fitness function. Hand-designed genomes injected into the gene pool did much of the aesthetic work.

**Takeaways.**
- One-bit feedback (up/down) on a passive stream is enough signal when the population persists over time. Votes should change **lifespan and mating odds**, not trigger an instant generation.
- Accept hand-made or imported genomes as first-class parents. The gene pool matters more than the operators.
- Morphing between genomes is only possible because flame params are interpolable. Keep our genomes interpolable as well, which also gives free "tween" transitions.

Sources: https://en.wikipedia.org/wiki/Electric_Sheep · https://www.springerprofessional.de/en/the-electric-sheep-screen-saver-a-case-study-in-aesthetic-evolut/2663728 · https://history.siggraph.org/?p=9933

## 2. Picbreeder, CPPN-NEAT and the case against objectives
**Genome.** A CPPN is a small DAG over node types (sin, gauss, sigmoid, abs, linear) with inputs (x, y, d, bias) and outputs (H, S, V). NEAT grows its topology by adding nodes and connections.

**Crossover of variable topology.** Each new connection gets a global *innovation number* when it first appears. Crossover aligns genes by that number. Matching genes are inherited at random from either parent; disjoint and excess genes come from the fitter parent. *Speciation* (a compatibility distance over excess, disjoint and weight differences) protects new structure while its weights mature.

**Picbreeder UX.** The page shows a grid of about 15 children. The user picks one or more parents, the next generation is bred from them, and the user can **publish** an image. Anyone can **branch** from any published image, so long lineages build up across many users. Most users made only short sessions, and the famous images came from chains of branches.

**Why guided evolution finds what optimization can't.** Woolley and Stanley (GECCO 2011) used the same NEAT setup with the target image as the objective, and it could not re-evolve the Skull or Butterfly. The intermediate "stepping stones" don't resemble the final image, so objective search is *deceived*. Novelty search (Lehman and Stanley) rewards behavioural distance from an archive of past behaviours (mean distance to the k nearest neighbours) and ignores the goal. The book *Why Greatness Cannot Be Planned* generalizes the point.

**Takeaways.**
- Branching from *any* saved genome, not just the current generation, is the single most important feature. Store lineage (parent ids) so branching is cheap.
- For fixed-shape genomes, skip innovation numbers. The analogue that matters is **gene alignment** (see section 7).
- "Interesting and different" beats "close to target". A local novelty archive can drive automatic suggestions.

Sources: https://core.ac.uk/download/236309119.pdf (Secretan et al. 2011) · https://groups.csail.mit.edu/EVO-DesignOpt/gecco2011Proceedings/proceedings/p957.pdf (Woolley & Stanley) · https://arxiv.org/pdf/1207.6682 (novelty search plus IEC)

## 3. Sakana ASAL (Kumar et al., Dec 2024)
**Mechanism.** Render the sim, embed frames with **CLIP** (DINOv2 only in an ablation), and optimize the parameters θ. Three modes:
- **Supervised target:** maximize ⟨CLIP_img(frame), CLIP_txt(prompt)⟩, optionally with a sequence of prompts over time. Optimizer: Sep-CMA-ES, population 16, mutation 0.1.
- **Open-endedness:** minimize, averaged over time, each frame's maximum similarity to any *earlier* frame of the same rollout, computed on 32 subsampled frames. It was run on Life-like CA by brute force over all 2^18 rules. They did not run it on Lenia or Boids because novelty was hard to sustain there.
- **Illumination:** a custom GA with population 8192, starting from zeros. Each step samples 32 parents, applies Gaussian mutation with σ = 0.1, and evicts the least novel members, scored by mean distance to the 2 nearest neighbours in CLIP space.

**Substrate genomes.**
- Particle Life: a K×K interaction matrix plus a per-type β (K = 6, N = 5000).
- Lenia: 45 dynamics params squashed through a sigmoid, plus a 32×32×3 initial state, centred on a known Chan (2020) solution.
- Boids: weights of a shared steering MLP.

**Other findings.** Nearest-neighbour novelty beat variance-based novelty. CLIP beat DINOv2, and both beat raw pixels. When the CLIP embedding stops changing over time, the sim has gone static, which works as a halting test.

**Takeaways.**
- Gaussian mutation with σ ≈ 0.1 in a **normalized [0,1] or sigmoid-squashed space** is a proven default. Store genes in natural units and mutate in normalized units.
- On-device CLIP is too heavy for a handheld page. A cheap **phenotype descriptor** gives the same structure: a downsampled thumbnail, colour histogram, activity and entropy over time. Nearest-neighbour novelty over it can drive auto-suggestions and filter out "static" or "dead" children.
- Novelty over time inside one rollout (frame t vs earlier frames) is a good "is this still alive and changing?" score.

Sources: https://arxiv.org/abs/2412.17799 · https://arxiv.org/html/2412.17799 · https://sakana.ai/asal/

## 4. Lenia species discovery (Chan 2018/2020; Leniabreeder 2024)
**Genome.** A species record is params plus a pattern: `{R, T, b:[peaks], m (μ), s (σ), kn, gn, cells: RLE}`. Thanks to scale invariance, the pattern can be stored at a small R (10–20) and rescaled.

**How Chan found 400+ species.** Interactive evolution, with a human selecting for survival, stability, beauty and novelty. Four strategies:
- random patches;
- **parameter tweaking**, gradual or abrupt, where the creature dies, survives or *morphs into another species*;
- automatic sweeps from a known creature, recording survivors (effective only for simple cases);
- manual pattern edits (enlarge, mirror, flip half, recombine), then re-tuning params until stable.

Elongated forms came from temporarily raising growth (μ down or σ up), then reverting.

**Viability.** Species occupy thin niches in μ–σ space. The map shows "desert / savannah / forest / river" landscapes, and niche edges are fuzzy. Creatures survive small parameter drift and deform continuously, and transitions between species are abrupt but reversible.

**QD follow-up.** Leniabreeder (Faldor and Cully) runs MAP-Elites with hand-made descriptors (colour, locomotion) and AURORA with descriptors learned by an autoencoder, at population 32,768 in JAX.

**Takeaways.**
- Viable regions are narrow. Mutate **small and continuously** from a living parent and let the user walk the parameter space ("drift" mode). Random genomes are mostly dead.
- Pattern and params are co-adapted. When you breed, take the pattern from the same parent as the critical params (μ, σ, R) as one **linked block**.
- Provide **annealed walks**: a temporary push followed by a revert, as a user action.

Sources: https://arxiv.org/abs/1812.05433 (Lenia) · https://github.com/Chakazul/Lenia · https://leniabreeder.github.io (Faldor & Cully)

## 5. Quality-diversity in a nutshell
- **Novelty search:** score = mean distance to the k nearest neighbours in behaviour space, among population ∪ archive. A child enters the archive if its score passes a threshold.
- **MAP-Elites:** pick 2–3 behaviour descriptors and bin them into a grid. Each cell keeps its best genome (the "elite"). Each loop picks a random elite, mutates it, evaluates it, and replaces the elite of its cell if the child is better or the cell is empty. The output is an *illuminated map* of diverse, good solutions.
- **AURORA:** learns the descriptors, as an autoencoder latent space.
- **In-browser fit:** MAP-Elites is about 50 lines of JS, and the archive is a `Map<cellKey, genome>`. The costly part is evaluation: N headless sim steps per child. On a handheld, run a tiny off-screen version (64² grid or about 500 particles, about 200 steps) in a Worker while the user watches the main canvas. Fitness can be the user's "likes" (stored per cell) plus an automatic viability score.

**Takeaway.** A background MAP-Elites over cheap descriptors such as (activity, spatial-frequency) or (cluster count, mean speed) gives the user a **map to browse**, which is a good second view next to the live canvas. The "random" button samples from the filled cells instead of raw random genomes, which fixes the dead-random-genome problem.

Sources: https://arxiv.org/abs/1504.04909 (Mouret & Clune, MAP-Elites) · https://eplex.cs.ucf.edu/noveltysearch/userspage/ · https://arxiv.org/pdf/2406.04235 (Leniabreeder)

## 6. Particle life and Physarum prior art
- **Particle Life** (Ventrella's "Clusters", Tom Mohr's particle-life, Hunar Ahmad's JS) has a genome of a K×K attraction matrix, per-pair radii (r_min, r_max), friction, force scale and K. ASAL searched exactly this space (section 3). The 2025 "lazy filter" paper searches matrix space for lifelike entities and notes that full selection loops get slow beyond a few hundred particles.
- **Swarm Chemistry** (Sayama) uses per-species "recipes" of kinetic params (neighbour radius, speeds, cohesion, alignment, separation, randomness) mixed in proportions. Its **hyper-interactive EC** lets the user choose *when and how* to apply each operator (add, mutate, mix, replicate, edit) to selected swarms, with no discrete generations. That model fits one-canvas-at-a-time well.
- **NEAT Particles** (Hastings, Guha and Stanley) is interactive evolution of particle-system effects with CPPN-driven behaviour.
- **Physarum** (Jones 2010 agent model; Sage Jenson's work): the genome is sensor angle, sensor distance, rotation angle, step size, deposit, decay and diffusion, plus multi-species coupling. We found no strong published *evolutionary* work on it. Most exploration is hand-tuning, so there is room for us here. The sensor-angle and rotation-angle ratio dominates the morphology (nets vs spots vs labyrinths), so make that ratio a gene in place of the two raw angles.

**Takeaways.**
- The species labels in a particle-life matrix are **arbitrary permutations**. Two parents with the same dynamics can have permuted rows and columns, and naive crossover then destroys both. Align species before crossover: pick the permutation of parent B that minimizes matrix distance to A (K ≤ 8, so brute force or greedy is fine).
- Matrix crossover should exchange **whole rows** (one species' "personality") or symmetric pairs, not random cells.
- Reparameterize to the genes that actually drive the look: ratios, log-scales, normalized forces.

Sources: https://bingdev.binghamton.edu/sayama/SwarmChemistry/ · https://arxiv.org/pdf/2504.14774 · https://ventrella.com/Alife/Cells/GlidersAndRiders/Cells.html

## 7. Crossover and mutation design for small real-valued genomes
**Crossover options.**
- **Uniform per-gene:** each gene comes from A or B with p = 0.5. Fine when genes are independent. It breaks **linked blocks**, such as μ with σ, or a particle-life row with its radii.
- **Blend crossover.** Arithmetic: child = A + w(B−A). BLX-α samples uniformly in the parents' interval widened by α·|A−B| (α ≈ 0.3), so children can lie slightly outside the parents. SBX makes children near the parents more likely. Blend suits smooth genotype-to-phenotype maps. For a *visual* "breed", interpolation at w ∈ [0.3, 0.7] plus a little noise looks most like "child of both".
- **Block crossover:** declare gene groups in the schema and inherit each group whole from one parent. This is the practical fix for epistasis.
- **Categorical genes** (rule type, kernel shape, K): pick from one parent, never blend. When K differs, align and then pad or crop.

**Mutation.**
- Gaussian noise in normalized space, then map back to natural units: linear for bounded params, **log** for scales, rates and radii, and **circular wrap** for angles and hue.
- Clamp or reflect at the bounds.
- **Mutate a few genes per child**, about 1–3 genes, or each gene with p = 1/n. Changing everything a little gives mush.
- **Strength as a user dial** ("nudge / shake / scramble" ≈ σ 0.03 / 0.1 / 0.3). Picbreeder and Electric Sheep both show that users want control over step size.
- A self-adaptive σ (the 1/5th rule: widen σ after likes, narrow it after rejects) works when the user's like rate is the success signal.

**Lethal mutations.**
- Most random genomes, and many large mutations, give dead, exploded or static sims.
- Mitigations:
  - small default steps from viable parents;
  - **viability pre-screen**: run the child headless at low resolution for about 100–300 steps and reject it if density goes to 0 or 1, activity drops below ε, or the system goes NaN or blows up, then retry up to N times;
  - **repair** rules (renormalize matrices, enforce stability conditions such as dt·force < limit);
  - per-gene *sensitivity weights*: lower σ for genes known to be brittle, like Lenia σ;
  - prefer continuous dynamics, so neighbouring genomes give neighbouring looks.
- **Smoothness:** measure it. Mutate each gene by ±δ and compute descriptor distance. Genes with huge jumps get a smaller σ or a reparameterization, and genes with no effect get dropped.

Sources: https://en.wikipedia.org/wiki/Crossover_(evolutionary_algorithm) · https://www.egr.msu.edu/~kdeb/papers/k2012016.pdf (Deb, SBX and real-coded GA operators) · https://nn.cs.utexas.edu/downloads/papers/stanley.ec02.pdf (NEAT, historical markings)

## 8. Interactive-evolution UX patterns
| Pattern | Examples | Fit for us |
|---|---|---|
| **Grid of children, pick parents** | Karl Sims' *Genetic Images* (16 screens), Picbreeder (about 15), Endless Forms | Bad for live sims on a handheld: N live sims are too costly and the tiles too small. Workable only for static thumbnails. |
| **Single stream plus vote** | Electric Sheep (up/down while it plays) | Fits one canvas and a gamepad well. Low effort for the user. |
| **Operator-on-demand (HIEC)** | Swarm Chemistry | Good: the user applies mutate or mix to whatever is showing, with no generations. |
| **Sliders on latent "genes" plus crossbreed weights** | Artbreeder | Good for fine-tuning one genome. |
| **Lineage tree / branch from any published genome** | Picbreeder, Artbreeder | Essential for "go back" and for sharing. |

- **Fatigue** is the central problem of IEC: users give up after about 10–20 judgements.
- Countermeasures: low-effort feedback, auto-suggestions from novelty or MAP-Elites, persistent saved favourites, and short time-to-first-wow.

Sources: https://www.karlsims.com/genetic-images.html · https://bingdev.binghamton.edu/sayama/SwarmChemistry/ · https://www.cs.utexas.edu/~risto/cs378ne/private/slides/8.3-8.4_Interactive-4up.pdf

## Recommendations

### Genome API
```js
// schema per sim: genes declared once, operators are generic
schema = { genes: {
  K:      {kind:'int', min:2, max:8, linkGroup:'species'},
  matrix: {kind:'matrix', dims:'KxK', min:-1, max:1, sigma:0.1, rowGroup:true, perm:'species'},
  rmax:   {kind:'float', min:10, max:120, scale:'log', sigma:0.08},
  hue:    {kind:'float', min:0, max:1, scale:'wrap', sigma:0.05},
  rule:   {kind:'cat', options:['a','b','c']} },
  blocks: [['mu','sigma','pattern']],  // inherited together
  brittle:{ sigma: 0.3 } };            // per-gene sigma multiplier
randomGenome(schema, rng)                 // sample, then viability-screen
mutate(g, schema, {strength, nGenes}, rng)
crossover(a, b, schema, {mode:'block'|'blend', w}, rng)  // aligns 'perm' genes first
viability(g) -> {ok, score, descriptor}   // headless low-res run in a Worker
```
- Genome JSON is `{v, sim, seed, genes, parents:[id,id], op:'mutate:0.1', created}`. Ids are content hashes, so lineage is a DAG.
- Store genes in natural units. Mutate in normalized space, using log or wrap where the schema says so.
- **Mutation:** pick 1–3 genes, or a whole row or block. Add N(0, σ·strength·gene.sigmaMul) in normalized space, then reflect at the bounds and repair. Strength levels are nudge 0.03, shake 0.1 and scramble 0.3.
- **Crossover:** first align the permutation genes (species). Then default to **block** crossover, with each block taken from a random parent. Blend continuous genes in non-brittle blocks at w ~ U(0.3, 0.7), then apply a light mutation (0.03).
- **Viability gate:** every child runs about 200 headless steps in a Worker at reduced size. Reject dead, saturated, static or NaN results and retry up to 8 times. If all retries fail, halve the strength and try again.
- Random genomes: also gated. Better, sample them from a seed bank of known-good genomes plus a background MAP-Elites archive over two cheap descriptors, such as activity and structure scale.
- **Novelty:** keep a local archive of descriptors for everything seen. Favour children whose mean distance to the 3 nearest neighbours is high, so you don't re-show near-duplicates.

### UX for one canvas plus a gamepad (Electric Sheep stream × Swarm Chemistry operators × Picbreeder branching)
- **Stream mode (default, low effort).** The canvas plays the current genome. **A = like** (adds to the gene pool, raises its breeding weight), **B = skip** (dead end, next one), **Y = save to favourites**. The next genome is drawn from: 50% mutation of a liked genome, 25% crossover of two likes, 15% novelty pick from the archive or map, 10% seed bank. Morph between genomes over about 1 s by lerping the interpolable genes, as Electric Sheep does.
- **Explore mode (operator-on-demand).**
  - D-pad up/down sets strength (nudge, shake, scramble).
  - **RB** = mutate the current genome.
  - **LB** = undo, moving to the parent node.
  - **X** = mark this genome as mate 1, then the next X breeds it with the one showing.
  - D-pad left/right steps through recent siblings, a "virtual grid" seen one tile at a time.
  - Holding a trigger = **drift**: a slow continuous random walk of the parameters, Lenia-style, so the user can steer a creature across its niche. Release to keep the result.
- **Lineage view (Start).** A compact horizontal tree of thumbnails captured at like or save time. The stick moves the cursor, A branches from any node, and Select exports or shares the JSON. Thumbnails come from the canvas at like time, so no extra render is needed.
- **Fatigue guards:** the first screen should already be good, served from the seed bank or archive. Only the A and B buttons are needed to make progress. Show the generation and the "likes" count, and persist everything locally, since likes are the fitness and form the gene pool across sessions.
