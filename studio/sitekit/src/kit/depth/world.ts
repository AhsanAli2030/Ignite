/**
 * The shapes of a drawn world, made from a seed: ridges of mountains, hills, dunes, swells, a skyline, a forest, mesas
 * or plain shapes, far to near. Pure numbers in, SVG paths out (on a 1600 × 900 frame), so the server draws exactly what
 * the browser does and a site's world is the same on every visit.
 */
import { seeded } from './camera';

export type LandscapeKind = 'mountains' | 'hills' | 'dunes' | 'sea' | 'city' | 'forest' | 'canyon' | 'shapes';

export const W = 1600;
export const H = 900;

/** 1D value noise with smooth steps, summed over octaves: 0 to 1. */
function fbm(rnd: () => number, octaves: number): (x: number) => number {
  const tables = Array.from({ length: octaves }, () => Array.from({ length: 64 }, rnd));
  return (x: number) => {
    let sum = 0, amp = 1, total = 0, f = 1;
    for (let o = 0; o < octaves; o++) {
      const t = tables[o];
      const p = x * f * 6;
      const i = Math.floor(p), fr = p - i;
      const s = fr * fr * (3 - 2 * fr);
      sum += amp * (t[i & 63] * (1 - s) + t[(i + 1) & 63] * s);
      total += amp;
      amp *= 0.5;
      f *= 2.1;
    }
    return sum / total;
  };
}

export interface LayerShape {
  /** The ridge, closed down to the bottom of the frame. */
  d: string;
  /** Extra marks drawn in the layer's colour (trees, towers). */
  extra?: string;
  /** Lit windows or glints, drawn in the accent. */
  lights?: string;
  /** 0 farthest to 1 nearest. */
  t: number;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

function close(points: [number, number][]): string {
  return `M0 ${H} ${points.map(([x, y]) => `L${r1(x)} ${r1(y)}`).join(' ')} L${W} ${H} Z`;
}

/** The layers of a world, far to near. `count` 4 to 7. */
export function landscape(kind: LandscapeKind, seed: string, count = 5): LayerShape[] {
  const rnd = seeded(`${kind}:${seed}`);
  const n = Math.max(3, Math.min(7, count));
  const out: LayerShape[] = [];
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 1;
    // far layers sit higher and stand taller; near ones are lower, broader and busier
    const base = H * (0.7 + t * 0.22);
    const step = 8;
    const pts: [number, number][] = [];
    const noise = fbm(rnd, 5);
    const shift = rnd() * 10;
    let extra = '';
    let lights = '';
    if (kind === 'city') {
      // a skyline: blocks of varied width and height, a spire now and then; near rows are taller and broader
      let x = -20;
      const tall = H * (0.11 + (1 - t) * 0.09);
      const lit: string[] = [];
      while (x < W + 20) {
        const w = (28 + rnd() * 70) * (0.7 + t * 0.9);
        const h = tall * (0.25 + rnd() * 0.85) * (rnd() < 0.08 ? 1.5 : 1);
        const top = base - h;
        pts.push([x, top], [x + w, top]);
        if (rnd() < 0.18) extra += `M${r1(x + w / 2 - 2)} ${r1(top)} L${r1(x + w / 2)} ${r1(top - 14 - rnd() * 40)} L${r1(x + w / 2 + 2)} ${r1(top)} Z `;
        // windows on the nearer rows: a few lit, as at dusk
        if (t > 0.45) for (let wy = top + 10; wy < base - 8; wy += 14) for (let wx = x + 6; wx < x + w - 8; wx += 11) if (rnd() < 0.09) lit.push(`M${r1(wx)} ${r1(wy)}h4v6h-4z`);
        x += w + (rnd() < 0.3 ? 4 + rnd() * 10 : 0);
        pts.push([x, base - (rnd() < 0.3 ? 0 : h * 0.3)]);
      }
      lights = lit.join('');
    } else {
      for (let x = -step; x <= W + step; x += step) {
        const u = x / W + shift;
        let y: number;
        if (kind === 'mountains') {
          // ridged noise: sharp peaks and saddles
          const r = 1 - Math.abs(noise(u * (0.7 + t * 0.6)) * 2 - 1);
          y = base - H * (0.22 - t * 0.13) * r ** 1.7 - H * 0.025 * noise(u * 5);
        } else if (kind === 'hills') {
          y = base - H * (0.12 - t * 0.03) * (0.5 + 0.5 * Math.sin(u * Math.PI * (1.6 + t * 1.4) + i)) - H * 0.05 * noise(u * 1.5);
        } else if (kind === 'dunes') {
          // long gentle windward slopes and short steep faces
          const p = (u * (1.5 + t * 1.5) + i * 0.37) % 1;
          const s = p < 0.78 ? (p / 0.78) ** 1.4 : 1 - ((p - 0.78) / 0.22) ** 0.6;
          y = base - H * (0.1 - t * 0.03) * s - H * 0.02 * noise(u * 3);
        } else if (kind === 'sea') {
          // swells: low, broad, nearer ones choppier
          y = base + H * 0.04 - H * (0.018 + t * 0.03) * (Math.sin(u * Math.PI * (6 + t * 10) + i * 1.7) * 0.6 + noise(u * (3 + t * 4)) * 0.8);
        } else if (kind === 'canyon') {
          // mesas: flat tops and sheer sides, from noise held on steps
          const v = noise(u * (0.9 + t * 0.5));
          const stepped = Math.round(v * 4) / 4;
          const blend = Math.min(1, Math.abs(v * 4 - Math.round(v * 4)) * 3);
          y = base - H * (0.24 - t * 0.12) * (stepped * (1 - blend * 0.15));
        } else if (kind === 'forest') {
          y = base - H * (0.1 - t * 0.04) * noise(u * 1.2);
        } else {
          // shapes: big soft domes and arches, like cut paper
          const k = 2 + Math.floor(t * 2);
          const p = (u * k + i * 0.31) % 1;
          y = base - H * (0.2 - t * 0.08) * Math.sqrt(Math.max(0, 1 - (p * 2 - 1) ** 2));
        }
        pts.push([x, y]);
      }
      if (kind === 'forest' || (kind === 'mountains' && t > 0.85)) {
        // pines along the ridge, bigger in front
        const trees: string[] = [];
        for (let k = 0; k < pts.length; k += 1 + Math.floor(rnd() * (kind === 'forest' ? 3 : 6))) {
          if (kind === 'mountains' && rnd() < 0.7) continue;
          const [x, y] = pts[k];
          const h = (kind === 'forest' ? 26 + rnd() * 40 : 16 + rnd() * 26) * (0.5 + t * 1.1);
          const w = h * 0.34;
          trees.push(`M${r1(x - w)} ${r1(y + 6)} L${r1(x)} ${r1(y - h)} L${r1(x + w)} ${r1(y + 6)} Z`);
        }
        extra = trees.join(' ');
      }
    }
    out.push({ d: close(pts), extra: extra || undefined, lights: lights || undefined, t });
  }
  return out;
}

/** Soft clouds for the sky: ellipses on a 1600 × 900 frame. */
export function clouds(seed: string, count = 5): { cx: number; cy: number; rx: number; ry: number; o: number }[] {
  const rnd = seeded(`clouds:${seed}`);
  return Array.from({ length: count }, () => ({ cx: rnd() * W, cy: H * (0.08 + rnd() * 0.28), rx: 120 + rnd() * 220, ry: 18 + rnd() * 30, o: 0.35 + rnd() * 0.4 }));
}

/** Stars for a night sky. */
export function stars(seed: string, count = 90): string {
  const rnd = seeded(`stars:${seed}`);
  return Array.from({ length: count }, () => {
    const x = rnd() * W, y = rnd() * H * 0.55, r = 0.6 + rnd() * 1.4;
    return `M${r1(x - r)} ${r1(y)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(r * 2)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-r * 2)} 0`;
  }).join('');
}
