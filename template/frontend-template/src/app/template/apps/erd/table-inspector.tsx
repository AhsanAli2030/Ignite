'use client';

import { ArrowRight, KeyRound, Link2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import type { ErdTable, SchemaDoc } from '@/lib/mock/erd/schema';

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{label}</p>
      {children}
    </div>
  );
}

function FkRow({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-[family-name:var(--font-geist-mono)] text-[12px] text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Link2 className="h-3 w-3 shrink-0 text-info" />
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <ArrowRight className="h-3 w-3 shrink-0 text-faint" />
    </button>
  );
}

export function TableInspector({
  table,
  schema,
  onOpenChange,
  onNavigate,
}: {
  table: ErdTable | null;
  schema: SchemaDoc;
  onOpenChange: (open: boolean) => void;
  onNavigate: (tableId: string) => void;
}) {
  const module = table && schema.modules.find((m) => m.id === table.moduleId);
  const outbound = table ? schema.relationships.filter((r) => r.fromTable === table.id) : [];
  const inbound = table ? schema.relationships.filter((r) => r.toTable === table.id) : [];
  const nameOf = (id: string) => schema.tables.find((t) => t.id === id)?.name ?? id;

  return (
    <Sheet open={!!table} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[380px] overflow-y-auto sm:max-w-[380px]">
        {table && module && (
          <>
            <SheetHeader className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: module.color }} />
                <span className="text-xs text-muted-foreground">{module.name}</span>
              </div>
              <SheetTitle className="font-[family-name:var(--font-geist-mono)] text-lg">{table.name}</SheetTitle>
              {table.comment && <p className="text-sm text-muted-foreground">{table.comment}</p>}
              {table.rowCountEstimate != null && (
                <p className="font-mono text-[11px] text-faint">≈ {table.rowCountEstimate.toLocaleString()} rows</p>
              )}
            </SheetHeader>

            <div className="mt-6 space-y-6 px-4 pb-6">
              <Section label={`Columns · ${table.columns.length}`}>
                <div className="rounded-lg border border-border">
                  {table.columns.map((c, i) => (
                    <div key={c.name} className={cn('flex items-center gap-2 px-3 py-1.5 text-[12px]', i > 0 && 'border-t border-border')}>
                      <span className="flex w-4 justify-center">
                        {c.isPrimaryKey ? <KeyRound className="h-3 w-3 text-primary" /> : c.isForeignKey ? <Link2 className="h-3 w-3 text-info" /> : null}
                      </span>
                      <span className="font-[family-name:var(--font-geist-mono)] text-foreground">{c.name}</span>
                      {c.isUnique && !c.isPrimaryKey && <Badge className="rounded bg-muted px-1 py-0 text-[9px] text-muted-foreground">UQ</Badge>}
                      <span className={cn('ml-auto font-[family-name:var(--font-geist-mono)] text-[11px]', c.nullable ? 'italic text-muted-foreground/70' : 'text-muted-foreground')}>
                        {c.type}
                        {c.nullable ? ' ?' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </Section>

              {table.indexes && table.indexes.length > 0 && (
                <Section label="Indexes">
                  <div className="space-y-1">
                    {table.indexes.map((ix) => (
                      <div key={ix.name} className="flex items-center gap-2 font-[family-name:var(--font-geist-mono)] text-[12px]">
                        {ix.unique && <Badge className="rounded bg-primary-soft px-1 py-0 text-[9px] text-primary">UNIQUE</Badge>}
                        <span className="text-foreground">{ix.columns.join(', ')}</span>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {outbound.length > 0 && (
                <Section label={`References (${outbound.length})`}>
                  <Separator className="mb-1" />
                  {outbound.map((r) => (
                    <FkRow key={r.id} text={`${r.fromColumns.join(',')} → ${nameOf(r.toTable)}.${r.toColumns.join(',')}`} onClick={() => onNavigate(r.toTable)} />
                  ))}
                </Section>
              )}

              {inbound.length > 0 && (
                <Section label={`Referenced by (${inbound.length})`}>
                  <Separator className="mb-1" />
                  {inbound.map((r) => (
                    <FkRow key={r.id} text={`${nameOf(r.fromTable)}.${r.fromColumns.join(',')}`} onClick={() => onNavigate(r.fromTable)} />
                  ))}
                </Section>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
