/**
 * The fixers' first attempt reads a smaller prompt than the page writers do. A fixer changes a few places in one piece
 * and keeps the writer's design, so it doesn't need the app's brief, the structural examples, or the reference of
 * every kit element (the largest part of the prompt): it gets the catalog of the elements, and the reference of just
 * the elements its piece uses, in its task. A second attempt, and the rewrite after it, read the whole prompt.
 *
 * `prompt` is what follows the opening instructions in a writer's prompt: the reference pack, then the app's context.
 */
export type SmallFix = { text: string; docs: Map<string, string> };

/** The text of a `## <heading>` section of a prompt: from the heading to the next heading of its level or higher. */
function section(text: string, heading: string, level = 2): { from: number; to: number } | null {
  const mark = `${'#'.repeat(level)} ${heading}`;
  const re = new RegExp(`^${mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`, 'm');
  const at = re.exec(text);
  if (!at) return null;
  const up = new RegExp(`^#{1,${level}} `, 'gm');
  up.lastIndex = at.index + mark.length;
  const next = up.exec(text);
  return { from: at.index, to: next ? next.index : text.length };
}

/** The prompt without the brief, the examples and the elements' reference, and that reference by element; null when the prompt isn't shaped as expected. */
export function smallFix(prompt: string): SmallFix | null {
  const ref = section(prompt, 'Reference');
  const examples = section(prompt, 'Examples of the mechanisms');
  const brief = section(prompt, 'The brief');
  if (!ref || !examples || !brief) return null;
  const docs = new Map<string, string>();
  for (const part of prompt.slice(ref.from, ref.to).split(/(?=^### `)/m)) {
    const name = /^### `([A-Za-z]+)`/.exec(part)?.[1];
    if (name) docs.set(name, part.trim());
  }
  if (docs.size < 10) return null;
  const cuts = [
    { ...ref, put: '## Reference\n\nThe catalog above names every kit element. The reference of the elements your piece uses comes with your task; anything else you need, use as the catalog describes it.\n\n' },
    { ...examples, put: '' },
    { ...brief, put: '' },
  ].sort((a, b) => b.from - a.from);
  let text = prompt;
  for (const c of cuts) text = text.slice(0, c.from) + c.put + text.slice(c.to);
  return { text, docs };
}

/** The element names in a piece: the `el` of every node, those on the path of an error first. */
function elementsIn(piece: unknown, errors: string[], root: number, known: Map<string, string>): string[] {
  const names: string[] = [];
  const add = (n: unknown) => {
    const el = n && typeof n === 'object' ? (n as Record<string, unknown>).el : undefined;
    if (typeof el === 'string' && known.has(el) && !names.includes(el)) names.push(el);
  };
  for (const e of errors) {
    const cut = e.indexOf(': ');
    let n: unknown = piece;
    for (const step of (cut < 0 ? [] : e.slice(0, cut).split('/').slice(root))) {
      if (n === null || typeof n !== 'object') break;
      n = (n as Record<string, unknown>)[step];
      add(n);
    }
    for (const q of e.matchAll(/["`']([A-Za-z]+)["`']/g)) if (known.has(q[1]) && !names.includes(q[1])) names.push(q[1]);
  }
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object') return;
    add(n);
    for (const v of Object.values(n)) walk(v);
  };
  walk(piece);
  return names;
}

/** The reference of the elements a piece uses (those its errors point at first), up to `limit` characters. */
export function elementDocs(small: SmallFix, piece: unknown, errors: string[], root: number, limit = 28_000): string {
  const out: string[] = [];
  let used = 0;
  for (const name of elementsIn(piece, errors, root, small.docs)) {
    const doc = small.docs.get(name)!;
    if (used + doc.length > limit) continue;
    out.push(doc);
    used += doc.length;
  }
  return out.join('\n\n');
}
