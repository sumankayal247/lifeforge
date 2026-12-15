# LIFEFORGE Slice 1 (Ecology Core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable, deterministic, saveable ecology: terrain, seasons, plants, rabbits, deer, lions with genes, needs, memory, reproduction and death, shown in a zoomable Observer view.

**Architecture:** A DOM-free simulation (`src/sim`) runs in a Web Worker on typed arrays (structure of arrays) at a fixed tick and posts batched snapshots. The main thread (`src/render`, `src/ui`) draws pre-baked terrain chunks plus creatures with level of detail, and sends commands back. Everything is seeded and deterministic.

**Tech Stack:** TypeScript, Vite, Vitest, Canvas2D, Web Worker, IndexedDB. No runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-15-lifeforge-design.md`

## Global Constraints

- Static site, GitHub Pages compatible (`base` configurable), works offline after load.
- No runtime dependencies, no network calls, no paid APIs, no LLM calls.
- Simulation code in `src/sim` must not touch the DOM, `Math.random` or `Date.now`; all randomness from the seeded RNG.
- Same seed and same commands give the same state hash after N ticks.
- World 256x256 cells in slice 1 (design cap 512x512); up to 20,000 creatures, hot fields 64 bytes or less each (alleles stored as Uint8, brains/memory in separate pooled arrays).
- Determinism: fixed iteration order everywhere in `src/sim`, no `Set`/`Map` iteration, creature references across time are stable ids, never slot indices.
- Level of detail must depend on simulation state (named, selected, flagged creatures), never on camera position, or where the user looks would change what happens.
- Every statistic shown in the UI is computed from live sim state.
- Commits: no Claude co-author, session or "Generated with" lines.

## Review Focus

- Seed 0, negative or huge seeds: world still generates, no NaN in any field.
- Total extinction of a species (or of all animals): sim keeps running, graphs and inspector do not crash.
- Creature at a world edge, in water, or on a full cell: moves, spawns and perceives without out-of-bounds reads.
- Zoom extremes and a window resize to tiny or huge: no blank canvas, no division by zero.
- Loading a corrupt, truncated or wrong-version save: clear error message, current world untouched.
- A lineage whose parent slot was recycled: kinship and the inspector use parent ids and a small ancestry log, never a reused slot.
- Speed 256x on a slow machine: the worker stays on its time budget, the UI shows the achieved speed, nothing freezes.

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `.gitignore`, `tests/smoke.test.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `test` (`vitest run`); path alias none; `vite.config.ts` reads `process.env.BASE` (default `./`).

- [ ] **Step 1:** Write `tests/smoke.test.ts` asserting `1 + 1 === 2`; run `npx vitest run` and see it fail (no config yet).
- [ ] **Step 2:** `npm init -y`, install dev deps `vite typescript vitest` only; add strict tsconfig (`"strict": true`, `"target": "ES2022"`, `"lib": ["ES2022","DOM","WebWorker"]`).
- [ ] **Step 3:** `index.html` with a full-window `<canvas id="view">` and `<div id="hud">`; `src/main.ts` logs "LIFEFORGE".
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expected: test passes, build emits `dist/`.
- [ ] **Step 5:** Commit "scaffold project".

### Task 2: Seeded RNG and noise

**Files:**
- Create: `src/sim/rng.ts`, `src/sim/noise.ts`
- Test: `tests/rng.test.ts`

**Interfaces:**
- Produces: `class Rng { constructor(seed: number); next(): number /*[0,1)*/; int(n: number): number; range(a: number, b: number): number; gauss(): number; fork(label: number): Rng; getState(): number; setState(s: number): void }` (sfc32 or mulberry32, seed hashed so 0 and negatives work); `valueNoise2D(seed: number, x: number, y: number): number` and `fbm(seed: number, x: number, y: number, octaves: number): number`, both in [0,1].

- [ ] **Step 1:** Tests: same seed gives same first 100 values; different seeds differ; seeds 0, -1, 2**53 give finite values in [0,1); `fork(1)` and `fork(2)` differ and do not advance the parent; `setState(getState())` restores the sequence; `fbm` stays within [0,1] over a 64x64 sample grid.
- [ ] **Step 2:** Run, expect FAIL. Implement both files. Run, expect PASS.
- [ ] **Step 3:** Commit "add seeded rng and noise".

### Task 3: World fields and terrain generation

**Files:**
- Create: `src/sim/world.ts`, `src/sim/terrain.ts`
- Test: `tests/terrain.test.ts`

**Interfaces:**
- Consumes: `Rng`, `fbm`.
- Produces: `class World { readonly w: number; readonly h: number; elevation, moisture, temperature, fertility, plant, nutrients, water, danger, wear: Float32Array /*length w*h*/; idx(x:number,y:number):number; inBounds(x:number,y:number):boolean; isWater(i:number):boolean }`; `danger` (kill-site scent) and `wear` (trampling) start at 0, decay every 8th tick, and are read by the AI (landscape of fear, paths); `generateTerrain(seed: number, w: number, h: number): World` (elevation from fbm with island falloff; rivers carved by tracing downhill from high cells; moisture from distance to water plus noise; biome fertility from moisture and slope).

- [ ] **Step 1:** Tests: deterministic (same seed, byte-identical `elevation`); no NaN or Infinity in any field for seeds 0, -5, 123456789; 15 to 40 percent of cells are water at 256x256 for seeds 1..5; fertility is 0 on water and within [0,1]; at least one river cell chain connects high ground to a lake or sea (flood-fill check).
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3:** Commit "generate terrain".

### Task 4: Climate, seasons and plant growth

**Files:**
- Create: `src/sim/climate.ts`, `src/sim/plants.ts`
- Test: `tests/plants.test.ts`

**Interfaces:**
- Consumes: `World`.
- Produces: `const TICKS_PER_DAY = 24; const DAYS_PER_YEAR = 120`; `seasonPhase(tick: number): number /*0..1 of year*/`; `temperatureAt(world: World, i: number, tick: number): number`; `rainfall(tick: number): number`; `growPlants(world: World, tick: number): void` (logistic growth limited by water, temperature, nutrients, fertility; spreads biomass to neighbors slowly; consumes nutrients proportionally); `graze(world: World, i: number, amount: number): number /*actually removed*/` (lowers `fertility` slowly when biomass was already below a stress threshold: overgrazing memory).

- [ ] **Step 1:** Tests: plants grow on fertile land and stay 0 on water; winter growth is lower than summer growth; `graze` never returns more than the biomass present and never makes it negative; repeated overgrazing of one cell lowers its fertility, and it recovers more slowly than it fell; total of `plant + nutrients` does not increase during `growPlants` when no external input (conservation within a small tolerance).
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3:** Commit "add climate and plants".

### Task 5: Species registry, creature store, spatial hash

**Files:**
- Create: `src/sim/species.ts`, `src/sim/creatures.ts`, `src/sim/spatial.ts`
- Test: `tests/creatures.test.ts`

**Interfaces:**
- Produces: `type SpeciesId = 0|1|2` (`RABBIT`, `DEER`, `LION`); `interface SpeciesDef { name; diet: 'herbivore'|'carnivore'; baseSpeed; baseSense; maxAge; adultAge; gestation; litter: [number,number]; mass; flees: SpeciesId[]; hunts: SpeciesId[]; geneCount }` and `SPECIES: SpeciesDef[]`; `class Creatures { capacity: number; count: number; alive: Uint8Array; id: Uint32Array; species: Uint8Array; tier: Uint8Array /*0 full, 1 coarse; reserved for slice 5*/; action: Uint8Array; flags: Uint8Array /*named, hurt, pregnant, infected*/; heading: Float32Array; x,y,vx,vy,energy,water,health,age: Float32Array; parentIdA,parentIdB: Uint32Array /*stable ids, 0 = founder*/; genes: Uint8Array /*capacity*geneCount*2 alleles, 0..255*/; spawn(species: number, x: number, y: number): number /*-1 if full*/; kill(i: number, cause: number): void; forEachAlive(fn:(i:number)=>void): void }` (free-list reuse of dead slots; never hands out an index of a live creature); `class SpatialHash { constructor(w:number,h:number,cell:number); rebuild(c: Creatures): void /*counting sort into flat Int32Array, no per-call allocation*/; query(x:number,y:number,r:number,out:Int32Array): number /*count*/ }`; rebuilt every 2 ticks.

- [ ] **Step 1:** Tests: `forEachAlive` visits in ascending slot order; spawn assigns increasing unique ids and reuses killed slots; spawn at capacity returns -1 without corrupting; `query` returns exactly the creatures within radius (compare against brute force on 500 random creatures, including positions at the world edges).
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3:** Commit "add creature store and spatial hash".

### Task 6: Genetics

**Files:**
- Create: `src/sim/genetics.ts`
- Test: `tests/genetics.test.ts`

**Interfaces:**
- Consumes: `Creatures`, `Rng`.
- Produces: `enum Gene { Speed, Sense, Endurance, Metabolism, Fertility, Lifespan, DiseaseResist, Boldness, Social, Vigilance, Patience, Habitat }` with real trade-off costs so selection cannot max everything (Speed and Sense raise Metabolism cost; Fertility lowers Lifespan and adult endurance; Habitat prefers grass vs cover at a foraging penalty elsewhere); `geneticDistance(c: Creatures, a: number, b: number): number /*0..1*/`; `randomGenome(c: Creatures, i: number, rng: Rng): void`; `inherit(c: Creatures, child: number, a: number, b: number, rng: Rng, mutationRate: number): void` (each gene: pick one allele from each parent, then mutate with Gaussian step, clamp [0,1]); `trait(c: Creatures, i: number, g: Gene): number` (mean of the two alleles); `kinship(c: Creatures, a: number, b: number, log: AncestryLog): number /*0..1, depth 3, via parent ids*/`; `class AncestryLog { record(id:number, parentA:number, parentB:number): void; parents(id:number): [number,number] }` (compact ring so dead ancestors remain resolvable). Behaviour genes (Boldness, Vigilance, Patience, Social) feed the utility weights in Task 7; a per-creature brain pool is reserved for slice 5, not built.

- [ ] **Step 1:** Tests: over 2,000 children the mean offspring trait is within 0.02 of the mid-parent value; variance among siblings is above 0; mutation rate 0 gives alleles that each equal one parent allele; all alleles stay in 0..255; a creature with every trait gene at maximum has lower fitness (energy balance) than a mid-valued one in a headless 1-year test; `kinship` of siblings is still correct after one parent's slot has been recycled by another creature; `kinship` of siblings is greater than that of unrelated individuals and is 0 for founders.
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3:** Commit "add genetics".

### Task 7: Needs, perception, memory and utility AI

**Files:**
- Create: `src/sim/ai.ts`, `src/sim/memory.ts`, `src/sim/behaviors.ts`
- Test: `tests/ai.test.ts`

**Interfaces:**
- Consumes: `Creatures`, `World`, `SpatialHash`, genetics `trait`.
- Produces: `enum Action { Wander, Graze, Drink, Flee, Hunt, Rest, Mate }`; `class Memory { constructor(slots: number); remember(kind: number, x: number, y: number, weight: number): void; recall(kind: number): {x:number;y:number}|null /*highest weight*/; share(from: number, to: number, trust: number): void /*copy best food, water and danger slots, weighted by trust*/; decay(): void }` (stored per creature in a flat typed array, fixed slots, weakest entry evicted, weight decays each call); `decide(i: number, ctx: SimContext): Action` where utilities combine hunger, thirst, energy, fear (nearest threat within sense), mating drive, boldness and memory (remembered food or water site raises Graze or Drink utility and gives a target), the `danger` field (prey avoid recent kill sites), plant cover (dense cover lowers a predator's detection range: prey refuge) and predator satiation (a fed lion does not hunt; hunting has handling time, a Holling type II response); `act(i: number, action: Action, ctx: SimContext, dt: number): void` (move, eat, drink, attack). Creatures re-decide only on events (threat seen, need crossing a threshold, target reached) or every 8 to 16 ticks staggered by `id % 16`.

- [ ] **Step 1:** Tests on a small hand-built world: a starving herbivore with plants nearby chooses Graze; a thirsty one chooses Drink; a herbivore with a lion inside its sense range chooses Flee over Graze; a bold lion hunts at lower hunger than a timid one (same inputs, different Boldness gene); a full lion ignores prey in range; prey with plant cover nearby is detected at shorter range than prey in the open; a herd-mate that meets a creature who knows a water site learns it via `share`; a creature remembers a water site and walks to it when thirst rises and no water is visible; `decide` is not called for most creatures on a given tick (count calls over 160 ticks, expect fewer than 25 percent of creature-ticks).
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3:** Commit "add needs, memory and utility AI".

### Task 8: Life cycle, ecology coupling and events

**Files:**
- Create: `src/sim/lifecycle.ts`, `src/sim/events.ts`
- Test: `tests/lifecycle.test.ts`

**Interfaces:**
- Consumes: Tasks 3 to 7.
- Produces: `enum EventKind { Birth, Death, Extinction, Migration, Famine, Drought, Outbreak }`; events carry an `importance: number` (extinction and outbreak high, single birth low); bursts of births and starvations in one area and week are aggregated into one event with a count; `class EventLog { push(tick:number, kind:EventKind, species:number, a:number, b:number, x:number, y:number): void; toArray(): SimEvent[]; clear(): void }` (ring buffer, capacity 50,000); `metabolize(c, world, tick)` (energy and water drain scaled by Metabolism and mass; starvation and old age reduce health); `reproduce(ctx)` (mature, fed, healthy, non-kin-limited pair within range; gestation timer; litter size from Fertility; offspring via `inherit`; juveniles dependent on mother for food until `adultAge`); `die(ctx, i, cause)` (adds a carcass: returns mass-proportional nutrients to the cell, carnivores can scavenge fresh carcasses); extinction event emitted when a species count drops to 0; `spreadDisease(ctx)` (one pathogen with a mutating transmissibility; infection chance rises with contact count from the spatial hash, falls with DiseaseResist; infected lose health; recovery gives temporary immunity), which acts as density-dependent regulation; when a species reaches 0, a rare logged `Migration` immigrant group may arrive from off-map after a delay (never a silent respawn).

- [ ] **Step 1:** Tests: an outbreak starts from one infected creature, grows with density and dies out; a sparse population is not wiped by it; immigration after extinction is logged as Migration with the delay respected; a creature with 0 energy loses health and dies of starvation; a creature past `maxAge` dies; death adds nutrients equal to its mass-derived value (within 1 percent) to its cell; a mating pair of rabbits with food produces 1..litter offspring after gestation and the child is not mature; kin above a threshold do not mate; extinction event fires exactly once when the last lion dies; `EventLog` keeps only the newest 50,000 and stays ordered.
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3:** Commit "add life cycle and event log".

### Task 9: Simulation loop, determinism and long-run ecology

**Files:**
- Create: `src/sim/sim.ts`, `src/sim/worker.ts`, `src/sim/protocol.ts`, `src/sim/stats.ts`
- Test: `tests/sim.test.ts`, `tests/ecology.test.ts`

**Interfaces:**
- Produces: `class Sim { constructor(seed: number, opts?: {w:number;h:number;capacity:number}); tick: number; world: World; creatures: Creatures; events: EventLog; step(n?: number): void; stateHash(): number; populations(): number[]; snapshot(): Snapshot; applyCommand(cmd: Command): void }`; `Snapshot { tick; achievedSpeed: number; data: Float32Array /*per creature: id, x, y, heading, species, action, flags, ageFraction*/; count; populations: number[]; season: number; rain: number; dayFraction: number }`; protocol types `Command = {type:'speed';value:number}|{type:'spawn';species:number;x:number;y:number;n:number}|{type:'save'}|{type:'load';data:ArrayBuffer}` and worker messages built from them; initial population seeded by habitat suitability (rabbits and deer on grass, lions near herds).

- [ ] **Step 1:** Tests: two `Sim`s with the same seed give equal `stateHash()` after 2,000 ticks; different seeds differ; `step` runs with zero creatures of any species without throwing; a 20 simulated year headless run (seed 1) ends with rabbits and deer alive and no NaN in any field; over seeds 1 to 5 at least four of five keep all three species alive for 10 years, and populations show a rise and fall (max over min above 1.5) so the ecosystem is dynamic, not frozen.
- [ ] **Step 2:** Run, expect FAIL; implement `Sim` with fixed system order (climate, plants, rebuild hash, decide and act, metabolize, reproduce, deaths, stats); wire `worker.ts` to run ticks in time slices of about 10 ms (wall clock only decides how many ticks run, never sim logic), post snapshots at 20 Hz through a pool of 3 transferable buffers handed back by the main thread (no per-post allocation, no SharedArrayBuffer because Pages lacks COOP/COEP), and report `achievedSpeed`.
- [ ] **Step 2b (emergence harness, `tests/emergence.test.ts` and `src/sim/metrics.ts`):** `cyclePeriod(series: number[]): number`, `traitVariance(sim: Sim, g: Gene): number`, `actionEntropy(sim: Sim, species: number): number`. Tests over 30 simulated years and seeds 1 to 8: at least 6 of 8 seeds keep all three species alive; predator and prey series show a cycle (autocorrelation peak) and bounded amplitude; trait variance of at least one gene stays above a floor (not frozen); perturbing one creature's position changes the state hash by year 5 (not trivially stable); ablation: with disease off, peak rabbit density is higher than with it on.
- [ ] **Step 2c (benchmark):** a headless run at 20,000 creatures reports ticks per second and the hash rebuild cost; record in `docs/perf-notes.md`; if under 60 ticks per second, profile the measured hot spot first.
- [ ] **Step 3:** Run all tests, expect PASS. If the long run fails, tune constants in `species.ts` and `plants.ts` only, re-run until it passes, and record final values in a comment.
- [ ] **Step 4:** Commit "add simulation loop and ecology tests".

### Task 10: Renderer and camera

**Files:**
- Create: `src/render/camera.ts`, `src/render/terrainCache.ts`, `src/render/sprites.ts`, `src/render/renderer.ts`
- Test: `tests/camera.test.ts`

**Interfaces:**
- Consumes: `Snapshot`, terrain fields (sent once at start and when changed).
- Produces: `class Camera { x:number; y:number; zoom:number; screenToWorld(sx:number,sy:number):{x:number;y:number}; worldToScreen(wx:number,wy:number):{x:number;y:number}; zoomAt(sx:number,sy:number,factor:number): void /*clamped*/; visible(w:number,h:number): {x0:number;y0:number;x1:number;y1:number} }`; `class Renderer { constructor(canvas: HTMLCanvasElement); setWorld(...): void; draw(snap: Snapshot, cam: Camera, alpha: number): void }`. Terrain is baked once into a single offscreen image (hillshade from elevation, water with shore foam, vegetation colour from plant biomass), re-baked only when the season index changes; chunking is added only if a 512x512 world needs it. A cheap weather and light layer: day/night multiply overlay from `dayFraction`, rain streaks from the real `rain` value, vignette at low zoom. Creatures: dots when zoomed out, procedural sprites from an atlas (a few body variants per species, tinted by size, colour and speed genes so lineages are visible) when zoomed in, drawn only inside the viewport and capped at about 3,000 sprites, oriented by `heading`, pose chosen by `action`, positions interpolated by `alpha`. Everything sits behind the `Renderer` interface so a WebGL2 instanced renderer can replace it later.

- [ ] **Step 1:** Camera tests: `screenToWorld(worldToScreen(p)) == p`; `zoomAt` keeps the world point under the cursor fixed; zoom clamps to the min and max; zero-size viewport does not throw or return NaN.
- [ ] **Step 2:** Run, expect FAIL; implement `camera.ts`; run, expect PASS.
- [ ] **Step 3:** Implement the renderer files (not unit tested; verified in Task 12).
- [ ] **Step 4:** Commit "add camera and renderer".

### Task 11: UI and controls

**Files:**
- Create: `src/ui/hud.ts`, `src/ui/inspector.ts`, `src/ui/graphs.ts`, `src/ui/input.ts`; modify `src/main.ts`, `index.html`

**Interfaces:**
- Consumes: worker messages, `Camera`, `Renderer`.
- Produces: mouse drag pans, wheel zooms to cursor, click selects the nearest creature (via a worker query reply returning `{id, species, age, energy, water, health, genes[], parentIds[], memory[]}`), `F` follows the selection, Space pauses, `1`..`5` set speed (1x, 4x, 16x, 64x, 256x), a population line graph per species over time (rolling, from real stats), season and year readout, achieved speed next to requested speed, step-one-tick key, an event feed that turns the log into readable lines (templates per kind, aggregated bursts, click a line to jump the camera), and an auto-director on `C` that glides to the highest-importance recent event with hold time and cooldown, and any drag returns to free look.

- [ ] **Step 1:** Implement the UI modules. Graph code must handle all-zero and single-point series without NaN.
- [ ] **Step 2:** `npm run build` passes with no type errors.
- [ ] **Step 3:** Commit "add observer UI".

### Task 12: Persistence and Pages build

**Files:**
- Create: `src/persist/save.ts`, `.github/workflows/pages.yml`
- Test: `tests/save.test.ts`

**Interfaces:**
- Produces: `serialize(sim: Sim): ArrayBuffer` (magic `LFRG`, version 1, then fields, creatures, event log, rng state, tick); `deserialize(buf: ArrayBuffer): Sim` (throws `SaveError` with a readable message on bad magic, wrong version, truncated data); IndexedDB autosave every 60 real seconds and on `visibilitychange`; Export and Import buttons.

- [ ] **Step 1:** Tests: round trip (serialize, deserialize, step 500 ticks) gives the same `stateHash()` as the original stepped 500 ticks; empty buffer, wrong magic, version 99 and a truncated buffer each throw `SaveError` and do not return a partial sim.
- [ ] **Step 2:** Run, expect FAIL; implement; run, expect PASS.
- [ ] **Step 3:** Add the Pages workflow (build with `BASE=/<repo>/`, upload `dist/`). Do not push or enable Pages without asking the user.
- [ ] **Step 4:** Commit "add save and load".

### Task 13: Browser verification and performance

**Files:**
- Create: `tests/perf.bench.ts` (optional), `docs/perf-notes.md`

- [ ] **Step 1:** Run `npm run dev` (kill it afterwards). In Chrome, load the page and take screenshots at three zoom levels: whole world, a herd, a single animal. Confirm creatures move, seasons tint the land, graphs update, selection and follow work.
- [ ] **Step 2:** Test the Review Focus items in the browser: extreme zoom, tiny and huge window sizes, spawn a species via a console command until capacity, kill all lions (God command `spawn` with n=0 is not enough; add a debug `cull` command) and keep running.
- [ ] **Step 3:** Measure ticks per second headless and frame time in the browser at 5,000 and 20,000 creatures; record in `docs/perf-notes.md`. If under 30 fps at 5,000, profile before changing anything and fix the measured hot spot.
- [ ] **Step 4:** Run `npm test` and `npm run build`; commit "verify and document performance".

---

**Self-review:** The spec's slice 1 items (terrain, water, seasons, soil and plants, three species with genes, needs, reproduction, death, decomposition, observer camera and inspector, save/load, event log) map to Tasks 3 to 12. Determinism and conservation tests are in Tasks 2, 4, 9. Slices 2 to 5 are deliberately out of scope. Type names (`Sim`, `Snapshot`, `Creatures`, `Gene`, `Action`) are used consistently across tasks.
