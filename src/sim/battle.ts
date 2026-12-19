// The deterministic tick engine. One Battle = one attempt at one stage.
import { BALANCE } from './balance';
import { chainMult, clearBonus, leanMult } from './formulas';
import { firewallFor, stagePlan, type SpawnPlan } from './stages';
import type {
  ActionId,
  BattleEvent,
  BattleResult,
  BattleSetup,
  BattleStats,
  BonusId,
  CondCard,
  EnemyState,
  FailReason,
  FamiliarState,
  FirewallId,
  Program,
  RuleStats,
} from './types';

const A = BALANCE.actions;
const NEEDS_TARGET: Record<ActionId, boolean> = {
  strike: true,
  ignite: true,
  freeze: true,
  shatter: true,
  channel: false,
  summon: true,
};

function emptyRuleStats(): RuleStats {
  return { evals: 0, fires: 0, damage: 0, condFalse: 0, noMana: 0, used: 0, chainBreaks: 0, maxChainPos: 0 };
}

export function emptyStats(rules: number): BattleStats {
  return {
    ticks: 0,
    rules: Array.from({ length: rules }, emptyRuleStats),
    familiarDamage: 0,
    burnDamage: 0,
    totalDamage: 0,
    damageTaken: 0,
    idleTicks: 0,
    stuckTicks: 0,
    longestChain: 0,
    kills: 0,
    gold: 0,
    enemiesReachedHero: 0,
    manaStarvedTicks: 0,
  };
}

interface Pick {
  index: number;
}
type Fail = { fail: FailReason; rule: number };

export class Battle {
  readonly stage: number;
  readonly program: Program;
  readonly firewall: FirewallId | null;
  readonly hero: { hp: number; maxHp: number; mana: number; maxMana: number; regen: number; damage: number };
  tick = 0;
  enemies: EnemyState[] = [];
  familiars: FamiliarState[] = [];
  result: BattleResult = 'running';
  stats: BattleStats;
  /** Total spawns planned this stage (for progress bars). */
  readonly totalEnemies: number;

  private plan: SpawnPlan[];
  private planIdx = 0;
  /** Ticks the remaining spawns were pulled forward: a program that clears the field early doesn't wait for the next bug. */
  private planShift = 0;
  private nextId = 1;
  private nextFamiliar = 1;
  private ev: BattleEvent[] = [];
  private lean: number;
  private manaFailThisTick = false;

  constructor(setup: BattleSetup) {
    this.stage = setup.stage;
    this.program = setup.program;
    this.firewall = firewallFor(setup.stage);
    const h = setup.hero;
    this.hero = { hp: h.maxHp, maxHp: h.maxHp, mana: h.maxMana, maxMana: h.maxMana, regen: h.manaRegen, damage: h.damage };
    this.plan = stagePlan(setup.stage);
    this.totalEnemies = this.plan.length;
    this.stats = emptyStats(setup.program.rules.length);
    this.lean = leanMult(setup.program);
  }

  get killed(): number {
    return this.stats.kills;
  }

  /** Advance one tick. Returns the events that happened, in order. */
  step(): BattleEvent[] {
    if (this.result !== 'running') return [];
    this.ev = [];
    this.tick++;
    this.stats.ticks++;
    this.spawn();
    this.heroAct();
    this.familiarsAct();
    this.statusTick();
    this.enemiesMove();
    this.wardedRegen();
    this.hero.mana = Math.min(this.hero.maxMana, this.hero.mana + this.hero.regen);
    this.enemies = this.enemies.filter((e) => e.alive);
    this.checkEnd();
    return this.ev;
  }

  /** Run until the stage ends. Returns the result. */
  runToEnd(maxTicks = BALANCE.stageTimeLimit + 5): BattleResult {
    while (this.result === 'running' && this.tick < maxTicks) this.step();
    return this.result;
  }

  front(): EnemyState | null {
    let best: EnemyState | null = null;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (!best || e.y > best.y || (e.y === best.y && e.id < best.id)) best = e;
    }
    return best;
  }

  // ───────────────────────── spawning ─────────────────────────

  private spawn() {
    // Field clear and the next bug not due yet: it rushes in now. Strong programs clear stages faster; weak ones keep the usual pace.
    if (this.enemies.length === 0 && this.planIdx < this.plan.length && BALANCE.enemy.rushWhenClear) {
      const due = this.plan[this.planIdx].tick - this.planShift;
      if (due > this.tick) this.planShift += due - this.tick;
    }
    while (this.planIdx < this.plan.length && this.plan[this.planIdx].tick - this.planShift <= this.tick) {
      const p = this.plan[this.planIdx++];
      const e: EnemyState = {
        id: this.nextId++,
        kind: p.kind,
        boss: p.boss,
        hp: p.hp,
        maxHp: p.hp,
        shield: p.shield,
        maxShield: p.shield,
        y: 0,
        x: p.x,
        speed: p.speed,
        atk: p.atk,
        burnTicks: 0,
        burnDmg: 0,
        frozenTicks: 0,
        alive: true,
        gold: p.gold,
      };
      this.enemies.push(e);
      this.ev.push({ t: 'spawn', id: e.id, kind: e.kind, boss: e.boss, x: e.x });
    }
  }

  // ───────────────────────── the program ─────────────────────────

  private condTrue(c: CondCard | null): boolean {
    if (!c) return true;
    const t = this.front();
    switch (c.id) {
      case 'burning':
        return !!t && t.burnTicks > 0;
      case 'frozen':
        return !!t && t.frozenTicks > 0;
      case 'shielded':
        return !!t && t.shield > 0;
      case 'mana':
        return this.hero.mana >= (this.hero.maxMana * c.n) / 100 - 1e-9;
      case 'hp':
        return this.hero.hp < (this.hero.maxHp * c.n) / 100;
      case 'every':
        return this.tick % c.n === 0;
    }
  }

  private blocker(i: number, used: Set<ActionId>): FailReason | null {
    const action = this.program.rules[i].action;
    if (!action) return 'empty';
    if (used.has(action)) return 'used';
    if (A[action].cost > this.hero.mana + 1e-9) return 'mana';
    if (NEEDS_TARGET[action] && !this.front()) return 'target';
    return null;
  }

  private noteFail(i: number, why: FailReason) {
    const s = this.stats.rules[i];
    if (why === 'mana') {
      s.noMana++;
      this.manaFailThisTick = true;
    } else if (why === 'used') s.used++;
  }

  /** Top-down: first rule whose If is true and that can fire. Handles Else. */
  private selectStart(used: Set<ActionId>): Pick | null {
    const rules = this.program.rules;
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      if (!r.action) continue;
      this.stats.rules[i].evals++;
      if (!this.condTrue(r.cond)) {
        this.stats.rules[i].condFalse++;
        if (r.link?.id === 'else' && i + 1 < rules.length) {
          const why = this.blocker(i + 1, used);
          if (!why) {
            this.stats.rules[i + 1].evals++;
            return { index: i + 1 };
          }
        }
        continue;
      }
      const why = this.blocker(i, used);
      if (why) {
        this.noteFail(i, why);
        continue;
      }
      return { index: i };
    }
    return null;
  }

  /** Continue a chain into rule j. */
  private tryContinue(j: number, used: Set<ActionId>): Pick | Fail | null {
    const rules = this.program.rules;
    if (j >= rules.length) return null;
    const r = rules[j];
    if (!r.action) return { fail: 'empty', rule: j };
    this.stats.rules[j].evals++;
    if (!this.condTrue(r.cond)) {
      this.stats.rules[j].condFalse++;
      if (r.link?.id === 'else' && j + 1 < rules.length) {
        const why = this.blocker(j + 1, used);
        if (!why) {
          this.stats.rules[j + 1].evals++;
          return { index: j + 1 };
        }
      }
      return { fail: 'cond', rule: j };
    }
    const why = this.blocker(j, used);
    if (why) {
      this.noteFail(j, why);
      return { fail: why, rule: j };
    }
    return { index: j };
  }

  private heroAct() {
    this.manaFailThisTick = false;
    if (!this.front()) {
      this.stats.idleTicks++;
      return;
    }
    const rules = this.program.rules;
    const cap = this.firewall === 'chaincap' ? BALANCE.firewalls.chainCap : BALANCE.maxChainSafety;
    const used = new Set<ActionId>();
    let pos = 0;
    let carry = 1;
    let capped = false;
    let cur: Pick | null = this.selectStart(used);
    while (cur) {
      const i = cur.index;
      const action = rules[i].action!;
      carry = this.fire(i, action, ++pos, carry, false);
      used.add(action);
      const link = rules[i].link;
      if (pos >= cap && cap < BALANCE.maxChainSafety && (link?.id === 'chain' || link?.id === 'loop')) capped = true;
      if ((action === 'channel' && A.channel.endsChain) || pos >= cap || !this.front()) break;
      if (link?.id === 'loop') {
        if (action === 'channel') break; // a looped Channel would be free mana
        if (this.firewall === 'noloop') break;
        for (let k = 0; k < link.n; k++) {
          if (pos >= cap || !this.front()) break;
          if (A[action].cost + BALANCE.loop.extraCost > this.hero.mana + 1e-9) {
            this.stats.rules[i].noMana++;
            this.manaFailThisTick = true;
            this.ev.push({ t: 'chainBreak', rule: i, reason: 'mana' });
            break;
          }
          carry = this.fire(i, action, ++pos, carry, true);
        }
        break;
      }
      if (link?.id !== 'chain') break;
      const next = this.tryContinue(i + 1, used);
      if (!next) break;
      if ('fail' in next) {
        this.stats.rules[next.rule].chainBreaks++;
        this.ev.push({ t: 'chainBreak', rule: next.rule, reason: next.fail });
        break;
      }
      cur = next;
    }
    if (pos === 0) this.stats.stuckTicks++;
    if (this.manaFailThisTick) this.stats.manaStarvedTicks++;
    if (pos > this.stats.longestChain) this.stats.longestChain = pos;
    if (capped) {
      const t = this.front();
      if (t) this.ev.push({ t: 'firewall', target: t.id, firewall: 'chaincap' });
    }
  }

  /** Execute one action. Returns the Inheritance carry for the next action. */
  private fire(i: number, action: ActionId, pos: number, carry: number, isLoop: boolean): number {
    const meta = this.program.meta;
    this.hero.mana -= A[action].cost + (isLoop ? BALANCE.loop.extraCost : 0);
    const target = this.front();
    const cm = chainMult(pos, meta);
    if (pos > BALANCE.chain.overheatAt) this.ev.push({ t: 'overheat', chainPos: pos });
    const base = this.hero.damage * this.lean;
    const B = BALANCE.bonus;
    let bonus: BonusId | null = null;
    let bonusMult = 1;
    const rs = this.stats.rules[i];
    rs.fires++;
    if (pos > rs.maxChainPos) rs.maxChainPos = pos;

    // Work out bonuses first so the act event can show the full multiplier.
    if (target) {
      if (action === 'strike' && target.burnTicks > 0) {
        bonus = 'strike-burning';
        bonusMult = B.strikeBurning;
      } else if (action === 'ignite' && target.frozenTicks > 0) {
        bonus = 'ignite-frozen';
        bonusMult = B.igniteFrozen;
      } else if (action === 'shatter' && target.shield > 0) {
        bonus = 'shatter-shield';
      } else if (action === 'shatter' && target.frozenTicks > 0) {
        bonus = 'shatter-frozen';
        bonusMult = B.shatterFrozen;
      }
    }
    const mult = cm * bonusMult * carry;
    this.ev.push({ t: 'act', rule: i, action, chainPos: pos, target: target?.id ?? null, mult, bonus, loop: isLoop });
    const hit = (coef: number) => base * coef * mult;

    switch (action) {
      case 'strike':
        if (target) this.damage(target, hit(A.strike.coef), 'hit', pos, i);
        break;
      case 'ignite':
        if (target) {
          if (bonus === 'ignite-frozen') {
            target.frozenTicks = 0;
            this.ev.push({ t: 'status', target: target.id, status: 'frozen', on: false });
          }
          this.damage(target, hit(A.ignite.coef), 'hit', pos, i);
          if (target.alive) {
            if (target.boss && this.firewall === 'fireproof') {
              this.ev.push({ t: 'firewall', target: target.id, firewall: 'fireproof' });
            } else {
              const dmg = base * A.ignite.burnCoef * cm * carry;
              const was = target.burnTicks > 0;
              target.burnDmg = was ? Math.max(target.burnDmg, dmg) : dmg;
              target.burnTicks = A.ignite.burnTicks;
              target.burnRule = i;
              if (!was) this.ev.push({ t: 'status', target: target.id, status: 'burn', on: true });
            }
          }
        }
        break;
      case 'freeze':
        if (target) {
          if (target.burnTicks > 0) {
            target.burnTicks = 0;
            this.ev.push({ t: 'status', target: target.id, status: 'burn', on: false });
          }
          this.damage(target, hit(A.freeze.coef), 'hit', pos, i);
          if (target.alive) {
            if (target.boss && this.firewall === 'frostproof') {
              this.ev.push({ t: 'firewall', target: target.id, firewall: 'frostproof' });
            } else {
              const ticks = target.boss ? A.freeze.bossFrozenTicks : A.freeze.frozenTicks;
              const was = target.frozenTicks > 0;
              target.frozenTicks = Math.max(target.frozenTicks, ticks);
              if (!was) this.ev.push({ t: 'status', target: target.id, status: 'frozen', on: true });
            }
          }
        }
        break;
      case 'shatter':
        if (target) {
          if (bonus === 'shatter-shield') {
            target.shield = 0;
            this.ev.push({ t: 'shieldBreak', target: target.id });
          } else if (bonus === 'shatter-frozen') {
            target.frozenTicks = 0;
            this.ev.push({ t: 'status', target: target.id, status: 'frozen', on: false });
          }
          this.damage(target, hit(A.shatter.coef), 'hit', pos, i);
        }
        break;
      case 'channel': {
        const before = this.hero.mana;
        this.hero.mana = Math.min(this.hero.maxMana, this.hero.mana + A.channel.mana);
        this.ev.push({ t: 'manaGain', amount: this.hero.mana - before });
        const heal = Math.min(this.hero.maxHp - this.hero.hp, this.hero.maxHp * A.channel.healPct);
        if (heal > 0) {
          this.hero.hp += heal;
          this.ev.push({ t: 'heal', amount: heal });
        }
        break;
      }
      case 'summon': {
        if (this.familiars.length >= A.summon.maxFamiliars) {
          const gone = this.familiars.shift()!;
          this.ev.push({ t: 'familiarGone', familiar: gone.id });
        }
        const f: FamiliarState = { id: this.nextFamiliar++, ticksLeft: A.summon.familiarTicks, dmg: base * A.summon.familiarCoef * cm * carry };
        f.rule = i;
        this.familiars.push(f);
        this.ev.push({ t: 'summon', familiar: f.id });
        break;
      }
    }

    if (this.program.meta === 'inherit' && bonusMult > 1) return 1 + (bonusMult - 1) * B.inheritShare;
    return 1;
  }

  // ───────────────────────── damage ─────────────────────────

  private damage(e: EnemyState, amount: number, kind: 'hit' | 'burn' | 'familiar', chainPos: number, rule: number | null) {
    if (!e.alive || amount <= 0) return;
    let dealt: number;
    let shielded = false;
    if (e.shield > 0) {
      shielded = true;
      dealt = Math.min(e.shield, amount * BALANCE.bonus.shieldedTaken);
      e.shield -= dealt;
      if (e.shield <= 1e-9) {
        e.shield = 0;
        this.ev.push({ t: 'shieldBreak', target: e.id });
      }
    } else {
      dealt = Math.min(e.hp, amount);
      e.hp -= amount;
    }
    this.ev.push({ t: 'dmg', target: e.id, amount: shielded ? dealt : amount, kind, shielded, chainPos });
    this.stats.totalDamage += dealt;
    if (kind === 'burn') this.stats.burnDamage += dealt;
    if (kind === 'familiar') this.stats.familiarDamage += dealt;
    if (rule !== null && rule >= 0) this.stats.rules[rule].damage += dealt;
    if (e.hp <= 1e-9) this.kill(e);
  }

  private kill(e: EnemyState) {
    e.alive = false;
    e.hp = 0;
    this.stats.kills++;
    this.stats.gold += e.gold;
    this.ev.push({ t: 'die', target: e.id, gold: e.gold, boss: e.boss });
  }

  private familiarsAct() {
    for (const f of this.familiars) {
      const t = this.front();
      if (t) {
        this.ev.push({ t: 'familiarHit', familiar: f.id, target: t.id, amount: f.dmg });
        this.damage(t, f.dmg, 'familiar', 0, f.rule ?? null);
      }
      f.ticksLeft--;
    }
    const keep: FamiliarState[] = [];
    for (const f of this.familiars) {
      if (f.ticksLeft > 0) keep.push(f);
      else this.ev.push({ t: 'familiarGone', familiar: f.id });
    }
    this.familiars = keep;
  }

  private statusTick() {
    for (const e of this.enemies) {
      if (!e.alive || e.burnTicks <= 0) continue;
      this.damage(e, e.burnDmg, 'burn', 0, e.burnRule ?? null);
      e.burnTicks--;
      if (e.alive && e.burnTicks === 0) this.ev.push({ t: 'status', target: e.id, status: 'burn', on: false });
    }
  }

  private enemiesMove() {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.frozenTicks > 0) {
        e.frozenTicks--;
        if (e.frozenTicks === 0) this.ev.push({ t: 'status', target: e.id, status: 'frozen', on: false });
        continue;
      }
      if (e.y < 1) {
        e.y = Math.min(1, e.y + e.speed);
        if (e.y >= 1) this.stats.enemiesReachedHero++;
      } else {
        this.hero.hp -= e.atk;
        this.stats.damageTaken += e.atk;
        this.ev.push({ t: 'heroHit', amount: e.atk, from: e.id });
      }
    }
  }

  private wardedRegen() {
    if (this.firewall !== 'warded' || this.tick % BALANCE.firewalls.wardedEvery !== 0) return;
    for (const e of this.enemies) {
      if (e.alive && e.boss && e.shield === 0 && e.maxShield > 0) {
        e.shield = e.maxShield;
        this.ev.push({ t: 'shieldUp', target: e.id });
      }
    }
  }

  private checkEnd() {
    if (this.hero.hp <= 0) {
      this.hero.hp = 0;
      this.result = 'fail';
      this.ev.push({ t: 'stageFail', stage: this.stage, reason: 'hero' });
      return;
    }
    if (this.planIdx >= this.plan.length && this.enemies.length === 0) {
      const bonus = clearBonus(this.stage);
      this.stats.gold += bonus;
      this.result = 'clear';
      this.ev.push({ t: 'stageClear', stage: this.stage, gold: bonus });
      return;
    }
    if (this.tick >= BALANCE.stageTimeLimit) {
      this.result = 'fail';
      this.ev.push({ t: 'stageFail', stage: this.stage, reason: 'timeout' });
    }
  }
}
