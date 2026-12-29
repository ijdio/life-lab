# Life Lab

**Six small universes in one web page, descended from Conway's Game of Life. Keep the ones you like and breed them.**

[**Open it in your browser**](https://ijdio.github.io/life-lab/)

![Six simulations: tinted cells, soft blobs, clustering particles, branching veins, relief-shaded coral patterns and flocking creatures](shots/worlds.jpg)

Each world runs on a few numbers, its genome, that set its laws and not its looks. Like a world, change it a little, or
cross two favourites and see what physics their child has. **Drift** hides the controls and turns the page into a screensaver.

| World | Based on | What's different here |
|---|---|---|
| **Embers** | Conway's Game of Life | Cells inherit a colour from their parents, so you can watch family lines spread |
| **Lagoon** | Lenia, a smooth Game of Life | The rules drift slowly across the pool, so species migrate and it never settles |
| **Primordium** | Particle life | The genome is the table of who attracts whom |
| **Mycelium** | Slime mould networks | Two species, and what each makes of the other's trail |
| **Alembic** | Gray-Scott chemical patterns | Feeding and decay vary across a moving map |
| **Drift** | Flocking boids | Each creature has its own genes, energy and predators, so natural selection does the breeding |

## Controls

| Does | Keyboard | Gamepad |
|---|---|---|
| Switch world | `←` `→` | LB / RB |
| Like | `L` | A |
| Mutate | `M` | Y |
| Breed two you liked | `B` | RT |
| Something random | `R` | X |
| Pause / hide controls | `Space` / `H` | Start / Select |
| Screensaver / full screen / about | `K` / `F` / `I` | |

Touch or drag on a world to stir it.

## How it's made

One HTML file of plain JavaScript, with no framework. Four worlds draw with Canvas 2D and two with WebGL2. It works offline:
save the page and open it. Only the web fonts come from the network.

```sh
python3 tools/build.py     # compose index.html from src/
node tools/smoke.cjs       # open every world headless and check it moves (needs Playwright)
```

To add a world, write one file in `src/sims/` that follows [the contract](docs/contract.md).
[`viewer/life.sh`](viewer/life.sh) runs it full screen on SteamOS.

The research behind it: [the systems and their known-good settings](docs/research/landscape.md), and
[breeding, from *Electric Sheep* to Picbreeder](docs/research/breeding.md).

## Licence

[MIT](LICENSE)
