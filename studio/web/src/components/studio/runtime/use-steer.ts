'use client';

/**
 * One frame of the app takes over from another without a visible change (the sandbox's app → its copy in this browser when a job
 * is done; the copy → the sandbox's when a change starts): the frame coming in, still unseen behind the one on screen, is brought
 * to the same page as the same demo person through the app's bridge, and `onReady` is called once it has drawn that page.
 * A person who is not a demo person can't be signed in from here: the frame coming in shows the page as nobody.
 */
import { useEffect, useRef } from 'react';
import type { useBridge } from '@/components/studio/workspace/bridge';

type Bridge = ReturnType<typeof useBridge>;
type Login = { email: string; password: string };

/** An app whose bridge never answers (built before it had one): it takes over this long after its frame loaded (ms). */
const SILENT_MS = 4000;
const same = (a: string, b: string) => (a.split(/[?#]/)[0] || '/') === (b.split(/[?#]/)[0] || '/');

/** Where the frame on screen is and who is signed in there, as it last said (it may be gone by now: the sandbox stopped). */
export type Shown = { path: string | null; who: string | null };
/** A frame coming in that can't be brought to the page (its sign-in never answers, its page never says it is drawn) is shown anyway after this long (ms). */
const GIVE_UP_MS = 12_000;

export function useSteer({ active, from, to, logins, onReady }: { active: boolean; from: Shown; to: Bridge; logins: Login[]; onReady: () => void }) {
  const did = useRef({ signed: '', out: false, went: '' });
  useEffect(() => { if (!active) did.current = { signed: '', out: false, went: '' }; }, [active]);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(onReady, GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [active, onReady]);
  // (every render: it reads what both frames last said)
  useEffect(() => {
    if (!active || !to.ready) return;
    const there = from.path ?? '/';
    if (to.version >= 4 && from.who !== null) {
      const login = logins.find((l) => l.email === from.who);
      if (login && to.who !== login.email) {
        if (did.current.signed !== login.email) { did.current.signed = login.email; void to.signIn(login.email, login.password, there); }
        return;
      }
      // nobody is signed in on screen, somebody is in the frame coming in (an earlier visit): signed out there
      if (from.who === '' && to.who) {
        if (!did.current.out) { did.current.out = true; void to.signOut(there); }
        return;
      }
    }
    if (!same(to.path ?? '', there)) {
      if (did.current.went !== there) { did.current.went = there; to.navigate(there); }
      return;
    }
    if (!to.paints || (to.painted && same(to.painted, there))) queueMicrotask(onReady);
  });
  useEffect(() => {
    if (!active || to.ready) return;
    const t = setInterval(() => { const l = to.loadedAt(); if (l && Date.now() - l > SILENT_MS) onReady(); }, 500);
    return () => clearInterval(t);
  }, [active, to, onReady]);
}
