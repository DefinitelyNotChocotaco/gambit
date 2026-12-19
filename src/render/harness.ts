// Dev harness for the battle renderer: cycles through interesting battles (chains, a gate boss,
// a warded boss, a wall) without the rest of the app. Open /harness.html on the dev server.
import { loadFonts } from '../ui/fonts';
import { audio } from '../audio';
import { fmt } from '../game/format';
import { Runner } from '../game/runner';
import { FIREWALL_INFO, L, P, PRESETS, R, firewallFor, heroStats, type BattleSetup, type Program } from '../sim';
import { BattleView } from './BattleView';

interface Case {
  name: string;
  stage: number;
  gear: number;
  program: Program;
}

void loadFonts();
const pre = (id: string) => PRESETS.find((p) => p.id === id)!.program;
const loopEcho = P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'ignite', 'chain'), R(null, 'summon', 'chain'), R(null, 'strike', L('loop', 3))], 'echo');

const CASES: Case[] = [
  { name: 'Thermal Shock · stage 23', stage: 23, gear: 10, program: pre('thermal-shock') },
  { name: 'Gate boss: Chain Limit · stage 30', stage: 30, gear: 30, program: pre('snap-charge') },
  { name: 'Wall: First Light · stage 25', stage: 25, gear: 10, program: pre('first-light') },
  { name: 'Heirloom · stage 45', stage: 45, gear: 60, program: pre('heirloom') },
  { name: 'Gate boss: Warded · stage 40', stage: 40, gear: 40, program: pre('shellcracker') },
  { name: 'Loop + Echo · stage 28', stage: 28, gear: 40, program: loopEcho },
  { name: 'Drone Line · stage 34', stage: 34, gear: 50, program: pre('drone-line') },
  { name: 'Long chain (weak hero) · stage 36', stage: 36, gear: 20, program: loopEcho },
];

const params = new URLSearchParams(location.search);
let idx = Math.max(0, Math.min(CASES.length - 1, Number(params.get('case') ?? 0) || 0));
let gold = 0;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function describe(c: Case) {
  $('casename').textContent = c.name;
  const ol = $('rules');
  ol.innerHTML = '';
  for (const r of c.program.rules) {
    const li = document.createElement('li');
    const cond = r.cond ? `if ${r.cond.id}${r.cond.n ? ' ' + r.cond.n : ''} → ` : '';
    const link = r.link ? ` ⟶ ${r.link.id}${r.link.id === 'loop' ? ' ×' + r.link.n : ''}` : '';
    li.textContent = `${cond}${r.action ?? '—'}${link}`;
    ol.appendChild(li);
  }
  if (c.program.meta) {
    const li = document.createElement('li');
    li.textContent = `meta: ${c.program.meta}`;
    ol.appendChild(li);
  }
  const fw = firewallFor(c.stage);
  if (fw) {
    const li = document.createElement('li');
    li.textContent = `firewall: ${FIREWALL_INFO[fw].name}`;
    ol.appendChild(li);
  }
}

const runner = new Runner({
  nextSetup(): BattleSetup {
    const c = CASES[idx];
    describe(c);
    $('stagenum').textContent = String(c.stage);
    $('stagelabel').textContent = firewallFor(c.stage) ? 'GATE BOSS' : 'STAGE';
    return { stage: c.stage, program: c.program, hero: heroStats({ weapon: c.gear, armor: c.gear, insight: 0 }) };
  },
  onBattleEnd(e) {
    console.info(`[harness] ${CASES[idx].name}: ${e.result} in ${e.battle.tick} ticks, gold ${fmt(e.gold)}, longest chain ${e.stats.longestChain}`);
    idx = (idx + 1) % CASES.length;
    sel.value = String(idx);
  },
});

const view = new BattleView(runner, {
  coinTarget: () => {
    const t = $('gold').getBoundingClientRect();
    const h = $('view').getBoundingClientRect();
    return { x: t.left - h.left + 14, y: t.top - h.top + 14 };
  },
  onCoinsLanded: (g) => {
    gold += g;
    $('goldnum').textContent = fmt(gold);
    const el = $('gold');
    el.classList.add('bump');
    setTimeout(() => el.classList.remove('bump'), 90);
  },
  hudInset: 64,
});

const sel = $<HTMLSelectElement>('case');
CASES.forEach((c, i) => {
  const o = document.createElement('option');
  o.value = String(i);
  o.textContent = c.name;
  sel.appendChild(o);
});
sel.value = String(idx);
sel.addEventListener('change', () => {
  idx = Number(sel.value);
  runner.restart();
});

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
  b.addEventListener('click', () => {
    runner.speed = Number(b.dataset.speed);
    $('speedpill').textContent = '×' + runner.speed;
    document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
  });
}
$('pause').addEventListener('click', () => {
  runner.paused = !runner.paused;
  $('pause').classList.toggle('on', runner.paused);
});
$('layout').addEventListener('click', () => {
  const full = $('app').classList.toggle('full');
  $('layout').textContent = full ? 'app' : 'full';
});
let reduced = false;
$('motion').addEventListener('click', () => {
  reduced = !reduced;
  view.setReducedMotion(reduced);
  $('motion').textContent = reduced ? 'motion: reduced' : 'motion: on';
});
if (params.get('layout') === 'full') $('app').classList.add('full');

// audio needs a gesture
window.addEventListener(
  'pointerdown',
  () => {
    void audio.unlock().then(() => audio.startMusic('battle'));
  },
  { once: true },
);

void view.mount($('view')).then(() => runner.start());

// for poking at it from the console
(window as unknown as Record<string, unknown>).__gambit = { runner, view, CASES };

// dev keys: [f] freeze frame, [s] cycle slow-motion (1, 0.5, 0.25, 0.1)
const slows = [1, 0.5, 0.25, 0.1];
let slowI = Math.max(0, slows.indexOf(Number(params.get('slow') ?? 1)));
const ticker = () => (view as unknown as { app: { ticker: { speed: number; started: boolean; start(): void; stop(): void } } | null }).app?.ticker;
window.addEventListener('keydown', (e) => {
  const t = ticker();
  if (!t) return;
  if (e.key === 'f') {
    if (t.started) t.stop();
    else t.start();
  } else if (e.key === 's') {
    slowI = (slowI + 1) % slows.length;
    t.speed = slows[slowI];
  }
});
setTimeout(() => {
  const t = ticker();
  if (t) t.speed = slows[slowI];
}, 500);

// Deterministic stepping for screenshots / benchmarks (the in-app browser throttles rAF when hidden).
type T = { stop(): void; start(): void; update(t: number): void; lastTime: number };
const dev = (window as unknown as Record<string, Record<string, unknown>>).__gambit;
dev.step = (ms: number) => {
  const t = ticker() as unknown as T | undefined;
  if (!t) return;
  t.stop();
  let now = t.lastTime;
  for (let i = 0; i < Math.round(ms / 16.667); i++) {
    now += 16.667;
    t.update(now);
  }
  t.lastTime = now;
};
dev.bench = (frames = 600) => {
  const t = ticker() as unknown as T | undefined;
  if (!t) return null;
  t.stop();
  let now = t.lastTime;
  const times: number[] = [];
  for (let i = 0; i < frames; i++) {
    now += 16.667;
    const a = performance.now();
    t.update(now);
    times.push(performance.now() - a);
  }
  times.sort((x, y) => x - y);
  const avg = times.reduce((s, x) => s + x, 0) / times.length;
  return { avg: +avg.toFixed(3), p50: +times[frames >> 1].toFixed(3), p95: +times[Math.floor(frames * 0.95)].toFixed(3), max: +times[frames - 1].toFixed(3) };
};
dev.resume = () => (ticker() as unknown as T | undefined)?.start();
