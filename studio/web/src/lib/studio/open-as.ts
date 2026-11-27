'use client';

/**
 * "Open as": a sign-in asked for somewhere else (the Build's demo people, views/demo-logins.tsx; the App view's own menu), waiting for the App view's frame to
 * be able to take it (views/app-view.tsx: once its app has answered, version 4). One per project, in memory only: never in the address, never in storage,
 * so a password never outlives the page. `setOpenAs` asks; the App view `takeOpenAs` (it is then signing in) and says `doneOpenAs` once the frame is
 * signed in as them, or it could not be.
 */
import { useSyncExternalStore } from 'react';
import type { DemoLogin } from 'studio-shared';

/** A sign-in on its way: whom (`login`), whether the frame has taken it yet (`signing`), and its number (a new ask is a new one). */
export type OpenAs = { login: DemoLogin; signing: boolean; n: number };

const asks = new Map<string, OpenAs>();
const subs = new Set<() => void>();
let seq = 0;
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Asks for the project's App view to be signed in as this demo person (the caller opens the App view). */
export function setOpenAs(slug: string, login: DemoLogin): void {
  asks.set(slug, { login: { label: login.label, email: login.email, password: login.password, role: login.role }, signing: false, n: ++seq });
  emit();
}

/** The App view takes the sign-in that waits for it (null: none): it is signing in now. */
export function takeOpenAs(slug: string): DemoLogin | null {
  const a = asks.get(slug);
  if (!a || a.signing) return null;
  asks.set(slug, { ...a, signing: true });
  emit();
  return a.login;
}

/** The sign-in is over (signed in, or it could not be): forgotten. `n`: only that ask (a newer one stays). */
export function doneOpenAs(slug: string, n?: number): void {
  const a = asks.get(slug);
  if (!a || (n !== undefined && a.n !== n)) return;
  asks.delete(slug);
  emit();
}

/** The sign-in waiting for or being made in the project's App view, as React reads it. */
export function useOpenAs(slug: string): OpenAs | null {
  return useSyncExternalStore(subscribe, () => asks.get(slug) ?? null, () => null);
}
