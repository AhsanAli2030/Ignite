'use client';

/**
 * Kit element `whiteboard`: a free canvas of notes, each a row keeping its own place (`x`, `y`, optional `w`, `h`), its
 * words (`text`, written in place), its colour (`color`, a tone of the theme) and, for a mind map, the note it hangs
 * from (`link`, a relation to another note: a curved line joins them).
 *
 * Drag a note, or focus it and use the arrow keys; Enter writes in it; Delete takes it away (with a moment to undo);
 * double-click the canvas (or N) adds a note there; a colour menu, "link to…" and "add a linked note" act on the chosen
 * note. Pan by dragging the canvas, pinch or ctrl + wheel to zoom, fit everything in view. Every change is saved on the
 * row at once (`api.update`), shown before the server answers and put back with a message when it refuses.
 *
 * Three looks (`variant`):
 *   board    dotted paper with square sticky notes, lines between linked notes;
 *   mindmap  rounded nodes joined left to right by curves, with "tidy" laying the tree out from its roots;
 *   columns  the notes in lanes by `group` (an outline: the accessible, phone-friendly way), dragged between lanes.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Link2, Link2Off, ListTree, Lock, Palette, Plus, StickyNote, Trash2, Waypoints } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { useDrag, type Spot } from './drag';
import { heightOf, numOf, part, type ElBase } from './el-kit';
import { enumLabel } from './format';
import { nearestTo, usePanZoom, ZoomBar, type PZBox } from './el-plan';
import { entity as entitySpec, hasAny } from './spec';
import { t } from './text';
import { useViewList, whereDefaults, type ViewQuery, type ViewRow } from './view-hooks';

export interface WhiteboardProps extends ElBase {
  source: ViewQuery;
  x?: string;
  y?: string;
  w?: string;
  h?: string;
  text?: string;
  color?: string;
  link?: string;
  group?: string;
  create?: boolean;
  edit?: boolean;
  height?: string;
}

interface Note {
  id: string;
  row: ViewRow;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  link: string;
  group: string;
  cx: number;
  cy: number;
}
type Patch = Partial<Pick<Note, 'x' | 'y' | 'text' | 'color' | 'link' | 'group'>>;

const EL = 'whiteboard';
/** The theme's tones a note can take (stored by name; a colour field gets the tone's colour). */
const TONES = [
  { key: 'warning', css: 'var(--warning)', word: () => t('el.whiteboard.toneWarm') },
  { key: 'success', css: 'var(--success)', word: () => t('el.whiteboard.toneFresh') },
  { key: 'primary', css: 'var(--primary)', word: () => t('el.whiteboard.toneBrand') },
  { key: 'danger', css: 'var(--danger)', word: () => t('el.whiteboard.toneBold') },
  { key: 'chart-2', css: 'var(--chart-2)', word: () => t('el.whiteboard.toneAccent') },
  { key: 'neutral', css: 'var(--muted-foreground)', word: () => t('el.whiteboard.tonePlain') },
];
const TONE_BY_ENUM: Record<string, string> = { primary: 'var(--primary)', success: 'var(--success)', warning: 'var(--warning)', danger: 'var(--danger)', neutral: 'var(--muted-foreground)' };
const hashOf = (s: string) => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

/** A theme colour as #rrggbb (for a `color` field), read from the page. */
function hexOf(host: HTMLElement, css: string): string | undefined {
  try {
    const probe = document.createElement('span');
    probe.style.color = css;
    host.appendChild(probe);
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d');
    if (!g) return undefined;
    g.fillStyle = rgb;
    g.fillRect(0, 0, 1, 1);
    const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
    return `#${[r, gg, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return undefined;
  }
}

export function ElWhiteboard(props: WhiteboardProps) {
  const { v, variant = 'board', studio, parts, className, source, x: xF = 'x', y: yF = 'y', w: wF, h: hF, color: colorF, link: linkF, group: groupF, create, edit, height } = props;
  const look = variant === 'mindmap' || variant === 'columns' ? variant : 'board';
  const e = entitySpec(source.entity);
  const textF = props.text ?? (e.fields.text ? 'text' : e.fields.title ? 'title' : e.fields.body ? 'body' : 'text');
  const qc = useQueryClient();
  const list = useViewList({ ...source, limit: source.limit ?? 400 });
  const canEdit = edit !== false && hasAny(v.roles, e.access.update);
  const canCreate = create !== false && hasAny(v.roles, e.access.create);
  const canDelete = canEdit && hasAny(v.roles, e.access.delete);
  const readOnly = !canEdit && !!v.user;
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [say, setSay] = React.useState('');
  const announce = (s: string) => setSay((p) => (p === s ? `${s} ` : s));
  const hintId = `${React.useId()}-hint`;
  const relFk = (f?: string) => (f && e.fields[f]?.type === 'relation' ? e.fields[f].fk! : f);
  const colorField = colorF ? e.fields[colorF] : undefined;
  const groupField = groupF ? e.fields[groupF] : undefined;

  // ── rows → notes, with changes on their way laid over them ──
  const [draft, setDraft] = React.useState<Record<string, Patch>>({});
  const [gone, setGone] = React.useState<Set<string>>(new Set());
  const defW = look === 'mindmap' ? 184 : 168;
  const defH = look === 'mindmap' ? 60 : 136;
  const notes: Note[] = React.useMemo(() => {
    const rows = list.rows.filter((r) => !gone.has(String(r.id)));
    return rows
      .map((r, i): Note => {
        const id = String(r.id);
        const d = draft[id] ?? {};
        const x0 = numOf(r[xF], Number.NaN);
        const y0 = numOf(r[yF], Number.NaN);
        const placed = Number.isFinite(x0) && Number.isFinite(y0);
        const w = numOf(wF ? r[wF] : undefined, 0) || defW;
        const h = look === 'mindmap' ? defH : numOf(hF ? r[hF] : undefined, 0) || defH;
        const x = d.x ?? (placed ? x0 : (i % 5) * (w + 32));
        const y = d.y ?? (placed ? y0 : Math.floor(i / 5) * (h + 32));
        const linkVal = linkF ? (r[relFk(linkF)!] ?? (r[linkF] as ViewRow | undefined)?.id) : undefined;
        const groupVal = groupF ? (groupField?.type === 'relation' ? (r[groupField.fk!] ?? (r[groupF] as ViewRow | undefined)?.id) : r[groupF]) : undefined;
        return {
          id,
          row: r,
          x,
          y,
          w,
          h,
          text: d.text ?? String(r[textF] ?? ''),
          color: d.color ?? String((colorF ? r[colorF] : '') ?? ''),
          link: d.link ?? (linkVal === null || linkVal === undefined ? '' : String(linkVal)),
          group: d.group ?? (groupVal === null || groupVal === undefined ? '' : String(groupVal)),
          cx: x + w / 2,
          cy: y + h / 2,
        };
      })
      .sort((a, b) => a.y - b.y || a.x - b.x);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.rows, draft, gone, xF, yF, wF, hF, textF, colorF, linkF, groupF, look]);
  const byId = React.useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);

  const colourOf = (n: Note): string => {
    const c = n.color;
    if (!c) return TONES[hashOf(n.id) % 4].css;
    if (c.startsWith('#')) return c;
    const tone = TONES.find((x) => x.key === c);
    if (tone) return tone.css;
    if (colorField?.type === 'enum') {
      const l = enumLabel(source.entity, colorF!, c);
      if (l.tone && TONE_BY_ENUM[l.tone]) return TONE_BY_ENUM[l.tone];
      const i = colorField.values?.indexOf(c) ?? 0;
      return TONES[Math.max(0, i) % TONES.length].css;
    }
    return TONES[hashOf(c) % TONES.length].css;
  };
  const options = React.useMemo(() => {
    if (colorField?.type === 'enum' && colorField.values?.length)
      return colorField.values.map((val, i) => {
        const l = enumLabel(source.entity, colorF!, val);
        return { value: val, css: l.tone && TONE_BY_ENUM[l.tone] ? TONE_BY_ENUM[l.tone] : TONES[i % TONES.length].css, word: l.text };
      });
    return TONES.map((x) => ({ value: x.key, css: x.css, word: x.word() }));
  }, [colorField, colorF, source.entity]);

  // ── saving ──
  const versions = React.useRef(new Map<string, number>());
  const timers = React.useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; patch: Patch }>());
  const bodyOf = (patch: Patch): Record<string, unknown> => {
    const body: Record<string, unknown> = {};
    if (patch.x !== undefined) body[xF] = Math.round(patch.x);
    if (patch.y !== undefined) body[yF] = Math.round(patch.y);
    if (patch.text !== undefined) body[textF] = patch.text;
    if (patch.color !== undefined && colorF) {
      let val: string = patch.color;
      // a colour field keeps #rrggbb: the tone's colour as the page shows it now
      if (colorField?.kind === 'color' && !val.startsWith('#') && rootRef.current) val = hexOf(rootRef.current, TONES.find((x) => x.key === val)?.css ?? val) ?? val;
      body[colorF] = val;
    }
    if (patch.link !== undefined && linkF) body[relFk(linkF)!] = patch.link || null;
    if (patch.group !== undefined && groupF) body[relFk(groupF)!] = patch.group || null;
    return body;
  };
  const commit = async (id: string, patch: Patch, said?: string) => {
    const n = (versions.current.get(id) ?? 0) + 1;
    versions.current.set(id, n);
    const body = bodyOf(patch);
    if (!Object.keys(body).length) return;
    try {
      await api.update(source.entity, id, body);
      if (said) announce(said);
    } catch (err) {
      toast.error(errorMessage(err));
      announce(errorMessage(err));
    } finally {
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      if (versions.current.get(id) === n)
        setDraft((d) => {
          const x = { ...d };
          delete x[id];
          return x;
        });
    }
  };
  const change = (id: string, patch: Patch, said?: string, wait = 0) => {
    setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
    if (!wait) return void commit(id, patch, said);
    const was = timers.current.get(id);
    if (was) clearTimeout(was.timer);
    const merged = { ...was?.patch, ...patch };
    timers.current.set(id, {
      patch: merged,
      timer: setTimeout(() => {
        timers.current.delete(id);
        void commit(id, merged, said);
      }, wait),
    });
  };

  // deleting waits a moment, so it can be undone
  const deletes = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const reallyDelete = async (id: string) => {
    deletes.current.delete(id);
    try {
      await api.remove(source.entity, id);
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setGone((g) => {
        const x = new Set(g);
        x.delete(id);
        return x;
      });
    }
  };
  const removeNote = (n: Note) => {
    if (!canDelete) return;
    setGone((g) => new Set(g).add(n.id));
    setSel(null);
    const next = nearestTo(notes, n, 'right') ?? nearestTo(notes, n, 'down') ?? nearestTo(notes, n, 'left') ?? nearestTo(notes, n, 'up');
    if (next) focusNote(next.id);
    announce(t('el.whiteboard.deleted'));
    deletes.current.set(
      n.id,
      setTimeout(() => void reallyDelete(n.id), 5000),
    );
    toast(t('el.whiteboard.deleted'), {
      duration: 5000,
      action: {
        label: t('el.whiteboard.undo'),
        onClick: () => {
          const timer = deletes.current.get(n.id);
          if (timer) clearTimeout(timer);
          deletes.current.delete(n.id);
          setGone((g) => {
            const x = new Set(g);
            x.delete(n.id);
            return x;
          });
          announce(t('el.whiteboard.restored'));
        },
      },
    });
  };
  React.useEffect(
    () => () => {
      for (const [id, w] of timers.current) {
        clearTimeout(w.timer);
        void commit(id, w.patch);
      }
      for (const [id, timer] of deletes.current) {
        clearTimeout(timer);
        void reallyDelete(id);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ── selection, focus, editing, linking ──
  const [sel, setSel] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<{ id: string; text: string } | null>(null);
  const [linking, setLinking] = React.useState<string | null>(null);
  const [menu, setMenu] = React.useState(false);
  const [wantEdit, setWantEdit] = React.useState<string | null>(null);
  const focusNote = (id: string) =>
    requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      const n = byId.get(id);
      if (n && look !== 'columns') pz.reveal(n);
    });
  // a note just made opens for writing once it arrives
  React.useEffect(() => {
    if (!wantEdit) return;
    const n = byId.get(wantEdit);
    if (!n) return;
    setWantEdit(null);
    setSel(n.id);
    setEditing({ id: n.id, text: n.text });
  }, [wantEdit, byId]);
  const saveText = (n: Note, text: string) => {
    setEditing(null);
    focusNote(n.id);
    if (text === n.text) return;
    change(n.id, { text }, t('el.whiteboard.saved'));
  };

  const descends = (id: string, from: string): boolean => {
    // is `id` below `from` (following links up from id)?
    const seen = new Set<string>();
    for (let cur = byId.get(id); cur && cur.link && !seen.has(cur.id); cur = byId.get(cur.link)) {
      if (cur.link === from) return true;
      seen.add(cur.id);
    }
    return false;
  };
  const linkTo = (src: string, target: string) => {
    setLinking(null);
    const a = byId.get(src);
    const b = byId.get(target);
    if (!a || !b || src === target) return;
    if (descends(target, src)) {
      toast.error(t('el.whiteboard.loop'));
      announce(t('el.whiteboard.loop'));
      return;
    }
    change(src, { link: target }, t('el.whiteboard.linked', { a: short(a.text), b: short(b.text) }));
  };
  const short = (s: string) => (s.length > 32 ? `${s.slice(0, 31)}…` : s) || t('el.whiteboard.untitled');

  const [adding, setAdding] = React.useState(false);
  const addNote = async (at: { x: number; y: number }, extra: Patch = {}) => {
    if (!canCreate) return;
    setAdding(true);
    const tone = extra.color ?? (colorF ? options[hashOf(String(notes.length)) % Math.min(options.length, 4)]?.value : undefined);
    const body = bodyOf({ x: at.x, y: at.y, text: t('el.whiteboard.newNote'), ...(tone ? { color: tone } : {}), ...extra });
    try {
      const made = (await api.create(source.entity, { ...whereDefaults(source), ...body })) as ViewRow | undefined;
      await qc.invalidateQueries({ queryKey: ['view', source.entity] });
      announce(t('el.whiteboard.added'));
      if (made?.id) setWantEdit(String(made.id));
    } catch (err) {
      toast.error(errorMessage(err));
      announce(errorMessage(err));
    } finally {
      setAdding(false);
    }
  };
  const addLinked = (n: Note) => void addNote({ x: n.x + n.w + 72, y: n.y + (look === 'mindmap' ? notes.filter((c) => c.link === n.id).length * (n.h + 20) : 24) }, { link: n.id, color: n.color || undefined });

  // ── tidy (mindmap): roots down the left, each level a column to the right ──
  const tidy = () => {
    const kids = new Map<string, Note[]>();
    const roots: Note[] = [];
    for (const n of notes) {
      if (n.link && byId.has(n.link) && n.link !== n.id) kids.set(n.link, [...(kids.get(n.link) ?? []), n]);
      else roots.push(n);
    }
    const place = new Map<string, { x: number; y: number }>();
    let row = 0;
    const seen = new Set<string>();
    const walk = (n: Note, depth: number): number => {
      seen.add(n.id);
      const children = (kids.get(n.id) ?? []).filter((c) => !seen.has(c.id)).sort((a, b) => a.y - b.y);
      let y: number;
      if (!children.length) y = row++ * (defH + 24);
      else {
        const ys = children.map((c) => walk(c, depth + 1));
        y = (ys[0] + ys[ys.length - 1]) / 2;
      }
      place.set(n.id, { x: depth * (defW + 88), y });
      return y;
    };
    for (const r of roots.sort((a, b) => a.y - b.y)) {
      walk(r, 0);
      row += 0.5;
    }
    // notes caught in a loop of links still get a place
    for (const n of notes) if (!place.has(n.id)) place.set(n.id, { x: 0, y: row++ * (defH + 24) });
    let moved = 0;
    for (const [id, p] of place) {
      const n = byId.get(id)!;
      if (Math.round(n.x) === Math.round(p.x) && Math.round(n.y) === Math.round(p.y)) continue;
      moved++;
      change(id, { x: Math.round(p.x), y: Math.round(p.y) });
    }
    announce(t('el.whiteboard.tidied'));
    pz.setTouched(false);
    if (moved) setFitTick((n) => n + 1);
  };

  // ── canvas (board, mindmap) ──
  const pz = usePanZoom({
    onTap: (target) => {
      const id = (target.closest('[data-note-id]') as HTMLElement | null)?.dataset.noteId;
      if (!id) {
        setSel(null);
        setMenu(false);
        return;
      }
    },
  });
  const bounds = React.useMemo((): PZBox => {
    if (!notes.length) return { x: 0, y: 0, w: 640, h: 360 };
    const x0 = Math.min(...notes.map((n) => n.x)) - 24;
    const y0 = Math.min(...notes.map((n) => n.y)) - 24;
    const x1 = Math.max(...notes.map((n) => n.x + n.w)) + 24;
    const y1 = Math.max(...notes.map((n) => n.y + n.h)) + 24;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }, [notes]);
  const [fitTick, setFitTick] = React.useState(0);
  const fitKey = `${notes.length ? 1 : 0}:${pz.size.w}x${pz.size.h}:${pz.touched}:${fitTick}`;
  React.useEffect(() => {
    if (look !== 'columns' && !pz.touched) pz.fit(bounds, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);
  const doFit = () => {
    pz.fit(bounds, 40);
    pz.setTouched(false);
  };

  const held = React.useRef<{ id: string; sx: number; sy: number; x: number; y: number; moved: boolean; pointer: number } | null>(null);
  const grab = (ev: React.PointerEvent, n: Note) => {
    if ((ev.target as HTMLElement).closest('textarea, button, a')) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.stopPropagation();
    if (linking) {
      linkTo(linking, n.id);
      return;
    }
    setSel(n.id);
    setMenu(false);
    if (!canEdit || editing?.id === n.id) return;
    (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
    held.current = { id: n.id, sx: ev.clientX, sy: ev.clientY, x: n.x, y: n.y, moved: false, pointer: ev.pointerId };
  };
  const drag = (ev: React.PointerEvent) => {
    const h = held.current;
    if (!h || ev.pointerId !== h.pointer) return;
    const k = pz.view.k;
    const dx = (ev.clientX - h.sx) / k;
    const dy = (ev.clientY - h.sy) / k;
    if (!h.moved && Math.hypot(dx * k, dy * k) < 3) return;
    h.moved = true;
    setDraft((d) => ({ ...d, [h.id]: { ...d[h.id], x: Math.round(h.x + dx), y: Math.round(h.y + dy) } }));
  };
  const drop = (ev: React.PointerEvent) => {
    const h = held.current;
    if (!h || ev.pointerId !== h.pointer) return;
    held.current = null;
    const n = byId.get(h.id);
    if (h.moved && n) void commit(h.id, { x: n.x, y: n.y }, t('el.whiteboard.moved'));
  };

  const onNoteKey = (ev: React.KeyboardEvent, n: Note) => {
    if (editing?.id === n.id) return;
    const k = ev.key;
    const dir = k === 'ArrowLeft' ? 'left' : k === 'ArrowRight' ? 'right' : k === 'ArrowUp' ? 'up' : k === 'ArrowDown' ? 'down' : null;
    if (linking) {
      if (k === 'Enter' || k === ' ') linkTo(linking, n.id);
      else if (k === 'Escape') {
        setLinking(null);
        announce(t('el.whiteboard.linkCancelled'));
      } else if (dir) {
        const next = nearestTo(notes, n, dir);
        if (next) focusNote(next.id);
      } else return;
      ev.preventDefault();
      return;
    }
    if (dir && (ev.altKey || !canEdit)) {
      const next = nearestTo(notes, n, dir);
      if (next) focusNote(next.id);
    } else if (dir) {
      const step = ev.shiftKey ? 64 : 16;
      change(n.id, { x: n.x + (dir === 'left' ? -step : dir === 'right' ? step : 0), y: n.y + (dir === 'up' ? -step : dir === 'down' ? step : 0) }, t('el.whiteboard.moved'), 450);
      setSel(n.id);
      pz.reveal({ x: n.x, y: n.y, w: n.w, h: n.h });
    } else if (k === 'Enter' && canEdit) {
      setSel(n.id);
      setEditing({ id: n.id, text: n.text });
    } else if ((k === 'Delete' || k === 'Backspace') && canDelete) removeNote(n);
    else if ((k === 'c' || k === 'C') && canEdit && colorF) {
      setSel(n.id);
      setMenu(true);
    } else if ((k === 'l' || k === 'L') && canEdit && linkF) {
      setLinking(n.id);
      announce(t('el.whiteboard.linkStart'));
    } else if ((k === 'a' || k === 'A' || k === 'Insert') && canCreate && linkF) addLinked(n);
    else if (k === 'Escape') setSel(null);
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  const onRootKey = (ev: React.KeyboardEvent) => {
    if ((ev.target as HTMLElement).closest('textarea, input')) return;
    const k = ev.key;
    if (look !== 'columns' && (k === '+' || k === '=')) pz.zoomAt(1.25);
    else if (look !== 'columns' && (k === '-' || k === '_')) pz.zoomAt(0.8);
    else if (look !== 'columns' && k === '0') doFit();
    else if ((k === 'n' || k === 'N') && canCreate && look !== 'columns') void addNote(snapCentre());
    else if (k === 'Escape' && linking) {
      setLinking(null);
      announce(t('el.whiteboard.linkCancelled'));
    } else if (k === 'Escape' && menu) setMenu(false);
    else return;
    ev.preventDefault();
  };
  const snapCentre = () => {
    const c = pz.centre();
    return { x: Math.round(c.x - defW / 2), y: Math.round(c.y - defH / 2) };
  };

  // ── columns: lanes by group, dragged with the kit's drag ──
  const lanes = React.useMemo(() => {
    if (!groupF) return [{ key: '', name: t('el.whiteboard.notes') }];
    const seen = new Map<string, string>();
    if (groupField?.values) for (const val of groupField.values) seen.set(val, enumLabel(source.entity, groupF, val).text);
    for (const n of notes) if (!seen.has(n.group)) seen.set(n.group, n.group ? (groupField?.type === 'relation' ? String((n.row[groupF] as ViewRow | undefined)?._label ?? n.group) : n.group) : t('el.whiteboard.noGroup'));
    return [...seen.entries()].map(([key, name]) => ({ key, name }));
  }, [groupF, groupField, notes, source.entity]);
  const inLane = (key: string) => notes.filter((n) => n.group === key).sort((a, b) => a.y - b.y || a.x - b.x);
  const dnd = useDrag({
    root: rootRef,
    cols: lanes.map((l) => l.key),
    locate: (id) => {
      const n = byId.get(id);
      return n ? { col: n.group, index: inLane(n.group).indexOf(n) } : undefined;
    },
    count: (col) => inLane(col).length,
    disabled: !canEdit || look !== 'columns',
    onDrop: (id, _from: Spot, to: Spot) => {
      const others = inLane(to.col).filter((n) => n.id !== id);
      const before = others[to.index - 1];
      const after = others[to.index];
      const y = before && after ? (before.y + after.y) / 2 : before ? before.y + 80 : after ? after.y - 80 : 0;
      const lane = lanes.find((l) => l.key === to.col)?.name ?? '';
      change(id, { group: to.col, y: Math.round(y) }, t('el.whiteboard.movedTo', { lane }));
      focusNote(id);
    },
    announce: (what, d) => {
      const lane = lanes.find((l) => l.key === (d.over ?? d.from).col)?.name ?? '';
      announce(what === 'lifted' ? t('el.whiteboard.lifted', { lane }) : what === 'moved' ? t('el.whiteboard.over', { lane, n: (d.over?.index ?? 0) + 1 }) : what === 'cancelled' ? t('el.whiteboard.dropCancelled') : t('el.whiteboard.dropped', { lane }));
    },
  });

  // ── pieces ──
  const selNote = sel ? byId.get(sel) : undefined;
  const swatches = selNote && menu && colorF ? (
    <div role="radiogroup" aria-label={t('el.whiteboard.colour')} data-pz-skip {...part(EL, 'colours', parts, 'flex flex-wrap items-center gap-1 rounded-lg border border-border bg-popover p-1.5 shadow-md')}>
      {options.map((o, i) => {
        const on = selNote.color === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.word}
            title={o.word}
            autoFocus={on || (!options.some((x) => x.value === selNote.color) && i === 0)}
            onClick={() => {
              change(selNote.id, { color: o.value }, t('el.whiteboard.coloured', { colour: o.word }));
              setMenu(false);
              focusNote(selNote.id);
            }}
            onKeyDown={(ev) => {
              const btns = [...(ev.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
              const at = btns.indexOf(ev.currentTarget);
              if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') btns[(at + 1) % btns.length]?.focus();
              else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') btns[(at - 1 + btns.length) % btns.length]?.focus();
              else if (ev.key === 'Escape') {
                setMenu(false);
                focusNote(selNote.id);
              } else return;
              ev.preventDefault();
              ev.stopPropagation();
            }}
            className={cn('size-7 rounded-full border-2 outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'border-foreground' : 'border-transparent')}
            style={{ backgroundColor: `color-mix(in oklab, ${o.css} 55%, var(--card))` }}
          />
        );
      })}
    </div>
  ) : null;

  const btn = 'inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
  const toolbar = (
    <div data-pz-skip role="toolbar" aria-label={t('el.whiteboard.tools')} {...part(EL, 'toolbar', parts, cn('flex flex-wrap items-center gap-1.5', look !== 'columns' && 'pointer-events-auto rounded-lg border border-border bg-card/95 p-1.5 shadow-sm backdrop-blur'))}>
      {canCreate && look !== 'columns' ? (
        <button type="button" disabled={adding} onClick={() => void addNote(snapCentre())} className={btn}>
          <StickyNote aria-hidden className="size-3.5" />
          {t('el.whiteboard.add')}
        </button>
      ) : null}
      {look === 'mindmap' && canEdit && linkF ? (
        <button type="button" onClick={tidy} disabled={!notes.length} className={btn}>
          <ListTree aria-hidden className="size-3.5" />
          {t('el.whiteboard.tidy')}
        </button>
      ) : null}
      {selNote && canEdit ? (
        <>
          {colorF ? (
            <button type="button" aria-expanded={menu} aria-label={t('el.whiteboard.colour')} title={t('el.whiteboard.colour')} onClick={() => setMenu((m) => !m)} className={btn}>
              <Palette aria-hidden className="size-3.5" />
            </button>
          ) : null}
          {linkF ? (
            <>
              <button type="button" aria-pressed={linking === selNote.id} aria-label={t('el.whiteboard.link')} title={t('el.whiteboard.link')} onClick={() => (linking ? setLinking(null) : (setLinking(selNote.id), announce(t('el.whiteboard.linkStart'))))} className={btn}>
                <Link2 aria-hidden className="size-3.5" />
              </button>
              {selNote.link ? (
                <button type="button" aria-label={t('el.whiteboard.unlink')} title={t('el.whiteboard.unlink')} onClick={() => change(selNote.id, { link: '' }, t('el.whiteboard.unlinked'))} className={btn}>
                  <Link2Off aria-hidden className="size-3.5" />
                </button>
              ) : null}
              {canCreate ? (
                <button type="button" aria-label={t('el.whiteboard.addLinked')} title={t('el.whiteboard.addLinked')} onClick={() => addLinked(selNote)} className={btn}>
                  <Waypoints aria-hidden className="size-3.5" />
                </button>
              ) : null}
            </>
          ) : null}
          {canDelete ? (
            <button type="button" aria-label={t('el.whiteboard.delete')} title={t('el.whiteboard.delete')} onClick={() => removeNote(selNote)} className={cn(btn, 'text-danger hover:bg-danger-soft')}>
              <Trash2 aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </>
      ) : null}
      {readOnly ? (
        <span {...part(EL, 'readonly', parts, 'inline-flex items-center gap-1.5 rounded-full ds-pill bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground')}>
          <Lock aria-hidden className="size-3" />
          {t('el.whiteboard.readOnly')}
        </span>
      ) : null}
      {linking ? <span className="text-xs font-medium text-primary">{t('el.whiteboard.linkStart')}</span> : null}
    </div>
  );

  const editor = (n: Note, cls: string) => (
    <textarea
      autoFocus
      aria-label={t('el.whiteboard.text')}
      value={editing?.text ?? ''}
      onChange={(ev) => setEditing({ id: n.id, text: ev.target.value })}
      onFocus={(ev) => ev.currentTarget.select()}
      onBlur={(ev) => saveText(n, ev.currentTarget.value)}
      onPointerDown={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.key === 'Escape') {
          ev.preventDefault();
          setEditing(null);
          focusNote(n.id);
        } else if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          saveText(n, ev.currentTarget.value);
        }
      }}
      className={cn('w-full resize-none bg-transparent outline-none placeholder:text-muted-foreground', cls)}
    />
  );

  const noteEl = (n: Note, depth = 0) => {
    const c = colourOf(n);
    const isSel = sel === n.id;
    const isEditing = editing?.id === n.id;
    const tilt = look === 'board' ? ((hashOf(n.id) % 5) - 2) * 0.6 : 0;
    const root = look === 'mindmap' && depth === 0;
    const words = [n.text || t('el.whiteboard.untitled'), n.link && byId.get(n.link) ? t('el.whiteboard.linkedTo', { b: short(byId.get(n.link)!.text) }) : ''].filter(Boolean).join('. ');
    return (
      <div
        key={n.id}
        data-note-id={n.id}
        role="group"
        tabIndex={0}
        aria-roledescription={t('el.whiteboard.note')}
        aria-label={words}
        aria-describedby={hintId}
        onPointerDown={(ev) => grab(ev, n)}
        onDoubleClick={(ev) => {
          ev.stopPropagation();
          if (canEdit) setEditing({ id: n.id, text: n.text });
        }}
        onFocus={(ev) => ev.target === ev.currentTarget && setSel(n.id)}
        onKeyDown={(ev) => onNoteKey(ev, n)}
        {...part(
          EL,
          'note',
          parts,
          cn(
            'absolute flex outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            look === 'board' ? 'flex-col rounded-sm p-3 shadow-md' : root ? 'items-center rounded-2xl px-4 py-2 shadow-sm' : 'items-center gap-2 rounded-xl border px-3 py-2 shadow-sm',
            canEdit && !isEditing ? 'cursor-grab active:cursor-grabbing' : '',
            linking && linking !== n.id && 'cursor-crosshair',
            isSel && 'ring-2 ring-[var(--sel,var(--foreground))]',
            'motion-safe:transition-shadow',
          ),
          isEditing ? 'editing' : isSel ? 'selected' : undefined,
        )}
        style={{
          left: n.x,
          top: n.y,
          width: n.w,
          ...(look === 'board' ? { height: n.h, transform: `rotate(${tilt}deg)` } : { minHeight: n.h }),
          ...(root
            ? { backgroundColor: 'var(--sel,var(--foreground))', color: 'var(--sel-fg,var(--background))' }
            : look === 'board'
              ? { backgroundColor: `color-mix(in oklab, ${c} 24%, var(--card))`, color: 'var(--card-foreground)' }
              : { backgroundColor: 'var(--card)', borderColor: `color-mix(in oklab, ${c} 55%, var(--border))`, color: 'var(--card-foreground)' }),
        }}
      >
        {look === 'mindmap' && !root ? <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c }} /> : null}
        {isEditing ? (
          editor(n, look === 'board' ? 'h-full text-sm leading-snug' : 'min-h-10 text-sm')
        ) : (
          <p {...part(EL, 'text', parts, cn('min-w-0 whitespace-pre-wrap break-words', look === 'board' ? 'line-clamp-6 text-sm leading-snug' : cn('line-clamp-2', root ? 'text-base font-semibold' : 'text-sm font-medium'), !n.text && 'italic opacity-60'))}>{n.text || t('el.whiteboard.untitled')}</p>
        )}
      </div>
    );
  };

  // depth of each note in the mind map (roots at 0)
  const depthOf = React.useCallback(
    (n: Note) => {
      let d = 0;
      const seen = new Set<string>();
      for (let cur: Note | undefined = n; cur?.link && byId.has(cur.link) && !seen.has(cur.id); cur = byId.get(cur.link)) {
        seen.add(cur.id);
        d++;
      }
      return d;
    },
    [byId],
  );

  const links = linkF
    ? notes
        .filter((n) => n.link && byId.has(n.link) && n.link !== n.id)
        .map((n) => {
          const p = byId.get(n.link)!;
          let d: string;
          if (look === 'mindmap') {
            const fromRight = n.cx >= p.cx;
            const x1 = fromRight ? p.x + p.w : p.x;
            const y1 = p.cy;
            const x2 = fromRight ? n.x : n.x + n.w;
            const y2 = n.cy;
            const dx = Math.max(40, Math.abs(x2 - x1) / 2) * (fromRight ? 1 : -1);
            d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
          } else {
            const mx = (p.cx + n.cx) / 2;
            const my = (p.cy + n.cy) / 2 - Math.abs(p.cx - n.cx) * 0.15;
            d = `M ${p.cx} ${p.cy} Q ${mx} ${my} ${n.cx} ${n.cy}`;
          }
          return <path key={`l-${n.id}`} d={d} fill="none" {...part(EL, 'link', parts, look === 'mindmap' ? 'stroke-muted-foreground/60' : 'stroke-foreground/35')} strokeWidth={look === 'mindmap' ? 2 : 1.75} strokeDasharray={look === 'board' ? '6 5' : undefined} strokeLinecap="round" />;
        })
    : null;

  const hint = (
    <>
      <p id={hintId} className="sr-only">
        {look === 'columns' ? t('el.whiteboard.hintColumns') : canEdit ? t('el.whiteboard.hint') : t('el.whiteboard.hintRead')}
      </p>
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
    </>
  );
  const sizedH = heightOf(height, 'h-[30rem]');
  const loading = list.loading;
  const failed = !!list.error;
  const empty = !loading && !failed && !notes.length;
  const status = loading ? (
    <div role="status" aria-label={t('el.whiteboard.loading')} className={cn('grid grid-cols-2 gap-4 p-8 sm:grid-cols-4 motion-safe:animate-pulse', look !== 'columns' && 'absolute inset-0 content-center')}>
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className={cn('bg-muted', look === 'mindmap' ? 'h-12 rounded-2xl' : 'h-24 rounded-md')} />
      ))}
    </div>
  ) : failed ? (
    <div role="alert" {...part(EL, 'error', parts, cn('mx-auto max-w-sm rounded-lg border border-border bg-card p-4 text-center text-sm text-foreground shadow-sm', look !== 'columns' && 'absolute inset-x-4 top-1/2 -translate-y-1/2'))}>
      <p className="font-medium">{t('el.whiteboard.error')}</p>
      <p className="mt-1 text-xs text-muted-foreground">{errorMessage(list.error)}</p>
    </div>
  ) : empty ? (
    <div {...part(EL, 'empty', parts, cn('mx-auto max-w-sm rounded-lg border border-dashed border-border bg-card/90 p-5 text-center text-sm text-muted-foreground', look !== 'columns' && 'pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2'))}>
      <p className="font-medium text-foreground">{t('el.whiteboard.empty')}</p>
      {canCreate ? <p className="mt-1">{look === 'columns' ? t('el.whiteboard.emptyLane') : t('el.whiteboard.emptyHint')}</p> : null}
    </div>
  ) : null;

  if (look === 'columns') {
    const over = dnd.drag?.over;
    return (
      <div ref={rootRef} data-variant={look} onKeyDown={onRootKey} {...part(EL, 'root', parts, cn('grid min-w-0 gap-3', className))} data-studio={studio}>
        <div className="flex flex-wrap items-center justify-between gap-2">{toolbar}</div>
        {swatches}
        {status && (loading || failed) ? status : (
          <div {...part(EL, 'lanes', parts, 'flex snap-x gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]')}>
            {lanes.map((l) => {
              const mine = inLane(l.key);
              const hot = over?.col === l.key && dnd.drag?.from.col !== l.key;
              return (
                <section key={l.key || '-'} aria-label={l.name} {...part(EL, 'lane', parts, cn('flex w-[min(18rem,85vw)] shrink-0 snap-start flex-col gap-2 rounded-lg bg-muted/50 p-2', hot && 'ring-2 ring-[var(--sel,var(--foreground))]'))}>
                  <h3 {...part(EL, 'laneTitle', parts, 'flex items-center justify-between px-1.5 pt-1 text-sm font-semibold text-foreground')}>
                    {l.name}
                    <span className="text-xs font-medium tabular-nums text-muted-foreground">{mine.length}</span>
                  </h3>
                  <ul role="list" data-drop data-drop-col={l.key} className="grid min-h-16 content-start gap-2">
                    {mine.map((n) => {
                      const c = colourOf(n);
                      const isEditing = editing?.id === n.id;
                      const held = dnd.drag?.id === n.id;
                      return (
                        <li
                          key={n.id}
                          data-drag-id={n.id}
                          data-note-id={n.id}
                          tabIndex={0}
                          aria-roledescription={t('el.whiteboard.note')}
                          aria-label={n.text || t('el.whiteboard.untitled')}
                          aria-describedby={hintId}
                          aria-grabbed={held || undefined}
                          onPointerDown={(ev) => {
                            setSel(n.id);
                            if (!isEditing) dnd.pointerDown(n.id, ev);
                          }}
                          onDoubleClick={() => canEdit && setEditing({ id: n.id, text: n.text })}
                          onFocus={(ev) => ev.target === ev.currentTarget && setSel(n.id)}
                          onKeyDown={(ev) => {
                            if (isEditing) return;
                            if (dnd.keyDown(n.id, ev)) return;
                            const k = ev.key;
                            const li = lanes.findIndex((x) => x.key === l.key);
                            const at = mine.indexOf(n);
                            if (k === 'ArrowDown' || k === 'ArrowUp') {
                              const next = mine[at + (k === 'ArrowDown' ? 1 : -1)];
                              if (next) focusNote(next.id);
                            } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
                              for (let j = li + (k === 'ArrowRight' ? 1 : -1); j >= 0 && j < lanes.length; j += k === 'ArrowRight' ? 1 : -1) {
                                const there = inLane(lanes[j].key);
                                if (there.length) {
                                  focusNote(there[Math.min(at, there.length - 1)].id);
                                  break;
                                }
                              }
                            } else if (k === 'Enter' && canEdit) setEditing({ id: n.id, text: n.text });
                            else if ((k === 'Delete' || k === 'Backspace') && canDelete) removeNote(n);
                            else if ((k === 'c' || k === 'C') && canEdit && colorF) {
                              setSel(n.id);
                              setMenu(true);
                            } else return;
                            ev.preventDefault();
                          }}
                          {...part(
                            EL,
                            'note',
                            parts,
                            cn(
                              'relative flex min-h-[var(--ds-row,3rem)] gap-2.5 rounded-lg border border-border bg-card p-2.5 text-sm text-card-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              canEdit && 'cursor-grab',
                              sel === n.id && 'ring-2 ring-[var(--sel,var(--foreground))]',
                              held && 'opacity-60',
                            ),
                            isEditing ? 'editing' : held ? 'held' : undefined,
                          )}
                        >
                          <span aria-hidden className="w-1 shrink-0 self-stretch rounded-full" style={{ backgroundColor: c }} />
                          {isEditing ? editor(n, 'min-h-16 text-sm') : <p {...part(EL, 'text', parts, cn('min-w-0 flex-1 whitespace-pre-wrap break-words', !n.text && 'italic text-muted-foreground'))}>{n.text || t('el.whiteboard.untitled')}</p>}
                        </li>
                      );
                    })}
                  </ul>
                  {canCreate ? (
                    <button
                      type="button"
                      disabled={adding}
                      onClick={() => void addNote({ x: 0, y: (mine[mine.length - 1]?.y ?? 0) + 80 }, { group: l.key })}
                      {...part(EL, 'add', parts, 'inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50')}
                    >
                      <Plus aria-hidden className="size-4" />
                      {t('el.whiteboard.addTo', { lane: l.name })}
                    </button>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
        {empty ? status : null}
        {hint}
      </div>
    );
  }

  const k = pz.view.k;
  const dots = look === 'board';
  return (
    <div ref={rootRef} data-variant={look} onKeyDown={onRootKey} {...part(EL, 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      <div
        ref={pz.ref}
        {...pz.handlers}
        onPointerMove={(ev) => {
          drag(ev);
          pz.handlers.onPointerMove(ev);
        }}
        onPointerUp={(ev) => {
          drop(ev);
          pz.handlers.onPointerUp(ev);
        }}
        onDoubleClick={(ev) => {
          if ((ev.target as HTMLElement).closest('[data-note-id],[data-pz-skip]') || !canCreate) return;
          const at = pz.toWorld(ev.clientX, ev.clientY);
          void addNote({ x: Math.round(at.x - defW / 2), y: Math.round(at.y - defH / 2) });
        }}
        style={{
          ...sizedH.style,
          ...(dots ? { backgroundImage: 'radial-gradient(circle, var(--border) 1.2px, transparent 1.6px)', backgroundSize: `${24 * k}px ${24 * k}px`, backgroundPosition: `${pz.view.x}px ${pz.view.y}px` } : {}),
        }}
        {...part(EL, 'canvas', parts, cn('relative isolate min-w-0 touch-none select-none overflow-hidden rounded-lg border border-border', sizedH.cls, dots ? 'bg-muted/40' : 'bg-card'), loading ? 'loading' : failed ? 'error' : empty ? 'empty' : undefined)}
      >
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${pz.view.x}px, ${pz.view.y}px) scale(${k})` }}>
          <svg aria-hidden className="pointer-events-none absolute left-0 top-0 overflow-visible" width={1} height={1}>
            {links}
          </svg>
          {notes.map((n) => noteEl(n, look === 'mindmap' ? depthOf(n) : 0))}
        </div>
        {status}
        <div className={cn('pointer-events-none absolute inset-x-3 z-20 flex flex-wrap items-start justify-between gap-2', look === 'mindmap' ? 'bottom-3 items-end' : 'top-3')}>
          <div className="grid gap-1.5 [&>*]:pointer-events-auto">
            {toolbar}
            {swatches}
          </div>
          <ZoomBar el={EL} parts={parts} onIn={() => pz.zoomAt(1.25)} onOut={() => pz.zoomAt(0.8)} onFit={doFit} className="pointer-events-auto" />
        </div>
      </div>
      {hint}
    </div>
  );
}
