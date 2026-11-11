'use client';

/**
 * Kit element `map`: places on a real map, with no key and no map library — OpenStreetMap's raster tiles (credited),
 * toned down for the light theme and inverted for the dark one, placed by Web-Mercator arithmetic.
 *
 * - pins: a price pill or a dot; nearby pins cluster, and a cluster zooms in on its places;
 * - the chosen pin opens a card (photo, title, line, label) linking to the place;
 * - hovering a list card that links to a place lifts its pin (matched by the link, so nothing to configure);
 * - drag or arrow keys pan, + / − / double-click / ctrl+wheel zoom;
 * - "search as I move the map" writes the visible box into the page's query (the declared lat/lng filters);
 * - in a form it can pick a spot instead: the pin stays in the middle, the map moves under it, the middle is the value;
 * - it loads its tiles only once it scrolls into view;
 * - `live` re-reads the places every few seconds and a pin glides to its new spot; the `trip` variant draws a pick-up, a
 *   drop-off, the line between them and a vehicle turned to its heading (row field `kind`: pickup, dropoff or provider).
 */
import * as React from 'react';
import { LocateFixedIcon, MapPinIcon, MinusIcon, NavigationIcon, PlusIcon, XIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { numOf, part, type ElBase, type ElForm } from './el-kit';
import { imageUrl } from './image';
import { SPEC } from './spec';
import { t, tn } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

const TILE = 256;
/** text-lint-ignore: the tile provider's required credit (a name, never translated) */
const CREDITS = [{ text: '© OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' }];
const tileUrl = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
/**
 * The tiles toned to sit inside any design: quieter in light, inverted (roads stay readable) in dark. Plain CSS
 * (the dark variant), so the server's HTML and the browser's agree whatever the theme.
 */
const TILE_TONE = '[filter:grayscale(.35)_saturate(.85)_contrast(.92)_brightness(1.04)] dark:[filter:invert(1)_hue-rotate(180deg)_grayscale(.4)_brightness(.88)_contrast(.9)]';

/** Web Mercator: degrees → world pixels at zoom z, and back. */
function project(lat: number, lng: number, z: number): { x: number; y: number } {
  const s = TILE * 2 ** z;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return { x: ((lng + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
}
function unproject(x: number, y: number, z: number): { lat: number; lng: number } {
  const s = TILE * 2 ** z;
  const lng = (x / s) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / s;
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng };
}

/** Great-circle distance in km. */
function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

interface Pick {
  lat: string;
  lng: string;
  by?: unknown;
  starts?: { value: string; lat: number; lng: number }[];
  /** Known places to jump to: choosing one moves the pin and fills the address. */
  places?: ViewQuery;
  address?: string;
}

/** A search box over the app's known places, on top of a picking map. */
function PlaceSearch({ source, parts, onChoose }: { source: ViewQuery; parts: ElBase['parts']; onChoose: (place: ViewRow) => void }) {
  const list = useViewList(source);
  const [text, setText] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const id = React.useId();
  const needle = text.trim().toLowerCase();
  const rows = list.rows.filter((r) => !needle || `${r.name ?? ''} ${r.address ?? ''}`.toLowerCase().includes(needle)).slice(0, 6);
  const choose = (r: ViewRow) => {
    setText(String(r.name ?? ''));
    setOpen(false);
    onChoose(r);
  };
  return (
    <div {...part('map', 'places', parts, 'absolute inset-x-3 top-3 z-30 sm:end-16 sm:w-80 sm:inset-x-auto sm:start-3')}>
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={open && rows[active] ? `${id}-${active}` : undefined}
        value={text}
        placeholder={t('el.map.placesSearch')}
        aria-label={t('el.map.placesSearch')}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((n) => Math.min(rows.length - 1, n + 1));
          else if (e.key === 'ArrowUp') setActive((n) => Math.max(0, n - 1));
          else if (e.key === 'Enter' && rows[active]) choose(rows[active]);
          else if (e.key === 'Escape') setOpen(false);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
        className="h-11 w-full rounded-xl bg-card px-3.5 text-sm text-foreground shadow-md outline-none ring-1 ring-border focus-visible:ring-2 focus-visible:ring-ring"
      />
      {open && rows.length ? (
        <ul id={id} role="listbox" className="mt-1.5 max-h-60 overflow-auto rounded-xl bg-card py-1 shadow-xl ring-1 ring-border">
          {rows.map((r, i) => (
            <li
              key={String(r.id)}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(r);
              }}
              className={cn('cursor-pointer px-3.5 py-2 text-sm', i === active && 'bg-muted')}
            >
              <span className="block truncate font-medium text-foreground">{String(r.name ?? '')}</span>
              <span className="block truncate text-xs text-muted-foreground">{String(r.address ?? '')}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface Place {
  id: string;
  lat: number;
  lng: number;
  row: ViewRow;
}

function fitZoom(places: Place[], w: number, h: number, single: number): { z: number; center: { lat: number; lng: number } } {
  if (!places.length) return { z: 2, center: { lat: 20, lng: 0 } };
  if (places.length === 1) return { z: single, center: { lat: places[0].lat, lng: places[0].lng } };
  const lats = places.map((p) => p.lat);
  const lngs = places.map((p) => p.lng);
  const box = { n: Math.max(...lats), s: Math.min(...lats), e: Math.max(...lngs), w: Math.min(...lngs) };
  let z = 16;
  for (; z > 1; z--) {
    const a = project(box.n, box.w, z);
    const b = project(box.s, box.e, z);
    if (Math.abs(b.x - a.x) < w - 96 && Math.abs(b.y - a.y) < h - 96) break;
  }
  return { z, center: { lat: (box.n + box.s) / 2, lng: (box.e + box.w) / 2 } };
}

export function ElMap({
  form,
  source,
  points,
  lat: latField = '',
  lng: lngField = '',
  scale: scaleProp,
  label,
  title,
  subtitle,
  image,
  to,
  zoom: singleZoom = 13,
  bounds,
  cluster,
  height = 'h-80',
  pick,
  live,
  heading: headingField,
  route: routeProp,
  ends,
  variant: variantProp,
  parts,
  className,
}: ElBase &
  ElForm & {
  source?: ViewQuery;
  points?: unknown;
  lat?: string;
  lng?: string;
  scale?: number;
  label?: (r: ViewRow) => string;
  title?: (r: ViewRow) => string;
  subtitle?: (r: ViewRow) => string;
  image?: (r: ViewRow) => unknown;
  to?: (r: ViewRow) => string;
  zoom?: number;
  bounds?: { minLat: string; maxLat: string; minLng: string; maxLng: string };
  cluster?: boolean;
  height?: string;
  pick?: Pick;
  live?: number;
  heading?: string;
  route?: boolean;
  ends?: { pickup: [string, string]; dropoff: [string, string] };
}) {
  // places are stored as whole numbers, degrees × 1,000,000, unless the page says otherwise
  const scale = scaleProp ?? (ends ? 1_000_000 : 1);
  // rows that are trips draw as a pick-up and a drop-off joined by a line, unless said otherwise
  const variant = variantProp ?? (ends ? 'trip' : 'price');
  const route = routeProp ?? !!ends;
  const box = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const list = useViewList(source ? { ...source, ...(live ? { live } : {}) } : null);
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const places: Place[] = React.useMemo(() => {
    const rows: ViewRow[] = source ? list.rows : Array.isArray(points) ? (points as ViewRow[]) : points && typeof points === 'object' ? [points as ViewRow] : [];
    const spots: Place[] = ends
      ? rows.flatMap((r, i) =>
          (['pickup', 'dropoff'] as const).map((kind) => ({
            id: `${r.id ?? i}:${kind}`,
            lat: numOf(r[ends[kind][0]], Number.NaN) / scale,
            lng: numOf(r[ends[kind][1]], Number.NaN) / scale,
            row: { ...r, kind, trip: String(r.id ?? i) },
          })),
        )
      : rows.map((r, i) => ({ id: String(r.id ?? i), lat: numOf(r[latField], Number.NaN) / scale, lng: numOf(r[lngField], Number.NaN) / scale, row: r }));
    return spots.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 85);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, list.rows, points, latField, lngField, scale, JSON.stringify(ends)]);
  const [camera, setCamera] = React.useState<{ z: number; center: { lat: number; lng: number } } | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [lifted, setLifted] = React.useState<string | null>(null);
  const [follow, setFollow] = React.useState(true);
  const userMoved = React.useRef(false);
  const drag = React.useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  // lazy: tiles load only once the map is on screen
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: '200px' });
    io.observe(el);
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => (io.disconnect(), ro.disconnect());
  }, []);
  // fit the places when they change, unless the visitor moved the map (search-as-you-move keeps their view)
  const key = places.map((p) => p.id).join(',');
  React.useEffect(() => {
    if (pick || !size.w || (userMoved.current && bounds)) return;
    setCamera(fitZoom(places, size.w, size.h, singleZoom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size.w, size.h]);
  // a live map keeps what it's following in view, until the viewer takes over
  const liveSpots = live ? places.map((p) => `${p.lat},${p.lng}`).join('|') : '';
  React.useEffect(() => {
    if (!live || !size.w || userMoved.current || !camera) return;
    const z = camera.z;
    const mid = project(camera.center.lat, camera.center.lng, z);
    const gone = places.some((p) => {
      const at = project(p.lat, p.lng, z);
      return Math.abs(at.x - mid.x) > size.w / 2 - 32 || Math.abs(at.y - mid.y) > size.h / 2 - 32;
    });
    if (gone) setCamera(fitZoom(places, size.w, size.h, singleZoom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSpots]);

  // hovering a card that links to a place lifts its pin
  const hrefs = React.useMemo(() => new Map(places.map((p) => [to?.(p.row), p.id] as const).filter(([h]) => !!h)), [places, to]);
  React.useEffect(() => {
    if (!hrefs.size) return;
    const over = (e: Event) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      const id = a ? hrefs.get(a.getAttribute('href')!.split('?')[0]) ?? hrefs.get(a.getAttribute('href')!) : undefined;
      setLifted(id ?? null);
    };
    document.addEventListener('mouseover', over);
    document.addEventListener('focusin', over);
    return () => (document.removeEventListener('mouseover', over), document.removeEventListener('focusin', over));
  }, [hrefs]);

  // the world fills the box: no zoom so far out that it shows above the poles, and the centre stays inside it
  const minZ = size.h ? Math.max(2, Math.ceil(Math.log2(size.h / TILE))) : 2;
  const raw = camera ?? fitZoom(places, size.w || 600, size.h || 320, singleZoom);
  const camZ = Math.max(minZ, raw.z);
  const worldPx = TILE * 2 ** camZ;
  const rawC = project(raw.center.lat, raw.center.lng, camZ);
  const cy = Math.min(Math.max(rawC.y, size.h / 2), worldPx - size.h / 2);
  const cam = { z: camZ, center: unproject(rawC.x, cy, camZ) };
  const c = { x: rawC.x, y: cy };
  const origin = { x: c.x - size.w / 2, y: c.y - size.h / 2 };
  const moveTo = (z: number, center: { lat: number; lng: number }, byUser = true) => {
    const nz = Math.max(minZ, Math.min(18, z));
    setCamera({ z: nz, center });
    if (byUser) userMoved.current = true;
  };
  const writeBounds = React.useCallback(() => {
    if (!bounds || !follow || !size.w || !userMoved.current) return;
    const nw = unproject(origin.x, origin.y, cam.z);
    const se = unproject(origin.x + size.w, origin.y + size.h, cam.z);
    const q = new URLSearchParams(search.toString());
    q.set(bounds.minLat, String(Math.round(se.lat * scale)));
    q.set(bounds.maxLat, String(Math.round(nw.lat * scale)));
    q.set(bounds.minLng, String(Math.round(nw.lng * scale)));
    q.set(bounds.maxLng, String(Math.round(se.lng * scale)));
    q.delete('page');
    router.replace(`${pathname}?${q}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds, follow, size.w, size.h, cam.z, origin.x, origin.y]);
  // write the box a moment after the map stops moving
  React.useEffect(() => {
    if (!userMoved.current || !bounds) return;
    const timer = setTimeout(writeBounds, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  const zoomBy = (d: number, at?: { x: number; y: number }) => {
    const nz = Math.max(minZ, Math.min(18, cam.z + d));
    if (nz === cam.z) return;
    // keep the point under the cursor in place
    const px = at ?? { x: size.w / 2, y: size.h / 2 };
    const world = unproject(origin.x + px.x, origin.y + px.y, cam.z);
    const after = project(world.lat, world.lng, nz);
    const centerPx = { x: after.x - px.x + size.w / 2, y: after.y - px.y + size.h / 2 };
    moveTo(nz, unproject(centerPx.x, centerPx.y, nz));
  };
  const panBy = (dx: number, dy: number) => moveTo(cam.z, unproject(c.x + dx, c.y + dy, cam.z));

  // picking a spot: the form holds the pin (×scale); it starts where it was put, or where `by` says
  const start = pick?.starts?.find((s) => s.value === String(pick.by ?? ''));
  const putPin = (at: { lat: number; lng: number }) => {
    if (!pick || !form) return;
    form.set(pick.lat, Math.round(at.lat * scale));
    form.set(pick.lng, Math.round(at.lng * scale));
  };
  React.useEffect(() => {
    if (!pick || !form || !size.w) return;
    const lat = numOf(form.values[pick.lat], Number.NaN) / scale;
    const lng = numOf(form.values[pick.lng], Number.NaN) / scale;
    const here = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined;
    // another area was chosen since the pin was put (far away): start over at that area's spot
    const go = start && (!here || kmBetween(here, start) > 50) ? { lat: start.lat, lng: start.lng } : here;
    // nowhere to start: the city of the app's time zone, rather than the whole world
    const city = !go && !camera ? SPEC.app.center : undefined;
    if (city) setCamera({ z: 11, center: { lat: city[0], lng: city[1] } });
    // the pin stays where it was put (and the zoom as it was) unless it starts somewhere new
    if (!go || (go === here && camera)) return;
    setCamera({ z: singleZoom, center: go });
    if (go !== here) putPin(go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!pick, size.w > 0, start?.value]);
  // the middle goes into the form a moment after the map stops moving
  React.useEffect(() => {
    if (!pick || !userMoved.current) return;
    const timer = setTimeout(() => putPin(cam.center), 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  // the browser proof can't drag a map: it says where the pin goes (values as the form holds them)
  React.useEffect(() => {
    const el = box.current;
    if (!el || !pick) return;
    const onSet = (e: Event) => {
      const d = (e as CustomEvent<{ lat: number; lng: number }>).detail;
      const at = { lat: d.lat / scale, lng: d.lng / scale };
      setCamera({ z: singleZoom, center: at });
      putPin(at);
    };
    el.addEventListener('cc-set', onSet);
    return () => el.removeEventListener('cc-set', onSet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!pick, scale, singleZoom]);

  // tiles on screen
  const tiles: { x: number; y: number; left: number; top: number }[] = [];
  if (visible && size.w) {
    const n = 2 ** cam.z;
    for (let ty = Math.floor(origin.y / TILE); ty <= Math.floor((origin.y + size.h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(origin.x / TILE); tx <= Math.floor((origin.x + size.w) / TILE); tx++) {
        tiles.push({ x: ((tx % n) + n) % n, y: ty, left: tx * TILE - origin.x, top: ty * TILE - origin.y });
      }
    }
  }
  // pins; when asked, those closer than a pin's reach join one cluster (greedy, by distance — no grid seams)
  const pins = places.map((p) => {
    const w = project(p.lat, p.lng, cam.z);
    return { ...p, px: w.x - origin.x, py: w.y - origin.y };
  });
  const groups: { id: string; px: number; py: number; members: typeof pins }[] = [];
  if (cluster && cam.z < 15) {
    const REACH = variant === 'dot' ? 28 : 64;
    for (const p of pins) {
      const near = groups.find((g) => Math.hypot(g.px - p.px, g.py - p.py) < REACH);
      if (near) {
        near.members.push(p);
        near.px = near.members.reduce((s, m) => s + m.px, 0) / near.members.length;
        near.py = near.members.reduce((s, m) => s + m.py, 0) / near.members.length;
        near.id = near.members.map((m) => m.id).join('+');
      } else groups.push({ id: p.id, px: p.px, py: p.py, members: [p] });
    }
  } else for (const p of pins) groups.push({ id: p.id, px: p.px, py: p.py, members: [p] });

  const chosen = pins.find((p) => p.id === selected);
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('[data-part="pin"],a,button,input')) return;
    const k = e.key;
    if (k === 'ArrowLeft') panBy(-80, 0);
    else if (k === 'ArrowRight') panBy(80, 0);
    else if (k === 'ArrowUp') panBy(0, -80);
    else if (k === 'ArrowDown') panBy(0, 80);
    else if (k === '+' || k === '=') zoomBy(1);
    else if (k === '-') zoomBy(-1);
    else if (k === 'Escape') setSelected(null);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={box}
      role="region"
      aria-label={pick ? t('el.map.pickLabel') : t('el.map.label')}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-part="pin"],[data-part="card"],[data-part="zoom"],[data-part="search"]')) return;
        drag.current = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        moveTo(cam.z, unproject(d.cx - (e.clientX - d.x), d.cy - (e.clientY - d.y), cam.z));
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (d && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 4) setSelected(null);
      }}
      onDoubleClick={(e) => {
        const r = box.current!.getBoundingClientRect();
        zoomBy(1, { x: e.clientX - r.left, y: e.clientY - r.top });
      }}
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const r = box.current!.getBoundingClientRect();
        zoomBy(e.deltaY < 0 ? 1 : -1, { x: e.clientX - r.left, y: e.clientY - r.top });
      }}
      data-cc-pick={pick ? `${pick.lat},${pick.lng}` : undefined}
      {...part('map', 'root', parts, cn('relative isolate touch-none select-none overflow-hidden rounded-2xl bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring', height, className))}
    >
      <div aria-hidden {...part('map', 'tiles', parts, cn('absolute inset-0', TILE_TONE))}>
        {tiles.map((tl) => (
          <img key={`${cam.z}/${tl.x}/${tl.y}/${tl.left}`} src={tileUrl(cam.z, tl.x, tl.y)} alt="" draggable={false} className="absolute size-64 max-w-none" style={{ left: tl.left, top: tl.top }} />
        ))}
      </div>
      {route && (() => {
        // one line for each trip (rows that name their `trip`), else from the first pick-up to the first drop-off
        const trips = [...new Set(pins.map((p) => String(p.row.trip ?? '')))];
        const lines = trips
          .map((trip) => {
            const mine = pins.filter((p) => String(p.row.trip ?? '') === trip);
            return { from: mine.find((p) => p.row.kind === 'pickup'), to: mine.find((p) => p.row.kind === 'dropoff') };
          })
          .filter((l) => l.from && l.to);
        if (!lines.length) return null;
        return (
          <svg aria-hidden {...part('map', 'route', parts, 'pointer-events-none absolute inset-0 z-[5] text-primary')} width={size.w} height={size.h}>
            {lines.map((l) => (
              <line key={`${l.from!.id}-${l.to!.id}`} x1={l.from!.px} y1={l.from!.py} x2={l.to!.px} y2={l.to!.py} stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeDasharray="1 8" />
            ))}
          </svg>
        );
      })()}
      {groups.map((g) => {
        if (g.px < -40 || g.py < -40 || g.px > size.w + 40 || g.py > size.h + 40) return null;
        if (g.members.length > 1) {
          return (
            <button
              key={`c-${g.id}`}
              type="button"
              onClick={() => {
                const fz = fitZoom(g.members, size.w, size.h, singleZoom);
                moveTo(Math.max(fz.z, cam.z + 1), fz.center);
              }}
              aria-label={tn('el.map.cluster', g.members.length)}
              {...part('map', 'cluster', parts, 'absolute z-10 inline-flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background shadow-md ring-4 ring-background/70 transition-transform hover:scale-110')}
              style={{ left: g.px, top: g.py }}
            >
              {g.members.length}
            </button>
          );
        }
        const p = g.members[0];
        const on = p.id === selected || p.id === lifted;
        const text = label?.(p.row) ?? '';
        if (variant === 'trip') {
          const kind = String(p.row.kind ?? '');
          const turn = numOf(headingField ? p.row[headingField] : undefined, 0);
          return (
            <span
              key={p.id}
              role="img"
              aria-label={[text, title?.(p.row)].filter(Boolean).join(', ') || t('el.map.place')}
              {...part('map', 'pin', parts, cn('absolute z-10 -translate-x-1/2 -translate-y-1/2', live && 'motion-safe:transition-[left,top] motion-safe:duration-[1900ms] motion-safe:ease-linear'), kind)}
              style={{ left: p.px, top: p.py }}
            >
              {kind === 'provider' ? (
                <span className="flex size-10 items-center justify-center rounded-full bg-foreground text-background shadow-lg ring-4 ring-background/70">
                  <NavigationIcon aria-hidden className="size-5 fill-current motion-safe:transition-transform motion-safe:duration-700" style={{ transform: `rotate(${turn - 45}deg)` }} />
                </span>
              ) : kind === 'dropoff' ? (
                <span className="block size-4 rounded-sm bg-foreground shadow-md ring-[3px] ring-background" />
              ) : (
                <span className="block size-4 rounded-full bg-primary shadow-md ring-[3px] ring-background" />
              )}
            </span>
          );
        }
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => setSelected(p.id === selected ? null : p.id)}
            aria-label={[text, title?.(p.row)].filter(Boolean).join(', ') || t('el.map.place')}
            aria-expanded={p.id === selected}
            {...part(
              'map',
              'pin',
              parts,
              cn(
                'absolute -translate-x-1/2 -translate-y-1/2 outline-none transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-ring',
                variant === 'dot'
                  ? cn('size-5 rounded-full border-[3px] border-background shadow-lg ring-[10px] ring-primary/20', on ? 'scale-125 bg-foreground' : 'bg-primary')
                  : cn('rounded-full ds-shape px-2.5 py-1 text-[13px] font-semibold tabular-nums shadow-md ring-1 ring-foreground/10', on ? 'z-20 scale-110 bg-foreground text-background' : 'bg-card text-foreground hover:scale-105'),
              ),
              on ? 'active' : undefined,
            )}
            style={{ left: p.px, top: p.py }}
          >
            {variant === 'dot' ? null : text}
          </button>
        );
      })}
      {chosen && (title || image) ? (
        <div
          {...part(
            'map',
            'card',
            parts,
            'absolute inset-x-3 bottom-3 z-30 overflow-hidden rounded-2xl bg-card shadow-xl ring-1 ring-border sm:inset-x-auto sm:bottom-auto sm:w-72 sm:-translate-x-1/2 sm:-translate-y-[calc(100%+1.5rem)]',
          )}
          style={size.w >= 640 ? { left: Math.min(Math.max(chosen.px, 150), size.w - 150), top: Math.max(chosen.py, 260) } : undefined}
        >
          <button type="button" onClick={() => setSelected(null)} aria-label={t('common.close')} className="absolute end-2 top-2 z-10 inline-flex size-7 items-center justify-center rounded-full bg-card/90 text-foreground shadow">
            <XIcon aria-hidden className="size-3.5" />
          </button>
          {(() => {
            const inner = (
              <>
                {image?.(chosen.row) ? <img src={imageUrl(String(image(chosen.row)), 640)} alt="" className="aspect-[16/10] w-full object-cover" /> : null}
                <div className="grid gap-0.5 p-3">
                  {title ? <p className="truncate text-sm font-semibold text-foreground">{title(chosen.row)}</p> : null}
                  {subtitle ? <p className="truncate text-sm text-muted-foreground">{subtitle(chosen.row)}</p> : null}
                  {label ? <p className="pt-1 text-sm font-semibold text-foreground">{label(chosen.row)}</p> : null}
                </div>
              </>
            );
            const href = to?.(chosen.row);
            return href ? (
              <Link href={href} className="block outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {inner}
              </Link>
            ) : (
              inner
            );
          })()}
        </div>
      ) : null}
      {pick ? (
        <>
          {/* the pin marks the middle: its tip sits on it, a shadow under the tip */}
          <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-10 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/35 blur-[1px]" />
          <span aria-hidden {...part('map', 'pick', parts, 'pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-full text-primary drop-shadow-md')}>
            <MapPinIcon strokeWidth={1.75} className="size-11 fill-primary stroke-primary-foreground" />
          </span>
          <p {...part('map', 'hint', parts, cn('pointer-events-none absolute inset-x-0 z-20 mx-auto w-fit max-w-[calc(100%-6rem)] rounded-full bg-card/95 px-3.5 py-1.5 text-center text-xs font-medium text-foreground shadow-md ring-1 ring-border', pick.places ? 'bottom-8' : 'top-3'))}>
            {t('el.map.pickHint')}
          </p>
          {pick.places ? (
            <PlaceSearch
              source={pick.places}
              parts={parts}
              onChoose={(r) => {
                const at = { lat: numOf(r.lat, 0) / scale, lng: numOf(r.lng, 0) / scale };
                setCamera({ z: Math.max(cam.z, singleZoom), center: at });
                putPin(at);
                if (pick.address && form) form.set(pick.address, String(r.address ?? r.name ?? ''));
              }}
            />
          ) : null}
        </>
      ) : null}
      <div {...part('map', 'zoom', parts, 'absolute end-3 top-3 z-20 grid overflow-hidden rounded-xl bg-card shadow-md ring-1 ring-border')}>
        <button type="button" onClick={() => zoomBy(1)} aria-label={t('el.map.zoomIn')} className="inline-flex size-9 items-center justify-center text-foreground hover:bg-muted">
          <PlusIcon aria-hidden className="size-4" />
        </button>
        <span className="h-px bg-border" />
        <button type="button" onClick={() => zoomBy(-1)} aria-label={t('el.map.zoomOut')} className="inline-flex size-9 items-center justify-center text-foreground hover:bg-muted">
          <MinusIcon aria-hidden className="size-4" />
        </button>
        {pick && typeof navigator !== 'undefined' && 'geolocation' in navigator ? (
          <>
            <span className="h-px bg-border" />
            <button
              type="button"
              onClick={() =>
                navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    const at = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                    userMoved.current = true;
                    setCamera({ z: Math.max(singleZoom, 15), center: at });
                    putPin(at);
                  },
                  () => undefined,
                  { enableHighAccuracy: true, timeout: 8000 },
                )
              }
              aria-label={t('el.map.locate')}
              title={t('el.map.locate')}
              {...part('map', 'locate', parts, 'inline-flex size-9 items-center justify-center text-foreground hover:bg-muted')}
            >
              <LocateFixedIcon aria-hidden className="size-4" />
            </button>
          </>
        ) : null}
      </div>
      {bounds ? (
        <label {...part('map', 'search', parts, 'absolute start-1/2 top-3 z-20 inline-flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full ds-shape bg-card px-3.5 py-2 text-sm font-medium text-foreground shadow-md ring-1 ring-border')}>
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="size-4 accent-[var(--color-foreground)]" />
          {t('el.map.searchAsMove')}
        </label>
      ) : null}
      <p {...part('map', 'attribution', parts, 'absolute bottom-0 end-0 z-10 rounded-tl-md bg-card/80 px-1.5 py-0.5 text-[10px] text-muted-foreground')}>
        {CREDITS.map((c, i) => (
          <a key={c.href} href={c.href} target="_blank" rel="noreferrer" className={cn('hover:underline', i && 'ms-1')}>
            {c.text}
          </a>
        ))}
      </p>
      {source && list.loading ? <span className="absolute inset-0 animate-pulse bg-muted/60" aria-hidden /> : null}
    </div>
  );
}
