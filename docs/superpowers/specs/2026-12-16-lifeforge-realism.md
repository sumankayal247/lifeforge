# LIFEFORGE: realism pass (draft for two-agent review)

User, 2026-12-16: "yes make these 5 patches back to back, after each patch make sure it works before moving on,
for every question you have think of ultimate realism."

Root cause from the 40-point audit: every creature acts alone, and at 1x a second is a whole simulated day.
Each patch ships separately to the live site, only after unit tests, a headless run and a browser check.

## Patch 1: time and motion (audit 1, 7, 10, 11)
- Speed presets become: Watch = 2 ticks/s (a day lasts 12 s), Day = 24 ticks/s (today's 1x), 4x, 16x, Max. Default Watch.
- Renderer interpolates across the real interval between ticks, with a per-id smoothed display position and facing
  (turn hysteresis), so motion is continuous at 2 ticks/s. Gait cadence follows on-screen ground speed.
- Sim: stamina per creature (sprinting drains it, rest restores it; lions drain fastest, deer and people slowest;
  an exhausted predator breaks off). Activity budget: foragers pause between moves. Separation: animals that
  overlap nudge apart. Turn-rate limit for non-emergency movement.

## Patch 2: awareness of each other (5, 6, 9, 21, 27, 28)
- Deer herd: cohesion and alignment weighted by the Social gene; rabbits loose colonies.
- Alarm: a creature that detects a predator raises an alarm that spreads to conspecifics in earshot with a delay,
  decaying per hop. Alarmed animals flee the reported position without having seen the predator.
- Escape: rabbits jink and make for dense cover, deer bound toward cover, whole herd goes the same way.
- People: Talk action near others when idle (speech bubble, shares remembered food/water places and danger),
  shout on seeing a lion, adults group up and drive it off (lion loses nerve with the number of armed adults),
  kin run to someone being attacked.

## Patch 3: death and food as events (2, 3, 4, 23, 25)
- Carcass entities (own SoA store): species, meat left, age. Drawn lying down, then picked over, then bones.
- Killing leaves a carcass; predators must stay and eat over hours; foxes and lions scavenge; lions defend a kill.
- Stalking: lions and foxes approach slowly (crouched sprite) until rush distance, with prey detection depending on
  stalker speed and cover; a blown stalk usually ends the hunt.
- Grief: partner, parents and children of a dead person go to the body, sit with it, then work less for days; burial.
- People butcher a kill and carry meat home in loads; no teleporting into the store.

## Patch 4: family and memory (12, 13, 14, 29, 31, 37, 38; bugs 22, 32, 33)
- Animal homes: rabbit warrens, fox earths, lion territory centres; rest and give birth there; flee to them.
- Newborn stage per species: fawns lie hidden and still, rabbit kits stay in the nest, cubs and fox kits wait at the
  den then trail the mother. Mothers charge small threats to their young.
- People: infants are carried (drawn on the parent), never act alone. Children are fed from a carer's pack and the
  store. Care falls to mother, then father, then grandparents, then camp kin (adoption). Couples move into one camp.
  Nobody courts someone who cannot say yes. Older children shadow gathering adults and learn skill and places.

## Patch 5: the world pushes back (8, 17, 18, 19, 20)
- Night: per-species night vision changes detection range; lions and foxes active at night, deer and rabbits at dawn/dusk.
- Salt water (connected to the map edge) is undrinkable; fresh water concentrates animals.
- Weather: seeded stochastic wet and dry spells feed a soil-moisture value that limits plant and forage growth; droughts.
- Small waterholes shrink in droughts and refill with rain. Deer, lions and people wade narrow rivers slowly.
- Winter: body fat builds in autumn and is burned in winter; adults in poor condition die in late winter.

## Constraints
Deterministic from the seed; old saves (v2, v3) keep loading; 60 fps zooming stays; realism rule from CLAUDE.md
(cite the real fact next to each biological constant, never tune for survival). Out of scope for now: audit items
15, 16, 24, 26, 34, 35, 36, 39, 40.

## Decisions after the two-agent review (binding)
Patch 1
- Interpolate only across tick changes (same-tick snapshots must not rotate prev/cur); clear on init/load. Turning is
  smoothed in the renderer (display follower + facing hysteresis), not with a sim turn-rate limit, which would orbit targets.
- New per-creature state is a v4 save field with a load default, reset on slot reuse, included in stateHash.
- Endurance order: people far the best; deer and rabbits tire quickly; lions tire fastest (Bramble & Lieberman 2004).
- Separation is staggered, never pushes into water, never writes vx/vy.
Patch 2
- Alarm has a saved `due` tick (>= now+1); never propagate inside the slot loop. Radii: rabbit thump 1-3 cells, deer snort 5-15.
- Flight-initiation distance: prey watch a distant walking predator and bolt only when it is close or rushing.
- Deer groups are female+young (2-15), stags apart outside the rut. Fleeing from a point must work without a live slot.
- Talk bubbles mostly at the evening fire. Small children run away from a lion, adults run to kin. New enum values appended.
Patch 3
- Chase is a sub-tick episode: stalk, freeze when prey looks up, rush from <= 2 cells; animate over a few seconds.
- Carcass refs use their own slot+id, never targetSlot. Remove the instant meal, the old carcass deposit and the store teleport together.
- Foxes carry a rabbit off; lions take hours; bones persist months. Burial is same-day; camps often move after a death.
Patch 4
- Fawns hide 5-10 sim days away from the mother; rabbit kits stay in the nest; cubs hidden, fox kits underground, both fox parents provision. Deer have no den.
- An unweaned orphan lives only if a lactating woman takes it (Sear & Mace 2008). Couples' residence is flexible.
- Carried infants are excluded from targeting and separation and synced after the main loop.
Patch 5
- Existing bug: deer rut window is wrong; correct to ~[0.80, 0.92] (May-June births) before adding winter.
- Salt = connected to the edge AND elevation <= sea level, otherwise every river turns salt.
- Weather derived from hash(seed, day) where possible. Night detection with moon phase. Winter hits fawns, the old, rut-worn stags first.
