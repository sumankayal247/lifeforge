# LIFEFORGE slice 2: humans (draft for two-agent review)

Status: draft, 2026-12-16. User go-ahead: "full throttle ahead"; no approval gate.

## Intent
A small band of foragers enters the existing ecology. Families, personalities and, eventually, a farming
hamlet should appear because individuals solve survival problems, never because a script says so. The band
may also die out. Realism rule applies: cite the real fact next to each biological constant.

## Scope
In: personalities that drift with experience, memory, pair bonds and families, dependent children, gathering,
hunting (deer, rabbits), carrying food to a home site, shared family food store, huts, discovery and spread of
farming, farm plots, lions preying on humans, human disease, named people, life stories in the event log,
human sprites with visible activity, inspector (name, family, personality, what they are doing and why).
Out (slice 3+): trade, money, land law, inheritance disputes, war, leadership, institutions, God mode.

## Approach (draft)
- Humans are species 4 in the existing SoA `Creatures` store: reuse needs, genes, kinship, ancestry, disease,
  save/load, snapshot, spatial hash.
- Human-only state lives in a side store `Humans` indexed by slot and validated by id: personality (curiosity,
  caution, generosity, industry, sociability), partner id, mother/father id, home id, carried food, farming skill.
- Homes are a second small SoA `Homes`: position, food store, hut level, plots, founded tick, resident count.
- Decisions: a separate `decideHuman` utility function (Gather, Hunt, Haul, Eat from store, Drink, Flee, Rest,
  Court, Care, Build, Till, Harvest, Explore), same event-driven cadence as animals.
- Children cannot feed themselves until ~7 years; they eat from the family store; orphans are adopted by kin
  at the same home if any, otherwise they are very likely to die.
- Farming is discovered: an adult who gathers repeatedly near home with a full store and high curiosity has a
  small chance to learn it; knowledge spreads by co-residence and parent to child; a plot is a world cell whose
  fertility is drawn down by each harvest and recovers when fallow.
- Start: one band of about 30 adults and children placed near fresh water. A year is 120 days, 24 ticks a day.

## Order of work
1. Human species + store + decide/act for gather, hunt, drink, flee, rest; save/load; determinism tests.
2. Homes, families, pregnancy and children, food store.
3. Farming and huts.
4. Rendering (human sprites, huts, plots), inspector, narrative events, "find people" camera button.
5. Long headless runs for realism checks, browser test, review, ship.

## Decisions after the two-agent review (2026-12-16)
These override the draft above where they differ.

Kept:
- Species 4 plus a side store validated by `owner id == creature id`; parents and grandparents (6 ids) stored per
  human so incest checks never depend on the shared ancestry ring, which rabbits overwrite within years.
- Rabbit slot quota, so a rabbit boom cannot silently block other species' births.
- Old (v2) saves must still load. A format bump must never delete the user's autosave.
- Camp-wide food sharing (hunting mostly fails; foragers share meat). Separate seasonal edible-forage field:
  humans cannot live on grass.
- Birth spacing by nursing (~3 y; !Kung ~4 y, Hadza 3.4, Ache 3.1), ending early if the infant dies; no
  conceptions after ~45. Foraging return rises with age and skill, no cliff at 7.
- Camps move when local returns fall well below a remembered alternative (marginal value theorem) and split when large.
- Farming is not unlocked: seeds dropped at camps raise forage yield there ("middens"). Gardens are a consequence.
- Lions avoid groups of adults; lone people are at real risk.
- Calibration targets are measured, never enforced: ~27% die in year 1, ~47% before puberty (Volk & Atkinson 2013),
  bands of ~28 adults (Hill et al. 2011). A band dying out is valid.
- Start with a real age pyramid, couples already formed and pregnancies under way, so things happen in the first minutes.
- A "Meet someone" button that follows a named person, with a one-line reason for what they are doing.
- `stateHash` covers human and camp state.

Deferred:
- Reciprocity memory and grudges (slice 3, with economy), grandmother provisioning, graves, "skip to next life event",
  meat spoilage, human-specific epidemics.
