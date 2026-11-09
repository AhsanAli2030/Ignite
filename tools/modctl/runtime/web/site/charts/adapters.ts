// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
/**
 * From a plain table of words to what a chart type draws. A plan can only hold strings, and a person's figures are written
 * the way they are read ("£1,200", "48K", "72%"), so every chart takes the same thing: rows of { label, ... }, with numbers
 * as text. No React here: Studio's builder runs this at plan time, so a table that can't be drawn is refused there.
 */
export type ChartRow = Record<string, string>;

export type ChartShape = {
  /** What each row holds, in a line a model can follow. */
  rows: string;
  /** Rows this type needs to mean anything, and the most it can draw legibly. */
  min: number;
  max: number;
};

/** A figure and how it was written. */
function read(text: string): { v: number; pre: string; post: string; decimals: number } | null {
  // a sign may come before a currency or after it: "+£18K", "£-18K"
  const m = /^([-−+]?)([^\d\-−+.]*)([-−+]?)(\d[\d,.\s]*\d|\d)([^\d]*)$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const digits = m[4].replace(/[\s,](?=\d{3}\b)/g, '').replace(/,/g, '.');
  const v = Number(digits);
  if (!Number.isFinite(v)) return null;
  const minus = [m[1], m[3]].some((x) => x === '-' || x === '−');
  return { v: minus ? -v : v, pre: m[2], post: m[5], decimals: (digits.split('.')[1] ?? '').length };
}

const value = (text: string, what: string): number => {
  const n = read(text);
  if (!n) throw new Error(`"${text}" isn't a figure (${what})`);
  return n.v;
};

const group = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Writes numbers the way the table wrote its own. */
function formatter(cells: string[]): (v: number) => string {
  const shapes = cells.map(read).filter((n): n is NonNullable<ReturnType<typeof read>> => !!n);
  const pre = shapes.find((s) => s.pre)?.pre ?? '';
  const post = shapes.find((s) => s.post)?.post ?? '';
  const decimals = Math.max(0, ...shapes.map((s) => s.decimals));
  return (v) => {
    const [whole, frac] = Math.abs(v).toFixed(decimals).split('.');
    return `${pre}${group(Number(whole))}${frac ? `.${frac}` : ''}${post}`;
  };
}

/** A round top for an axis, and its ticks from the top down. */
function scale(top: number, format: (v: number) => string, steps = 4): { max: number; ticks: string[] } {
  if (top <= 0) return { max: 1, ticks: [format(1), format(0)] };
  const raw = top / (steps - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? raw;
  const max = unit * (steps - 1);
  return { max, ticks: Array.from({ length: steps }, (_, i) => format(max - i * unit)) };
}

const cat = (i: number) => `data/cat-${Math.min(i + 1, 10)}`;
const seriesOf = (rows: ChartRow[]) => Object.keys(rows[0] ?? {}).filter((k) => k !== 'label');
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Some of the labels, for an axis with room for only so many: always the first and the last. */
function someLabels(labels: string[], most: number): Record<number, string> {
  const out: Record<number, string> = {};
  const step = Math.max(1, Math.ceil((labels.length - 1) / Math.max(1, most - 1)));
  for (let i = 0; i < labels.length; i += step) out[i] = labels[i];
  out[labels.length - 1] = labels[labels.length - 1];
  return out;
}

function pointsOf(rows: ChartRow[]) {
  const key = seriesOf(rows)[0] ?? 'value';
  const cells = rows.map((r) => r[key]);
  return { vals: cells.map((c) => value(c, key)), format: formatter(cells), labels: rows.map((r) => r.label ?? '') };
}

type Adapter = { shape: ChartShape; adapt: (rows: ChartRow[]) => unknown };

export const CHART_ADAPTERS: Record<string, Adapter> = {
  bars: {
    shape: { rows: '{ label, value }: one bar a row', min: 2, max: 14 },
    adapt(rows) {
      const { vals, format, labels } = pointsOf(rows);
      const { max } = scale(Math.max(...vals), format);
      return { cats: labels, vals, toks: vals.map(() => 'data/primary'), max, shape: 'top', inside: 'flat', ratio: 0.25, fmt: format };
    },
  },
  stackedBars: {
    shape: { rows: '{ label, <series name>: value, ... }: one bar a row, one column a layer of it', min: 2, max: 16 },
    adapt(rows) {
      const series = seriesOf(rows);
      const totals = rows.map((r) => series.reduce((sum, k) => sum + value(r[k], k), 0));
      const format = formatter(rows.flatMap((r) => series.map((k) => r[k])));
      const { max, ticks } = scale(Math.max(...totals), format);
      return { max, ticks, labels: someLabels(rows.map((r) => r.label), rows.length > 8 ? 5 : rows.length), stacks: series.map((name, i) => ({ name, tok: cat(i), vals: rows.map((r) => value(r[name], name)) })) };
    },
  },
  line: {
    shape: { rows: '{ label, value }: one point a row, in order', min: 3, max: 60 },
    adapt(rows) {
      const { vals, format, labels } = pointsOf(rows);
      const { max, ticks } = scale(Math.max(...vals), format);
      return { vals, min: 0, max, ticks, xl: someLabels(labels, 5), yW: 44, area: 'flat', dots: rows.length <= 24 ? 'all' : undefined, smooth: false };
    },
  },
  area: {
    shape: { rows: '{ label, value }: one point a row, in order', min: 3, max: 60 },
    adapt(rows) {
      const { vals, format, labels } = pointsOf(rows);
      const { max, ticks } = scale(Math.max(...vals), format);
      return { vals, min: 0, max, ticks, xl: someLabels(labels, 5), yW: 44, area: 'gradient', end: true, smooth: true };
    },
  },
  donut: {
    shape: { rows: '{ label, value }: one slice a row, largest first', min: 2, max: 7 },
    adapt(rows) {
      const { vals, format, labels } = pointsOf(rows);
      const total = vals.reduce((a, b) => a + b, 0) || 1;
      const slices = labels.map((label, i) => ({ label, v: vals[i], tok: cat(i) }));
      return { slices, rows: slices.map((s) => ({ label: s.label, tok: s.tok, text: format(s.v), pct: `${Math.round((s.v / total) * 100)}%` })) };
    },
  },
  progressRing: {
    shape: { rows: 'the first row is the ring { label, value: "72%" }; any others are listed beside it { label, value }', min: 1, max: 5 },
    adapt(rows) {
      const pct = Math.min(100, Math.max(0, value(rows[0].value, 'value')));
      return {
        inner: 0.84, track: true, of: 100,
        slices: [{ label: rows[0].label, v: pct, tok: 'data/primary' }],
        center: { value: rows[0].value, caps: rows[0].label },
        rows: rows.slice(1).map((r) => ({ label: r.label, text: r.value })),
      };
    },
  },
  gauge: {
    shape: { rows: 'one row { label, value, of }: value out of of', min: 1, max: 1 },
    adapt(rows) {
      const r = rows[0];
      const of = value(r.of ?? '100', 'of') || 100;
      return { v: Math.min(100, Math.max(0, (value(r.value, 'value') / of) * 100)), warn: 85, center: r.value, caps: r.label };
    },
  },
  radar: {
    shape: { rows: '{ label, <series name>: value, ... }: one spoke a row, one column a shape on the web', min: 3, max: 8 },
    adapt(rows) {
      const series = seriesOf(rows);
      const all = rows.flatMap((r) => series.map((k) => value(r[k], k)));
      const { max } = scale(Math.max(...all), String);
      return { axes: rows.map((r) => r.label), max, series: series.map((name, i) => ({ name, tok: i === series.length - 1 ? 'data/primary' : cat(i + 1), vals: rows.map((r) => value(r[name], name)) })) };
    },
  },
  calendarHeatmap: {
    shape: { rows: '{ label: "2026-05-04", value }: one row a day, in order', min: 7, max: 371 },
    adapt(rows) {
      const days = rows.map((r) => ({ at: new Date(`${r.label}T00:00:00Z`), v: value(r.value, 'value') }));
      if (days.some((d) => Number.isNaN(d.at.getTime()))) throw new Error('every label must be a date, like 2026-05-04');
      const top = Math.max(...days.map((d) => d.v)) || 1;
      const level = (v: number) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / top) * 6)));
      const first = days[0].at;
      const monday = (first.getUTCDay() + 6) % 7;
      const weeks: number[][] = [];
      const months: Record<number, string> = {};
      let seen = '';
      days.forEach((d, i) => {
        const col = Math.floor((i + monday) / 7);
        const row = (i + monday) % 7;
        weeks[col] ??= Array.from({ length: 7 }, () => -1);
        weeks[col][row] = level(d.v);
        const month = `${d.at.getUTCFullYear()}-${pad2(d.at.getUTCMonth())}`;
        if (month !== seen && (col === 0 || row === 0 || weeks[col][0] !== -1)) {
          seen = month;
          months[col] = d.at.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
        }
      });
      return { vals: weeks, months };
    },
  },
  treemap: {
    shape: { rows: '{ label, value, group? }: one tile a row, tiles of a group kept together', min: 2, max: 24 },
    adapt(rows) {
      const format = formatter(rows.map((r) => r.value));
      const names = [...new Set(rows.map((r) => r.group ?? ''))];
      return { fmt: format, groups: names.map((name, i) => ({ name: name || ' ', tok: cat(i), items: rows.filter((r) => (r.group ?? '') === name).map((r) => [r.label, value(r.value, 'value')]) })) };
    },
  },
  sankey: {
    shape: { rows: '{ from, to, value }: one ribbon a row', min: 2, max: 30 },
    adapt(rows) {
      const left = [...new Set(rows.map((r) => r.from))];
      const right = [...new Set(rows.map((r) => r.to))];
      const sum = (key: 'from' | 'to', name: string) => rows.filter((r) => r[key] === name).reduce((a, r) => a + value(r.value, 'value'), 0);
      return {
        left: left.map((label, i) => ({ label, tok: cat(i), v: sum('from', label) })),
        right: right.map((label) => ({ label, v: sum('to', label) })),
        flows: rows.map((r) => [left.indexOf(r.from), right.indexOf(r.to), value(r.value, 'value')]),
      };
    },
  },
  funnel: {
    shape: { rows: '{ label, value }: one stage a row, largest first', min: 2, max: 6 },
    adapt(rows) {
      const { vals, labels } = pointsOf(rows);
      const top = vals[0] || 1;
      return {
        // never so narrow that a stage's words hang off it: the figures say how much, the shape only that it narrows
        widths: vals.map((_, i) => 1 - (i / Math.max(1, vals.length - 1)) * (1 - Math.max(0.62, (vals[vals.length - 1] || 1) / top))),
        stages: labels.map((label, i) => ({ label, text: rows[i].value, tok: cat(i), ...(i ? { conv: `${Math.round((vals[i] / (vals[i - 1] || 1)) * 100)}%` } : {}) })),
      };
    },
  },
  waterfall: {
    shape: { rows: '{ label, value }: the first row opens, the last closes, those between are rises and falls ("+1.2", "-0.4")', min: 3, max: 9 },
    adapt(rows) {
      const cells = rows.map((r) => r.value);
      const format = formatter(cells);
      const steps = rows.map((r, i) => ({ label: r.label, v: value(r.value, 'value'), ...(i === 0 || i === rows.length - 1 ? { total: true } : {}) }));
      let level = 0;
      let top = 0;
      for (const s of steps) { level = s.total ? s.v : level + s.v; top = Math.max(top, level, s.v); }
      const { max, ticks } = scale(top, format, 5);
      return { max, ticks, fmt: format, steps };
    },
  },
  slope: {
    shape: { rows: '{ label, <before>: value, <after>: value }: one line a row; the two column names are the two ends', min: 2, max: 7 },
    adapt(rows) {
      const [a, b] = seriesOf(rows);
      if (!a || !b) throw new Error('a slope needs two columns of figures beside the label');
      const cells = rows.flatMap((r) => [r[a], r[b]]);
      const nums = cells.map((c) => value(c, 'value'));
      const [low, high] = [Math.min(...nums), Math.max(...nums)];
      const room = (high - low || 1) * 0.1;
      return { left: a, right: b, min: low - room, max: high + room, fmt: formatter(cells), rows: rows.map((r) => ({ label: r.label, a: value(r[a], a), b: value(r[b], b) })) };
    },
  },
  milestoneTrack: {
    shape: { rows: '{ label, value: "72%", when? }: one step a row, in order', min: 3, max: 7 },
    adapt(rows) {
      return { steps: rows.map((r) => ({ label: r.label, pct: Math.min(100, Math.max(0, value(r.value, 'value'))), day: r.when ?? '' })) };
    },
  },
  starRatings: {
    shape: { rows: '{ label: "5", value }: stars and how many people gave them, five rows', min: 2, max: 5 },
    adapt(rows) {
      const pairs = rows.map((r) => [value(r.label, 'label'), value(r.value, 'value')] as [number, number]).sort((a, b) => b[0] - a[0]);
      const total = pairs.reduce((a, [, n]) => a + n, 0) || 1;
      return { avg: Math.round((pairs.reduce((a, [s, n]) => a + s * n, 0) / total) * 10) / 10, rows: pairs };
    },
  },
};

/** What a chart's table can't be, in words a composer can act on. */
export function chartProblem(type: string, rows: ChartRow[] | undefined): string | null {
  const a = CHART_ADAPTERS[type];
  if (!a) return `there is no chart "${type}"`;
  if (!rows?.length) return 'it has no rows of data';
  if (rows.length < a.shape.min) return `a ${type} needs at least ${a.shape.min} rows, and has ${rows.length}`;
  if (rows.length > a.shape.max) return `a ${type} can draw ${a.shape.max} rows at most, and has ${rows.length}`;
  try {
    a.adapt(rows);
    return null;
  } catch (e) {
    return `its rows should be ${a.shape.rows}: ${(e as Error).message}`;
  }
}

/** What a chart's legend says for real figures. A type's own legend holds its sample's words, so a chart from a table never shows it. */
export function legendOf(type: keyof typeof CHART_ADAPTERS, drawn: any): [string, string][] | null {
  if (type === 'stackedBars') return drawn.stacks.map((s: { tok: string; name: string }) => [s.tok, s.name]);
  if (type === 'radar') return drawn.series.map((s: { tok: string; name: string }) => [s.tok, s.name]);
  if (type === 'treemap') {
    const named = drawn.groups.filter((g: { name: string }) => g.name.trim());
    return named.length > 1 ? named.map((g: { tok: string; name: string }) => [g.tok, g.name]) : null;
  }
  return null;
}
