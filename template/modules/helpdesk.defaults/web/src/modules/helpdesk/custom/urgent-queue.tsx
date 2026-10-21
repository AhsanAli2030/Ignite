'use client';

import { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { QueueList } from '@/components/views';
import { useTicketList } from '../helpdesk.hooks';
import { slaDueAtLabel } from '../seams/helpdesk.seams';
import { TicketFlowRowActions } from '../workflows/ticket-flow-actions';

/**
 * [owned] The agents' urgent queue, mounted by the `custom` block on the
 * Service Desk view (helpdesk.workflow.json -> views[desk]).
 *
 * Why custom: a generated `queue` block can only filter by state and always
 * lists newest-first. Urgency is "closest SLA deadline first", which the
 * generated list endpoint already supports (`?sort=slaDueAt:asc` — slaDueAt is
 * in Ticket's ui.list, so it is on the sort whitelist). Since the SLA due time
 * is derived from priority, deadline order puts breached and URGENT work on
 * top without a second sort key.
 *
 * Composes only generated pieces — the list hook, the row-actions menu (so the
 * pick-up / resolve buttons are the same ones the table offers) and the SLA
 * label seam — and never fetches by hand.
 */

const OPEN_STATES = 'NEW,IN_PROGRESS,WAITING_ON_REQUESTER';

const PRIORITY_CLASS: Record<string, string> = {
  URGENT: 'bg-danger-soft text-danger',
  HIGH: 'bg-warning-soft text-warning',
  MEDIUM: 'bg-info-soft text-info',
  LOW: 'bg-primary-soft text-primary',
};

function humanize(value: string): string {
  const words = value.toLowerCase().split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function UrgentQueue() {
  const page = useTicketList({ limit: 25, state: OPEN_STATES, sort: 'slaDueAt:asc' });
  const rows = useMemo(() => page.data?.data ?? [], [page.data]);

  if (page.isLoading) {
    return <p className="p-4 text-sm text-muted-foreground">Loading the queue…</p>;
  }
  if (page.isError) {
    return <p className="p-4 text-sm text-destructive">Could not load the queue.</p>;
  }

  return (
    <QueueList
      emptyMessage="No open tickets — the queue is clear."
      items={rows.map((row) => {
        const sla = slaDueAtLabel(row);
        return {
          id: row.id,
          title: row.title,
          badge: { label: humanize(row.priority), className: PRIORITY_CLASS[row.priority] },
          meta: [
            { label: 'SLA', value: <Badge variant={sla.tone}>{sla.text}</Badge> },
            { label: 'State', value: humanize(row.state) },
            {
              label: 'Requester',
              value: row.requester ? `${row.requester.firstName} ${row.requester.lastName}` : '—',
            },
            { label: 'Assignee', value: row.assignee?.name ?? 'Unassigned' },
          ],
          actions: <TicketFlowRowActions row={row} />,
        };
      })}
    />
  );
}
