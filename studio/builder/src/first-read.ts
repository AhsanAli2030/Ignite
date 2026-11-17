/**
 * Home's first read (docs/superpowers/specs/2026-11-17-studio-home-alive-design.md §2): what the sentence a person is still writing names, in the three groups
 * the Brief uses (pages, people, records), each with the words of the sentence it came from. One quick model call, no tools. Spawned by the API as the
 * words pause; it is a rough read for the page to draw, never the plan.
 *
 *   bun studio/builder/src/first-read.ts --line "<the words so far>" [--kind site] [--had '["page: Bookings (calendar)", …]']
 *
 * Prints NDJSON on stdout: {type:'usage', turns, costUsd, spend} · {type:'read', read}. Exit 0 with a read (an empty one is a read: the sentence names nothing).
 *
 * The model is asked for the words each thing came from, never for where they are: it copies words well and counts characters badly. Where they are is found
 * here (`readOf`), and a thing whose words are not in the sentence is left out, so a mark is never drawn on a word it was not read from.
 */
import { query } from '@anthropic-ai/claude-agent-sdk';
import { FIRST_READ, PAGE_SHAPES, firstReadSchema, spendOf, type FirstRead, type PageShape } from 'studio-shared';
import { authProblem, claudeEnv } from './auth.ts';
import { effort, model, modelProblem } from './models.ts';

const SYSTEM = `You read one sentence that a person is writing about software they want made, and say what it names. Reply with JSON only: no prose, no code fence.

{"kind":"APP","pages":[{"name":"","shape":"","words":""}],"people":[{"name":"","words":""}],"records":[{"name":"","words":""}]}

- kind: "SITE" for a website that presents something to visitors (a business, a portfolio, a menu, a school). "APP" for a tool that people sign in to and work in.
- pages: the screens the sentence names or plainly implies, eight at most. name: one to three words, only the first capitalised ("My day", "New booking"). shape: how the page would be drawn, one of ${PAGE_SHAPES.join(', ')}.
- people: the kinds of people who use it, as roles in the singular ("Receptionist", "Site manager"), five at most.
- records: the things it keeps, in the singular ("Booking", "Invoice"), six at most.
- words: the words of the sentence that the thing comes from, copied exactly, character for character, and as few as carry it: usually one noun or two words, without "the", "a" or "their" in front. Give each thing words of its own where the sentence has them ("books appointments": the page from "books", the record from "appointments"). Every thing needs words that are in the sentence. If it has none, leave the thing out.
- Only what the sentence says or plainly implies. Do not invent features. A sentence that names nothing: empty lists.`;

const out = (e: Record<string, unknown>) => process.stdout.write(`${JSON.stringify(e)}\n`);

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
/** Where `words` are in `line`: as written, or whatever the case, without a leading article (the mark is on the thing, not on "the"); null when they are not there. */
function spanOf(line: string, words: string): [number, number] | null {
  if (!words) return null;
  let at = line.indexOf(words);
  if (at < 0) at = line.toLowerCase().indexOf(words.toLowerCase());
  if (at < 0) return null;
  const lead = /^(?:the|a|an|their|our|my|his|her|its|your)\s+(?=\S)/i.exec(line.slice(at, at + words.length))?.[0].length ?? 0;
  return [at + lead, at + words.length];
}

/**
 * The read in the model's reply to `line`, as the page takes it: each thing with the span of the words it came from, once (by name, whatever the case), no more of a
 * group than an answer may hold. Null when the reply is not a read at all (no JSON object in it).
 */
export function readOf(reply: string, line: string, hint?: 'APP' | 'SITE'): FirstRead | null {
  const a = reply.indexOf('{'), b = reply.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(reply.slice(a, b + 1)) as Record<string, unknown>; } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const group = <T extends { name: string; span: [number, number] }>(v: unknown, most: number, more: (x: Record<string, unknown>) => Partial<T> = () => ({})): T[] => {
    const seen = new Set<string>(), got: T[] = [];
    for (const x of list(v)) {
      const name = str(x.name).slice(0, FIRST_READ.nameMax).trim(), span = spanOf(line, str(x.words));
      if (!name || !span || seen.has(name.toLowerCase()) || got.length >= most) continue;
      seen.add(name.toLowerCase());
      got.push({ name, span, ...more(x) } as T);
    }
    return got;
  };
  const read = firstReadSchema.safeParse({
    kind: raw.kind === 'SITE' || raw.kind === 'APP' ? raw.kind : hint ?? 'APP',
    pages: group<FirstRead['pages'][number]>(raw.pages, FIRST_READ.held.pages, (x) => ({ shape: (PAGE_SHAPES as readonly string[]).includes(str(x.shape)) ? (str(x.shape) as PageShape) : 'page' })),
    people: group<FirstRead['people'][number]>(raw.people, FIRST_READ.held.people),
    records: group<FirstRead['records'][number]>(raw.records, FIRST_READ.held.records),
  });
  return read.success ? read.data : null;
}

async function main() {
  const arg = (name: string) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] ?? '' : ''; };
  const line = arg('--line').slice(0, FIRST_READ.maxChars), hint = arg('--kind') === 'site' ? 'SITE' : arg('--kind') === 'app' ? 'APP' : undefined;
  if (!line.trim()) process.exit(1);
  // what the page holds from the read before: the same things keep their names and shapes, so the piece does not change under the person for no reason
  let had: string[] = [];
  try { const v: unknown = JSON.parse(arg('--had') || '[]'); if (Array.isArray(v)) had = v.filter((x): x is string => typeof x === 'string').slice(0, 60).map((x) => x.slice(0, 80)); } catch { /* none */ }
  if (authProblem()) process.exit(1);
  const unset = modelProblem(['PLAN'], ['SMALL']);
  if (unset) { out({ type: 'error', message: unset }); process.exit(1); }
  // the read's own model when one is set (a small, fast one: this is asked as a person types), or the one that names a project
  const using = process.env.STUDIO_MODEL_READ?.trim() || model('PLAN');
  for await (const m of query({
    prompt: `${hint ? `The person has chosen: ${hint === 'SITE' ? 'a website' : 'an app'} (a hint: say what the sentence describes).\n\n` : ''}${had.length ? `Understood from the sentence as it was a moment ago. For each of these the sentence still names, keep exactly this name and this shape; leave out what it no longer names; add what is new:\n${had.map((h) => `- ${h}`).join('\n')}\n\n` : ''}The sentence:\n${line}`,
    options: { model: using, systemPrompt: SYSTEM, tools: [], settingSources: [], maxTurns: 1, effort: effort('SMALL'), env: claudeEnv() },
  })) {
    if (m.type !== 'result') continue;
    out({ type: 'usage', turns: m.num_turns, costUsd: m.total_cost_usd, spend: spendOf(m.modelUsage) });
    const read = m.subtype === 'success' ? readOf(m.result, line, hint) : null;
    if (!read) process.exit(1);
    out({ type: 'read', read });
    process.exit(0);
  }
  process.exit(1);
}

if (import.meta.main) main().catch(() => process.exit(1));
