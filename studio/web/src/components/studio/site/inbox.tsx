'use client';

/**
 * The preview's Inbox: every message visitors sent through the site's forms. In Studio's preview they are kept in
 * the site's outbox (nothing is emailed); a site running with SMTP settings emails them too.
 */
import { useEffect, useState } from 'react';
import { Inbox as InboxIcon, Mail } from 'lucide-react';
import { ago } from '@/components/studio/primitives';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useSiteOutbox } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

const seenKey = (slug: string) => `studio.inbox.seen.${slug}`;

export function Inbox({ slug }: { slug: string }) {
  const { data: messages } = useSiteOutbox(slug);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => (typeof window === 'undefined' ? '' : localStorage.getItem(seenKey(slug)) ?? ''));
  const fresh = (messages ?? []).filter((m) => m.at > seen).length;
  useEffect(() => {
    if (!open || !messages?.length) return;
    const latest = messages[0].at;
    localStorage.setItem(seenKey(slug), latest);
    const t = setTimeout(() => setSeen(latest), 1200); // the new marks stay a moment, then clear
    return () => clearTimeout(t);
  }, [open, messages, slug]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label={`Inbox${fresh ? `, ${fresh} new` : ''}`} className="relative grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
              <InboxIcon className="size-4" />
              {fresh > 0 && <span className="studio-num absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] leading-4 text-primary-foreground">{fresh}</span>}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Inbox: messages sent through the site’s forms</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[26rem] max-w-[92vw] p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm text-foreground">Inbox</p>
          <p className="text-[0.75rem] text-muted-foreground">What visitors sent through the site’s forms. Try a form in the preview: it lands here.</p>
        </div>
        <ol className="max-h-[60vh] divide-y divide-border overflow-y-auto">
          {(messages ?? []).map((m) => (
            <li key={m.id} className={cn('space-y-2 px-4 py-3', m.at > seen && 'bg-primary/[0.04]')}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 text-[0.8125rem] text-foreground"><Mail className="size-3.5 text-muted-foreground" /> {m.formTitle}{m.at > seen && <span className="studio-eyebrow text-[0.5625rem] text-primary">New</span>}</span>
                <span className="text-[0.6875rem] text-faint">{ago(m.at)}</span>
              </div>
              <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1 text-[0.8125rem]">
                {m.fields.map((f) => <div key={f.key} className="contents"><dt className="truncate text-muted-foreground">{f.label}</dt><dd className="min-w-0 break-words text-foreground">{f.value}</dd></div>)}
              </dl>
              <p className="text-[0.6875rem] text-faint">{m.delivered === 'smtp' ? <>Emailed to <span className="studio-num">{m.to}</span></> : <>For <span className="studio-num">{m.to}</span> · kept in the preview, not emailed</>}</p>
            </li>
          ))}
          {!messages?.length && <li className="px-4 py-8 text-center text-[0.8125rem] text-muted-foreground">Nothing yet. Send a form on the site to see it arrive.</li>}
        </ol>
        <p className="border-t border-border px-4 py-2.5 text-[0.6875rem] leading-relaxed text-faint">The live site emails each message once it has email settings (SMTP). Studio’s preview never sends email.</p>
      </PopoverContent>
    </Popover>
  );
}
