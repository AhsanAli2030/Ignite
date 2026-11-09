'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const read = (key: string) => { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } };
const write = (key: string, v: string) => { try { if (v) sessionStorage.setItem(key, v); else sessionStorage.removeItem(key); } catch { /* storage is off: the words stay on the page */ } };
export const readList = (key: string): string[] => {
  try { const v: unknown = JSON.parse(read(key) || '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
};
export const writeList = (key: string, v: string[]) => write(key, v.length ? JSON.stringify(v) : '');

/** Where the sentences written into a brief that never reached Studio are kept (components/studio/brief/brief-doc.tsx); a page that opens again brings them to the composer. */
export const unsentKey = (slug: string) => `studio.unsent.${slug}`;

/** Where the words a project's composer queued while Studio plans or builds are kept (thread/runs.tsx writes them; a page that opens again brings them back to the composer). */
export const queuedKey = (slug: string, stage: 'plan' | 'build') => `studio.queued.${slug}.${stage}`;

/**
 * A box of words the person is writing, which no reload, back, or sign-in after the session ended can lose. Kept in this tab's session storage under
 * `studio.words.<slug>`: the draft as it is typed, the words of a send that is on its way (`begin`, until it is known they went: `finish`), and the words
 * queued for a stage (`queuedKey`). A send that fails `restore`s them in front of whatever has been typed since: words handed back never replace new ones,
 * and a send that went never clears new ones. A page that opens again finds all of them in the box (an earlier life's `initial` sentence first), and a
 * reload during a send can bring back words the server already took: keeping them is better than losing them.
 */
export function useKeptWords(slug: string, initial?: string) {
  const key = `studio.words.${slug}`, sending = `${key}.sending`;
  const [text, setText] = useState(() => [initial ?? '', ...readList(sending), ...readList(queuedKey(slug, 'plan')), ...readList(queuedKey(slug, 'build')), ...readList(unsentKey(slug)), read(key)].filter(Boolean).join('\n'));
  const now = useRef(text);
  useEffect(() => {   // what an earlier life of the page left is the draft now, and the lists are empty (the queue writes its own again)
    write(key, now.current);
    writeList(sending, []);
    writeList(queuedKey(slug, 'plan'), []);
    writeList(queuedKey(slug, 'build'), []);
    writeList(unsentKey(slug), []);
  }, [key, sending, slug]);
  const set = useCallback((v: string | ((previous: string) => string)) => {
    const next = typeof v === 'function' ? v(now.current) : v;
    now.current = next;
    setText(next);
    write(key, next);
  }, [key]);
  /** A send starts: the box empties, and the words wait in storage as in flight until it is known they went. */
  const begin = useCallback((words: string) => {
    writeList(sending, [...readList(sending), words]);
    now.current = '';
    setText('');
    write(key, '');
  }, [key, sending]);
  const unlist = useCallback((words: string) => {
    const list = readList(sending), at = list.indexOf(words);
    if (at >= 0) { list.splice(at, 1); writeList(sending, list); }
  }, [sending]);
  /** They went: only they leave storage. */
  const finish = unlist;
  /** They did not go: back in front of what is in the box now, with a line break. */
  const restore = useCallback((words: string) => {
    unlist(words);
    set((d) => (d.trim() ? `${words}\n${d}` : words));
  }, [set, unlist]);
  return { text, set, begin, finish, restore };
}
