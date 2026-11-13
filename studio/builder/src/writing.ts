/**
 * What the interviewer's model is writing, said while it writes it. A model's reply is a few thousand characters of tool calls (`update_brief`'s patches, then `ask`),
 * and the page only hears of them when the whole reply is done. This reads the calls as their input streams in and says each piece the moment it is whole, so the page
 * can say what Studio is doing for the seconds the writing takes. Both engines feed it the same raw stream events (src/engine.ts).
 */
import { readJsonField } from 'studio-shared';
import { partialJson } from './partial-json.ts';

/**
 * What is being written: a patch of `update_brief` (`path` as the model wrote it, so a trailing list index or `-` stays; `name`: the title or label of what it adds,
 * when it has one; `remove`: the patch takes something out), or the question (`path: 'ask'`).
 */
export type Writing = { path: string; name?: string; remove?: true };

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
type StreamEvent = { type: string; index?: number; content_block?: { type?: string; id?: string; name?: string }; delta?: { type?: string; partial_json?: string } };

/** Whether `text` is one whole JSON value; no input at all is the empty object, as a call with no arguments streams. */
function whole(text: string): boolean {
  try { JSON.parse(text || '{}'); return true; } catch { return false; }
}

/**
 * A reader of one model reply's stream, event by event (`feed`). `say` is called once for each patch of an `update_brief` call as its object is whole in the
 * streamed input (never before, each once, in the order written), and once when an `ask` call starts. It is called before the call is run, which happens after the reply.
 * `torn` holds the ids of the tool calls of the reply that have closed with input that is not whole JSON: the API does not check the input of a tool that streams as it is
 * written, and the SDK reads such input as far as it goes (`{"a":"x "y" z"}` as `{a:"x "}`), so a caller that would run the tools of the reply checks it first.
 */
export function writingWatch(say: (w: Writing) => void) {
  const calls = new Map<number, { id: string; tool: string; input: string; said: number }>();
  const torn = new Set<string>();
  return {
    feed(raw: { type: string }) {
      const e = raw as StreamEvent, at = e.index ?? -1;
      if (e.type === 'content_block_start' && e.content_block?.type === 'tool_use') {
        const tool = (e.content_block.name ?? '').replace(TOOL_PREFIX, '');
        calls.set(at, { id: e.content_block.id ?? '', tool, input: '', said: 0 });
        if (tool === 'ask') say({ path: 'ask' });
      } else if (e.type === 'content_block_delta' && e.delta?.type === 'input_json_delta') {
        const call = calls.get(at);
        if (!call) return;
        call.input += e.delta.partial_json ?? '';
        if (call.tool !== 'update_brief') return;
        // a patch shows in the partial reading only once its object is closed (partial-json.ts: an item of a list is whole or not there)
        const patches = (partialJson(call.input) as { patches?: unknown } | undefined)?.patches;
        if (!Array.isArray(patches)) return;
        for (; call.said < patches.length; call.said++) {
          const w = writingOf(patches[call.said]);
          if (w) say(w);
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
