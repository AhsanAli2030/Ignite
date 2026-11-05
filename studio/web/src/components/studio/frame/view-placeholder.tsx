'use client';

import { viewLabel, type View } from '@/lib/studio/views';
import { useWorkspace } from './workspace-frame';

/** A view's panel until its task builds it: a calm empty Kiln panel that says which view it is. */
export default function ViewPlaceholder({ view }: { slug: string; view: View }) {
  const { project } = useWorkspace();
  const label = viewLabel(project ?? { kind: 'APP' }, view);
  return (
    <div className="k-briefpanel">
      <header className="k-briefpanel__head"><h2 className="k-briefpanel__meta">{label}</h2></header>
      <div className="k-briefpanel__body"><p className="k-briefpanel__meta">The {label.toLowerCase()} shows here.</p></div>
    </div>
  );
}
