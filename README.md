# Gambit — playable prototype

A portrait idle RPG where you never control the hero: you **program** it with rule cards
(If → Then → Link), watch it run, and get stronger by writing smarter rules instead of tapping harder.

**Play it:** https://definitelynotchocotaco.github.io/gambit/ (laid out for a phone)

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:5173 (it's laid out for a phone; on desktop it shows as a phone-width column).
On a phone on the same Wi-Fi, open the Network URL Vite prints.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Sim, build-code, store and audio tests |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Production build into `dist/` |
| `npm run balance` | Headless balance report: walls per build, boss difficulty, and a simulated 3-day player journey |
| `npm run sprites -- hero slime --scale=10` | Render sprites to `tools/out/sprites.png` for review |
| `npx tsx tools/audio-render.ts` | Render every sound and the music to WAVs in `tools/out/audio/` for a listen |

Dev extras:
- http://localhost:5173/harness.html is a battle-only test page (cases `?case=0..7`, `&slow=0.25`, keys `f` freeze / `s` slow-mo).
- In dev builds the store is on `window.__game.store` for poking at state from the console.
- Settings → "Reset progress" (tap twice) wipes the save.

## What's in the prototype

- **Rule editor**: up to 6 rules, each an If (6 conditions), a Then (6 actions) and a Link (Chain, Else, Loop). Edits are a draft; **Run** compiles it and restarts the stage.
- **Deterministic battle sim**: chains fire in one tick at ×1.5 per step (overheat past 8), status payoffs (Shatter on Frozen ×3, Strike on Burning ×1.4, steam), mana economy, drones, shields.
- **Replay heatmap**: per-rule fires, damage share, why a rule never fired, plus plain-language hints and **Suggest a fix**.
- **Progression**: gear that keeps up only halfway, card and slot unlocks by depth, gate bosses every 10 stages with a **Firewall** that blocks one trick, and **Ascend** at stage 50 for Insight plus a meta-rule draft (Echo, Lean Code, Inheritance).
- **Offline earnings**: 60% of the gold/min your program earns on full stages at your best cleared stage, capped at 12 h.
- **Build codes** (`GB-XXXX-…`), a build library and starter presets.
- **Coach**: non-blocking lessons with "Show me" up to the first 3-chain; programming is opt-in depth.
- **Analytics hooks**: every pass-bar event from the test plan is logged locally (`src/analytics/events.ts`), ready for a PostHog sink.
- **Zero paid assets**: all pixel art is text in code, all sound is synthesized at runtime, fonts are OFL (Pixelify Sans for letters, Jersey 10 for digits).

## Code map

```
src/sim/       deterministic simulation (no DOM): battle, cards, balance numbers, presets, analysis, build codes
src/game/      store (save/load, actions), real-time runner, tutorial
src/render/    PixiJS battle view and effects; pixel/ = palette, sprites, rasterizer
src/audio/     WebAudio synth: SFX + procedural music
src/ui/        React panels and modals
tools/         balance simulator, sprite preview
```

All balance numbers live in `src/sim/balance.ts`. Change them, then run `npm run balance`.

## Android later

The plan is to wrap this same build with Capacitor (`npx cap add android`), so no React Native rewrite is needed.
Payments (RevenueCat) and analytics (PostHog/Firebase) plug in at `src/analytics/events.ts` and the store.
