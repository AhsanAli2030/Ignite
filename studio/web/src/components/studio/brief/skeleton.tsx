'use client';

/**
 * The Brief's data model and workflows, compiled from its skeleton right here (the same two generators the Spec stage
 * runs on Approve, studio-shared skeleton/): what Approve will have ready, drawn with the Spec page's own viewers and
 * redrawn as the interview fills the Brief or the person edits it.
 */
import { useMemo, useState } from 'react';
import { baseTables, checkSkeleton, compileSchema, compileWorkflows, workflowKey, type Brief } from 'studio-shared';
import { ErdLive } from '@/components/studio/spec/erd-live';
import { WorkflowLive } from '@/components/studio/spec/workflow-live';
import { emptySpec, type SpecState } from '@/lib/studio/spec-state';

type Compiled = { state: SpecState; tables: number; workflows: number; admin: boolean } | { issues: string[] };

function compile(b: Brief): Compiled {
  const issues = checkSkeleton(b);
  if (issues.length) return { issues: issues.map((i) => `${i.where}: ${i.message}`) };
  const schema = compileSchema(b);
  const workflows = Object.values(compileWorkflows(b, schema.entities));
  const s = emptySpec();
  s.base = baseTables(schema.roles.map((r) => r.name), !!schema.admin, true);
  s.roles = schema.roles;
  s.chat = !!schema.chat;
  for (const e of schema.entities) { s.entities[e.model] = e; s.order.push(e.model); }
  for (const w of workflows) { const k = workflowKey(w); s.workflows[k] = w; s.wfOrder.push(k); }
  s.schemaSettled = true;
  s.lanes.schema = { state: 'done', text: `${schema.entities.length} tables` };
  s.lanes.workflows = { state: 'done', text: `${workflows.length} workflows` };
  return { state: s, tables: schema.entities.length, workflows: workflows.length, admin: !!schema.admin };
}

export function SkeletonSection({ b }: { b: Brief }) {
  const [view, setView] = useState<'schema' | 'workflows'>('schema');
  const compiled = useMemo(() => (b.skeleton === 1 ? compile(b) : null), [b]);
  if (!compiled) return null;
  const ready = 'state' in compiled;
  return (
    <section id="datamodel" className="scroll-mt-24 space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="studio-display text-[1.375rem]">Data model and workflows</h2>
        <p className="text-meta text-muted-foreground">
          {ready ? `${compiled.tables} tables · ${compiled.workflows} workflows — ready the moment you approve` : 'Preparing your schema…'}
        </p>
      </div>
      {ready ? (
        <>
          <div className="flex gap-1" role="tablist" aria-label="Data model or workflows">
            {(['schema', 'workflows'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`rounded-md px-3 py-1.5 text-meta ${view === v ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {v === 'schema' ? 'Data model' : 'Workflows'}
              </button>
            ))}
          </div>
          {view === 'schema' ? <ErdLive state={compiled.state} height={520} admin={compiled.admin} /> : <WorkflowLive state={compiled.state} />}
        </>
      ) : (
        <ul className="space-y-1.5">
          {compiled.issues.slice(0, 8).map((i) => <li key={i} className="border-l border-border-strong pl-3 text-[0.9375rem] text-muted-foreground">{i}</li>)}
        </ul>
      )}
    </section>
  );
}
