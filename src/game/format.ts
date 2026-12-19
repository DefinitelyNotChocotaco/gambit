// Number formatting shared by the renderer and UI. Idle numbers get big; keep them short.
const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

export function fmt(n: number, digits = 3): string {
  if (!isFinite(n)) return '∞';
  const neg = n < 0;
  let v = Math.abs(n);
  if (v < 1000) {
    const s = v < 10 && v % 1 !== 0 ? v.toFixed(1).replace(/\.0$/, '') : Math.floor(v).toString();
    return (neg ? '-' : '') + s;
  }
  let i = 0;
  while (v >= 1000 && i < SUFFIXES.length - 1) {
    v /= 1000;
    i++;
  }
  if (v >= 1000) return (neg ? '-' : '') + Math.abs(n).toExponential(2).replace('+', '');
  const int = Math.floor(v).toString().length;
  const s = v.toFixed(Math.max(0, digits - int)).replace(/\.?0+$/, '');
  return (neg ? '-' : '') + s + SUFFIXES[i];
}

export function fmtMult(m: number): string {
  if (m < 10) return '×' + (Math.round(m * 100) / 100).toString();
  return '×' + fmt(m);
}

export function fmtDuration(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Stat readouts: three significant digits, so a +7.5% upgrade on 10 damage shows (10 → 10.8). */
export function fmtStat(n: number): string {
  if (Math.abs(n) >= 1000) return fmt(n);
  return String(Number(n.toPrecision(3)));
}
