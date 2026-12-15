# LIFEFORGE: design

Status: approved by the user on 2026-12-15 ("everything sounds exciting, go ahead").
Source vision: the user's LIFEFORGE master prompt (artificial world, emergent stories).

## Intent
A browser artificial-life world where thousands of individuals with genes, needs, memory and
personality live inside a feedback ecology. Stories (famine, extinction, settlement, dynasty)
must emerge from systems, never from scripts. The user watches (Observer) or changes conditions
(God mode) but never dictates a creature's choice. Surprising the creator is the success test.

## Goals
- Static site (GitHub Pages), fully offline after load, no paid APIs, no per-creature LLM.
- Thousands of simulated individuals at interactive frame rates on a ~7 GB RAM laptop.
- Every statistic is derived from real simulation state; nothing decorative.
- Deterministic from a seed (saves, replays and tests are exact).
- Extensible: new species, genes, behaviours and systems added as modules, not rewrites.

## Non-goals / anti-goals
- No scripted events, no random-choice "AI", no fake statistics, no attributes without consequences.
- No backend, no cloud generation, no heavy dependencies.
- Not a conventional game: no win state.

## Slicing (each slice playable, tested, committed before the next)
1. **Ecology core (this plan):** terrain, water, climate and seasons, soil and plants, rabbits, deer,
   lions, genetics, needs, reproduction, death, decomposition, observer camera and inspector,
   save/load, event log.
2. Humans: personalities, memory, families, children, gathering, hunting, farming, settlements.
3. Society: economy, ownership, inheritance, trade, migration, conflict, culture.
4. Historian and God mode: narrative from the event log, disasters, spawning, world tools.
5. Intelligence research: per-species learning, social and cultural transmission, level-of-detail simulation at scale.

## Approaches considered
- A. TypeScript + Vite, simulation in a Web Worker on typed arrays (structure of arrays), custom
  Canvas2D renderer, upgrade to WebGL2 instancing if profiling demands. **Chosen (builder's call).**
- B. Phaser 4 as renderer and scene graph, simulation in a worker. Rejected: its object-per-sprite
  model costs too much at thousands of entities and adds a big dependency; kept only as reference.
- C. WebGL2/WebGPU from day one. Rejected for slice 1: premature; Canvas2D with pre-baked chunks
  is enough until measured otherwise, and the render layer stays swappable behind one interface.

## Architecture (calls made by the builder)
- `sim/` (worker, no DOM): seeded RNG, world grid in chunks, fields (elevation, moisture, temperature,
  fertility, plant biomass, nutrients as Float32Array), species registry, creature store (SoA),
  spatial hash, systems run in fixed order at fixed tick, event bus into a typed event log.
- `render/` (main thread): camera, chunk terrain cache on offscreen canvases, procedural sprites
  drawn once to an atlas, level-of-detail (dots/shapes far, animated sprites near), interpolation
  between sim snapshots.
- `ui/`: HUD, inspector, population graphs, speed control, event feed.
- `persist/`: snapshot serialisation, IndexedDB autosave, JSON/binary export and import.
- Worker protocol: batched snapshots (transferable buffers) out, commands in.
- Decisions: utility AI with event-driven re-evaluation and per-creature staggered update frequency;
  each species has its own perception, drives and cognition parameters; memory is a small
  importance-weighted ring (places and individuals) with decay.
- Genetics: real genome array per individual (diploid alleles, mutation, crossover); traits derived
  from alleles and environment; heritable behaviour tendencies; inbreeding measured from kinship.
- Ecology: plants as biomass field with growth limited by water, light, temperature and nutrients;
  grazing removes biomass; death returns nutrients via decomposition; overgrazing lowers fertility
  slowly (environmental memory); fire and drought are emergent from climate fields in later slices.

## Constraints
- Hosting (user, 2026-12-15): GitHub Pages first; Vercel is acceptable if Pages proves insufficient. The build stays a plain static `dist/` that works on both. Pages cannot send COOP/COEP headers, so slice 1 avoids `SharedArrayBuffer`; on Vercel, headers could enable it later if profiling shows transferable buffers are the bottleneck.
- Memory budget: world 512x512 cells x ~8 float fields, up to ~20k creatures at 64 bytes each in slice 1.
- Dev servers and renders kept light; stop them after use.

## Testing
Vitest for simulation: determinism (same seed, same state hash), conservation checks (nutrients),
predator-prey cycles over long runs without extinction crash, genetics inheritance statistics,
save/load round trip. Browser smoke test with screenshot before claiming the renderer works.

## Left to the builder
Exact species parameters, sprite art, UI layout, tuning constants (tuned by running the sim headless).
