'use client';

import { useCallback, useRef, useState } from 'react';

const read = (key: string) => { try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; } };
const write = (key: string, v: string) => { try { if (v) sessionStorage.setItem(key, v); else sessionStorage.removeItem(key); } catch { /* storage is off: the words stay on the page */ } };

/**
 * A box of words the person is writing, which no reload, back, or sign-in after the session ended can lose: they are kept in this tab's
 * session storage under `key` as they are typed. A send `begin`s (the box empties, the words wait in storage) and `finish`es once it is
 * known they went; a send that fails `set`s them back. `initial` (a sentence the page brings) wins over what was kept.
 */
export function useKeptWords(key: string, initial?: string) {
  const [text, setText] = useState(() => initial ?? read(key));
  const now = useRef(text);
  const set = useCallback((v: string | ((previous: string) => string)) => {
    const next = typeof v === 'function' ? v(now.current) : v;
    now.current = next;
    setText(next);
    write(key, next);
  }, [key]);
  const begin = useCallback(() => { now.current = ''; setText(''); }, []);
  const finish = useCallback(() => write(key, ''), [key]);
  return { text, set, begin, finish };
}
