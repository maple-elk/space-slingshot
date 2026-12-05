# Space Slingshot (2D) — Agent Context

Production 2D orbital gravity puzzle and duel game built with React 19, Vite 8, Vitest, and `oxlint`, deployed to GitHub Pages (`https://maple-elk.github.io/space-slingshot`).

## Verify & Run
- **Package Manager:** `npm` (`package-lock.json` — do not use `pnpm`).
- **Fast Check (run after edits):** `npm run check` (`vitest run && oxlint`)
- **Full Check (pre-deploy/release):** `npm run check:full` (`npm run check && npm run build`)
- **Benchmark / Dev / Deploy:** `npm run benchmark` | `npm run dev` | `npm run deploy` (`gh-pages -d dist`)

## Architecture & Invariants
- **2D Isolation & Devlog Storage:** Keep 2D physics (`src/utils/physics.js`), solver/generator (`src/game/ai/`), and Golden Seed catalogs isolated from `../space-slingshot-3d/`; record benchmark/mining observations in `../space-slingshot-devlog/` rather than committing raw training dumps here.
- **Deterministic Simulation:** Keep `src/utils/physics.js` and `src/game/ai/` pure and deterministic across solver, benchmark, and live game loop (`base: './'` for static GitHub Pages).
- **Modularity & Secrets:** Keep new or refactored JS/JSX modules `<600` LOC (`src/utils/physics.js` and `src/index.css` are waived unless refactored). Client-only app with zero backend or API keys.
