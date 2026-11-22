'use client';

/**
 * The Brief's sections, each readable and editable in place: shared by the Brief page and the Brief panel the
 * interview opens beside the chat. `look`: the look a build gave the app (shown in Design); `preparing`: the look and
 * the demo data are being made for this Brief right now.
 */
import type { Brief, DesignTokens } from 'studio-shared';
import { SECTIONS } from '@/components/studio/brief/chrome';
import * as E from '@/components/studio/brief/editors';
import { Section } from '@/components/studio/brief/section';
import { SkeletonSection } from '@/components/studio/brief/skeleton';
import * as V from '@/components/studio/brief/views';

export function BriefSections({ b, editable, onSave, look, preparing }: {
  b: Brief; editable: boolean; onSave: (next: Brief) => Promise<void>; look: DesignTokens | null; preparing: boolean;
}) {
  const common = { brief: b, editable, onSave };
  const n = (id: string) => SECTIONS.findIndex((s) => s.id === id) + 1;
  return (
    <>
      <Section n={n('overview')} id="overview" title="Overview" {...common} view={<V.OverviewView b={b} />} edit={(d, set) => <E.OverviewEdit d={d} set={set} />} />
      <Section n={n('roles')} id="roles" title="Roles and sign-in" {...common} empty={!b.roles.length} aside={<span className="studio-num">{b.roles.length}</span>} view={<><V.RolesView b={b} /><V.AccessView b={b} /></>} edit={(d, set) => <><E.RolesEdit d={d} set={set} /><E.AccessEdit d={d} set={set} /></>} />
      <Section n={n('records')} id="records" title="Records" {...common} empty={!b.records.length} aside={<span className="studio-num">{b.records.length}</span>} view={<V.RecordsView b={b} />} edit={(d, set) => <E.RecordsEdit d={d} set={set} />} />
      <Section n={n('lifecycles')} id="lifecycles" title="Lifecycles" {...common} empty={!b.lifecycles.length} view={<V.LifecyclesView b={b} />} edit={(d, set) => <E.LifecyclesEdit d={d} set={set} />} />
      <SkeletonSection b={b} />
      <Section n={n('rules')} id="rules" title="Rules" {...common} empty={!b.rules.length} aside={<span className="studio-num">{b.rules.length}</span>} view={<V.RulesView b={b} />} edit={(d, set) => <E.RulesEdit d={d} set={set} />} />
      <Section n={n('screens')} id="screens" title="Screens" {...common} empty={!b.screens.length} aside={<span className="studio-num">{b.screens.length}</span>} view={<V.ScreensView b={b} />} edit={(d, set) => <E.ScreensEdit d={d} set={set} />} />
      <Section n={n('components')} id="components" title="Components" {...common} empty={!b.components.length} aside={<span className="studio-num">{b.components.length}</span>} view={<V.ComponentsView b={b} />} edit={(d, set) => <E.ComponentsEdit d={d} set={set} />} />
      <Section n={n('notifications')} id="notifications" title="Notifications" {...common} empty={!b.notifications.length} view={<V.NotificationsView b={b} />} edit={(d, set) => <E.NotificationsEdit d={d} set={set} />} />
      <Section n={n('reports')} id="reports" title="Reports" {...common} empty={!b.reports.length} view={<V.ReportsView b={b} />} edit={(d, set) => <E.ReportsEdit d={d} set={set} />} />
      <Section n={n('design')} id="design" title="Design" {...common} empty={!b.design.direction && !b.design.palette.accent} view={<V.DesignView b={b} look={look} designing={preparing} />} edit={(d, set) => <E.DesignEdit d={d} set={set} />} />
      <Section n={n('demo')} id="demo" title="Demo data" {...common} empty={!b.demo.personas.length} view={<V.DemoView b={b} preparing={preparing} />} edit={(d, set) => <E.DemoEdit d={d} set={set} />} />
      {b.openQuestions.length > 0 && (
        <section className="space-y-3 border-t border-border pt-4">
          <h2 className="studio-display text-[1.375rem]">Open questions</h2>
          <ul className="space-y-2">{b.openQuestions.map((q, i) => <li key={i} className="border-l border-border-strong pl-3 text-[0.9375rem] text-muted-foreground">{q}</li>)}</ul>
        </section>
      )}
    </>
  );
}
