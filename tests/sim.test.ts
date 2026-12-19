import { describe, expect, it } from 'vitest';
import { Battle, BALANCE, benchProgram, chainMult, decodeBuild, encodeBuild, heroStats, offlineRatePerMinute, P, R, C, L, analyze, unlockedCards, recommend, PRESETS, resizeProgram } from '../src/sim';
import type { BattleEvent, Program } from '../src/sim';

const hero = heroStats({ weapon: 0, armor: 0, insight: 0 });

function acts(evs: BattleEvent[]) {
  return evs.filter((e): e is Extract<BattleEvent, { t: 'act' }> => e.t === 'act');
}

describe('battle engine', () => {
  it('is deterministic for the same program and stage', () => {
    const prog = PRESETS.find((p) => p.id === 'thermal-shock')!.program;
    const run = () => {
      const b = new Battle({ stage: 23, program: prog, hero });
      const log: string[] = [];
      while (b.result === 'running') log.push(JSON.stringify(b.step()));
      return log.join('\n');
    };
    expect(run()).toBe(run());
  });

  it('chains fire in one tick with rising multipliers and status payoffs', () => {
    const prog = P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'strike')]);
    const b = new Battle({ stage: 30, program: prog, hero });
    let first: ReturnType<typeof acts> = [];
    while (b.result === 'running' && first.length === 0) first = acts(b.step());
    expect(first.map((a) => a.action)).toEqual(['freeze', 'shatter', 'strike']);
    expect(first[1].bonus).toBe('shatter-frozen');
    expect(first[1].mult).toBeCloseTo(1.5 * 3);
    expect(first[2].mult).toBeCloseTo(2.25);
  });

  it('each action fires at most once per tick unless looped', () => {
    const prog = P([R(null, 'strike', 'chain'), R(null, 'strike')]);
    const b = new Battle({ stage: 40, program: prog, hero });
    let a: ReturnType<typeof acts> = [];
    while (b.result === 'running' && a.length === 0) a = acts(b.step());
    expect(a.length).toBe(1);
    const looped = new Battle({ stage: 40, program: P([R(null, 'strike', L('loop', 2))]), hero });
    let l: ReturnType<typeof acts> = [];
    while (looped.result === 'running' && l.length === 0) l = acts(looped.step());
    expect(l.length).toBe(3);
    expect(l[2].loop).toBe(true);
  });

  it('Else fires the next rule when the If fails', () => {
    const prog = P([R('frozen', 'shatter', 'else'), R('burning', 'strike')]);
    const b = new Battle({ stage: 5, program: prog, hero });
    let a: ReturnType<typeof acts> = [];
    while (b.result === 'running' && a.length === 0) a = acts(b.step());
    expect(a[0].action).toBe('strike'); // burning is false but Else forces it
  });

  it('Channel chains on, so its mana can feed a Summon, but a looped Channel never repeats', () => {
    const chained = new Battle({ stage: 5, program: P([R(null, 'channel', 'chain'), R(null, 'strike')]), hero });
    let a: ReturnType<typeof acts> = [];
    while (chained.result === 'running' && a.length === 0) a = acts(chained.step());
    expect(a.map((x) => x.action)).toEqual(['channel', 'strike']);
    const looped = new Battle({ stage: 5, program: P([R(null, 'channel', L('loop', 3))]), hero });
    let b: ReturnType<typeof acts> = [];
    while (looped.result === 'running' && b.length === 0) b = acts(looped.step());
    expect(b.map((x) => x.action)).toEqual(['channel']);
  });

  it('a program that clears the field early pulls the next bug in, a weak one keeps the usual pace', () => {
    const strong = P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter', 'chain'), R(null, 'channel')]);
    const big = heroStats({ weapon: 30, armor: 30, insight: 0 });
    const timed = (rush: number) => {
      (BALANCE.enemy as { rushWhenClear: number }).rushWhenClear = rush;
      const b = new Battle({ stage: 18, program: strong, hero: big });
      b.runToEnd();
      return b.tick;
    };
    const slow = timed(0);
    const fast = timed(1);
    expect(fast).toBeLessThan(slow * 0.7);
    // Still deterministic: same program, stage and seed, same result.
    expect(timed(1)).toBe(fast);
  });

  it('overheat slows the chain bonus past 8', () => {
    expect(chainMult(8, null)).toBeCloseTo(1.5 ** 7);
    expect(chainMult(9, null)).toBeCloseTo(1.5 ** 7 * BALANCE.chain.overheatStep);
    expect(chainMult(8, 'echo')).toBeGreaterThan(chainMult(8, null));
  });

  it('a better program clears a stage that a worse one cannot', () => {
    const weak = new Battle({ stage: 13, program: P([R(null, 'strike'), R(null, null), R(null, null)]), hero });
    const strong = new Battle({ stage: 13, program: P([R(null, 'ignite', 'chain'), R(null, 'strike'), R(null, null)]), hero });
    expect(weak.runToEnd()).toBe('fail');
    expect(strong.runToEnd()).toBe('clear');
  });
});

describe('build codes', () => {
  it('round-trips every preset and rejects typos', () => {
    for (const p of PRESETS) {
      const code = encodeBuild(p.program);
      expect(code.startsWith('GB-')).toBe(true);
      const back = decodeBuild(code);
      expect(back.ok && JSON.stringify(back.program)).toBe(JSON.stringify(p.program));
      for (let i = 3; i < code.length; i++) {
        if (code[i] === '-') continue;
        const typo = code.slice(0, i) + (code[i] === '7' ? '8' : '7') + code.slice(i + 1);
        expect(decodeBuild(typo).ok, typo).toBe(false);
      }
    }
  });
  it('drops trailing empty rules so short builds give short codes', () => {
    const code = encodeBuild(P([R(null, 'strike'), R(null, null), R(null, null)]));
    expect(code).toMatch(/^GB-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    const back = decodeBuild(code);
    expect(back.ok && back.program.rules.length).toBe(1);
    // An empty rule in the middle is kept: it still breaks a chain.
    const mid = decodeBuild(encodeBuild(P([R(null, 'ignite', L('chain')), R(null, null), R(null, 'strike')])));
    expect(mid.ok && mid.program.rules.length).toBe(3);
  });
  it('accepts lower case and confusable letters', () => {
    const p: Program = P([R(C('mana', 75), 'summon', L('loop', 3)), R(C('hp', 30), 'channel')], 'inherit');
    const code = encodeBuild(p).toLowerCase().replace(/0/g, 'o');
    const back = decodeBuild(code);
    expect(back.ok).toBe(true);
  });
});

describe('progression helpers', () => {
  it('offline rate is positive for a clearable stage', () => {
    const r = offlineRatePerMinute(8, P([R(null, 'ignite', 'chain'), R(null, 'strike')]), hero);
    expect(r.rate).toBeGreaterThan(0);
  });
  it('analysis flags a rule that can never fire', () => {
    const prog = P([R(null, 'strike'), R('frozen', 'shatter'), R(null, null)]);
    const b = new Battle({ stage: 8, program: prog, hero });
    b.runToEnd();
    const a = analyze(prog, b.stats, b.result, 8, unlockedCards(8));
    expect(a.rules[1].heat).toBe('dead');
    expect(a.hints.some((h) => h.rule === 1)).toBe(true);
  });
  it('recommend never returns a build that uses locked cards', () => {
    const unlocked = unlockedCards(5);
    const best = recommend(unlocked, new Set(), 3, hero, 5, null);
    const prog = resizeProgram(best.program, 3);
    for (const r of prog.rules) if (r.action) expect(unlocked.has(`a:${r.action}`)).toBe(true);
  });
});

describe('POWER readout', () => {
  it('rises with every lesson build, in the order the tutorial teaches them', () => {
    // Each lesson keeps the program and adds to it, so each step must read as an upgrade.
    const ladder = [
      P([R(null, 'strike')]),
      P([R(null, 'strike', 'chain'), R(null, 'ignite')]), // chain lesson
      P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter')]), // combo3: rule 1 kept, row 3 added
      P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter', 'chain'), R(null, 'channel')]), // slot 4 + Channel
    ].map((p) => benchProgram(p, hero).avg);
    for (let i = 1; i < ladder.length; i++) expect(ladder[i]).toBeGreaterThan(ladder[i - 1] * 1.05);
  });
});
