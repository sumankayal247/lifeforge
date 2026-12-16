# LIFEFORGE

**Play it:** <a href="https://sumankayal247.github.io/lifeforge/" target="_blank" rel="noopener noreferrer">https://sumankayal247.github.io/lifeforge/</a> (opens in a new tab; GitHub's own README view ignores `target`, so Ctrl/Cmd-click or middle-click there to open a new tab)

A browser artificial-life world: terrain, seasons, plants, people who live in camps and raise families, and rabbits, deer, foxes and lions with genes, needs, memory,
breeding seasons, disease, dispersal and death. Everything is simulated (nothing is scripted) and deterministic from a seed.
Runs entirely in the browser, offline after loading. Free and open source tooling only.

    npm install
    npm run dev      # play
    npm test         # simulation, genetics, people, persistence and emergence tests
    npm run build    # static site in dist/ (set BASE=/repo/ for GitHub Pages)

Controls: drag pan, wheel zoom, click a creature to inspect, F follow, C auto-director, space pause, 1-5 speed (1x-256x),
`.` step one tick, Export/Import saves a `.lfrg` file. The world autosaves to the browser every minute.

Design: `docs/superpowers/specs/`, plan: `docs/superpowers/plans/`, rules for contributors (and for Claude): `CLAUDE.md`.
