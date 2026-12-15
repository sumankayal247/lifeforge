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
