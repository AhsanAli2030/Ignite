/**
 * What the interviewer's model is writing, said while it writes it. A model's reply is a few thousand characters of tool calls (`update_brief`'s patches, then a
 * question, a round of questions or the end), and the page only hears of them when the whole reply is done. This reads the calls as their input streams in and
 * says each piece the moment it is whole, so the page can say what Studio is doing for the seconds the writing takes. Both engines feed it the same raw stream
 * events (src/engine.ts).
 *
 * The app's interview in plan mode also reads more of the same stream (`WatchMore`): the words the model writes before its first tool call (its read-back, which
 * types in on the page as it is written), the start of every tool call (so the interviewer knows where the read-back ends), each patch of `update_brief` once it is
 * whole (a plain line of what Studio is noting), and each question of `ask_batch` once it is whole (the card fills in while the round is written). The website's
 * interview asks for none of it, so what it is told is what it always was.
 */
import { readJsonField } from 'studio-shared';
import { partialJson } from './partial-json.ts';

/**
 * What is being written: a patch of `update_brief` (`path` as the model wrote it, so a trailing list index or `-` stays; `name`: the title or label of what it adds,
 * when it has one; `remove`: the patch takes something out), or a call that ends a run, the moment it starts: the question (`path: 'ask'`, the website's), the app's
 * round of questions (`path: 'ask_batch'`) or its end (`path: 'finish'`).
 */
export type Writing = { path: string; name?: string; remove?: true };

/** The calls that are said the moment they start, before any of their input has come: what the page waits for. */
const SAID_AT_START = new Set(['ask', 'ask_batch', 'finish']);

/**
 * The rest of the stream, for a reader that wants it (the app's interviewer; each is optional):
 * `tool`: a tool call started (its name, as `say` names it), every call, the moment it starts;
 * `text`: a piece of text the model wrote outside its tool calls (`delta`: the new words; `block`: which block of which reply they belong to, the same for every
 * piece of one block and never the same for two, so a reader can tell where one block ends and the next begins);
 * `question`: one question of an `ask_batch` call, the moment it is whole in the streamed input (`index`: its place in the call's list, from 0; `raw`: the
 * question as the model wrote it, not yet checked); each once, in order;
 * `patch`: one patch of an `update_brief` call, the moment it is whole (as written, not yet checked); each once, in order, before `say` names it.
 */
export type WatchMore = {
  tool?: (name: string) => void;
  text?: (delta: string, block: string) => void;
  question?: (index: number, raw: unknown) => void;
  patch?: (raw: unknown) => void;
};

/** The title or label of the value a patch writes (`value_json`: JSON text, or the value itself), when it is a non-empty string; undefined otherwise. */
function nameOf(valueJson: unknown): string | undefined {
  let value: unknown;
  try { value = readJsonField(valueJson); } catch { return undefined; }
  const v = (value && typeof value === 'object' ? value : {}) as { title?: unknown; label?: unknown };
  for (const x of [v.title, v.label]) if (typeof x === 'string' && x.trim()) return x.trim();
  return undefined;
}

/** What one whole patch object of an `update_brief` call writes; null when it has no path, so there is nothing to say of it. */
export function writingOf(patch: unknown): Writing | null {
  const p = (patch && typeof patch === 'object' ? patch : {}) as { path?: unknown; op?: unknown; value_json?: unknown; value?: unknown };
  if (typeof p.path !== 'string' || !p.path) return null;
  if (p.op === 'remove') return { path: p.path, remove: true };
  const name = nameOf(p.value_json ?? p.value);   // `value`: the field's name as the model sometimes writes it (see `toolPatch`)
  return { path: p.path, ...(name ? { name } : {}) };
}

/** The Agent SDK names the tools of an MCP server `mcp__<server>__<tool>`: the interviewer's own are `mcp__studio__`. */
const TOOL_PREFIX = /^mcp__studio__/;

/** The parts of a raw Messages stream event that are read here. */
type StreamEvent = { type: string; index?: number; content_block?: { type?: string; id?: string; name?: string }; delta?: { type?: string; partial_json?: string; text?: string } };

/** Whether `text` is one whole JSON value; no input at all is the empty object, as a call with no arguments streams. */
function whole(text: string): boolean {
  try { JSON.parse(text || '{}'); return true; } catch { return false; }
}

/** The list a call's input holds under `key`, as far as it is whole: each item shows only once it is (partial-json.ts); undefined while there is none yet. */
function listSoFar(input: string, key: string): unknown[] | undefined {
  const list = (partialJson(input) as Record<string, unknown> | undefined)?.[key];
  return Array.isArray(list) ? list : undefined;
}

/**
 * A reader of a model's stream, event by event (`feed`). `say` is called once for each patch of an `update_brief` call as its object is whole in the
 * streamed input (never before, each once, in the order written), and once when a call that ends a run starts (`ask`, `ask_batch`, `finish`). It is
 * called before the call is run, which happens after the reply. `more` reads the rest of the stream (see `WatchMore`).
 * `turn`: which model turn this reader reads, for an engine that makes a reader for each reply (the Claude API's): it keeps the blocks of two replies
 * apart in `more.text`. An engine that feeds one reader the whole run (Claude Code's) leaves it out: each reply's `message_start` keeps them apart.
 * `torn` holds the ids of the tool calls that have closed with input that is not whole JSON: the API does not check the input of a tool that streams as it is
 * written, and the SDK reads such input as far as it goes (`{"a":"x "y" z"}` as `{a:"x "}`), so a caller that would run the tools of the reply checks it first.
 */
export function writingWatch(say: (w: Writing) => void, more: WatchMore = {}, turn = 0) {
  const calls = new Map<number, { id: string; tool: string; input: string; said: number }>();
  const torn = new Set<string>();
  let replies = 0;   // the replies begun (`message_start`), so a block of one is never taken for a block of another
  return {
    feed(raw: { type: string }) {
      const e = raw as StreamEvent, at = e.index ?? -1;
      if (e.type === 'message_start') replies++;
      else if (e.type === 'content_block_start' && e.content_block?.type === 'tool_use') {
        const tool = (e.content_block.name ?? '').replace(TOOL_PREFIX, '');
        calls.set(at, { id: e.content_block.id ?? '', tool, input: '', said: 0 });
        more.tool?.(tool);
        if (SAID_AT_START.has(tool)) say({ path: tool });
      } else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
        if (e.delta.text) more.text?.(e.delta.text, `${turn}:${replies}:${at}`);
      } else if (e.type === 'content_block_delta' && e.delta?.type === 'input_json_delta') {
        const call = calls.get(at);
        if (!call) return;
        call.input += e.delta.partial_json ?? '';
        if (call.tool === 'update_brief') {
          // a patch shows in the partial reading only once its object is closed (partial-json.ts: an item of a list is whole or not there)
          const patches = listSoFar(call.input, 'patches');
          if (!patches) return;
          for (; call.said < patches.length; call.said++) {
            more.patch?.(patches[call.said]);
            const w = writingOf(patches[call.said]);
            if (w) say(w);
          }
        } else if (call.tool === 'ask_batch') {
          // the same for a question of the round: whole, or not there yet
          const questions = listSoFar(call.input, 'questions');
          if (!questions) return;
          for (; call.said < questions.length; call.said++) more.question?.(call.said, questions[call.said]);
        }
      } else if (e.type === 'content_block_stop') {
        const call = calls.get(at);
        if (call && !whole(call.input)) torn.add(call.id);
        calls.delete(at);
      }
    },
    torn,
  };
}
