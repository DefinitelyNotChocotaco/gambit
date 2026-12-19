// Build codes: a whole program packed into a short shareable string, e.g. GB-7K2Q-FR3Z-…
// Self-contained (no server). ~12 bits per rule + header + 10-bit checksum, Crockford base32.
import type { ActionId, ConditionId, LinkId, MetaId, Program, Rule } from './types';
import { CONDITIONS, LINKS } from './cards';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CONDS: ConditionId[] = ['burning', 'frozen', 'shielded', 'mana', 'hp', 'every'];
const ACTS: ActionId[] = ['strike', 'ignite', 'freeze', 'shatter', 'channel', 'summon'];
const LINKS_: LinkId[] = ['chain', 'else', 'loop'];
const METAS: MetaId[] = ['echo', 'lean', 'inherit'];
const VERSION = 1;

class BitWriter {
  v = 0n;
  n = 0;
  put(value: number, bits: number) {
    this.v = (this.v << BigInt(bits)) | BigInt(value & ((1 << bits) - 1));
    this.n += bits;
  }
}

class BitReader {
  constructor(private v: bigint, private n: number) {}
  /** Remaining unread bits as a number (padding must be zero). */
  rest(): bigint {
    return this.v & ((1n << BigInt(this.n)) - 1n);
  }
  take(bits: number): number {
    if (bits > this.n) throw new Error('short');
    this.n -= bits;
    return Number((this.v >> BigInt(this.n)) & ((1n << BigInt(bits)) - 1n));
  }
}

function paramIndex(list: number[] | undefined, n: number): number {
  if (!list) return 0;
  const i = list.indexOf(n);
  return i < 0 ? 0 : i;
}

function checksum(v: bigint, n: number): number {
  let h = 0x2f1;
  let x = v;
  for (let i = 0; i < Math.ceil(n / 8); i++) {
    h = (Math.imul(h ^ Number(x & 0xffn), 0x9e3779b1) >>> 0) % 1021;
    x >>= 8n;
  }
  return (h ^ n) & 1023;
}

export function encodeBuild(p: Program): string {
  // Trailing empty rules carry no information: leave them out so short programs give short codes
  // (a 1-rule build is GB-XXXX-XXXX). The importer pads back to the player's slot count.
  let n = p.rules.length;
  while (n > 1 && !p.rules[n - 1].cond && !p.rules[n - 1].action && !p.rules[n - 1].link) n--;
  const rules = p.rules.slice(0, n);
  const w = new BitWriter();
  w.put(VERSION, 3);
  w.put(rules.length - 1, 3);
  w.put(p.meta ? METAS.indexOf(p.meta) + 1 : 0, 2);
  for (const r of rules) {
    w.put(r.cond ? CONDS.indexOf(r.cond.id) + 1 : 0, 3);
    w.put(r.cond ? paramIndex(CONDITIONS[r.cond.id].params, r.cond.n) : 0, 2);
    w.put(r.action ? ACTS.indexOf(r.action) + 1 : 0, 3);
    w.put(r.link ? LINKS_.indexOf(r.link.id) + 1 : 0, 2);
    w.put(r.link ? paramIndex(LINKS[r.link.id].params, r.link.n) : 0, 2);
  }
  const sum = checksum(w.v, w.n);
  w.put(sum, 10);
  // pad to a multiple of 20 bits (4 chars) so codes group neatly
  const pad = (20 - (w.n % 20)) % 20;
  w.v <<= BigInt(pad);
  w.n += pad;
  let chars = '';
  for (let i = w.n - 5; i >= 0; i -= 5) chars += ALPHABET[Number((w.v >> BigInt(i)) & 31n)];
  return 'GB-' + chars.match(/.{1,4}/g)!.join('-');
}

export type DecodeResult = { ok: true; program: Program } | { ok: false; error: string };

export function decodeBuild(code: string): DecodeResult {
  let s = code.trim().toUpperCase().replace(/^GB-?/, '').replace(/[\s-]/g, '');
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!s.length) return { ok: false, error: 'Empty code' };
  let v = 0n;
  for (const ch of s) {
    const d = ALPHABET.indexOf(ch);
    if (d < 0) return { ok: false, error: `Bad character "${ch}"` };
    v = (v << 5n) | BigInt(d);
  }
  const total = s.length * 5;
  try {
    const r = new BitReader(v, total);
    const version = r.take(3);
    if (version !== VERSION) return { ok: false, error: 'Unknown code version' };
    const slots = r.take(3) + 1;
    const metaI = r.take(2);
    const bodyBits = 8 + slots * 12;
    if (bodyBits + 10 > total) return { ok: false, error: 'Code is too short' };
    const rules: Rule[] = [];
    for (let i = 0; i < slots; i++) {
      const ci = r.take(3);
      const cp = r.take(2);
      const ai = r.take(3);
      const li = r.take(2);
      const lp = r.take(2);
      if (ci > CONDS.length || ai > ACTS.length) return { ok: false, error: 'Corrupt code' };
      const cond = ci ? { id: CONDS[ci - 1], n: CONDITIONS[CONDS[ci - 1]].params?.[cp] ?? 0 } : null;
      const link = li ? { id: LINKS_[li - 1], n: LINKS[LINKS_[li - 1]].params?.[lp] ?? 0 } : null;
      rules.push({ cond, action: ai ? ACTS[ai - 1] : null, link });
    }
    const sum = r.take(10);
    if (r.rest() !== 0n) return { ok: false, error: 'Checksum mismatch (typo?)' };
    const body = v >> BigInt(total - bodyBits);
    if (checksum(body, bodyBits) !== sum) return { ok: false, error: 'Checksum mismatch (typo?)' };
    return { ok: true, program: { rules, meta: metaI ? METAS[metaI - 1] : null } };
  } catch {
    return { ok: false, error: 'Code is too short' };
  }
}
