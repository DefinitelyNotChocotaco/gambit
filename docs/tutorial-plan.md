# Gambit — first-session tutorial plan

Status: built (revision 2, 2026-12-18). Scope: the first ~15 minutes (stages 1–20, first gate boss), plus skip, migration and re-access.

## Revision 3: owner playtest (2026-12-18)

The first 2 minutes held up. Changes from the owner's notes:

- **No jargon.** "NEVER FIRES" is gone. Rules show "Used 6×" / "Used 0×: a rule above always goes first" inside the card, and the coach says *Rule 2 never gets a turn: each turn the hero does the first rule it can, and Strike always can.*
- **Never stranded on a tab.** The gear win waits on the Gear tab with a Rules button and the hand on the Rules tab. Any hands-on lesson seen from another tab points back to Rules first.
- **Every lesson is guided the same way.** The combo, Channel and slot-4 lessons no longer place cards when a glowing slot is tapped: the slot opens the picker, the hand points at the card, and the line explains that card ("IF Frozen: only when the bug is Frozen."). "Build it for me" appears after 6 s.
- **Boss blocks are shown on the card.** The blocked card gets a ⊘ and the rule a line: "No effect on this boss: it ignores Freeze and IF Frozen." (no more BLOCKED stamp between rows).
- **Fix it / Suggest say why.** "Loaded Kindling: … It uses no Freeze or IF Frozen, so this boss can't block it." Changed cards get a gold outline until Run.
- **Think moments pause the game** (only for a player who touched it in the last 3 minutes, so idle play never stalls):
  - a gate boss that blocks the program, while its lesson is up: paused until *Fix it* or *Fight anyway*;
  - the first time the hero goes down on a stage: a "Hero down" screen with bugs beaten, then up to 3 ways forward (Fix it with the reason, a rule that never ran, out of mana, no chain, Suggest, the Report) plus Weapon/Armor with prices. The fail banner no longer says "rewrite your rules".
- **Heatmap → Report.** Bars are each rule's share of damage, with a sentence per rule ("used 5× · 73% of damage · chain step 2" or why it never ran); only meaningful tiles; one hint with "More".
- **Digits.** Monocraft for 1-9 and Pixelify's plain zero (Jersey 10's 2 read as Z and its small 9 closed up; Monocraft's slashed 0 read as 8).

### Round 4 (same day)

- **Show, don't tell.** Every rule has a turn counter badge that pops each time it runs. A rule that never runs sits dimmed at a red ×0. The row flashes when it runs, and the chain link flashes when the next rule runs in the same turn. Rule-2 copy is now "Rule 2 never runs. / Rule 1 always goes first. Tap its LINK."
- **Lessons keep the program and add to it.** Freeze lesson: rule 1 stays, Ignite → Freeze⛓, new rule 3 "IF Frozen → Shatter" (POWER ×5.3 vs Cold Snap's ×4.2; best turn 81 vs 70). Channel only helps last in a chain, so it is taught with rule slot 4: keep rules 1–3 and add Channel (×7.6). Targets are built from the program the lesson started on (`lessonTarget`).
- **Changes are highlighted, not overwritten.** A card that will change stays visible with a badge showing what it becomes. Only empty slots show faint cards. The next step glows; the rest get a dashed outline.
- **No "Always".** An empty IF reads "—"; in the picker it is "No IF · Runs any time".
- **The hero-down screen comes back on every boss death,** not only the first. Fewer words everywhere (no "paused until you choose").

### Round 5: the mid-game (stages 16–32)

Owner: "the game doesn't progress quick enough with combos", "no interesting mechanisms after 20".

What the sim showed:
- Stages 18–28 were paced by spawns (one bug every 3 turns), not damage, so a stronger build didn't move faster.
- From the slot-4 build, no 1–2 card change using Summon, Loop, Shielded, HP <, Else or Every N raised POWER more than 2%. Channel ending the chain left nothing to spend its mana on, and slot 5 only came at stage 30.

Changes:
- **Bugs rush in when the field is clear** (`enemy.rushWhenClear`): strong programs clear stages ~2.5× faster, and weak ones keep the usual pace.
- **Channel no longer ends the chain** (`actions.channel.endsChain = 0`). A looped Channel still never repeats.
- **Drones hit 0.8× a Strike** (was 0.5).
- **New schedule:** 18 rule slot 5 + Summon + Mana ≥ · 21 Loop · 23 Shellbugs (beetles spawn from 23) · 25 HP < · 28 Else · 32 Every N.
- **Lessons:**
  - 18 Summon: link Channel, add "IF Mana ≥ 50 → Summon". POWER ×7.6 → ×11.8 at gear 0; ×11.6 → ×18.4 at Weapon 6.
  - 21 Loop: that rule becomes "IF Mana ≥ 75 → Summon ↺1", two drones at once (×11.8 → ×12.8).
  - Shellbugs, HP <, Else and Every N are counters for specific situations, not build upgrades, so each gets a one-line tip.
  - Plain "Summon every turn" is a trap: ×11.3 over 12 turns but ×5.1 over 40, because mana runs dry. The Mana ≥ guard is the point of that lesson.
- **Balance check** (`npm run balance`): stage 30 at minute 6 (was 12), first Ascend at 33 active minutes (was 34), best depth on days 2–4 is 108/110/126 (was 91/99/117). Boss 30 (Chain Limit) and boss 60 (Frostproof) remain walls that need a rewrite.

## Revision 2: the 30-second hook (overrides the timings below)

Owner direction (2026-12-18): attention spans are short-video length (10–30 s). Something must visibly get better **inside the first 30 seconds**, and the growth must visibly **compound by minute 2**. Fable's beats stay; their timing, order and gaps change.

| Real time | Beat | What the player sees get better |
|---|---|---|
| 0:00 | `watch` | First kill in ~2 s, coins fly to the gold pill. Stage 1 has 3 bugs (was 5) and clears at ~0:07. |
| ~0:08 | `second` | Ignite + Chain arrive at the first clear (stage 2). Place Ignite, press Run, rule 2 "never fires". |
| **≤ 0:30** | `chain` (aha) | Link rule 1 → 2. Compare chip **BEST TICK 10 → 29**; a **POWER ×2.4** pill appears in the HUD. The fix pays a **+50 gold** bug bounty. |
| ~0:40 | `gear` | The bounty buys Weapon 1. The chip shows the stack: **POWER ×2.4 → ×2.5 (rules ×2.4 · gear ×1.07)**. Small on purpose: "Gear helps. Rules win." |
| ~1:10 | `combo3` | Freeze + Shatter + Frozen + Burning arrive at stage 6. Ghost cards, 3-chain, biggest hit last: **BEST TICK 31 → 75, POWER ×4.5 by ~1:30**. |
| ~2:00 | speed | Reorder, clear, Revert and the ×2 speed button unlock. |
| ~3:00 | `firewall` | Stage 10 is Frostproof (swap accepted). Blocked rows get stamped; "Fix it" rewrites. |
| on need | `heatmap`, `channel`, `slot4`, `away` | As in the script below. Channel: **OUT OF MANA 92% → 0%**, POWER ×4.5 → ×5.1; Overclock (slot 4) ×6.9. |

What changes from Fable's version:

- **Slow motion, not a pause, while editing in a lesson** (×0.25). The battle never freezes on screen. It returns to full speed after 10 s without input.
- **The order challenge is cut.** On the bench, Strike ⛓ Ignite and Ignite ⛓ Strike measure 29 and 31: once a bug is burning, Strike gets the bonus either way. Fable's 21 → 28 only shows on fresh bugs at stage 3. A beat with no visible jump fails the 30-second rule, so "biggest hit last" is taught by Freeze → Shatter → Strike, where it is worth ×3. The 50 gold moves to the chain payoff.
- **"Do it for me" after 6 s** (was 12).
- **Gaps:** the first five beats chain with 0–1 stage clears between them (was 2). An untouched lesson parks as a chip after 2 clears (was 3).
- **Unlock schedule:**
  - stage 2: Ignite + Chain
  - stage 6: Freeze, Shatter, Frozen, Burning
  - stage 12: Channel
  - stage 22: Summon + Mana ≥
  
  Fable's stages 3 and 8 are too slow for a 30 s hook; the rest of its schedule is kept.
- **POWER pill (the compounding readout):** the live program's average damage per tick over the first 12 ticks (about one early fight) with current gear, divided by Strike alone at gear 0. Both are measured on one fixed bench stage (19), so stage HP never caps the number. "BEST TICK" chips use the same bench but the single best tick.
  - Why an average and not the best tick: Cold Snap hits 70 a tick for 7 ticks, then runs dry (Freeze fires, the chain breaks at Shatter: 2.5 a tick). Best-tick POWER read ×7.0 for Cold Snap and ×4.75 for Snap Charge, so the Channel lesson's fix showed as a drop. The 12-tick average ranks every lesson build in teaching order: Strike 1 → Strike⛓Ignite 2.4 → Cold Snap 4.2 → Snap Charge 4.75 → Overclock 7.0 (gear 0). `tests/sim.test.ts` keeps that order.

Answers to §10, taken as defaults so the build is not blocked:

1. **Firewall swap:** accepted. Checked with `npm run balance`: first Ascend at day 1, 15:09 (34 active minutes, was 36). Best depth at the end of days 1–4: 60 / 91 / 99 / 117 (was 70 / 93 / 105 / 113). Stage 20 is no longer a wall; boss 20 clears at gear level 0 with Overclock.
2. **Guided taps:** yes, with "Do it for me" at 6 s.
3. **Editing:** slow motion, tutorial-only.
4. **Build codes:** "Paste a build code" goes in Settings after `combo3`.
5. **Challenge reward:** moot (challenge cut). The chain fix pays 50 gold, which funds the first gear buy. That makes the gold → gear → power compounding loop visible.
6. **Burning and Mana ≥:** nothing needs them earlier.
All numbers quoted as "measured" come from running `Battle` headless at the current `BALANCE` (gear 0 unless noted, ×1 speed, 0.6 s/tick, 1.3 s between stages).

## 0. Summary of decisions

- **One aha, by minute 2:** the player adds one Chain link with their own finger and the hero's best tick jumps from 10 to about 21 damage, with no gear bought.
- **Start with one card on screen.** Tabs, IF and LINK slots, rows 2–3, arrows, trash, Revert, Suggest, stats and the speed button are hidden and arrive one at a time, each at the moment it is first useful.
- **One new thing at a time.** Unlock modals are replaced by a delivery queue: one reveal per stage clear at most, never while a lesson is running.
- **Teach by doing.** Lessons are guided taps on the real program (spotlight, pointing hand, battle paused while editing), followed by a before/after number. "Show me" becomes a fallback, not the default.
- **Cards arrive quietly; lessons fire on need.** Channel is taught when the hero actually runs out of mana, the heatmap when a stage actually fails.
- **The first gate boss blocks the player's newest trick** (swap the first two Firewalls), so "rewrite a rule" is a real event at minute ~6, solved with the build the player made by hand at minute 2.
- Cut: the welcome paragraph, the Ember lesson (IF Burning before Chain exists), stacked unlock modals, locked cards in the picker, per-rule stat lines before the heatmap is introduced.

## 1. Diagnosis: why the first 10 minutes are hard

**1. Nothing needs the player for the first 1.8 minutes.** Measured: `Always → Strike` clears stages 1–8 with no gear and first fails at stage 9 (reached at about 1:50). Every lesson before that answers a question the player does not have yet.

**2. Three concepts land in the first minute.** A stage takes 9–12 s. Unlocks at stages 2, 4 and 6 arrive at about 0:12, 0:36 and 1:00. In the recorded run the player sat at stage 6 with three unlock modals stacked and a coach queue of `ignite, chain, gear, coldsnap`. That is 4 lessons, 6 new cards and a currency sink in 60 seconds.

**3. The whole cockpit is visible from second one.** Screenshot 02 shows, before the player has done anything: 3 rule rows × 3 slots (IF/THEN/LINK), up/down arrows and a trash can on every row, Revert / Suggest / Run, and 4 tabs. That is about 25 tappable things; exactly zero are needed at stage 1. The two empty rows and the "LINK —" slots are the worst offenders: they ask questions ("what goes here?") the game will not answer for minutes.

**4. The lessons are paragraphs.** The welcome banner is 30 words, the Ignite lesson 22, the Chain lesson 33. Each takes about half the rules panel (screenshots 02, 07, 12), pushing the thing being explained off screen.

**5. "Show me" does the fun part for the player, then stalls.** It rewrites the program, the banner stays with the same text, and nothing happens until the player notices Run (screenshot 08). After Run, the first thing the new program shows is a red "never fired" on rule 1 (screenshot 11) — correct, but it reads as "you broke it".

**6. Data arrives before meaning.** "Fired 3 · 100% of damage" on a one-rule program (screenshot 03); a heatmap with 4 tiles, bars and hints (14); Gear with an Insight ×1.00 tile and "59/min while away" (15); the Well with Ascend at 5/50 and a meta-rule teaser (16); a picker with locked Channel and Summon (13). None of it is wrong. All of it is early.

**7. The aha does not land.** The design doc's target moment is "a chain clears a wall gear could not". Today the 3-chain is handed over by a "Build it" button at about minute 1, at a stage Strike clears anyway, so there is no wall, no before/after and no authorship. Measured: Cold Snap vs Kindling at stages 6–8 is 11 vs 12 ticks per stage. The player cannot see the difference.

**8. The first gate boss teaches nothing.** Stage 10 is Fireproof. Cold Snap (the build the tutorial just handed over) clears it in 18 ticks. The coach text says "Stats alone won't clear a Firewall. Read it, then rewrite a rule" while the player watches it die without doing either.

## 2. What to teach first, and the aha

**Core idea (one sentence the player should be able to say after 2 minutes):**
"The hero only does what my cards say, top to bottom — and linking two cards makes it hit much harder."

**The aha:** the player taps one LINK slot, picks Chain, presses Run. The battle restarts in slow motion, both rule rows flash in sequence, and a chip reads **BEST TICK 10 → 21**. Then the Gear lesson lands the contrast: **Weapon +7.5% · Your Chain +105%**.

- Target: median **≤ 2:00** from first tap on the title, 90th percentile ≤ 4:00.
- It must be done with the player's own taps for at least 70% of players (see §8).

**The proof (second beat, by minute 7):** the first gate boss is Frostproof and blocks the ice chain the player just built; switching back to their own fire chain opens the gate. This is the design doc's "a rewrite beats a wall gear could not", moved from stage ~18 to stage 10.

The damage ladder the first session walks (measured best single tick, gear 0):

| Program | Best tick | Taught at |
|---|---|---|
| Strike | 10 | stage 1 |
| Strike ⛓ Ignite | 21 | stage 3 (aha) |
| Ignite ⛓ Strike | 28 | stage ~6 (challenge) |
| Freeze ⛓ Shatter ⛓ Strike | 70 | stage 8 |

Displayed numbers are always computed (see `benchProgram`, §9), never typed into copy.

> **How "best tick" is measured** (re-checked independently against `Battle`): the sum of every `dmg` event in one tick, **including burn damage**, at the stage where the beat happens. Damage cannot exceed the bugs' remaining HP, so the same program reads lower at earlier stages: Cold Snap shows 48 at stage 3 and 70 at stage 8; Strike ⛓ Ignite shows 21 at stage 3 and 25 at stage 8. Counting only `kind: 'hit'` gives 10 / 16 / 25 / 48 at stage 3, so `benchProgram` must count burn too or the aha chip shrinks to 10 → 16.
>
> Also re-checked and matching: Strike alone first fails at stage 9 after 1.76 min; stages 1–8 take 9–16 s; Kindling vs Cold Snap at stages 6–8 is 12/11, 11/10 and 13/12 ticks; every row of the stage-10 Firewall table in §5.

## 3. First-session script

Conventions used below:

- **Coach line**: a strip at the top of the panel, max 2 lines (line 1 bold 15 px, line 2 13 px), max 64 px tall. Replaces the current banner. Copy is given as `line 1` / `line 2`. Keep lines ≤ 40 characters so they do not wrap at 375 px.
- **Spotlight**: panel dims to 55% indigo except a cyan-glow cutout around one control; a pixel hand bobs next to it. The dim layer does not block taps (nothing else useful is visible at that point anyway), so the player can never be soft-locked.
- **Focus pause**: during hands-on lessons, the battle pauses from the player's first tap on the spotlighted control until Run (or Later). A "PAUSED · EDITING" tag shows in the battle. Free, because Run restarts the stage anyway. Auto-resumes after 20 s without input.
- **Compare chip**: after Run, a chip over the bottom of the battle shows one before/after number for 4 s.
- **Do it for me**: a small secondary button on the coach line. Hidden for the first 12 s of a hands-on step; then it fades in. It places the cards one at a time (150 ms apart) so the player sees each land, and still leaves Run to the player.
- **Later**: every lesson has a 44 px "×". It collapses the lesson to a one-line chip in the panel; tapping the chip resumes it.
- Times assume a player who follows along; an idle watcher's path is in "If ignored".

### Beat table

| # | Id | Trigger | Target time |
|---|---|---|---|
| 0 | title | app open, fresh save | 0:00 |
| 1 | `watch` | first battle start | 0:02 |
| 2 | `second-rule` | stage 2 cleared | 0:25 |
| 3 | `chain` (aha) | 5 ticks after beat 2's Run | 0:50–2:00 |
| 4 | `gear` | next stage clear with gold ≥ Weapon cost | ~2:15 |
| 5 | `order` (challenge) | 2 clears after beat 4 | ~3:00 |
| 6 | `combo3` | reached stage 8, 2 clears after beat 5 | ~4:00 |
| 7 | `firewall` | first gate boss starts (stage 10) | ~5:00 |
| 8 | `heatmap` | first stage fail after beat 3 | ~5:45 |
| 9 | `channel` | hero mana-starved > 30% of a stage (card arrives at 12) | ~8:00 |
| 10 | `slot4` | reached stage 16 | ~10:00 |
| 11 | `away` | 3 fails on one stage with no better preset, or 10 min played | ~12:00 |

### Beat 0 — Title
Unchanged. The tap also unlocks audio.

### Beat 1 — `watch`: the program runs by itself
- **Sees:** the battle; below it a single punch card: `1 · THEN Strike`. Each time the rule fires, the card flashes cyan and a small ▶ ticks next to it (driven by `act` events). This "execution flash" stays in the game permanently.
- **Visible:** gold pill, stage pill, settings button, one rule card, coach line. **Hidden:** everything else (see §4).
- **Copy:** `Your hero runs this program.` / `One rule: Strike. Just watch.`
- A quiet text button `Skip tutorial` sits at the right of the coach line during this beat only.
- **Completes:** stage 2 cleared (automatic, ~22 s). The player has seen: bugs descend, hero fights alone, CLEAR, coins, stage number go up.
- **If ignored:** nothing to ignore.

### Beat 2 — `second-rule`: place a card, meet your first bug
- **Trigger:** stage 2 cleared. Delivers `Ignite` and `Chain` (only Ignite is shown yet).
- **Sees:** battle banner `NEW CARD · IGNITE` (reuse the Pixi banner, 1.2 s). Row 2 slides in with a pulsing `+ Add`; spotlight and hand on it.
- **Step a copy:** `New card: Ignite. It sets bugs on fire.` / `Tap the empty slot.`
- **Step b:** tap → focus pause → picker opens with exactly two cards, Strike and Ignite (no Empty, no locked cards). Ignite glows. Sheet title: `THEN: pick an action`.
- **Step c:** card placed → the footer appears for the first time, holding only a full-width Run button, pulsing with the hand. Copy: `Press Run to load your program.`
- **Step d (observe, 5 ticks, no input):** battle resumes with RECOMPILED. Row 1 keeps flashing; row 2 never does. After 5 ticks row 2 gets a red `NEVER FIRES` badge. Copy: `Bug found: rule 2 never fires.` / `The hero stops at the first rule that works.`
- **Completes:** automatically after the 5 observed ticks; flows straight into beat 3.
- **If ignored:** after 3 stage clears with no tap, the hand and spotlight go away and the lesson becomes a chip `New card: Ignite ▸`. Play continues. The watcher reaches the Strike wall at stage 9 (~1:50 of play), where the WALL beat (see beat 8) offers `Fix it for me`.
- **Why a harmless failure first:** nothing got worse (Strike still fires), it takes 3 seconds, it is in-fiction ("bugs"), and it creates the exact question Chain answers. Top-to-bottom is taught by observation, not by a sentence.

### Beat 3 — `chain`: the aha
- **Sees:** a LINK slot fades in on row 1 (it did not exist until now), spotlight and hand on it.
- **Step a copy:** `Fix it: link rule 1 to rule 2.` / `Tap LINK.`
- **Step b:** picker shows one card: Chain — `Also fire the next rule`. Tap it. The existing `CHAIN ↓ ×1.5` connector appears between the rows.
- **Step c copy:** `Press Run.`
- **Payoff:** Run → battle resumes at half speed for 4 ticks. Rows flash 1 then 2 (120 ms stagger), row 2 shows its `×1.5` step badge, the existing combo counter pops in the battle. On the first kill the compare chip shows **BEST TICK 10 → 21**.
- **Copy during payoff:** `Chain! Both rules fire in one tick.` / `Each step hits ×1.5 harder.`
- **Completes:** first `act` event with `chainPos ≥ 2` after the commit. Fires analytics `first_chain`.
- **If ignored / stuck:** `Do it for me` appears after 12 s. If dismissed with Later, the chip `Fix rule 2 ▸` stays; the stage-9 wall catches them.

### Beat 4 — `gear`: gold helps a little
- **Trigger:** first stage clear after beat 3 with gold ≥ Weapon cost (about 69 gold by stage 4; cost 50).
- **Sees:** the tab bar appears for the first time with two tabs, Rules and Gear, with a dot on Gear. Coach line (Rules tab): `You have gold. Open Gear.`
- **On Gear:** two cards, Weapon and Armor, each with one Buy button. No stat tiles, no Max, no Insight, no "/min while away" yet. Spotlight on Weapon's Buy. Copy: `Gold buys gear. Buy a Weapon level.`
- **Payoff copy after buying:** `Weapon: +7.5% damage. Your Chain: +105%.` / `Gear helps. Rules win.` (both numbers computed).
- **No focus pause** here; buying applies live.
- **Completes:** any gear purchase. **If ignored:** the Gear dot stays; the coach chip goes away after 2 clears; the lesson completes silently on the first purchase whenever it happens.

### Beat 5 — `order`: a challenge, not a lesson
- **Trigger:** 2 stage clears after beat 4 finished or timed out. Skipped automatically if the program already has Strike later in a chain than Ignite.
- **Sees:** a challenge chip with a live counter. Copy: `Challenge: beat 21 in one tick.` / `Same two cards. Order matters.` Counter: `best tick 21 / 28`.
- The player solves it by tapping the two THEN slots and swapping the cards (Ignite first, Strike second). Focus pause applies while editing. The picker now shows Empty as well.
- **Payoff:** battle banner `SOLVED`, a gold bonus (3 stage-clear bonuses), compare chip **BEST TICK 21 → 28**. Copy: `Solved! Later steps hit harder.` / `Put your biggest hit last.`
- **Hint:** after 3 clears unsolved, ghost cards (see beat 6) appear in the two THEN slots.
- **If ignored:** removed when beat 6 triggers; logged as skipped. This is the first edit the game does not walk the player through — the earliest measure of "edits unprompted".

### Beat 6 — `combo3`: Freeze, Shatter and IF
- **Trigger:** reached stage 8 and 2 clears since the previous lesson. Delivers Freeze, Shatter, and the conditions Frozen and Burning.
- **Sees:** banner `NEW CARDS · FREEZE + SHATTER`. Row 3 slides in. IF slots appear on all rows for the first time, reading `Always`. **Ghost cards** (translucent, glowing) sit in the slots that should change: row 1 THEN Freeze; row 2 IF Frozen, THEN Shatter, LINK Chain; row 3 THEN Strike.
- **Copy:** `Freeze a bug. Shatter it for ×3.` / `Tap the glowing cards to place them.`
- Tapping a ghost places that card directly, no picker (5 taps). When the IF ghost is tapped, a one-time line shows: `IF: this rule only fires on Frozen bugs.`
- `Build it for me` is visible from the start of this beat (5 taps is a lot), animated card by card.
- **Payoff:** Run → slow motion for 4 ticks, 3 rows flash in order, compare chip **BEST TICK 28 → 70**. Copy: `3-chain! Freeze, Shatter ×3, Strike.`
- **Completes:** first `chainPos ≥ 3`. Sets `tutorial.complete = true` (core tutorial done; "voluntary edit" counting starts here, as today).
- **On completion, quietly reveal:** reorder arrows, the clear (trash) button, Revert (only while there are unsaved edits), and the speed button with one pulse and toast `Speed unlocked`.
- **If ignored:** chip `New cards: Freeze + Shatter ▸`. Ignite ⛓ Strike keeps clearing to about stage 16, so the player is not punished.

### Beat 7 — `firewall`: the gate boss blocks your newest trick
Requires the Firewall order change in §5 (stage 10 becomes Frostproof).
- **Trigger:** first boss battle start. The existing `GATE BOSS` banner and Firewall tag play.
- **Sees:** rows that use a blocked card (Freeze, IF Frozen) get a magenta `BLOCKED` stamp, computed statically from the Firewall id. Copy: `Gate boss: it cannot be Frozen.` / `Blocked rules won't work. Rewrite them?`
- If no rule is blocked: `Gate boss: Frostproof.` / `Your rules aren't blocked. Go!`
- No forced action. The player may rewrite now (their own Ignite ⛓ Strike clears it in ~27 ticks, measured at Weapon 3) or watch Cold Snap fail (~58 ticks / 35 s).
- **On fail:** beat 8 fires after the first fail (not the third) on a first boss.
- **On clear:** banner as today, then copy: `Gate open. Gear couldn't do that.` / `No program is best everywhere.`
- **After the clear:** if the program was changed during the boss, a chip offers `Swap back to your ice chain?` with one button that loads the previous program into the draft (new `save.prevProgram`). This is the seed of "builds are tools you switch between".
- **If ignored:** the stage fails, the hero drops to stage 9 and farms (existing behaviour); beat 8 takes over.

### Beat 8 — `heatmap`: why did that fail?
- **Trigger:** the first stage fail after beat 3 is done (for a first boss: first fail; otherwise second fail on the same stage). Before beat 3 is done, a fail triggers the WALL catch-up instead (below).
- **Sees:** the Heatmap tab appears with a dot. Coach chip: `Why did it fail? ▸` opens it.
- **Heatmap, first visit:** two tiles only (dmg / tick, longest chain), the per-rule bars, and the single top hint with a `More` toggle. One line under the title: `Bars show which rules did the damage.` The `Suggest a fix` button is revealed here and, from now on, in the Rules footer.
- From now on rule rows show their stat line (`fired N · X% of damage`).
- **Completes:** opening the tab. **If ignored:** dot stays; after 3 fails the existing toast (`Wall at stage N. Check the heatmap for a fix.`) still fires.
- **WALL catch-up (players who skipped beats 2–3 and hit the Strike wall at stage 9):** coach line `Wall. Strike alone can't go deeper.` / `Add a second rule, or let me fix it.` with buttons `Show me how` (starts beat 2) and `Fix it for me` (builds the best available preset card by card; player presses Run). Either way they see a chain open a wall.

### Beat 9 — `channel`: taught when the mana runs out
- **Card delivery:** Channel arrives at stage 12 as a quiet chip `New card: Channel`. No lesson yet.
- **Lesson trigger:** live analysis shows mana-starved > 30% after at least 20 ticks of a stage (measured: Cold Snap hits 90% starved at stage 13 with no gear, and that stage drags to 101 ticks). Fallback: reaching stage 15 without Channel in the program.
- **Sees:** the mana bar under the hero pulses; the heatmap gains its third tile, `mana-starved`. Ghost card on row 3 THEN: Channel.
- **Copy:** `Out of mana on 62% of ticks.` / `End the chain with Channel: free mana.` (percentage is live).
- **Payoff:** compare chip uses a different metric here: **OUT OF MANA 62% → 0%** (best tick goes down when Strike leaves; do not show it).
- **Completes:** a committed program containing Channel. **If ignored:** chip stays; the heatmap's existing mana hint keeps pointing at it.

### Beat 10 — `slot4`
- **Trigger:** reached stage 16. Row 4 slides in with ghosts: row 3 THEN Strike + LINK Chain, row 4 THEN Channel.
- **Copy:** `Rule slot 4. A 4-chain ends at ×3.4.` / `Strike third, Channel last.`
- **Payoff:** compare chip **BEST TICK 68 → 100** (computed at the player's gear).
- **Completes:** a committed program with 4 actions. **If ignored:** chip.

### Beat 11 — `away`: the idle promise, before they close the app
- **Trigger:** 3 fails on one stage after the core is complete and `Suggest` has nothing better, or 10 minutes of play, whichever comes first.
- **Copy:** `Stuck is normal. Bugs outgrow gear.` / `Your program earns 59 gold/min while away.` (rate is live).
- **Reveals:** the "/min while away" line and the stat tiles on Gear, and the Max button.
- **Completes:** dismiss. This is the D1 return hook; it must be seen in session 1.

### After the script (same rules, no new mechanics)
- Stage 20 boss (Fireproof after the swap): `firewall` shows only the one-line variant. On clear, the **Well tab** appears: `The Well: 20 of 50 to Ascend.`
- Stage 22 Summon + Mana ≥, 24 Loop, 26 Shellbugs, 30 slot 5 + HP <, 36 Else, 42 Every N: each is a quiet chip plus an optional ghost recipe (`Try it`), one at a time through the delivery queue.
- Stage 50 Ascend: keep the modal and the current tip; it is a real event.

## 4. Progressive disclosure

Stored as `save.revealed: Record<RevealId, true>`; each UI element checks one flag. "Graduate" (skip, or legacy save) sets all flags.

| Element | At start | Revealed by |
|---|---|---|
| Battle, gold pill, stage pill, settings button | visible | — |
| Rule row 1, THEN slot | visible | — |
| Execution flash on firing rows | visible | — (permanent feature) |
| Coach line | visible | — |
| Row 2 | hidden | beat 2 |
| Rules footer with Run | hidden | beat 2, when the first card is placed |
| `NEVER FIRES` badge on rows | hidden | beat 2 step d |
| LINK slots | hidden | beat 3 |
| Tab bar; Gear tab (Weapon, Armor, Buy) | hidden | beat 4 |
| Empty / No link / Always options in the picker | hidden | beat 5 |
| Row 3; IF slots | hidden | beat 6 |
| Panel title counter (`2/3 rules · top runs first`) | hidden | beat 6 |
| Reorder arrows; clear (trash) | hidden | beat 6 complete |
| Revert | hidden | beat 6 complete, and then only while the draft differs |
| Speed button (HUD) and speed setting | hidden | beat 6 complete |
| Heatmap tab; stage pill tap → heatmap | hidden | beat 8 |
| Per-row stat line (`fired N · X%`) | hidden | beat 8 |
| Suggest (Rules footer and Heatmap) | hidden | beat 8 |
| Heatmap tiles: dmg/tick, longest chain | hidden | beat 8 |
| Heatmap tile: mana-starved | hidden | beat 9 |
| Heatmap tile: idle turns | hidden | first time its value is > 0 |
| Heatmap hints beyond the first | collapsed | `More` toggle, always |
| Locked cards in the picker | hidden | beat 6 complete; then only the next locked card per slot type, as a teaser |
| Row 4 | hidden | beat 10 |
| Gear: Max button | hidden | beat 11, or when the player can afford 2+ levels after beat 8 |
| Gear: stat tiles, "/min while away" | hidden | beat 11 |
| Gear: Insight tile; HUD Insight pill | hidden | Insight > 0 (HUD already does this) |
| Well tab (Ascend, meta-rules, build codes, library) | hidden | stage 20 cleared |
| `Paste a build code` in Settings | hidden | beat 6 complete (so a shared code works before the Well tab exists) |
| Meta row in Rules | hidden | owns a meta-rule (already the case) |

Rule: the tab bar is not rendered while only one tab is revealed.

## 5. Pacing and balance changes

No change to enemy, hero, gear or chain numbers. The early game is short because it is easy, not because the numbers are wrong; the fix is to stop delivering content faster than the player can use it.

**`src/sim/progression.ts` — `UNLOCKS`**

| Now | Proposed | Why |
|---|---|---|
| 2: Ignite + Burning | **3: Ignite + Chain** | Two stages of pure watching first. Chain is the answer to the question Ignite raises, so they arrive together (the LINK slot is revealed one step later by the lesson). |
| 4: Chain | — | merged above |
| 6: Freeze, Frozen, Shatter | **8: Freeze, Shatter, Frozen, Burning** | Leaves room for gear and the order challenge. IF arrives once, with its first natural use (IF Frozen → Shatter). Burning is useless before then. |
| 11: Channel + Mana ≥ | **12: Channel** | Stage 11 is "just cleared the boss"; give that its own moment. Measured mana wall for Cold Snap is stage 13 (gear 0) to 16 (Weapon 5), so 12 is still ahead of need. |
| 16: slot 4 | 16 | unchanged |
| 20: Summon | **22: Summon + Mana ≥** | 20 is a boss arrival. Mana ≥ has no real use before Summon (`Mana ≥ 50% → Summon`). |
| 24, 26, 30, 36, 42, 50 | unchanged | |

The Ember preset stays in `PRESETS` but leaves the tutorial.

**`src/sim/balance.ts` — Firewall order**

`firewalls.order`: `['fireproof', 'frostproof', …]` → `['frostproof', 'fireproof', …]`.

Measured at stage 10, Weapon 3 / Armor 1:

| Program | Fireproof (now) | Frostproof (proposed) |
|---|---|---|
| Strike | fail | fail |
| Ignite ⛓ Strike | clear, 33 ticks | clear, 27 ticks |
| Cold Snap | clear, 18 ticks | **fail, 58 ticks** |

Side effect: stage 20 becomes Fireproof, which Snap Charge and Overclock clear easily (37 and 30 ticks at Weapon 6 / Armor 4). Today stage 20 Frostproof is a hard wall for ice builds until Wildfire plus about Weapon 10. So the first true gear wall moves later. Re-run `npm run balance` and check the journey still reaches Ascend on day 2–3 (see open questions).

**`src/sim/balance.ts` — new `onboarding` block** (store/UI read it; the sim does not)

```ts
onboarding: {
  unlockGapClears: 2,       // min stage clears between two unlock deliveries
  lessonGapClears: 2,       // min stage clears between two lessons
  lessonTimeoutClears: 3,   // an untouched lesson collapses to a chip after this many clears
  observeTicks: 5,          // ticks watched before NEVER FIRES is called out
  slowMoScale: 0.5,         // runner time scale after a lesson's Run
  slowMoTicks: 4,
  focusPauseMaxSeconds: 20, // real seconds; auto-resume if the player walks away
  autoOfferSeconds: 12,     // real seconds before "Do it for me" appears
  challengeClearBonuses: 3, // order challenge reward, in stage-clear bonuses
  manaNeed: 0.3,            // mana-starved share that triggers the Channel lesson
  manaNeedMinTicks: 20,
  channelFallbackStage: 15,
  firstBossHintFails: 1,    // heatmap beat after this many fails on a first boss (others: 2)
  awayMinutes: 10,
  wellTabStage: 20,
},
```

Determinism: pause, slow motion and lesson state live in `Runner` and the store only. `Battle` is untouched; the same program + stage + seed still gives the same result. Real-time values above never enter the sim. Offline gold and build codes are unaffected.

## 6. Changes to existing systems

**Coach queue → lesson engine.** Keep the idea (one active lesson, others wait, lessons finish when the committed program satisfies them — `lessonMet` is good and stays). Change:
- A lesson is a list of steps: `{ say: [l1, l2?], anchor?, ghost?, expect, pause? }`. `expect` is an event the store already sees: picker opened, card set, commit, N ticks, `act` with `chainPos ≥ k`, gear bought, tab opened.
- Triggers are checked in one place (`evaluateLessons()` called from `onBattleEnd`, `onRunnerEvent`, `commit`, `buy`, `setTab`) with the gap rule: no lesson starts within `lessonGapClears` of the previous one ending.
- Need-triggered lessons (`heatmap`, `channel`, `away`) jump the queue; card lessons never interrupt a hands-on lesson.
- Cut `welcome` (replaced by `watch`) and `ignite` (Ember). `coldsnap` → `combo3`, `slot` → `slot4`.

**"Show me" presets → ghost cards + "Do it for me".** Presets stay as data (`presetId` per lesson). The lesson renders the diff between the draft and the preset as ghost cards in the real slots. `Do it for me` applies the same diff with an animation. Both leave Run to the player. The stale-banner problem disappears because each step has its own line (`Press Run.`).

**Unlock modals → delivery queue.** `seenUnlocks` becomes "highest unlock delivered" and gates availability:
- Effective unlock stage = `min(reachedEver, deliveredUnlock)`. `store.unlocked` and `store.slots` use it, so the picker, presets, Suggest and code import all agree.
- At each stage clear, if no hands-on lesson is active and `unlockGapClears` have passed since the last delivery, deliver the next unlock whose stage is reached: battle banner `NEW CARD · NAME`, a chip in the panel, and its lesson if it has one.
- Result: never more than one reveal at a time, for every player, forever. An idle watcher who reaches stage 9 on Strike gets Ignite + Chain, then two clears later Freeze + Shatter.
- `UnlockModal` remains only for Ascend (stage 50).

**Suggest.** Hidden until the first fail (beat 8). Behaviour unchanged, plus: it loads with the card-by-card animation, and its "already the best preset" answer is the trigger for the `away` beat.

**Heatmap.** Same data. First visit shows 2 tiles, bars, 1 hint. Tiles and extra hints appear as listed in §4. The `You never chained` hint is suppressed until beat 3 has been shown.

**Gear tip.** Moves from "the moment you can afford it" (gold 50 ≈ stage 3, on top of Ignite) to after the aha, and gains the +7.5% vs +105% comparison. The 13.5% footnote on the Gear panel stays but is revealed with beat 11.

**Firewall tip.** No longer a paragraph on the Heatmap tab. It is the `BLOCKED` stamp on the affected rows plus one line. First-boss fail goes to the heatmap after 1 fail.

**Ascend tip.** Unchanged in content; shown on the Well tab, which now appears at stage 20.

**RECOMPILED.** Keep. During lessons it is followed by slow motion and the compare chip, so Run always has a visible consequence.

**Rule rows.** New permanent execution flash. The red "never fired" text becomes a `NEVER FIRES` badge that is tappable after beat 8 (opens the matching heatmap hint).

## 7. Skippers, existing saves, re-access

**Skip.**
- `Skip tutorial` on the coach line during beat 1, and always in Settings. One confirm line: `Skip tips? Find them again in Settings.` Skipping graduates the save: all reveal flags on, no hands-on lessons, cards arrive as chips through the delivery queue. Need-based one-liners (`firewall`, `heatmap`, `channel`, `away`, `ascend`) still appear once each as chips; they are short and contextual.
- Per-lesson Later (×) on every lesson. After two Laters in a row: chip `Turn tips off?` with `Keep` / `Turn off`.
- A player who works ahead is never held back: `lessonMet` completes any lesson their committed program already satisfies, and a reveal flag is set the moment a lesson that owns it is completed or skipped.

**Existing saves (save `v: 1` → `2`).**
- `grantedCards` = every card the old schedule had unlocked at their depth (a frozen copy of the v1 table lives in the migration). `unlocked` = new schedule ∪ `grantedCards`, so nobody loses Channel at stage 11 or Mana ≥ before 22.
- `bestEver ≥ 6` or `tutorial.complete`: graduate (all flags on). Remaining need-based one-liners still show once if not in `done`.
- `bestEver < 6`: map old ids (`welcome→watch`, `ignite→second-rule`, `chain→chain`, `coldsnap→combo3`, `slot→slot4`), set reveal flags for everything their program already uses, resume at the first lesson not met.
- Pending stacked unlock modals are dropped into the delivery queue (one per clear).
- Firewall order change: a returning player parked at stage 10 or 20 meets a different Firewall. Acceptable for a prototype; note it in the changelog.

**Re-access.** Settings → `How to play`:
- Five cards, each one picture and one line, reusing the lesson copy: Program runs itself · First true rule fires · Chain links fire together · Later steps hit harder · Gate bosses block one trick.
- `Lessons` list with a tick per lesson and a `Replay` button. Replay runs the lesson's steps against the **draft** only (confirm: `This replaces your unsaved draft.`); the live program changes only if the player presses Run.
- Tapping any card's `?` in the picker opens the existing card detail modal.

## 8. Success measures

**Events to add to `EventName` in `src/analytics/events.ts`** (all carry `t` = foreground seconds since the first session start, and `stage`):

| Event | Props | Fired when |
|---|---|---|
| `tutorial_step` (exists; extend) | `step`, `phase: shown \| engaged \| done \| auto \| later \| timeout \| skipped`, `via: hands \| auto \| preset` | every lesson state change; `engaged` = first tap on the spotlighted control |
| `first_edit` | `kind`, `lesson` | first player-sourced `rule_edit` ever |
| `first_commit` | `own` | first `program_commit` |
| `first_chain` | `own`, `bestTickBefore`, `bestTickAfter` | first `act` with `chainPos ≥ 2` |
| `first_3chain` | `own` | first `act` with `chainPos ≥ 3` |
| `challenge` | `id`, `result: solved \| hinted \| skipped`, `clears` | order challenge ends |
| `unprompted_edit` | `kind` | player-sourced edit while no lesson is active or offered, session 1 |
| `ui_reveal` | `el` | each reveal flag set |
| `unlock_delivered` | `unlockStage`, `waitedClears`, `queued` | delivery queue hands over an unlock |
| `boss_attempt` | `firewall`, `result`, `blockedRules`, `editedBefore` | gate boss ends |
| `wall_fix` | `method: own \| ghost \| suggest \| gear`, `fails` | a walled stage is finally cleared |
| `focus_pause` | `seconds`, `lesson`, `ended: run \| later \| timeout` | focus pause ends |
| `tutorial_skip` | `scope: lesson \| all`, `at` | Later or Skip tutorial |
| `howto_open`, `lesson_replay` | `id` | re-access used |

**Targets (cold installs, session 1 unless stated)**

| Measure | Target | Today (from the recorded run) |
|---|---|---|
| Place a card with their own tap (`first_edit`) | ≥ 85% | optional; "Show me" does it |
| Build a 2-chain (`first_chain`) | ≥ 80% | — |
| …of which by hand (`own`) | ≥ 70% | — |
| Median time to first chain | ≤ 2:00 (p90 ≤ 4:00) | chain is handed over at ~1:00 with no payoff |
| First gear purchase by minute 5 | ≥ 85% | — |
| Core complete (`first_3chain`) | ≥ 80% (design doc gate) | — |
| Median time to core complete | ≤ 5:00 | — |
| Clear the stage-10 gate in session 1 | ≥ 70% | — |
| Of players who fail it, clear within 3 attempts | ≥ 75% | — |
| At least one `unprompted_edit` | ≥ 60% (design doc gate) | — |
| `Skip tutorial` (all) | ≤ 10% | — |
| Later rate on any single lesson | ≤ 15% | — |
| Max unlock reveals waiting at once (`queued`) | 1, always | 3 at 1:00 |
| Median session 1 length | ≥ 15 min (design doc gate) | — |
| 3+ voluntary edits by D3 | unchanged bar | — |

Read the funnel as: shown → engaged → done, per lesson. The largest shown→engaged drop is the next thing to fix.

## 9. Implementation outline

Build order is chosen so each step ships a visible improvement on its own.

| # | Work | Files | Size |
|---|---|---|---|
| 1 | **Reveal flags and gated UI.** `save.revealed`, `reveal(id)`, hide/show per §4. No lessons yet; drive flags from stage for testing. Biggest clutter cut for the least code. | `game/store.ts`, `ui/App.tsx`, `RulesPanel.tsx`, `CardPicker.tsx`, `HeatmapPanel.tsx`, `GearPanel.tsx`, `Hud.tsx`, `WellPanel.tsx`, `styles.css` | M |
| 2 | **Unlock delivery queue.** `deliveredUnlock` gating in `unlocked` / `slots`, one delivery per clear, banner + chip instead of modal. Fixes stacking for everyone. | `game/store.ts`, `ui/Modals.tsx`, `render/banners.ts`, `render/BattleView.ts` (new banner kind `unlock`) | M |
| 3 | **Schedule and balance values.** `UNLOCKS`, `firewalls.order`, `onboarding` block; re-run the balance tool. | `sim/progression.ts`, `sim/balance.ts`, `tools/balance-sim.ts` (read-only run) | S |
| 4 | **Lesson engine.** Steps, triggers, gap rule, Later/timeout, `evaluateLessons()`; new step data. | `game/tutorial.ts` (rewrite), `game/store.ts` | L |
| 5 | **Coach line + chip.** Replace the banner with the 2-line strip and the collapsed chip; `Do it for me`, Later. | `ui/Coach.tsx`, `styles.css` | S |
| 6 | **Spotlight + hand.** Overlay that finds its target by `data-coach="rule-1-link"` style anchors, re-measures on resize/scroll; pixel hand sprite authored as text. | new `ui/Spotlight.tsx`, `render/pixel` (hand sprite), anchors in `RulesPanel.tsx`, `GearPanel.tsx`, `CardPicker.tsx` | M |
| 7 | **Focus pause + slow motion.** `Runner.timeScale`, pause reasons (a set, so pause sources cannot fight), PAUSED tag and dim in the battle view. | `game/runner.ts`, `game/store.ts`, `render/BattleView.ts` | M |
| 8 | **Execution flash + NEVER FIRES badge.** Rules panel subscribes to runner ticks and toggles a CSS class per `act` (no React state per tick). | `ui/RulesPanel.tsx`, `styles.css` | S |
| 9 | **Compare chip + `benchProgram`.** Pure helper `benchProgram(program, hero, stage) → { bestTick, clearTicks, starved, result }` (runs one headless `Battle`); chip component over the battle. | `sim/analysis.ts`, new `ui/CompareChip.tsx`, `game/store.ts` | S |
| 10 | **Ghost cards.** Diff draft vs lesson preset, render translucent cards in slots, tap to accept, animated auto-apply (also used by Suggest). | `ui/RulesPanel.tsx`, `game/store.ts`, `styles.css` | M |
| 11 | **Boss BLOCKED stamps + swap-back chip.** Static map Firewall → blocked cards; `save.prevProgram`. | `sim/stages.ts` (pure helper `blockedCards(firewall)`), `ui/RulesPanel.tsx`, `game/store.ts` | S |
| 12 | **Skip, How to play, migration v1→v2.** | `ui/Modals.tsx`, `game/store.ts` | M |
| 13 | **Analytics + tests.** New events; rewrite the opening test in `tests/store.test.ts` (it asserts `welcome` and `ignite`); add tests for the delivery queue, lesson gap, migration, and that pause/slow-mo do not change battle results. | `analytics/events.ts`, `tests/store.test.ts`, `tests/sim.test.ts` | M |

Steps 1–3 alone remove the "lot of data to consume" complaint. Steps 4–9 deliver the aha. 10–12 complete the script.

**Risks**

- **Pause and the Pixi view.** `Runner.paused` exists but the battle view has likely never been shown paused for seconds; check idle animations, banners and audio loops. Music should keep playing.
- **Spotlight drift.** The rules list scrolls and rows slide in. Measure after layout (ResizeObserver + scroll listener) and scroll the target into view before showing the hand.
- **Lessons must never block.** Every step needs an exit: expected action, Later, `Do it for me`, or timeout. Add a test that walks each lesson with no input and asserts the game keeps advancing.
- **Firewall swap moves the mid-game wall.** Stage 20 gets easier; check the day-2–3 Ascend target with the balance tool before committing to it.
- **Hidden UI vs. curious players.** Some players want to poke around. Mitigation: Skip graduates instantly, and everything is revealed by about minute 6 on the guided path.
- **Guided taps vs. "programming is not the entry fee".** The design doc promises nobody has to program on day 1. This plan asks for about 6 guided taps before the aha. `Do it for me` after 12 s and the stage-9 `Fix it for me` keep the promise; the `own` flag on `first_chain` tells us which path people take.
- **Copy width.** Pixelify Sans at 15 px fits about 40 characters at 375 px. Lines here were written to that budget, but check each on device; localisation (KR/JP) will need its own pass.
- **Old saves.** The migration touches unlock availability; test with saves at stages 5, 11, 20 and post-Ascend.

## 10. Open questions for the owner

1. **Firewall swap (Frostproof at 10, Fireproof at 20).** It makes the first boss a real lesson but softens stage 20. Accept, or keep the order and give stage 10 a one-off Frostproof instead?
2. **Hands-on first.** Are you comfortable with guided taps as the default and auto-build as the 12-second fallback, given the "opt-in depth" principle in the design doc?
3. **Pause while editing** is tutorial-only here. Should it become a permanent setting? (It changes the feel from idle to puzzle.)
4. **Build codes before the Well tab.** Is `Paste a build code` in Settings enough for players who arrive from a shared code, or should the Well tab appear earlier (say stage 12)?
5. **The order challenge reward** (3 clear bonuses of gold): fine, or should the first challenge be reward-free so it does not set an expectation?
6. **Burning and Mana ≥ move later** (8 and 22). Any preset or planned content that needs them earlier?
