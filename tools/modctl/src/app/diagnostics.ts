/**
 * Diagnostics — every app-mode check reports here instead of throwing, so one
 * `app:check` run lists *all* problems with a `file#/json/pointer` location.
 * Nothing is written while `errors` is non-empty.
 */

export interface Diagnostic {
  level: 'error' | 'warning';
  where: string; // "workflows/order-fulfillment.workflow.json#/transitions/3/effects/0"
  message: string;
  /** A behaviour lint's name (./behaviour-lint.ts): the spec is valid, but the app it describes won't work. */
  rule?: string;
}

/** Too many and too routine to stop a build for, even in strict mode: reported, never an error. */
// time-order: Studio adds the rule itself (spec-run.ts repairAccess); a hand-made app may keep its slots in a procedure
const ADVISORY_RULES = new Set(['dead-stamp', 'time-order']);

export class Diagnostics {
  readonly items: Diagnostic[] = [];

  error(where: string, message: string): void {
    this.items.push({ level: 'error', where, message });
  }

  warn(where: string, message: string): void {
    this.items.push({ level: 'warning', where, message });
  }

  behaviour(where: string, rule: string, message: string): void {
    this.items.push({ level: 'warning', where, message, rule });
  }

  /** `--strict-behaviour`: what would otherwise only warn now stops the build, so it can be repaired. */
  promoteBehaviour(): void {
    for (const d of this.items) if (d.rule && !ADVISORY_RULES.has(d.rule)) d.level = 'error';
  }

  get errors(): Diagnostic[] {
    return this.items.filter((d) => d.level === 'error');
  }

  get warnings(): Diagnostic[] {
    return this.items.filter((d) => d.level === 'warning');
  }

  get ok(): boolean {
    return this.errors.length === 0;
  }

  format(): string {
    return this.items.map((d) => `${d.level === 'error' ? '✗' : '!'} ${d.where}: ${d.rule ? `[${d.rule}] ` : ''}${d.message}`).join('\n');
  }
}

/** "did you mean" for a name not found among candidates (Levenshtein ≤ 3). */
export function suggest(name: string, candidates: Iterable<string>): string {
  let best = '';
  let bestScore = Infinity;
  for (const c of candidates) {
    const d = distance(name.toLowerCase(), c.toLowerCase());
    if (d < bestScore) {
      bestScore = d;
      best = c;
    }
  }
  return best && bestScore <= 3 ? ` (did you mean "${best}"?)` : '';
}

function distance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

/** Zod issue path → JSON pointer. */
export function pointer(path: readonly PropertyKey[]): string {
  return path.length ? `#/${path.map(String).join('/')}` : '#';
}
