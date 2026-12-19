import { beforeAll, describe, expect, it } from 'vitest';
import { cardLine, ghostKey } from '../src/game/tutorial';
import type { ActionId, CondCard, LinkCard } from '../src/sim';

// Minimal browser shims so the store can run headless.
beforeAll(() => {
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  };
});

describe('game store', () => {
  it('plays the 30-second opening: one card at a time, a hand-built chain, gear, then a 3-chain', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    expect(g.coach?.id).toBe('watch');
    expect(g.visibleRows).toBe(1);
    expect(g.shown('link')).toBe(false);
    expect(g.shown('tabs')).toBe(false);
    g.runner.start();
    let t = 0;
    const sim = (seconds: number, until?: () => boolean) => {
      for (let s = 0; s < seconds; s += 0.05) {
        g.runner.update(0.05);
        t += 0.05;
        if (until?.()) return;
      }
    };
    // The first clear lands fast and hands over Ignite + Chain, with the second-rule lesson.
    sim(20, () => g.save.tutorial.active === 'second');
    expect(t).toBeLessThan(10);
    expect(g.unlocked.has('a:ignite')).toBe(true);
    expect(g.unlocked.has('a:freeze')).toBe(false);
    expect(g.ui.modals.some((m) => m.kind === 'unlock')).toBe(false);
    expect(g.coach?.anchor).toBe('r1-action');
    expect(g.visibleRows).toBe(2);
    // Tap the empty slot, pick Ignite, Run: rule 2 never fires.
    g.openPicker(1, 'action');
    expect(g.coach?.anchor).toBe('card-a:ignite');
    g.setAction(1, 'ignite');
    expect(g.coach?.anchor).toBe('run');
    expect(g.shown('run')).toBe(true);
    g.commit();
    expect(g.save.tutorial.phase).toBe('observe');
    sim(5, () => g.save.tutorial.active === 'chain');
    expect(g.coach?.anchor).toBe('r0-link');
    // Link rule 1 to rule 2: the aha, a bounty, and POWER.
    g.openPicker(0, 'link');
    expect(g.coach?.anchor).toBe('card-l:chain');
    g.setLink(0, { id: 'chain', n: 0 });
    g.commit();
    expect(g.save.tutorial.phase).toBe('payoff');
    expect(g.ui.compare?.title).toBe('BEST TICK');
    expect(g.save.gold).toBeGreaterThanOrEqual(50);
    expect(g.ui.power).toBeGreaterThan(2.2);
    expect(t).toBeLessThan(15); // plus the player's own tapping time: the aha lands inside 30 s
    sim(10, () => g.save.tutorial.active === 'gear');
    expect(g.save.tutorial.active).toBe('gear');
    expect(g.shown('gear')).toBe(true);
    expect(g.coach?.anchor).toBe('tab-gear');
    g.setTab('gear');
    expect(g.coach?.anchor).toBe('buy-weapon');
    const was = g.ui.power;
    expect(g.buy('weapon')).toBe(1);
    expect(g.ui.power).toBeGreaterThan(was);
    expect(g.ui.compare?.title).toBe('POWER');
    // The win line waits on the Gear tab, pointing back to Rules, instead of leaving the player there.
    sim(6, () => !g.save.tutorial.active);
    expect(g.save.tutorial.active).toBe('gear');
    expect(g.coach?.anchor).toBe('tab-rules');
    g.coachAct('rules');
    expect(g.ui.tab).toBe('rules');
    expect(g.save.tutorial.done).toEqual(expect.arrayContaining(['watch', 'second', 'chain', 'gear']));
    // Freeze + Shatter arrive at stage 6 with glowing ghost cards; placing them all builds the 3-chain.
    sim(180, () => g.save.tutorial.active === 'combo3');
    expect(g.save.tutorial.active).toBe('combo3');
    // The combo keeps rule 1 as it is and builds the rest around it.
    expect(g.coach!.ghosts.some((gh) => gh.rule === 0 && gh.slot === 'action')).toBe(false);
    // From any other tab, a hands-on lesson points back to Rules first.
    g.setTab('gear');
    expect(g.coach?.anchor).toBe('tab-rules');
    g.setTab('rules');
    expect(g.coach?.glow).toBe(true);
    // Guided like the first lessons: slot, then the card in the picker, one at a time, each card explained.
    let steps = 0;
    while (g.coach?.ghosts.length && steps++ < 10) {
      const gh = g.coach.ghosts[0];
      expect(g.coach.anchor).toBe(`r${gh.rule}-${gh.slot}`);
      g.openPicker(gh.rule, gh.slot);
      expect(g.coach?.anchor).toBe(`card-${ghostKey(gh) ?? 'none'}`);
      expect(g.coach?.line1).toBe(cardLine(gh));
      if (gh.slot === 'cond') g.setCond(gh.rule, gh.value as CondCard | null);
      else if (gh.slot === 'action') g.setAction(gh.rule, gh.value as ActionId | null);
      else g.setLink(gh.rule, gh.value as LinkCard | null);
    }
    expect(steps).toBeGreaterThan(2);
    expect(g.coach?.anchor).toBe('run');
    expect(g.ui.draft.rules[0].action).toBe('strike');
    expect(g.ui.draft.rules[2].action).toBe('shatter');
    g.commit();
    expect(g.save.tutorial.phase).toBe('payoff');
    sim(10, () => g.save.tutorial.complete);
    expect(g.save.tutorial.complete).toBe(true);
    expect(g.shown('speed')).toBe(true);
    expect(g.shown('arrows')).toBe(true);
    expect(g.ui.power).toBeGreaterThan(4);
    // Never more than one unlock waiting: Channel (12) is not handed over before stage 12 is reached.
    expect(g.unlocked.has('a:channel')).toBe(g.reachedEver >= 12);
    // Buying gear applies to the fight in progress.
    g.save.gold = 1e6;
    const before = g.hero.damage;
    expect(g.buy('weapon', true)).toBeGreaterThan(0);
    expect(g.hero.damage).toBeGreaterThan(before);
    expect(g.runner.battle?.hero.damage).toBeCloseTo(g.hero.damage);
  });

  it('parks an ignored lesson and brings it back when Strike alone hits a wall', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.runner.start();
    for (let s = 0; s < 400 && g.save.wall.fails === 0; s += 0.05) g.runner.update(0.05);
    // The watcher never touched the second-rule lesson: it stepped aside, and the game kept going.
    expect(g.save.bestEver).toBeGreaterThanOrEqual(8);
    expect(g.save.wall.fails).toBeGreaterThan(0);
    // The wall brought the lesson back, saying why.
    expect(g.save.tutorial.active).toBe('second');
    expect(g.save.tutorial.wall).toBe(true);
    expect(g.coach?.line1).toMatch(/Wall/);
    // Unlocks still arrived one per clear while it was parked.
    expect(g.unlocked.has('a:freeze')).toBe(true);
  });

  it('skipping the tutorial reveals everything and stops hands-on lessons', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.skipTutorial();
    expect(g.coach).toBeNull();
    expect(g.shown('tabs') && g.shown('speed') && g.shown('if')).toBe(true);
    expect(g.visibleRows).toBe(g.slots);
    g.runner.start();
    for (let s = 0; s < 30; s += 0.05) g.runner.update(0.05);
    expect(g.save.tutorial.active).toBeNull();
    // Cards still arrive, as a quiet chip.
    expect(g.unlocked.has('a:ignite')).toBe(true);
    expect(g.ui.newUnlock?.stage).toBe(2);
  });

  it('migrates a v1 save: keeps its cards and skips the opening for a seasoned player', async () => {
    const { GameStore } = await import('../src/game/store');
    const v1 = JSON.parse(JSON.stringify(new GameStore().save));
    Object.assign(v1, { v: 1, bestEver: 12, bestRun: 12, stage: 13, seenUnlocks: 11, tutorial: { done: ['welcome', 'ignite', 'chain', 'coldsnap'], active: null, queue: [], complete: true } });
    delete v1.revealed;
    delete v1.grantedCards;
    localStorage.setItem('gambit.save.v1', JSON.stringify(v1));
    const g = new GameStore();
    expect(g.save.v).toBe(2);
    expect(g.save.tutorial.graduated).toBe(true);
    // Mana ≥ moved to stage 22, but a v1 player who had it keeps it.
    expect(g.unlocked.has('c:mana')).toBe(true);
    expect(g.unlocked.has('a:channel')).toBe(true);
    expect(g.shown('heatmap')).toBe(true);
    localStorage.removeItem('gambit.save.v1');
  });

  it('slow motion stretches real time only: the battle is the same tick for tick', async () => {
    const { Runner } = await import('../src/game/runner');
    const { P, R, heroStats } = await import('../src/sim');
    const run = (scale: number) => {
      const log: string[] = [];
      const r = new Runner({
        nextSetup: () => ({ stage: 7, program: P([R(null, 'ignite', 'chain'), R(null, 'strike')]), hero: heroStats({ weapon: 0, armor: 0, insight: 0 }) }),
        onBattleEnd: () => {},
        timeScale: () => scale,
      });
      r.subscribe((e) => {
        if (e.t === 'tick') log.push(`${e.tick}:${e.events.map((x) => x.t).join(',')}`);
      });
      r.start();
      let real = 0;
      while (log.length < 25 && real < 120) {
        r.update(0.05);
        real += 0.05;
      }
      return { log, real };
    };
    const fast = run(1);
    const slow = run(0.25);
    expect(slow.log).toEqual(fast.log);
    expect(slow.real).toBeGreaterThan(fast.real * 3);
  });

  it('exports and imports build codes through the editor', async () => {
    const { GameStore } = await import('../src/game/store');
    const g = new GameStore();
    const code = g.exportCode();
    expect(g.importCode(code).ok).toBe(true);
    expect(g.importCode('GB-0000-0000').ok).toBe(false);
    // A code using locked cards is refused with a reason.
    const { encodeBuild, P, R } = await import('../src/sim');
    const locked = encodeBuild(P([R(null, 'summon'), R(null, null), R(null, null)]));
    const r = g.importCode(locked);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Summon/);
  });

  it('ascends: keeps cards, resets gear, grants insight and a meta draft', async () => {
    const { GameStore } = await import('../src/game/store');
    const g = new GameStore();
    g.save.bestRun = 60;
    g.save.bestEver = 60;
    g.save.seenUnlocks = 50; // every unlock up to Ascend handed over
    g.save.weapon = 40;
    g.ascend();
    expect(g.save.insight).toBeGreaterThan(0);
    expect(g.save.weapon).toBe(0);
    expect(g.save.stage).toBe(1);
    expect(g.ui.modals.some((m) => m.kind === 'draft')).toBe(true);
    g.pickMeta('echo');
    expect(g.save.metas).toContain('echo');
    expect(g.ui.draft.meta).toBe('echo');
    expect(g.slots).toBe(6);
  });

  it('keeps a pending meta draft across a reload', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.save.bestRun = 60;
    g.save.bestEver = 60;
    g.ascend();
    expect(g.ui.modals.some((m) => m.kind === 'draft')).toBe(true);
    g.persist();
    const again = new GameStore();
    expect(again.ui.modals.some((m) => m.kind === 'draft')).toBe(true);
    again.pickMeta('lean');
    again.persist();
    const third = new GameStore();
    expect(third.ui.modals.some((m) => m.kind === 'draft')).toBe(false);
    expect(third.save.metas).toContain('lean');
  });

  it('never loses or double-pays offline gold', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.save.offline = { rate: 100, stage: 5 };
    g.checkOffline(3 * 3600_000);
    const owed = g.save.pendingOffline?.gold ?? 0;
    expect(owed).toBe(18000);
    // A later save and reload keeps the unclaimed gold on offer.
    g.persist();
    const again = new GameStore();
    expect(again.ui.modals.find((m) => m.kind === 'offline')).toMatchObject({ gold: 18000 });
    // More time away adds to it instead of replacing it.
    again.save.offline = { rate: 100, stage: 5 };
    again.checkOffline(10 * 60_000);
    expect(again.save.pendingOffline?.gold).toBe(19000);
    // The same away time can't be paid twice: checkOffline stamps lastSeen.
    expect(Date.now() - again.save.lastSeen).toBeLessThan(1000);
    const before = again.save.gold;
    again.claimOffline();
    expect(again.save.gold - before).toBe(19000);
    expect(again.save.pendingOffline).toBeNull();
  });

  it('offers the Ascend tip only once Ascend is actually open', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.skipTutorial();
    g.save.bestRun = 49;
    g.save.bestEver = 49;
    g.save.stage = 50;
    expect(g.canAscend).toBe(false);
    expect(g.save.tutorial.active).not.toBe('ascend');
    expect(g.save.tutorial.queue).not.toContain('ascend');
  });

  it('pauses on the first hero-down at a stage with ways to get stronger, but never for an idle player', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.skipTutorial();
    g.save.stage = 9; // Strike alone with no gear first falls here
    g.save.bestEver = 8;
    g.runner.restart();
    const run = (seconds: number, until: () => boolean) => {
      for (let s = 0; s < seconds && !until(); s += 0.05) g.runner.update(0.05);
    };
    run(120, () => g.save.wall.fails > 0);
    expect(g.save.wall.fails).toBe(1);
    const m = g.ui.modals.find((x) => x.kind === 'debrief');
    expect(m?.kind).toBe('debrief');
    if (m?.kind !== 'debrief') return;
    expect(m.d.stage).toBe(9);
    expect(m.d.items.length).toBeGreaterThan(0);
    expect(m.d.items.some((it) => it.act === 'suggest' || it.act === 'rules')).toBe(true);
    // Paused: time passes, the battle doesn't.
    const tick = g.runner.battle?.tick;
    const transitioning = g.ui.hold;
    run(5, () => false);
    expect(transitioning).toBe('debrief');
    expect(g.runner.battle?.tick).toBe(tick);
    g.debriefAct('retry');
    expect(g.ui.hold).toBeNull();
    expect(g.ui.modals.some((x) => x.kind === 'debrief')).toBe(false);
    // The second fall at the same stage doesn't stop the game again.
    g.save.stage = 9;
    g.runner.restart();
    run(120, () => g.save.wall.fails > 1);
    expect(g.save.wall.fails).toBe(2);
    expect(g.ui.hold).toBeNull();
    // A player who hasn't touched anything for minutes is never paused.
    (g as any).lastInputAt = 0;
    (g as any).sessionStart = Date.now() - 10 * 60 * 1000;
    g.save.stage = 10;
    g.save.bestEver = 9;
    g.save.wall = { stage: 0, fails: 0 };
    g.runner.restart();
    run(200, () => g.save.wall.fails > 0);
    expect(g.save.wall.fails).toBe(1);
    expect(g.ui.hold).toBeNull();
  });

  it('holds a gate boss that blocks the program until Fix it, and Fix it says why', async () => {
    const { GameStore } = await import('../src/game/store');
    const { PRESETS } = await import('../src/sim');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.skipTutorial();
    g.save.tutorial.done = g.save.tutorial.done.filter((d) => d !== 'firewall');
    g.save.seenUnlocks = 12;
    g.save.program = PRESETS.find((p) => p.id === 'cold-snap')!.program;
    g.ui.draft = g.save.program;
    g.save.stage = 10; // first gate boss: Frostproof
    g.save.bestEver = 9;
    g.commit(); // a recent touch, and the boss battle starts
    g.runner.restart();
    expect(g.ui.firewall).toBe('frostproof');
    expect(g.save.tutorial.active).toBe('firewall');
    expect(g.ui.hold).toBe('boss');
    expect(g.coach?.cta?.act).toBe('fix');
    expect(g.coach?.alt?.act).toBe('fight');
    expect(g.coach?.line1).toMatch(/Frozen/);
    const tick = g.runner.battle?.tick;
    for (let s = 0; s < 3; s += 0.05) g.runner.update(0.05);
    expect(g.runner.battle?.tick).toBe(tick);
    g.coachAct('fix');
    expect(g.ui.fixNote?.why).toMatch(/Freeze/);
    expect(g.coach?.anchor).toBe('run');
    expect(g.coach?.line1).toMatch(/Loaded/);
    g.commit();
    expect(g.ui.hold).toBeNull();
    expect(g.ui.fixNote).toBeNull();
  });

  it('shows the hero-down screen every time a gate boss wins, not just the first', async () => {
    const { GameStore } = await import('../src/game/store');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    g.skipTutorial();
    g.save.stage = 10;
    g.save.bestEver = 9;
    g.ui.draft = { rules: [{ cond: null, action: 'strike', link: null }, ...g.ui.draft.rules.slice(1)], meta: null };
    g.commit(); // Strike alone loses to the boss; a recent touch
    const fight = () => {
      for (let s = 0; s < 200 && !g.ui.hold; s += 0.05) g.runner.update(0.05);
    };
    for (const n of [1, 2]) {
      g.save.stage = 10;
      g.runner.restart();
      fight();
      expect(g.save.wall.fails).toBe(n);
      expect(g.ui.hold).toBe('debrief');
      g.debriefAct('retry');
    }
  });

  it('teaches Summon at stage 18 and Loop at 21 by adding to the build, each a POWER step up', async () => {
    const { GameStore } = await import('../src/game/store');
    const { ALL_REVEALS, cardAnchor } = await import('../src/game/tutorial');
    const { P, R, C } = await import('../src/sim');
    localStorage.removeItem('gambit.save.v1');
    const g = new GameStore();
    const t = g.save.tutorial;
    t.done = ['watch', 'second', 'chain', 'gear', 'combo3', 'slot4', 'channel', 'firewall'];
    t.active = null;
    t.complete = true;
    g.reveal(ALL_REVEALS);
    g.save.program = P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter', 'chain'), R(null, 'channel')]);
    g.ui.draft = JSON.parse(JSON.stringify(g.save.program));
    g.save.seenUnlocks = 16;
    g.save.bestEver = 18;
    g.save.counters.stagesCleared = 100;
    const deliver = () => (g as any).deliverUnlock();
    const build = () => {
      let n = 0;
      while (g.coach?.ghosts.length && n++ < 10) {
        const gh = g.coach.ghosts[0];
        g.openPicker(gh.rule, gh.slot);
        expect(g.coach?.anchor).toBe(cardAnchor(gh));
        if (gh.slot === 'cond') g.setCond(gh.rule, gh.value as CondCard | null);
        else if (gh.slot === 'action') g.setAction(gh.rule, gh.value as ActionId | null);
        else g.setLink(gh.rule, gh.value as LinkCard | null);
      }
      return n;
    };
    deliver();
    expect(g.slots).toBe(5);
    expect(t.active).toBe('summon');
    // Rules 1-3 stay; Channel chains on; the new row 5 is IF Mana ≥ 50 → Summon (the hand points at the 50% chip).
    expect(g.coach!.ghosts.every((gh) => gh.rule >= 3)).toBe(true);
    expect(g.coach!.ghosts.some((gh) => cardAnchor(gh) === 'card-c:mana-50')).toBe(true);
    expect(build()).toBe(3);
    const before = g.ui.power;
    g.commit();
    expect(g.ui.power).toBeGreaterThan(before * 1.4);
    expect(g.ui.compare?.title).toBe('POWER');
    g.endLesson('summon', 'done');
    // Loop at 21: same build, the Summon rule loops once at Mana ≥ 75.
    g.save.bestEver = 21;
    g.save.counters.stagesCleared += 2; // lessons are spaced at least one clear apart
    deliver();
    expect(t.active).toBe('loop');
    expect(g.coach!.ghosts.every((gh) => gh.rule === 4)).toBe(true);
    build();
    const mid = g.ui.power;
    g.commit();
    expect(g.ui.power).toBeGreaterThan(mid);
    expect(g.save.program.rules[4].link?.id).toBe('loop');
  });
});
