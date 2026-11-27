'use client';

/**
 * The demo people under the live window (the Pages Studio's live column, views/pages-studio.tsx): who to sign in as, one person for each kind of user, shown
 * once the app is live (useLiveWindow's `logins`: the running app's build.app, else the project's preview, the Spec's demo rows or the Brief's own).
 *
 * One row each: an avatar in the role's colour (lib/studio/theater/roles.ts, as the board's role chips), the name and the role, the email and the password in
 * full (mono; each copied with a press, or selected for ⌘C where the browser won't copy), View here (the live window signs in as them, in place, through the
 * app's own sign-in: live-window.tsx `FrameLink.viewAs`) and Open as (the App view, signed in as them: lib/studio/open-as.ts). The person the window is
 * signed in as says so. A glass pane of the studio, compact and calm, light and dark; on a phone it folds to one line until opened.
 */
import { useState, type CSSProperties } from 'react';
import type { DemoLogin } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { setOpenAs } from '@/lib/studio/open-as';
import { roleVars, toneOf, type RoleBook } from '@/lib/studio/theater/roles';
import { cn } from '@/lib/utils';
import { useFrame, type LiveWindowState } from './live-window';
import './demo-logins.css';

const words = (role: string) => role.toLowerCase().replace(/_+/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** A demo person's name and role, from their label ("Maya Thompson · Mess manager"). */
export const nameOf = (l: DemoLogin) => l.label.split(' · ')[0] || l.email;
export const roleOf = (l: DemoLogin) => l.label.split(' · ').slice(1).join(' · ') || (l.role ? words(l.role) : 'Demo person');
/** Two letters for an avatar: the first and the last name's ("MT"), else the first two of the one name. */
export const initialsOf = (l: DemoLogin) => {
  const parts = nameOf(l).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  const two = parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : (parts[0] ?? '?').slice(0, 2);
  return two.toUpperCase();
};
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function DemoLogins({ live, className }: { live: LiveWindowState; className?: string }) {
  const { slug, setView } = useWorkspace();
  const frame = useFrame(live.frame);
  const [open, setOpen] = useState(false);
  const logins = live.logins;
  if (!logins.length) return null;
  const count = `${logins.length} demo ${logins.length === 1 ? 'person' : 'people'}`;
  return (
    <section className={cn('s-dl', className)} aria-labelledby="s-dl-title" data-open={open || undefined}>
      <header className="s-dl__head">
        <h3 id="s-dl-title" className="s-dl__title"><Icon name="users" size="sm" className="s-dl__title-i" />Sign in as</h3>
        <span className="s-dl__hint" data-trunc>{count} · one for each kind of user · their data is made up</span>
        {/* (on a phone the pane folds to this line: the faces, then the list once opened) */}
        <span className="s-dl__faces" aria-hidden="true">
          {logins.slice(0, 4).map((l) => <span key={l.email} className="s-dl__face" style={toneStyle(live.roles, l)}>{initialsOf(l)}</span>)}
        </span>
        <button type="button" className="k-iconbtn k-iconbtn--sm s-dl__fold" aria-expanded={open} aria-controls="s-dl-list" aria-label={open ? 'Hide the demo people' : 'Show the demo people'} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'caret-up' : 'caret-down'} size="sm" />
        </button>
      </header>
      <ul id="s-dl-list" className="s-dl__list">
        {logins.map((l, i) => (
          <Person
            key={l.email} login={l} i={i} book={live.roles} here={frame.who === l.email} can={frame.can}
            onView={() => live.viewAs(l)} onOpen={() => { setOpenAs(slug, l); setView('app'); }}
          />
        ))}
      </ul>
    </section>
  );
}

/** A role's colours on a row or a face: its line, its chip's ground and words. */
export function toneStyle(book: RoleBook, l: DemoLogin, i?: number): CSSProperties {
  const t = l.role ? toneOf(book, l.role) : null;
  const v = t ? roleVars(t) : null;
  return { ...(i !== undefined ? { '--i': i } : {}), ...(v ? { '--dl-role': v.line, '--dl-role-chip': v.chip, '--dl-role-ink': v.ink } : {}) } as CSSProperties;
}

/** One demo person: who they are, their sign-in in full, View here and Open as. */
function Person({ login, i, book, here, can, onView, onOpen }: {
  login: DemoLogin; i: number; book: RoleBook;
  /** The live window is signed in as them now. */
  here: boolean;
  /** The live window can sign someone in now. */
  can: boolean;
  onView: () => void; onOpen: () => void;
}) {
  const name = nameOf(login), role = roleOf(login);
  const why = here ? `The window shows the app as ${name}` : can ? `View here: the window signs in as ${name}` : 'View here: once the app is running in the window';
  return (
    <li className="s-dl__person" style={toneStyle(book, login, i)} data-here={here || undefined}>
      <span className="s-dl__av" aria-hidden="true">{initialsOf(login)}</span>
      <span className="s-dl__who">
        <b className="s-dl__name" data-trunc>{name}</b>
        <span className="s-dl__role">{role}</span>
        {here && <span className="s-dl__here"><i aria-hidden="true" /><span className="s-dl__here-w">In the window</span></span>}
      </span>
      <span className="s-dl__acts">
        <button
          type="button" className="k-btn k-btn--ghost k-btn--sm s-dl__view" aria-disabled={here || !can || undefined}
          aria-label={here ? `The window shows the app as ${name}` : `View the app here as ${name}, ${role}`} {...tip(why)}
          onClick={() => { if (!here && can) onView(); }}
        >
          <span className="k-btn__label"><Icon name="eye" size="sm" /><span className="s-dl__act-w">View here</span></span>
        </button>
        <button type="button" className="k-btn k-btn--secondary k-btn--sm s-dl__open" aria-label={`Open the app signed in as ${name}, ${role}`} {...tip(`Open as ${name}: the App view, signed in as them`)} onClick={onOpen}>
          <span className="k-btn__label"><Icon name="app-window" size="sm" /><span className="s-dl__act-w">Open as</span></span>
        </button>
      </span>
      <span className="s-dl__keys">
        <Secret icon="envelope-simple" label="Email" text={login.email} />
        <Secret icon="key" label="Password" text={login.password} />
      </span>
    </li>
  );
}

/** A sign-in's part, shown whole: copied with a press (a tick says so); where copying is not allowed the text is selected, to copy with the keys. */
export function Secret({ icon, label, text }: { icon: string; label: string; text: string }) {
  const [said, setSaid] = useState<'copied' | 'press' | null>(null);
  const copy = (el: HTMLElement | null) => {
    const shown = (s: 'copied' | 'press') => { setSaid(s); setTimeout(() => setSaid((x) => (x === s ? null : x)), s === 'press' ? 2600 : 1600); };
    (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))).then(
      () => shown('copied'),
      () => {
        // (copying needs https or localhost: the text is selected instead)
        const value = el?.parentElement?.querySelector('code');
        const sel = window.getSelection();
        if (value && sel) { sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(value); sel.addRange(r); }
        shown('press');
      },
    );
  };
  return (
    <span className="s-dl__key" data-said={said ?? undefined}>
      <Icon name={icon} size="sm" className="s-dl__key-i" />
      <span className="k-sr">{label}: </span>
      {/* (an address too long for its line goes on after its @, not in the middle of a word) */}
      <code className="s-dl__val">{text.includes('@') ? <>{text.slice(0, text.indexOf('@'))}<wbr />{text.slice(text.indexOf('@'))}</> : text}</code>
      <button type="button" className="k-iconbtn k-iconbtn--xs s-dl__copy" aria-label={`Copy the ${label.toLowerCase()}`} {...tip(said === 'press' ? null : `Copy the ${label.toLowerCase()}`)} onClick={(e) => copy(e.currentTarget)}>
        <Icon name={said === 'copied' ? 'check' : 'copy'} size="sm" />
      </button>
      {said && <span className="s-dl__said" role="status">{said === 'copied' ? 'Copied' : `Press ${isMac() ? '⌘C' : 'Ctrl+C'}`}</span>}
    </span>
  );
}
