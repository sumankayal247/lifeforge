# LIFEFORGE project rules

Design: docs/superpowers/specs/2026-12-15-lifeforge-design.md
Plan (slice 1): docs/superpowers/plans/2026-12-15-lifeforge-slice1-ecology.md

## Big decisions: ask two agents first (the user's rule, said 2026-12-15)

Before any complex decision that could change the future of the game (architecture, engine or renderer
choice, AI model, save format, genome layout, how a new system couples to the ecology, a new slice's design),
run the parallel-agents routine:

1. Invoke the `superpowers:dispatching-parallel-agents` skill.
2. Start two read-only agents in the same response, each with a self-contained prompt and a DIFFERENT angle
   (for example: simulation science and AI depth vs rendering, performance and observer experience; or
   cautious/robust vs ambitious/novel). Tell them not to edit files, point them at the design doc and plan,
   and ask for under 450 words: ideas with cost, which task they change, and flaws they see.
3. Read both reports, keep only the best points (real bugs first, then the most emergence per unit cost),
   defer the rest to a later slice, and write the merged result into the design or plan, then commit.
4. Give the user a short summary of what was kept and what was deferred.

Small, reversible choices (names, constants, UI layout) do not need this.
Agent reports are advice, not user approval.

## Cost rule (user's ultimate goal, 2026-12-15)
Make cool things without paying. Free, open-source, offline, browser-only. No paid APIs or tiers, no paid hosting
beyond free GitHub Pages or Vercel hobby. If something would cost money, say so and ask first.

## Realism rule (user, 2026-12-15)
Do not tune constants just to make species survive. For every behaviour and number, ask what that animal really does
in that situation (real gestation, litter, lifespan, diet, hunting habits, herd and migration behaviour, thirst, seasons)
and model that. Collapse, boom-bust and extinction are valid emergent outcomes (the vision lists them). A fix is
allowed only if it makes the model MORE realistic (e.g. mates find each other by calls and scent, dung returns
nutrients, lions skip small prey they cannot live on), never if it only props a population up. Cite the real-world
fact in a code comment next to each biological constant. No silent respawns; immigration is God-mode only.

## Bounce-back rule (user, 2026-12-15)
Recovery must come from real mechanisms, never respawns: compensatory breeding when food per animal rises
(r-strategists like rabbits rebound fast, lions slowly), natal dispersal of young animals into empty ground and
toward distant mates (recolonisation from surviving pockets), plant seed banks, slow soil recovery, predators
starving or leaving when prey is gone, migration toward food and water. Total extinction of a species stays final.

## Lions are visitors (user, 2026-12-16)
The map is ~26 km2 and a pride's range is 50-200 km2, so lions walk in from outside, hunt for days or weeks, and walk out
again (src/sim/visitors.ts). This is the one approved exception to "immigration is God-mode only". They do not breed on the map.

## Outsiders marry in (user, 2026-12-16)
Second approved exception to "immigration is God-mode only": when a grown, single person has nobody unrelated to pair with,
a young adult from another band may occasionally walk in (`newcomerTick` in src/sim/humans.ts). Never to a band that has died out.
