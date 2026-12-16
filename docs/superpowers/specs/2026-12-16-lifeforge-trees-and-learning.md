# Patch 6: trees and shrubs. Patch 7: learning. (draft for two-agent review)

User, 2026-12-16: "take inspiration from worldbox how their tree, shrubs behave ... i don't see any tree or shrubs
when i zoom in" and "we are adding reinforcement learning logics right like this action gives rewards this does not
... so that after each death the next gen of that species behave accordingly". Realism rule applies.

## Patch 6: trees and shrubs
- Own SoA store `Flora` (cap ~12k): kind (oak-like broadleaf, pine, berry shrub), cell position, age, size 0..1,
  fruit 0..1, id. Separate from the grass field and the abstract `forage` field.
- Lifecycle every 24 ticks: grow with wetness, season, soil fertility; mature trees drop seed nearby (and animals
  carry shrub seed further); seedlings compete for light (no sprout under dense canopy); die of age or long drought;
  dead trees stand grey, then fall and feed soil nutrients.
- Fruit ripens late summer/autumn on shrubs and broadleaf (mast). People gather from fruiting plants (adds to pack);
  deer browse seedlings and shrubs; rabbits eat seedlings (this limits forest spread).
- Cover: a cell near shrubs/trees counts as cover for prey detection, fawn hiding and escape routes.
- World starts with forests already placed by moisture/elevation noise; old saves get seeded deterministically on load.
- Rendering: procedural sprites, depth-sorted with animals, sway in wind, season colours, bare in winter, fruit dots;
  when zoomed out, forests baked as darker canopy into the terrain or drawn as dots. Culling via per-chunk index.

## Patch 7: learning
- Per-creature small policy bias: for each action a learnable weight added to the existing utility score
  (e.g. 16 int8 values: action x context {day/night, near water/not}), saved, reset on slot reuse.
- Reward events within a life: ate (+), drank (+), mated (+), was attacked or alarmed (-), went hungry for long (-).
  Credit to the last few (action, context) pairs with an eligibility trace; learning rate is a heritable gene.
- Death itself cannot teach the dead: nearby conspecifics that witness a kill get a negative update for what they
  were doing (vicarious learning).
- Cultural transmission: at birth a fraction of the mother's learned weights is copied; juveniles following a parent
  drift toward the parent's weights. Humans also exchange weights when talking.
- Proof it works: a "Learning" panel plotting per species and per generation: share of predator encounters survived,
  and the mean learned weight for a few readable lessons ("drinking at night: avoided"). Headless A/B test with
  learning on vs off on the same seeds.

## Decisions after the two-agent review (binding)
Patch 6
- At most one plant per cell; per-cell index and cover grid are updated on every mutation and rebuilt identically on load.
- Flora draws randomness from its own stream (seed + tick), never `ctx.rng`. v2-v8 saves are seeded deterministically on load.
- Browse line: deer keep saplings down, rabbits keep seedlings down; only plants above reach grow into trees.
- Oaks mast in synchronised years. Most seed lands within 1-2 cells; a little is carried far by animals.
- Flora travels on the 2 s fields channel, never in the 20 Hz snapshot.
Patch 7
- Proof before claims: dangerous vs safe waterhole, four arms (learning, off, shuffled rewards, no inheritance), then move
  the lions and require the preference to reverse. Genes frozen for the experiment.
- Witness updates only from real attacks, hooked before `die`. Never punish Flee. Reward drive reduction, not being alive.
- Learn where as well as what (cost on remembered water/patch targets, cover as context). Multiplicative, clamped bias,
  switched off when starving or parched, decays toward zero, Int16 weights, own RNG stream.
- Humans decide by cascade, so they get learned place-avoidance only. No new gene (reuse Habitat as learning rate).
- With learning off the simulation must hash identically to the build before it.
