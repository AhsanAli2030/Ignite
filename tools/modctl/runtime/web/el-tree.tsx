'use client';

/**
 * Kit element `tree`: records in a hierarchy — each names its parent through a relation to the same entity (a
 * manager, a parent folder, a parent category) — that open and close.
 *
 * Three looks (`variant`), each its own arrangement:
 *   outline  an indented list, like a file tree: guide lines down each level, a chevron per item with children;
 *   org      an org chart: boxes in ranks joined top-down by elbow lines (laid out by the `layout` engine, dagre),
 *            panned and zoomed, each box folding its subtree;
 *   folders  columns like the Finder's: the top level, then one column per level along the chosen item's path.
 *
 * Every look is the WAI-ARIA tree pattern (one tab stop, arrow keys, type-ahead, `*` opens the siblings) with child
 * counts and a search that keeps the matches and the path to them, opened. With `move`, whoever may edit the records
 * moves one under another — by dragging it, or with Ctrl+X / Ctrl+V — saved at once; a move under one of its own is
 * refused before it is sent, and one the server refuses goes back with the reason.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, GripVertical, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { Engine } from './engine';
import { heightOf, initials, part, tintOf, type ElBase } from './el-kit';
import { recordLabel } from './format';
import { imageUrl } from './image';
import { entity as entitySpec, hasAny } from './spec';
import { t, tn } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

export interface TreeProps extends ElBase {
  source: ViewQuery;
  /** the relation to the same entity that names a record's parent */
  parent?: string;
  title?: (row: ViewRow) => React.ReactNode;
  text?: (row: ViewRow) => React.ReactNode;
  avatar?: (row: ViewRow) => unknown;
  badge?: (row: ViewRow) => React.ReactNode;
  to?: (row: ViewRow) => string | undefined;
  /** levels open at the start */
  expanded?: number;
  /** re-parenting by drag or keyboard, for whoever may edit */
  move?: boolean;
  search?: boolean;
  height?: string;
}

type Look = 'outline' | 'org' | 'folders';

interface TNode {
  id: string;
  row: ViewRow;
  parent: string | null;
  kids: string[];
  depth: number;
  name: string;
}

interface Shown {
  id: string;
  level: number;
  pos: number;
  size: number;
}

const EL = 'tree';
const BOX_W = 196;
const ROOT_DROP = '__top__';

/** What a template gave as plain words (a row template is text; anything else falls back to the record's name). */
const plain = (v: React.ReactNode): string | undefined => (typeof v === 'string' || typeof v === 'number' ? String(v) : undefined);
const looksLikeImage = (s: string) => /^(\/|https?:|unsplash:|data:image)/.test(s);

function build(rows: ViewRow[], parentOf: (r: ViewRow) => string | null, nameOf: (r: ViewRow) => string): { nodes: Map<string, TNode>; roots: string[] } {
  const nodes = new Map<string, TNode>();
  for (const r of rows) {
    const id = String(r.id);
    nodes.set(id, { id, row: r, parent: null, kids: [], depth: 0, name: nameOf(r) });
  }
  for (const n of nodes.values()) {
    const p = parentOf(n.row);
    n.parent = p && p !== n.id && nodes.has(p) ? p : null;
  }
  // a loop in the data (A under B under A) is cut where it closes, so every record still shows once
  for (const n of nodes.values()) {
    const seen = new Set([n.id]);
    let p = n.parent;
    while (p) {
      if (seen.has(p)) {
        n.parent = null;
        break;
      }
      seen.add(p);
      p = nodes.get(p)!.parent;
    }
  }
  const roots: string[] = [];
  for (const n of nodes.values()) {
    if (n.parent) nodes.get(n.parent)!.kids.push(n.id);
    else roots.push(n.id);
  }
  const walk = (id: string, d: number) => {
    const n = nodes.get(id)!;
    n.depth = d;
    for (const k of n.kids) walk(k, d + 1);
  };
  for (const r of roots) walk(r, 0);
  return { nodes, roots };
}

function Avatar({ value, name, className, parts }: { value: unknown; name: string; className: string; parts: ElBase['parts'] }) {
  const v = value === null || value === undefined ? '' : String(value);
  if (v && looksLikeImage(v)) return <img src={imageUrl(v, 96)} alt="" {...part(EL, 'avatar', parts, cn('shrink-0 rounded-full bg-muted object-cover', className))} />;
  const words = v || name;
  return (
    <span aria-hidden {...part(EL, 'avatar', parts, cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-foreground', tintOf(words), className))}>
      {initials(words)}
    </span>
  );
}

/** The words with the searched-for part marked. */
function Marked({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const at = text.toLowerCase().indexOf(q);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-primary/20 text-foreground">{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

export function ElTree(props: TreeProps) {
  const { v, variant: rawVariant, studio, parts, className, source, parent, title, text, avatar, badge, to, expanded, move, search = true, height } = props;
  const look: Look = rawVariant === 'org' || rawVariant === 'folders' ? rawVariant : 'outline';
  const router = useRouter();
  const qc = useQueryClient();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const treeId = React.useId();
  const hintId = React.useId();
  const e = entitySpec(source.entity);
  const pf = parent ?? Object.values(e.fields).find((f) => f.type === 'relation' && f.target === source.entity && !f.many)?.name;
  const fk = pf ? (e.fields[pf]?.fk ?? `${pf}Id`) : undefined;
  const list = useViewList({ ...source, limit: source.limit ?? 200 });
  const mayMove = !!move && !!fk && !!v.user && hasAny(v.roles, e.access.update);

  // moves on their way to the server, laid over the rows: id → its new parent
  const [moved, setMoved] = React.useState<Record<string, string | null>>({});
  const parentOf = React.useCallback(
    (r: ViewRow): string | null => {
      const id = String(r.id);
      if (id in moved) return moved[id];
      if (fk && r[fk] !== null && r[fk] !== undefined && r[fk] !== '') return String(r[fk]);
      const rel = pf ? r[pf] : undefined;
      return rel && typeof rel === 'object' && (rel as ViewRow).id ? String((rel as ViewRow).id) : null;
    },
    [moved, fk, pf],
  );
  const nameOf = React.useCallback((r: ViewRow) => plain(title?.(r)) ?? recordLabel(r, e.labelFields), [title, e.labelFields]);
  const { nodes, roots } = React.useMemo(() => build(list.rows, parentOf, nameOf), [list.rows, parentOf, nameOf]);

  // which items are open: `expanded` levels at first, then the viewer's choice
  const startLevels = expanded ?? (look === 'org' ? 2 : 1);
  const [open, setOpen] = React.useState<Set<string> | null>(null);
  React.useEffect(() => {
    if (open || !nodes.size) return;
    setOpen(new Set([...nodes.values()].filter((n) => n.depth < startLevels && n.kids.length).map((n) => n.id)));
  }, [open, nodes, startLevels]);
  const opened = open ?? new Set<string>();

  // the search keeps the matches and every item on the way to them, opened
  const [query, setQuery] = React.useState('');
  const q = query.trim().toLowerCase();
  const { keep, matches } = React.useMemo(() => {
    if (!q) return { keep: null as Set<string> | null, matches: 0 };
    const keepSet = new Set<string>();
    let hits = 0;
    for (const n of nodes.values()) {
      const words = `${n.name} ${plain(text?.(n.row)) ?? ''} ${plain(badge?.(n.row)) ?? ''}`.toLowerCase();
      if (!words.includes(q)) continue;
      hits++;
      let p: string | null = n.id;
      while (p && !keepSet.has(p)) {
        keepSet.add(p);
        p = nodes.get(p)!.parent;
      }
    }
    return { keep: keepSet, matches: hits };
  }, [q, nodes, text, badge]);
  const kidsOf = React.useCallback((id: string) => {
    const k = nodes.get(id)?.kids ?? [];
    return keep ? k.filter((x) => keep.has(x)) : k;
  }, [nodes, keep]);
  const topLevel = keep ? roots.filter((r) => keep.has(r)) : roots;
  const isOpen = (id: string) => (keep ? kidsOf(id).length > 0 : opened.has(id));

  // the items on screen, in reading order (outline and org chart)
  const shown = React.useMemo(() => {
    const out: Shown[] = [];
    const walk = (ids: string[], level: number) => {
      ids.forEach((id, i) => {
        out.push({ id, level, pos: i + 1, size: ids.length });
        if (isOpen(id)) walk(kidsOf(id), level + 1);
      });
    };
    walk(topLevel, 1);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topLevel.join(','), opened, keep, nodes, kidsOf]);

  // the focus: one item takes the tab stop
  const [focus, setFocus] = React.useState<string | null>(null);
  const wantFocus = React.useRef(false);
  const go = (id: string | undefined) => {
    if (!id) return;
    wantFocus.current = true;
    setFocus(id);
  };
  // the folders follow the focused item: its path is the columns
  const current = focus && nodes.has(focus) && (!keep || keep.has(focus)) ? focus : (look === 'folders' ? topLevel[0] : shown[0]?.id) ?? null;
  React.useEffect(() => {
    if (!wantFocus.current || !current) return;
    wantFocus.current = false;
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(current)}"]`);
    el?.focus({ preventScroll: look === 'org' });
    if (look !== 'org') el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  const [say, setSay] = React.useState('');
  const toggle = (id: string, to?: boolean) =>
    setOpen((o) => {
      const n = new Set(o ?? []);
      if (to ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });
  const descendants = (id: string): number => (nodes.get(id)?.kids ?? []).reduce((s, k) => s + 1 + descendants(k), 0);
  const isUnder = (a: string, b: string) => {
    let p = nodes.get(a)?.parent ?? null;
    while (p) {
      if (p === b) return true;
      p = nodes.get(p)?.parent ?? null;
    }
    return false;
  };

  // ── moving ──
  const [cut, setCut] = React.useState<string | null>(null);
  const allowed = (id: string, target: string | null) => target !== id && !(target && isUnder(target, id)) && (nodes.get(id)?.parent ?? null) !== target;
  const reparent = async (id: string, target: string | null) => {
    const n = nodes.get(id);
    if (!n || !fk) return;
    setCut(null);
    if (target === id || (target && isUnder(target, id))) {
      setSay(t('el.tree.refused', { name: n.name }));
      toast.error(t('el.tree.refused', { name: n.name }));
      return;
    }
    if ((n.parent ?? null) === target) return;
    setMoved((m) => ({ ...m, [id]: target }));
    if (target) toggle(target, true);
    const said = target ? t('el.tree.moved', { name: n.name, to: nodes.get(target)?.name ?? '' }) : t('el.tree.movedTop', { name: n.name });
    try {
      await api.update(source.entity, id, { [fk]: target });
      setSay(said);
    } catch (err) {
      setMoved((m) => {
        const x = { ...m };
        delete x[id];
        return x;
      });
      toast.error(errorMessage(err));
      setSay(errorMessage(err));
    } finally {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      setMoved((m) => {
        if (!(id in m)) return m;
        const x = { ...m };
        delete x[id];
        return x;
      });
    }
  };

  // dragging with a mouse or a pen (a finger scrolls; it moves through the item's grip, which picks the item up)
  const press = React.useRef<{ id: string; x: number; y: number } | null>(null);
  const [held, setHeld] = React.useState<{ id: string; x: number; y: number; over: string | undefined } | null>(null);
  const heldRef = React.useRef(held);
  heldRef.current = held;
  const dragged = React.useRef(false);
  React.useEffect(() => {
    if (!mayMove) return;
    const targetAt = (x: number, y: number): string | undefined => {
      const hit = document.elementFromPoint(x, y) as HTMLElement | null;
      if (!hit || !rootRef.current?.contains(hit)) return undefined;
      if (hit.closest('[data-tree-drop]')) return ROOT_DROP;
      return (hit.closest('[data-tree-id]') as HTMLElement | null)?.dataset.treeId;
    };
    const onMove = (ev: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      if (!heldRef.current && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 6) return;
      setHeld({ id: p.id, x: ev.clientX, y: ev.clientY, over: targetAt(ev.clientX, ev.clientY) });
    };
    const onUp = () => {
      const h = heldRef.current;
      press.current = null;
      if (h) {
        dragged.current = true;
        setTimeout(() => (dragged.current = false), 0);
        if (h.over) void reparent(h.id, h.over === ROOT_DROP ? null : h.over);
      }
      setHeld(null);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && heldRef.current) {
        press.current = null;
        setHeld(null);
        setSay(t('el.tree.cancelled'));
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mayMove, nodes]);

  // ── keyboard ──
  const typed = React.useRef({ s: '', at: 0 });
  const typeAhead = (key: string, from: string, among: string[]) => {
    const now = Date.now();
    typed.current = { s: (now - typed.current.at < 700 ? typed.current.s : '') + key.toLowerCase(), at: now };
    const s = typed.current.s;
    const start = among.indexOf(from);
    const order = [...among.slice(start + (s.length === 1 ? 1 : 0)), ...among.slice(0, start + (s.length === 1 ? 1 : 0))];
    return order.find((id) => nodes.get(id)?.name.toLowerCase().startsWith(s));
  };
  const activate = (id: string) => {
    const href = to?.(nodes.get(id)!.row);
    if (href) router.push(href);
    else if (kidsOf(id).length && look !== 'folders') toggle(id);
  };
  const onKey = (ev: React.KeyboardEvent, id: string) => {
    const n = nodes.get(id);
    if (!n) return;
    const mod = ev.ctrlKey || ev.metaKey;
    if (mayMove && mod && ev.key.toLowerCase() === 'x') {
      setCut(id);
      setSay(t('el.tree.cut', { name: n.name }));
    } else if (mayMove && mod && ev.key.toLowerCase() === 'v' && cut) {
      void reparent(cut, ev.shiftKey ? n.parent : id);
    } else if (ev.key === 'Escape' && cut) {
      setCut(null);
      setSay(t('el.tree.cancelled'));
    } else if (look === 'folders') {
      const sibs = n.parent ? kidsOf(n.parent) : topLevel;
      const i = sibs.indexOf(id);
      if (ev.key === 'ArrowDown') go(sibs[i + 1]);
      else if (ev.key === 'ArrowUp') go(sibs[i - 1]);
      else if (ev.key === 'ArrowRight') go(kidsOf(id)[0]);
      else if (ev.key === 'ArrowLeft') go(n.parent ?? undefined);
      else if (ev.key === 'Home') go(sibs[0]);
      else if (ev.key === 'End') go(sibs[sibs.length - 1]);
      else if (ev.key === 'Enter' || ev.key === ' ') activate(id);
      else if (ev.key.length === 1 && !mod && !ev.altKey && /\S/.test(ev.key)) go(typeAhead(ev.key, id, sibs));
      else return;
    } else {
      const ids = shown.map((s) => s.id);
      const i = ids.indexOf(id);
      const kids = kidsOf(id);
      if (ev.key === 'ArrowDown') go(ids[i + 1]);
      else if (ev.key === 'ArrowUp') go(ids[i - 1]);
      else if (ev.key === 'ArrowRight') {
        if (kids.length && !isOpen(id)) toggle(id, true);
        else go(kids[0]);
      } else if (ev.key === 'ArrowLeft') {
        if (kids.length && isOpen(id) && !keep) toggle(id, false);
        else go(n.parent ?? undefined);
      } else if (ev.key === 'Home') go(ids[0]);
      else if (ev.key === 'End') go(ids[ids.length - 1]);
      else if (ev.key === 'Enter') activate(id);
      else if (ev.key === ' ') {
        if (kids.length && !keep) toggle(id);
      } else if (ev.key === '*') {
        const sibs = n.parent ? kidsOf(n.parent) : topLevel;
        setOpen((o) => new Set([...(o ?? []), ...sibs.filter((s) => kidsOf(s).length)]));
      } else if (ev.key.length === 1 && !mod && !ev.altKey && /\S/.test(ev.key)) go(typeAhead(ev.key, id, ids));
      else return;
    }
    ev.preventDefault();
    ev.stopPropagation();
  };

  const onClick = (id: string) => {
    if (dragged.current) return;
    if (cut) {
      void reparent(cut, id);
      return;
    }
    setFocus(id);
    // a folder with things in it opens its column; its page is Enter away
    if (look === 'folders' && kidsOf(id).length) return;
    const href = to?.(nodes.get(id)!.row);
    if (href) router.push(href);
    else if (look !== 'folders' && kidsOf(id).length && !keep) toggle(id);
  };

  /** What every item carries, whatever the look: its place in the tree, the tab stop, the move it is part of. */
  const itemProps = (id: string, level: number, pos: number, size: number, classes: string) => {
    const n = nodes.get(id)!;
    const kids = kidsOf(id);
    const target = held && held.over === id ? (allowed(held.id, id) ? 'target' : 'refused') : undefined;
    const state = target ?? (cut === id || held?.id === id ? 'held' : current === id ? 'selected' : undefined);
    return {
      role: 'treeitem',
      'aria-level': level,
      'aria-posinset': pos,
      'aria-setsize': size,
      'aria-expanded': kids.length ? (look === 'folders' ? isOnPath(id) : isOpen(id)) : undefined,
      'aria-selected': current === id,
      tabIndex: current === id ? 0 : -1,
      'data-tree-id': id,
      onKeyDown: (ev: React.KeyboardEvent) => onKey(ev, id),
      onClick: (ev: React.MouseEvent) => {
        ev.stopPropagation();
        onClick(id);
      },
      onFocus: () => setFocus(id),
      onPointerDown: (ev: React.PointerEvent) => {
        if (mayMove && ev.button === 0 && ev.pointerType !== 'touch') press.current = { id, x: ev.clientX, y: ev.clientY };
      },
      ...part(
        EL,
        'item',
        parts,
        cn(
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
          mayMove && 'cursor-grab',
          state === 'target' && 'ring-2 ring-primary',
          state === 'refused' && 'cursor-not-allowed ring-2 ring-danger',
          state === 'held' && 'opacity-60',
          classes,
        ),
        state,
      ),
      name: n.name,
    };
  };

  // the folders' columns: the top level, then each item along the focused one's path that has children
  const path = React.useMemo(() => {
    const out: string[] = [];
    let p: string | null = current;
    while (p) {
      out.unshift(p);
      p = nodes.get(p)?.parent ?? null;
    }
    return out;
  }, [current, nodes]);
  function isOnPath(id: string) {
    return path.includes(id);
  }

  // ── pieces ──
  const q0 = q;
  const nameEl = (n: TNode, cls: string) => {
    const words = title?.(n.row);
    return <span {...part(EL, 'title', parts, cls)}>{plain(words) !== undefined || words === undefined ? <Marked text={n.name} q={q0} /> : words}</span>;
  };
  const lineEl = (n: TNode, cls: string) => {
    const words = text?.(n.row);
    if (words === undefined || words === null || words === '') return null;
    const s = plain(words);
    return <span {...part(EL, 'text', parts, cls)}>{s !== undefined ? <Marked text={s} q={q0} /> : words}</span>;
  };
  const badgeEl = (n: TNode) => {
    const words = badge?.(n.row);
    if (words === undefined || words === null || words === '') return null;
    return <span {...part(EL, 'badge', parts, 'inline-flex shrink-0 items-center rounded-full ds-pill bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground')}>{words}</span>;
  };
  const countEl = (id: string, cls?: string) => {
    const k = kidsOf(id).length;
    if (!k) return null;
    return (
      <span {...part(EL, 'count', parts, cn('inline-flex min-w-5 shrink-0 justify-center rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground', cls))}>
        <span aria-hidden>{k}</span>
        <span className="sr-only">{tn('el.tree.children', k)}</span>
      </span>
    );
  };
  const grip = (id: string) =>
    mayMove ? (
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('el.tree.move', { name: nodes.get(id)!.name })}
        onClick={(ev) => {
          ev.stopPropagation();
          setCut(id);
          setSay(t('el.tree.moving', { name: nodes.get(id)!.name }));
        }}
        {...part(EL, 'handle', parts, 'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground hover:opacity-100 group-focus-within/item:opacity-100 [@media(pointer:coarse)]:opacity-100')}
      >
        <GripVertical aria-hidden className="size-4" />
      </button>
    ) : null;

  const outH = heightOf(height, '');
  const outline = () => (
    <div role="tree" id={treeId} aria-label={t('el.tree.label')} aria-describedby={hintId} {...part(EL, 'tree', parts, cn('grid content-start gap-px', height && 'overflow-auto', outH.cls))} style={outH.style}>
      {shown.map((s) => {
        const n = nodes.get(s.id)!;
        const kids = kidsOf(s.id);
        const { name: _n, ...ip } = itemProps(
          s.id,
          s.level,
          s.pos,
          s.size,
          cn(
            'group/item flex min-h-[var(--ds-row,2.5rem)] items-center gap-2 rounded-lg pe-2 text-sm transition-colors motion-reduce:transition-none',
            current === s.id ? 'bg-[var(--sel,var(--foreground))]/10' : 'hover:bg-muted/60',
          ),
        );
        void _n;
        return (
          <div key={s.id} {...ip}>
            {Array.from({ length: s.level - 1 }, (_, i) => (
              <span key={i} aria-hidden {...part(EL, 'guide', parts, 'relative h-full w-4 shrink-0 self-stretch before:absolute before:inset-y-0 before:start-1/2 before:border-s before:border-border')} />
            ))}
            {kids.length ? (
              <span
                aria-hidden
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (!keep) toggle(s.id);
                  setFocus(s.id);
                }}
                title={isOpen(s.id) ? t('el.tree.collapse', { name: n.name }) : t('el.tree.expand', { name: n.name })}
                {...part(EL, 'toggle', parts, 'inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground')}
              >
                <ChevronRight className={cn('size-4 transition-transform motion-reduce:transition-none', isOpen(s.id) && 'rotate-90')} />
              </span>
            ) : (
              <span aria-hidden className="inline-flex size-6 shrink-0 items-center justify-center">
                <span className="size-1.5 rounded-full bg-border" />
              </span>
            )}
            {avatar ? <Avatar value={avatar(n.row)} name={n.name} parts={parts} className="size-7 text-[10px]" /> : null}
            <span className="grid min-w-0 flex-1 py-1.5">
              {nameEl(n, 'truncate font-medium text-foreground')}
              {lineEl(n, 'truncate text-xs text-muted-foreground')}
            </span>
            {badgeEl(n)}
            {countEl(s.id)}
            {grip(s.id)}
          </div>
        );
      })}
    </div>
  );

  const BOX_H = text ? 104 : 84;
  const box = (id: string) => {
    const s = shown.find((x) => x.id === id);
    const n = nodes.get(id);
    if (!s || !n) return null;
    const kids = kidsOf(id);
    const openNow = isOpen(id);
    const { name: _n, ...ip } = itemProps(
      id,
      s.level,
      s.pos,
      s.size,
      cn(
        'group/item relative flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-lg border bg-card px-3 pb-3 pt-2 text-center shadow-sm transition-colors motion-reduce:transition-none',
        current === id ? 'border-[var(--sel,var(--foreground))] ring-1 ring-[var(--sel,var(--foreground))]' : 'border-border hover:border-foreground/30',
      ),
    );
    void _n;
    return (
      <div {...ip}>
        {avatar ? <Avatar value={avatar(n.row)} name={n.name} parts={parts} className="mb-0.5 size-9 text-xs" /> : null}
        {nameEl(n, 'w-full truncate text-sm font-semibold text-foreground')}
        {lineEl(n, 'w-full truncate text-xs text-muted-foreground')}
        {badgeEl(n)}
        {mayMove ? <span className="absolute end-1 top-1">{grip(id)}</span> : null}
        {kids.length ? (
          <span
            aria-hidden
            onClick={(ev) => {
              ev.stopPropagation();
              if (!keep) toggle(id);
              setFocus(id);
            }}
            title={openNow ? t('el.tree.collapse', { name: n.name }) : t('el.tree.expand', { name: n.name })}
            {...part(EL, 'toggle', parts, 'absolute -bottom-3 start-1/2 inline-flex h-6 -translate-x-1/2 cursor-pointer items-center gap-0.5 rounded-full border border-border bg-background px-2 text-[11px] font-semibold tabular-nums text-muted-foreground shadow-sm hover:text-foreground rtl:translate-x-1/2')}
          >
            {openNow ? <ChevronDown className="size-3.5" /> : <>{tn('el.tree.more', descendants(id))}<ChevronRight className="size-3.5" /></>}
          </span>
        ) : null}
      </div>
    );
  };
  const orgHeight = heightOf(height, 'h-[min(70vh,34rem)]');
  const org = () => {
    const laid = shown.map((s) => ({ id: s.id, parent: nodes.get(s.id)?.parent ?? null }));
    return (
      <Engine
        name="layout"
        props={{ nodes: laid, width: BOX_W, height: BOX_H, render: box, focusId: current, label: t('el.tree.label'), role: 'tree', describedBy: hintId, el: EL, parts, className: orgHeight.cls, style: orgHeight.style }}
        fallback={
          <div {...part(EL, 'canvas', parts, cn('grid place-items-center rounded-lg border border-border bg-muted/30', orgHeight.cls))} style={orgHeight.style}>
            <div className="grid justify-items-center gap-8">
              <span className="h-20 w-48 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
              <div className="flex gap-6">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-20 w-36 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
                ))}
              </div>
            </div>
          </div>
        }
      />
    );
  };

  const colRef = React.useRef<HTMLDivElement>(null);
  const columnIds: (string | null)[] = [null, ...path.filter((id) => kidsOf(id).length)];
  React.useEffect(() => {
    const el = colRef.current;
    if (el && look === 'folders') el.scrollTo({ left: el.scrollWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [columnIds.length, look]);
  const folderHeight = heightOf(height, 'h-80');
  const folders = () => (
    <div
      ref={colRef}
      role="tree"
      id={treeId}
      aria-label={t('el.tree.label')}
      aria-describedby={hintId}
      style={folderHeight.style}
      {...part(EL, 'columns', parts, cn('relative flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden rounded-lg border border-border bg-card', folderHeight.cls))}
    >
      {columnIds.map((owner, ci) => {
        const ids = owner ? kidsOf(owner) : topLevel;
        return (
          <div key={owner ?? ROOT_DROP} role="group" aria-label={owner ? t('el.tree.under', { name: nodes.get(owner)!.name }) : t('el.tree.top')} {...part(EL, 'column', parts, 'flex w-[min(15rem,80vw)] shrink-0 snap-start flex-col border-e border-border last:border-e-0')}>
            <p aria-hidden {...part(EL, 'columnHead', parts, 'ds-label truncate border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground')}>
              {owner ? nodes.get(owner)!.name : t('el.tree.top')}
            </p>
            <div className="grid min-h-0 flex-1 content-start gap-px overflow-y-auto p-1.5">
              {ids.map((id, i) => {
                const n = nodes.get(id)!;
                const onPath = isOnPath(id);
                const { name: _n, ...ip } = itemProps(
                  id,
                  ci + 1,
                  i + 1,
                  ids.length,
                  cn(
                    'group/item flex min-h-[var(--ds-row,2.5rem)] items-center gap-2 rounded-md px-2 text-sm transition-colors motion-reduce:transition-none',
                    current === id ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : onPath ? 'bg-muted text-foreground' : 'text-foreground hover:bg-muted/60',
                  ),
                );
                void _n;
                const on = current === id;
                return (
                  <div key={id} {...ip}>
                    {avatar ? <Avatar value={avatar(n.row)} name={n.name} parts={parts} className="size-7 text-[10px]" /> : null}
                    <span className="grid min-w-0 flex-1 py-1.5">
                      {nameEl(n, 'truncate font-medium')}
                      {lineEl(n, cn('truncate text-xs', on ? 'opacity-80' : 'text-muted-foreground'))}
                    </span>
                    {badgeEl(n)}
                    {countEl(id, on ? 'bg-background/20 text-current' : undefined)}
                    {kidsOf(id).length ? <ChevronRight aria-hidden {...part(EL, 'toggle', parts, 'size-4 shrink-0 opacity-70 rtl:rotate-180')} /> : null}
                    {grip(id)}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  // ── the whole ──
  const loading = list.loading && !list.rows.length;
  const allOpen = shown.length === nodes.size;
  const body = list.error && !list.rows.length ? (
    <p role="alert" {...part(EL, 'error', parts, 'rounded-lg border border-danger/40 bg-danger-soft px-3 py-2.5 text-sm text-danger')}>{t('el.tree.error')}</p>
  ) : loading ? (
    <div role="status" aria-label={t('el.tree.loading')} className={cn('grid gap-2', look === 'folders' && 'grid-cols-3', look === 'org' && 'justify-items-center py-8')}>
      {Array.from({ length: look === 'org' ? 3 : 6 }, (_, i) => (
        <span key={i} className={cn('h-9 animate-pulse rounded-lg bg-muted motion-reduce:animate-none', look === 'org' ? 'h-20 w-48' : look === 'outline' && i % 3 ? 'ms-8' : '')} />
      ))}
    </div>
  ) : !nodes.size ? (
    <p {...part(EL, 'empty', parts, 'rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground')}>{t('el.tree.empty')}</p>
  ) : keep && !keep.size ? (
    <p {...part(EL, 'empty', parts, 'rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground')}>{t('el.tree.noMatches', { q: query.trim() })}</p>
  ) : look === 'org' ? (
    org()
  ) : look === 'folders' ? (
    folders()
  ) : (
    outline()
  );

  return (
    <div ref={rootRef} data-variant={look} {...part(EL, 'root', parts, cn('grid min-w-0 gap-3', className))} data-studio={studio}>
      {(search || look !== 'folders') && nodes.size ? (
        <div {...part(EL, 'toolbar', parts, 'flex flex-wrap items-center gap-2')}>
          {search ? (
            <label {...part(EL, 'search', parts, 'flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-3 focus-within:ring-2 focus-within:ring-ring sm:max-w-xs')}>
              <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={(ev) => setQuery(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'ArrowDown') {
                    ev.preventDefault();
                    go(look === 'folders' ? current ?? topLevel[0] : shown[0]?.id);
                  }
                }}
                placeholder={t('el.tree.search')}
                aria-label={t('el.tree.search')}
                aria-controls={treeId}
                className="h-full w-full min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button type="button" onClick={() => setQuery('')} aria-label={t('el.tree.cancel')} className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <X aria-hidden className="size-3.5" />
                </button>
              ) : null}
            </label>
          ) : null}
          {look !== 'folders' && !keep ? (
            <button
              type="button"
              onClick={() => setOpen(allOpen ? new Set() : new Set([...nodes.values()].filter((n) => n.kids.length).map((n) => n.id)))}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {allOpen ? <ChevronsDownUp aria-hidden className="size-4" /> : <ChevronsUpDown aria-hidden className="size-4" />}
              {allOpen ? t('el.tree.collapseAll') : t('el.tree.expandAll')}
            </button>
          ) : null}
          {keep ? <span {...part(EL, 'status', parts, 'text-xs font-medium text-muted-foreground')}>{tn('el.tree.matches', matches)}</span> : null}
          {list.total > list.rows.length ? <span className="text-xs text-muted-foreground">{t('el.tree.partial', { n: list.rows.length, total: list.total })}</span> : null}
        </div>
      ) : null}
      {cut && nodes.get(cut) ? (
        <div role="group" aria-label={t('el.tree.moving', { name: nodes.get(cut)!.name })} {...part(EL, 'moving', parts, 'flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary-soft px-3 py-2 text-sm text-foreground')}>
          <span className="min-w-0 flex-1">{t('el.tree.moving', { name: nodes.get(cut)!.name })}</span>
          <button type="button" onClick={() => void reparent(cut, null)} className="inline-flex h-8 items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.tree.top')}
          </button>
          <button type="button" onClick={() => (setCut(null), setSay(t('el.tree.cancelled')))} className="inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.tree.cancel')}
          </button>
        </div>
      ) : null}
      {held ? (
        <div data-tree-drop="" {...part(EL, 'drop', parts, cn('rounded-lg border-2 border-dashed px-3 py-2 text-center text-xs font-medium', held.over === ROOT_DROP ? 'border-primary bg-primary-soft text-foreground' : 'border-border text-muted-foreground'))}>
          {t('el.tree.dropTop')}
        </div>
      ) : null}
      {body}
      {held && nodes.get(held.id) ? (
        <div aria-hidden {...part(EL, 'ghost', parts, 'pointer-events-none fixed z-50 max-w-56 -translate-y-1/2 truncate rounded-lg bg-[var(--sel,var(--foreground))] px-3 py-1.5 text-sm font-medium text-[var(--sel-fg,var(--background))] shadow-lg')} style={{ left: held.x + 12, top: held.y }}>
          {nodes.get(held.id)!.name}
        </div>
      ) : null}
      <p id={hintId} className="sr-only">
        {t('el.tree.hint')}
        {mayMove ? ` ${t('el.tree.hintMove')}` : ''}
      </p>
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
    </div>
  );
}
