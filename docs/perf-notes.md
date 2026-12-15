# Performance notes (slice 1), measured on the 8-core, ~7 GB, no-GPU laptop

- Headless, 256x256 world, 2,175 creatures: 3.2 ms per tick (about 315 ticks/s). Split per creature-call: decide 3.0 us (runs for ~8-15% of creature-ticks), act 0.26 us, metabolize 0.39 us, gestation 0.04 us.
- Browser (Chrome, worker + Canvas2D), about 2,000-4,000 creatures: 1x = 1.0x achieved, 16x = 15.4x, 256x = 7.8x achieved. The page stays at 56-60 fps at every speed because the simulation runs in a worker on a 12 ms time budget; the HUD shows requested and achieved speed.
- 1x is one simulated day per second (24 ticks/s). 256x needs about 6,000 ticks/s and is not reachable with thousands of creatures yet.
- Cost grows roughly linearly with creatures. At the 20,000 capacity expect ~30 ms/tick (about 35 ticks/s: fine for 1x, slow above).
- Tried: coarse predator-presence grid (small gain), per-tick seasonal temperature cache (small gain). No single hot spot is left; the real fix is slice 5 (aggregate simulation of far herds, per-species update rates, then WebGL2 instancing if rendering becomes the limit).
- Rendering: terrain is one baked image per season step; creatures are dots when zoomed out and procedural sprites (capped at 3,000) when zoomed in; interpolated between 20 Hz snapshots.
