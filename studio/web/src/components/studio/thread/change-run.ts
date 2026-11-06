/**
 * One CHANGE job as the thread and the preview follow it: its events (a seq seen before is dropped, so a reconnect that
 * replays adds nothing), folded into what it did (preview/change-state.ts), and the agent's reasoning while it thinks (live
 * only, never stored). An event that arrives while someone watches is told to `listen`ers (the preview goes to the page and
 * refreshes); a replay is not. No React here: the host re-renders on `subscribe`.
 */
import type { LiveEvent, StoredJobEvent } from 'studio-shared';
import { foldChange, type ChangeState } from '@/components/studio/preview/change-state';

export class ChangeRun {
  readonly id: string;
  events: StoredJobEvent[] = [];
  state: ChangeState = foldChange([]);
  /** What the agent is thinking, one summary per turn of its own. */
  thinking: string[] = [];
  /** Something arrived while someone watched: what it brings plays (the sentence streams, the card flares). */
  watched = false;
  private seen = new Set<number>();
  private subs = new Set<() => void>();
  private fresh = new Set<(e: StoredJobEvent) => void>();
  private tick = 0;

  constructor(id: string, private changed: () => void) { this.id = id; }

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.tick;
  /** Each event that arrives while someone watches. */
  listen = (f: (e: StoredJobEvent) => void) => { this.fresh.add(f); return () => { this.fresh.delete(f); }; };

  /** `live`: it arrived as it happened, not in a replay. */
  push(e: StoredJobEvent, live: boolean) {
    if (this.seen.has(e.seq)) return;
    this.seen.add(e.seq);
    this.events.push(e);
    this.state = foldChange(this.events);
    if (live) {
      this.watched = true;
      this.fresh.forEach((f) => f(e));
    }
    if (e.type === 'done') this.changed();
    this.emit();
  }

  think(e: LiveEvent) {
    if (e.type !== 'change.thinking' || !e.text.trim()) return;
    const last = this.thinking.at(-1);   // the summary of this turn grows; a new turn starts a new one
    this.thinking = last && e.text.startsWith(last.slice(0, 40)) ? [...this.thinking.slice(0, -1), e.text] : [...this.thinking, e.text];
    this.emit();
  }

  private emit() { this.tick++; this.subs.forEach((f) => f()); }
}
