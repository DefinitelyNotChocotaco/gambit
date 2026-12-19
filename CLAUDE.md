# Gambit — prototype

Portrait idle RPG where the player never controls the hero: they **program** it with rule cards
(If → Then → Link). Design doc: https://claude.ai/artifact/QMJ1UR2ELu3AbGxwFpuwe2

## Stack

- Vite 8 + TypeScript 5.9 (strict) — `npm run dev`, `npm run typecheck`, `npm test`
- PixiJS 8 renders the battle (top of the portrait screen); React 19 renders panels (rules editor, heatmap, gear, ascend)
- Android later via Capacitor wrapping the same web build (no React Native rewrite)
- **Zero paid assets.** All pixel art is authored as text in code; all audio is synthesized with WebAudio at runtime. Fonts (both OFL, via @fontsource): Pixelify Sans for letters, Monocraft for digits 1-9 (`src/ui/fonts.ts` registers "Gambit Digits": Monocraft for 1-9 and Pixelify's plain zero scaled to match, because Pixelify's 2/5/8 read as Z/S/B, Jersey 10's 2 read as Z, and Monocraft's slashed 0 read as 8). Build codes use a system monospace font.

## Layout

```
src/sim/        pure deterministic simulation — NO DOM, NO Pixi, NO Math.random, NO Date
src/game/       persistent game state, save/load, real-time runner, presets, tutorial
src/render/     Pixi battle view + effects; src/render/pixel = palette, sprite data, rasterizer
src/audio/      WebAudio synth: sfx + procedural music
src/ui/         React components + styles.css
src/analytics/  event log (local; PostHog adapter later)
tools/          node scripts: balance-sim.ts (headless progression), sprite-preview.ts (PNG contact sheet)
tests/          vitest
```

## Rules of the code

- `src/sim` must stay deterministic: seeded RNG from `sim/rng.ts`, integer ticks, no wall-clock time.
  The same program + stage + seed must always produce the same result (heatmap, offline gold and build codes depend on it).
- All tunable numbers live in `src/sim/balance.ts`. Never hard-code a balance number elsewhere.
- The battle emits typed events (`sim/types.ts` → `BattleEvent`); the renderer and audio only react to events, they never read sim internals to decide game outcomes.
- Mobile-first: portrait 9:16, touch targets ≥ 44px, must run well on a cheap Android phone (cap particles, no per-frame allocations in hot paths).

## Art direction — "Bugs in the Well"

- Theme: you program a tiny wind-up automaton hero; the enemies are literal software **bugs** that descend a vertical well.
- Chibi pixel art: big heads, 2-heads-tall characters, 1px dark outline (`#1b1430`-ish), chunky readable shapes at ×4 scale.
- Palette: limited (~24 colors), defined once in `src/render/pixel/palette.ts`. Mood = deep indigo night + warm cream "punch-card" UI + brass + signature cyan glow; magenta = glitch/enemy, ember orange = burn, ice blue = frozen, gold = currency.
- UI: punch-card cream panels with indigo ink, pixel font, crisp `image-rendering: pixelated`.

## Onboarding (docs/tutorial-plan.md)

- Lessons are data in `src/game/tutorial.ts` (`LESSONS`, `coachView`); the store runs them. Copy lives in `coachView` only.
- UI controls are hidden until a lesson reveals them: gate new UI with `game.shown('<RevealId>')`, never with stage numbers.
- Something must visibly improve within 30 s and compound by minute 2: keep the chain payoff at stage 2–3 and the 3-chain at stage 6.
- Mid-game pacing: bugs rush in when the field is clear (`enemy.rushWhenClear`), Channel chains on (`actions.channel.endsChain = 0`). New cards should be a measurable step up from the build the previous lesson made; check with a bench before adding one.
- POWER = average damage per tick over `onboarding.powerTicks` on the bench stage vs. Strike at gear 0. `tests/sim.test.ts` asserts every lesson build outranks the previous one.
