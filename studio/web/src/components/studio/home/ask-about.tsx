'use client';

/**
 * Asking about a project from Home: a tile dropped on Gather (or "Ask about it" in its menu) addresses the composer to that project.
 * The sentence is not sent from Home: the project opens with it waiting, unsent, in its own composer (`?ask=`), because what a
 * sentence means depends on where the project is.
 */
import { useRouter } from 'next/navigation';
import type { QueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { cinderNow } from '@/hooks/use-cinder';
import type { Project } from '@/lib/mock/studio/schemas';
import { keys, type BriefView } from '@/lib/studio/api';
import { defaultView, viewHref } from '@/lib/studio/views';

let about: Project | null = null;
const subs = new Set<() => void>();
const set = (p: Project | null) => { about = p; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** The project the composer is addressed to (null: it starts something new), and how to change that. `send` opens the project with `words` waiting in its composer. */
export function useAskAbout() {
  const project = useSyncExternalStore(subscribe, () => about, () => null);
  const router = useRouter();
  const send = useCallback((words: string) => {
    if (!about) return;
    router.push(viewHref(about.slug, defaultView(about), { ask: words }));
    set(null);
  }, [router]);
  return { project, set, clear: () => set(null), send };
}

/** The chip in the composer: the project the words are for, and a way to take it away. */
export function AboutChip() {
  const { project, clear } = useAskAbout();
  if (!project) return null;
  return (
    <div className="k-composer__chips">
      <span className="k-chip" data-about={project.slug}>
        <Icon name="chat-circle" size="sm" />
        <span className="k-chip__text">{project.name}</span>
        <button type="button" aria-label={`Stop asking about ${project.name}`} {...tip('Stop asking about it')} onClick={clear}><Icon name="x" size="sm" /></button>
      </span>
    </div>
  );
}

/**
 * One short line about a project, from what Studio knows of it: its status, its last build, its plan, the questions the interview has left (`left`, when the brief has been read). Never more, never a guess.
 * It is said as "Name: what is true", never a possessive on the name: any name, whatever it ends in, reads well.
 */
export function lineAbout(p: Project, left?: number | null): string {
  const b = p.lastBuild, n = p.name;
  switch (p.status) {
    case 'DRAFTING': return left ? `${n}: a draft with ${left} question${left === 1 ? '' : 's'} left.` : `${n}: a draft. The interview has covered ${p.coverage}% of it.`;
    case 'READY': return `${n}: the brief is approved. The build is starting.`;
    case 'SPECCING': return `${n}: building. Studio is planning the pages first.`;
    case 'SPEC_READY': return `${n}: the plan is ready to build.`;
    case 'SPEC_FAILED': return `${n}: the plan didn’t finish.`;
    case 'BUILDING': return b ? `${n}: building. Build ${b.number} is under way.` : `${n}: building.`;
    case 'LIVE': return b ? `${n}: live. Build ${b.number} passed.` : `${n}: live.`;
    case 'STOPPED': return b ? `${n}: build ${b.number} passed and it is stopped.` : `${n}: stopped.`;
    case 'FAILED': return b ? `${n}: build ${b.number} ${b.status === 'CANCELLED' ? 'was stopped' : 'failed'}.` : `${n}: it needs a fix.`;
    case 'ARCHIVED': return `${n}: archived.`;
    default: return n;
  }
}

/** A project is asked about: Gather nods and says its line, and the composer is addressed to it. */
export function askAbout(p: Project, qc: QueryClient) {
  set(p);
  const c = cinderNow();
  if (c) { void c.react('nod'); c.say(lineAbout(p, qc.getQueryData<BriefView>(keys.brief(p.slug))?.left), { ms: 6000, asked: true }); }
  document.querySelector<HTMLTextAreaElement>('.k-hstart .k-composer__input')?.focus({ preventScroll: false });
}
