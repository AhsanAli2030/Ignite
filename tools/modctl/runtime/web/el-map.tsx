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
 * - `live` re-reads the places every few seconds and a pin glides to its new spot; the `trip` pins draw a pick-up, a
 *   drop-off, the line between them and a vehicle turned to its heading (row field `kind`: pickup, dropoff or provider).
 *
 * Five looks (`variant`), each its own arrangement:
 *   frame    the map alone, the chosen place in a card over it;
 *   split    a list of the places beside the map, hover and choice shared both ways;
 *   stacked  the map over a strip of cards: scrolling the strip moves the map to the card in the middle;
 *   inset    the list first, with a small map card beside it;
 *   full     the map fills the space, with a floating panel to search, filter and pick from.
 * Drawing a zone (`draw: "area"`): click to add corners, drag a corner to move it, Backspace takes the last one away, Enter or
 * a double-click closes the shape, Escape puts back what was saved; "Clear" starts again and "Done" keeps it (on the
 * record's `area` field, or in a form input). The keyboard draws too: a crosshair moved with the arrow keys, Enter adding
 * a corner where it stands. Other rows' zones (`areas`) are drawn under it, each named; `inArea` says whether a point
 * lies in one.
 * Around them: "search this area" (the list keeps to the places in view), a legend by `category` that hides and shows each
 * kind, "near me" with distance rings and distances, a `heat` layer, full screen, tiles toned to the app (`tiles`), and an
 * empty state when nothing is in view.
 */
import * as React from 'react';
import { CheckIcon, CrosshairIcon, EraserIcon, ExpandIcon, LocateFixedIcon, MapPinIcon, MinusIcon, NavigationIcon, PlusIcon, SearchIcon, ShrinkIcon, Undo2Icon, XIcon } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { heightOf, numOf, part, type ElBase, type ElForm } from './el-kit';
import { imageUrl } from './image';
import { hasAny, SPEC } from './spec';
import { t, tn } from './text';
import { useViewList, type ViewQuery, type ViewRow } from './view-hooks';

const TILE = 256;
/** text-lint-ignore: the tile provider's required credit (a name, never translated) */
const CREDITS = [{ text: '© OpenStreetMap', href: 'https://www.openstreetmap.org/copyright' }];
/** A paid or styled provider can be set with NEXT_PUBLIC_MAP_TILES ("https://…/{z}/{x}/{y}.png"); OpenStreetMap otherwise. */
const TILE_TEMPLATE = process.env.NEXT_PUBLIC_MAP_TILES || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const tileUrl = (z: number, x: number, y: number) => TILE_TEMPLATE.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
/**
 * The tiles toned to sit inside any design: quieter in light, inverted (roads stay readable) in dark. Plain CSS
 * (the dark variant), so the server's HTML and the browser's agree whatever the theme.
 */
const TILE_TONE = '[filter:grayscale(.35)_saturate(.85)_contrast(.92)_brightness(1.04)] dark:[filter:invert(1)_hue-rotate(180deg)_grayscale(.4)_brightness(.88)_contrast(.9)]';
/**
 * How the tiles sit in the app's look (`tiles`): auto (above), light, mono (grey), warm (paper), dark (night streets in
 * any theme), brand (grey, washed with the brand colour by a layer over them).
 */
const TILE_TONES: Record<string, string> = {
  auto: TILE_TONE,
  light: '[filter:grayscale(.6)_contrast(.85)_brightness(1.1)] dark:[filter:invert(1)_hue-rotate(180deg)_grayscale(.6)_brightness(.9)]',
  mono: '[filter:grayscale(1)_contrast(.95)_brightness(1.03)] dark:[filter:invert(1)_grayscale(1)_brightness(.85)]',
  warm: '[filter:sepia(.45)_saturate(.8)_contrast(.9)_brightness(1.02)] dark:[filter:invert(1)_hue-rotate(180deg)_sepia(.35)_brightness(.85)]',
  dark: '[filter:invert(1)_hue-rotate(180deg)_grayscale(.5)_brightness(.82)_contrast(.92)]',
  brand: '[filter:grayscale(1)_contrast(.9)_brightness(1.08)] dark:[filter:invert(1)_grayscale(1)_brightness(.8)]',
};
export type MapLook = 'frame' | 'split' | 'stacked' | 'inset' | 'full';
/** A kind's colour (the `category` legend): the chart colours the design worked out, in turn. */
const KIND_COLOURS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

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

/** A coordinate as stored: a place with none (null, empty) is not on the map, never at 0, 0. */
const coord = (v: unknown) => (v === null || v === undefined || v === '' ? Number.NaN : numOf(v, Number.NaN));

/** Great-circle distance in km. */
function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

/** A zone as kept in an `area` field: corners as [latitude, longitude] in degrees. */
export type Area = [number, number][];

/** The corners of a stored area (a JSON list of [lat, lng] pairs), or none. */
export function areaOf(v: unknown): Area {
  let x = v;
  if (typeof x === 'string') {
    try {
      x = JSON.parse(x);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(x)) return [];
  return x
    .map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : p && typeof p === 'object' ? [Number((p as { lat?: unknown }).lat), Number((p as { lng?: unknown }).lng)] : [Number.NaN, Number.NaN]))
    .filter((p): p is [number, number] => Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

/**
 * Whether a point lies inside a zone (ray casting, on the corners as given: fine for zones a city wide). A point as
 * { lat, lng } or [lat, lng]; a zone with fewer than three corners holds nothing.
 */
export function inArea(point: { lat: number; lng: number } | [number, number], area: unknown): boolean {
  const poly = areaOf(area);
  if (poly.length < 3) return false;
  const [py, px] = Array.isArray(point) ? point : [point.lat, point.lng];
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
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
  v,
  form,
  source,
  points,
  lat: latField = '',
  lng: lngField = '',
  geo: geoField,
  scale: scaleProp,
  label,
  title,
  subtitle,
  image,
  to,
  zoom: singleZoom = 13,
  bounds,
  cluster,
  height,
  pick,
  live,
  heading: headingField,
  route: routeProp,
  ends,
  variant,
  pin: pinProp,
  tiles: tileTone = 'auto',
  category,
  layer,
  near = true,
  draw,
  record,
  field: areaField,
  entity: entityProp,
  info,
  input: areaInput,
  areas: areasField,
  studio,
  parts,
  className,
}: Omit<ElBase, 'variant'> &
  ElForm & {
  source?: ViewQuery;
  points?: unknown;
  lat?: string;
  lng?: string;
  /** each row's position as one `geo` field ({ lat, lng } in degrees), instead of `lat` and `lng` */
  geo?: string;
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
  /** the look; price / dot / trip are the old names of `pin` */
  variant?: MapLook | 'price' | 'dot' | 'trip';
  pin?: 'price' | 'dot' | 'trip';
  tiles?: 'auto' | 'light' | 'mono' | 'warm' | 'dark' | 'brand';
  /** each row's kind (a field): a colour per kind, and a legend that hides and shows them */
  category?: string;
  layer?: 'heat';
  /** offer "near me": distance rings, and each place's distance (default on, for lists) */
  near?: boolean;
  /** draw a zone */
  draw?: 'area';
  /** the record whose `area` field the zone is kept in */
  record?: ViewRow | null;
  field?: string;
  /** the record's entity (passed by the compiler when it knows it) */
  entity?: string;
  info?: { entity?: string };
  /** or the form input the zone goes into */
  input?: string;
  /** each source row's `area` field: their zones are drawn (named by `title`) */
  areas?: string;
}) {
  const legacyPin = variant === 'price' || variant === 'dot' || variant === 'trip' ? variant : undefined;
  // a picking map is always the map alone
  const drawing = draw === 'area';
  const look: MapLook = pick || drawing || legacyPin || !variant ? 'frame' : (variant as MapLook);
  // places are stored as whole numbers, degrees × 1,000,000, unless the page says otherwise
  // (a field named …E6 holds microdegrees too, whatever the page forgot to say)
  const scale = geoField ? 1 : scaleProp ?? (ends || /e6$/i.test(latField) ? 1_000_000 : 1);
  // rows that are trips draw as a pick-up and a drop-off joined by a line, unless said otherwise
  // a price pin with nothing to say would be an empty pill: without a `label`, places are dots
  const pinStyle = pinProp ?? legacyPin ?? (ends ? 'trip' : label ? 'price' : 'dot');
  const route = routeProp ?? !!ends;
  const sized = heightOf(height, look === 'full' ? 'h-[min(80vh,46rem)]' : look === 'split' ? 'h-[34rem]' : look === 'inset' ? 'h-64' : 'h-80');
  const mapHeight = sized.cls;
  const box = React.useRef<HTMLDivElement>(null);
  const shell = React.useRef<HTMLDivElement>(null);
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
            lat: coord(r[ends[kind][0]]) / scale,
            lng: coord(r[ends[kind][1]]) / scale,
            row: { ...r, kind, trip: String(r.id ?? i) },
          })),
        )
      : geoField
        ? rows.map((r, i) => {
            const at = r[geoField] as { lat?: unknown; lng?: unknown } | null | undefined;
            return { id: String(r.id ?? i), lat: coord(at?.lat), lng: coord(at?.lng), row: r };
          })
        : rows.map((r, i) => ({ id: String(r.id ?? i), lat: coord(r[latField]) / scale, lng: coord(r[lngField]) / scale, row: r }));
    return spots.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 85);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, list.rows, points, latField, lngField, geoField, scale, JSON.stringify(ends)]);
  // the kinds (`category`), each with its colour; the hidden ones leave the map and the list
  const kinds = React.useMemo(() => (category ? [...new Set(places.map((p) => String(p.row[category] ?? '')).filter(Boolean))].slice(0, 8) : []), [places, category]);
  const kindColour = (p: Place) => (category ? KIND_COLOURS[Math.max(0, kinds.indexOf(String(p.row[category] ?? ''))) % KIND_COLOURS.length] : undefined);
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const shown = category ? places.filter((p) => !hidden.has(String(p.row[category] ?? ''))) : places;
  const [camera, setCamera] = React.useState<{ z: number; center: { lat: number; lng: number } } | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [lifted, setLifted] = React.useState<string | null>(null);
  const [follow, setFollow] = React.useState(true);
  const [area, setArea] = React.useState<{ n: number; s: number; e: number; w: number } | null>(null);
  const [moved, setMoved] = React.useState(false);
  // whether this device can say where it is: known only in the browser, so decided after the first paint (a value
  // read during render would differ between the server's HTML and the browser's first render: a hydration error)
  const [canLocate, setCanLocate] = React.useState(false);
  React.useEffect(() => setCanLocate(typeof navigator !== 'undefined' && 'geolocation' in navigator), []);
  const [me, setMe] = React.useState<{ lat: number; lng: number } | null>(null);
  const [needle, setNeedle] = React.useState('');
  const [whole, setWhole] = React.useState(false);
  const [tileFails, setTileFails] = React.useState(0);
  const userMoved = React.useRef(false);
  const drag = React.useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  // ── drawing a zone ──
  const qc = useQueryClient();
  const drawEntity = entityProp ?? info?.entity ?? (areaField ? Object.values(SPEC.entities).find((x) => x.fields[areaField]?.kind === 'area')?.name : undefined);
  const savedArea: Area = React.useMemo(
    () => (drawing ? areaOf(areaInput && form ? form.values[areaInput] : record && areaField ? record[areaField] : undefined) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drawing, areaInput, areaInput && form ? JSON.stringify(form.values[areaInput] ?? null) : '', record, areaField],
  );
  const savedKey = JSON.stringify(savedArea);
  const mayDraw = drawing && (areaInput ? !!form : !!record && !!drawEntity && !!areaField && hasAny(v?.roles ?? [], SPEC.entities[drawEntity]?.access.update));
  const [pts, setPts] = React.useState<Area>([]);
  const [closed, setClosed] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [cross, setCross] = React.useState<{ lat: number; lng: number } | null>(null);
  const [crossMoved, setCrossMoved] = React.useState(true);
  const [savingArea, setSavingArea] = React.useState(false);
  const [drawSay, setDrawSay] = React.useState('');
  const vertex = React.useRef<{ i: number; pointer: number } | null>(null);
  const drawId = React.useId();
  React.useEffect(() => {
    if (!drawing || dirty) return;
    setPts(savedArea);
    setClosed(savedArea.length >= 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, drawing]);
  // other rows' zones (delivery zones), each with its colour and name
  const zones = React.useMemo(
    () =>
      areasField
        ? list.rows
            .filter((r) => !(drawing && record && String(r.id) === String(record.id)))
            .map((r, i) => ({ id: String(r.id ?? i), row: r, area: areaOf(r[areasField]), i }))
            .filter((z) => z.area.length >= 3)
        : [],
    [areasField, list.rows, drawing, record],
  );
  const zoneKinds = React.useMemo(() => (category ? [...new Set(zones.map((z) => String(z.row[category] ?? '')))] : []), [zones, category]);
  const zoneColour = (z: (typeof zones)[number]) => KIND_COLOURS[(category ? Math.max(0, zoneKinds.indexOf(String(z.row[category] ?? ''))) : z.i) % KIND_COLOURS.length];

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
  // what the camera fits: the places, the zones, and the zone being drawn
  const fitPlaces: Place[] = React.useMemo(
    () => [
      ...shown,
      ...zones.flatMap((z) => z.area.map(([lat, lng], i) => ({ id: `${z.id}:${i}`, lat, lng, row: z.row }))),
      ...savedArea.map(([lat, lng], i) => ({ id: `draw:${i}`, lat, lng, row: {} as ViewRow })),
    ],
    [shown, zones, savedArea],
  );
  const key = `${shown.map((p) => p.id).join(',')}|${zones.map((z) => z.id).join(',')}|${savedKey}`;
  React.useEffect(() => {
    if (pick || !size.w || (userMoved.current && (bounds || area || drawing))) return;
    // a new zone with nothing round it starts over the app's city, rather than the whole world
    if (drawing && !fitPlaces.length && SPEC.app.center) setCamera({ z: 12, center: { lat: SPEC.app.center[0], lng: SPEC.app.center[1] } });
    else setCamera(fitZoom(fitPlaces, size.w, size.h, singleZoom));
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

  // hovering a card elsewhere on the page that links to a place lifts its pin (the map's own list does it itself)
  const hrefs = React.useMemo(() => new Map(places.map((p) => [to?.(p.row), p.id] as const).filter(([h]) => !!h)), [places, to]);
  React.useEffect(() => {
    if (!hrefs.size) return;
    const over = (e: Event) => {
      if (shell.current?.contains(e.target as Node)) return;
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
  const raw = camera ?? fitZoom(fitPlaces, size.w || 600, size.h || 320, singleZoom);
  const camZ = Math.max(minZ, raw.z);
  const worldPx = TILE * 2 ** camZ;
  const rawC = project(raw.center.lat, raw.center.lng, camZ);
  const cy = Math.min(Math.max(rawC.y, size.h / 2), worldPx - size.h / 2);
  const cam = { z: camZ, center: unproject(rawC.x, cy, camZ) };
  const c = { x: rawC.x, y: cy };
  const origin = { x: c.x - size.w / 2, y: c.y - size.h / 2 };
  const view = () => {
    const nw = unproject(origin.x, origin.y, cam.z);
    const se = unproject(origin.x + size.w, origin.y + size.h, cam.z);
    return { n: nw.lat, s: se.lat, w: nw.lng, e: se.lng };
  };
  const moveTo = (z: number, center: { lat: number; lng: number }, byUser = true) => {
    const nz = Math.max(minZ, Math.min(18, z));
    setCamera({ z: nz, center });
    if (byUser) {
      userMoved.current = true;
      setMoved(true);
    }
  };
  const writeBounds = React.useCallback(() => {
    if (!bounds || !follow || !size.w || !userMoved.current) return;
    const v = view();
    const q = new URLSearchParams(search.toString());
    q.set(bounds.minLat, String(Math.round(v.s * scale)));
    q.set(bounds.maxLat, String(Math.round(v.n * scale)));
    q.set(bounds.minLng, String(Math.round(v.w * scale)));
    q.set(bounds.maxLng, String(Math.round(v.e * scale)));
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

  const toLatLng = (px: number, py: number) => unproject(origin.x + px, origin.y + py, cam.z);
  const toPx = (p: [number, number]) => {
    const w = project(p[0], p[1], cam.z);
    return { x: w.x - origin.x, y: w.y - origin.y };
  };
  const sayDraw = (words: string) => setDrawSay((was) => (was === words ? `${words}\u00a0` : words));
  const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
  /** Corners closer than a few pixels to the one before (a double-click's two clicks) count once. */
  const dedupe = (p: Area) =>
    p.filter((q, i) => {
      if (i === 0) return true;
      const a = toPx(p[i - 1]);
      const b = toPx(q);
      return Math.hypot(a.x - b.x, a.y - b.y) >= 6;
    });
  const addPoint = (at: { lat: number; lng: number }) => {
    if (!mayDraw || closed) return;
    setPts((p) => [...p, [round6(at.lat), round6(at.lng)]]);
    setDirty(true);
    sayDraw(tn('el.map.drawAdded', pts.length + 1));
  };
  const closeArea = () => {
    const p = dedupe(pts);
    setPts(p);
    if (p.length < 3) {
      sayDraw(t('el.map.drawNeedMore'));
      return false;
    }
    setClosed(true);
    setDirty(true);
    sayDraw(tn('el.map.drawClosed', p.length));
    return true;
  };
  const undoPoint = () => {
    if (!pts.length) return;
    setPts((p) => p.slice(0, -1));
    setClosed(false);
    setDirty(true);
    sayDraw(tn('el.map.drawAdded', pts.length - 1));
  };
  const cancelDraw = () => {
    setPts(savedArea);
    setClosed(savedArea.length >= 3);
    setDirty(false);
    sayDraw(t('el.map.drawCancelled'));
  };
  const clearDraw = () => {
    setPts([]);
    setClosed(false);
    setDirty(true);
    sayDraw(t('el.map.drawCleared'));
  };
  const finishDraw = async () => {
    const final = dedupe(pts);
    if (final.length > 0 && final.length < 3) {
      sayDraw(t('el.map.drawNeedMore'));
      toast.info(t('el.map.drawNeedMore'));
      return;
    }
    setPts(final);
    setClosed(final.length >= 3);
    const value = final.length ? final : null;
    if (areaInput && form) {
      form.set(areaInput, value);
      setDirty(false);
      sayDraw(t('el.map.drawKept'));
      return;
    }
    if (!record || !drawEntity || !areaField) return;
    setSavingArea(true);
    try {
      await api.update(drawEntity, String(record.id), { [areaField]: value });
      setDirty(false);
      sayDraw(t('el.map.drawSaved'));
      toast.success(t('el.map.drawSaved'));
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(errorMessage(err));
      sayDraw(errorMessage(err));
      setPts(savedArea);
      setClosed(savedArea.length >= 3);
      setDirty(false);
    } finally {
      setSavingArea(false);
    }
  };
  /** The keyboard's crosshair: moved in screen steps; the map follows when it reaches an edge. */
  const moveCross = (dx: number, dy: number) => {
    const from = cross ?? cam.center;
    const p = toPx([from.lat, from.lng]);
    const nx = p.x + dx;
    const ny = p.y + dy;
    setCross(toLatLng(nx, ny));
    setCrossMoved(true);
    if (nx < 24 || ny < 24 || nx > size.w - 24 || ny > size.h - 24) panBy(dx, dy);
  };
  /** Brings a place into the middle (from the list or the strip), keeping the zoom unless it is far out. */
  const focusPlace = (p: Place, open = true) => {
    moveTo(Math.max(cam.z, Math.min(singleZoom, 15)), { lat: p.lat, lng: p.lng }, false);
    if (open) setSelected(p.id);
  };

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

  // full screen: the browser's own, or the whole window when it has none
  React.useEffect(() => {
    const off = () => !document.fullscreenElement && setWhole(false);
    document.addEventListener('fullscreenchange', off);
    return () => document.removeEventListener('fullscreenchange', off);
  }, []);
  const toggleWhole = () => {
    const el = shell.current;
    if (!whole && el?.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
    else if (whole && document.fullscreenElement) void document.exitFullscreen();
    setWhole((x) => !x);
  };
  const locate = () =>
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        const at = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMe(at);
        moveTo(Math.max(cam.z, 12), at);
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 8000 },
    );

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
  const pins = shown.map((p) => {
    const w = project(p.lat, p.lng, cam.z);
    return { ...p, px: w.x - origin.x, py: w.y - origin.y };
  });
  const groups: { id: string; px: number; py: number; members: typeof pins }[] = [];
  if (cluster && cam.z < 15) {
    const REACH = pinStyle === 'dot' ? 28 : 64;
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

  // the list beside (or under, or over) the map: the places in the searched area, matching the panel's words, nearest first
  const inBox = (p: Place) => !area || (p.lat <= area.n && p.lat >= area.s && p.lng >= area.w && p.lng <= area.e);
  const words = needle.trim().toLowerCase();
  const listed = shown
    .filter(inBox)
    .filter((p) => !words || [title?.(p.row), subtitle?.(p.row), label?.(p.row)].join(' ').toLowerCase().includes(words))
    .map((p) => ({ ...p, km: me ? kmBetween(me, p) : undefined }))
    .sort((x, y) => (x.km ?? 0) - (y.km ?? 0));
  const distance = (km?: number) => (km === undefined ? '' : km < 1 ? t('el.map.metres', { n: Math.round(km * 100) * 10 }) : t('el.map.km', { n: km < 10 ? km.toFixed(1) : Math.round(km) }));

  const chosen = pins.find((p) => p.id === selected);
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('[data-part="pin"],a,button,input')) return;
    const k = e.key;
    if (mayDraw && !e.altKey) {
      const step = e.shiftKey ? 40 : 10;
      const arrow: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      let done = true;
      if (arrow[k] && !closed) moveCross(...arrow[k]);
      else if (k === 'Enter' && closed) void finishDraw();
      else if (k === 'Enter' && (e.ctrlKey || e.metaKey || (!crossMoved && pts.length))) closeArea();
      else if (k === 'Enter') {
        addPoint(cross ?? cam.center);
        if (!cross) setCross(cam.center);
        setCrossMoved(false);
      } else if (k === 'Backspace' || k === 'Delete') undoPoint();
      else if (k === 'Escape') cancelDraw();
      else done = false;
      if (done) {
        e.preventDefault();
        return;
      }
    }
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
  const ctl = 'inline-flex size-9 items-center justify-center text-foreground hover:bg-muted';
  const showList = look !== 'frame' && !pick;

  const canvas = (
    <div
      ref={box}
      role="region"
      aria-label={pick ? t('el.map.pickLabel') : mayDraw ? t('el.map.drawLabel') : t('el.map.label')}
      aria-describedby={mayDraw ? `${drawId}-hint` : undefined}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-part="pin"],[data-part="card"],[data-part="zoom"],[data-part="search"],[data-part="area"],[data-part="panel"],[data-part="draw"],[data-part="vertex"]')) return;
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
        if (d && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 4) {
          if (mayDraw && !closed) {
            const r = box.current!.getBoundingClientRect();
            addPoint(toLatLng(e.clientX - r.left, e.clientY - r.top));
            setCross(null);
          } else setSelected(null);
        }
      }}
      onDoubleClick={(e) => {
        if (mayDraw) {
          if (!closed) closeArea();
          return;
        }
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
      style={whole ? undefined : sized.style}
      {...(look === 'frame' ? { 'data-variant': look } : {})}
      data-studio={look === 'frame' ? studio : undefined}
      {...part(
        'map',
        look === 'frame' ? 'root' : 'canvas',
        parts,
        cn(
          'relative isolate touch-none select-none overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring',
          look === 'inset' ? 'rounded-xl' : 'rounded-2xl',
          whole ? 'h-full min-h-[60vh]' : mapHeight,
          look === 'frame' && className,
        ),
      )}
    >
      <div aria-hidden {...part('map', 'tiles', parts, cn('absolute inset-0', TILE_TONES[tileTone] ?? TILE_TONE))}>
        {tiles.map((tl) => (
          <img
            key={`${cam.z}/${tl.x}/${tl.y}/${tl.left}`}
            src={tileUrl(cam.z, tl.x, tl.y)}
            alt=""
            draggable={false}
            onError={() => setTileFails((n) => n + 1)}
            className="absolute size-64 max-w-none"
            style={{ left: tl.left, top: tl.top }}
          />
        ))}
      </div>
      {tileTone === 'brand' ? <div aria-hidden className="pointer-events-none absolute inset-0 bg-primary opacity-[0.14] mix-blend-multiply dark:opacity-25 dark:mix-blend-screen" /> : null}
      {layer === 'heat' ? (
        <div aria-hidden {...part('map', 'heat', parts, 'pointer-events-none absolute inset-0 z-[4]')}>
          {pins.map((p) => (
            <span
              key={`h-${p.id}`}
              className="absolute size-28 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ left: p.px, top: p.py, background: 'radial-gradient(circle, color-mix(in oklab, var(--chart-1) 55%, transparent) 0%, transparent 70%)' }}
            />
          ))}
        </div>
      ) : null}
      {me
        ? (() => {
            const at = project(me.lat, me.lng, cam.z);
            const x = at.x - origin.x;
            const y = at.y - origin.y;
            // a km and five km rings, as far as they reach at this zoom (metres per pixel at this latitude)
            const mpp = (156543.03 * Math.cos((me.lat * Math.PI) / 180)) / 2 ** cam.z;
            return (
              <svg aria-hidden {...part('map', 'rings', parts, 'pointer-events-none absolute inset-0 z-[6] text-primary')} width={size.w} height={size.h}>
                {[1000, 5000].map((m) => (
                  <circle key={m} cx={x} cy={y} r={m / mpp} fill="currentColor" fillOpacity={0.05} stroke="currentColor" strokeOpacity={0.5} strokeDasharray="4 6" />
                ))}
                <circle cx={x} cy={y} r={7} fill="currentColor" stroke="var(--background)" strokeWidth={3} />
              </svg>
            );
          })()
        : null}
      {route && (() => {
        // one line for each trip (rows that name their `trip`), else from the first pick-up to the first drop-off
        const trips = [...new Set(pins.map((p) => String(p.row.trip ?? '')))];
        const lines = trips
          .map((trip) => {
            const mine = pins.filter((p) => String(p.row.trip ?? '') === trip);
            return { from: mine.find((p) => p.row.kind === 'pickup'), to: mine.find((p) => p.row.kind === 'dropoff') };
          })
          .filter((l) => l.from && l.to);
        // no trips: a run of stops, joined in the order the rows come (sort the source by the stop's order)
        if (!lines.length && pins.length >= 2) {
          return (
            <svg aria-hidden {...part('map', 'route', parts, 'pointer-events-none absolute inset-0 z-[5] text-primary')} width={size.w} height={size.h}>
              <polyline points={pins.map((p) => `${p.px},${p.py}`).join(' ')} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.85} />
            </svg>
          );
        }
        if (!lines.length) return null;
        return (
          <svg aria-hidden {...part('map', 'route', parts, 'pointer-events-none absolute inset-0 z-[5] text-primary')} width={size.w} height={size.h}>
            {lines.map((l) => (
              <line key={`${l.from!.id}-${l.to!.id}`} x1={l.from!.px} y1={l.from!.py} x2={l.to!.px} y2={l.to!.py} stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeDasharray="1 8" />
            ))}
          </svg>
        );
      })()}
      {zones.length || (drawing && pts.length) ? (
        <svg aria-hidden className="pointer-events-none absolute inset-0 z-[5]" width={size.w} height={size.h}>
          {zones.map((z) => {
            const c = zoneColour(z);
            return (
              <polygon
                key={`z-${z.id}`}
                points={z.area.map((p) => { const q = toPx(p); return `${q.x},${q.y}`; }).join(' ')}
                {...part('map', 'zone', parts)}
                style={{ fill: c, fillOpacity: drawing ? 0.08 : 0.16, stroke: c, strokeOpacity: 0.85 }}
                strokeWidth={2}
                strokeLinejoin="round"
              />
            );
          })}
          {drawing && pts.length ? (
            closed ? (
              <polygon points={pts.map((p) => { const q = toPx(p); return `${q.x},${q.y}`; }).join(' ')} {...part('map', 'drawn', parts, 'fill-primary stroke-primary')} fillOpacity={0.18} strokeWidth={2.5} strokeLinejoin="round" />
            ) : (
              <>
                <polyline points={pts.map((p) => { const q = toPx(p); return `${q.x},${q.y}`; }).join(' ')} {...part('map', 'drawn', parts, 'fill-primary stroke-primary')} fillOpacity={0.1} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                {cross && mayDraw ? (() => {
                  const a = toPx(pts[pts.length - 1]);
                  const b = toPx([cross.lat, cross.lng]);
                  return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-primary" strokeWidth={1.5} strokeDasharray="5 5" />;
                })() : null}
              </>
            )
          ) : null}
        </svg>
      ) : null}
      {zones.map((z) => {
        const name = title?.(z.row);
        if (!name) return null;
        const mid = z.area.reduce((m, p) => ({ lat: m.lat + p[0] / z.area.length, lng: m.lng + p[1] / z.area.length }), { lat: 0, lng: 0 });
        const q = toPx([mid.lat, mid.lng]);
        if (q.x < -60 || q.y < -20 || q.x > size.w + 60 || q.y > size.h + 20) return null;
        return (
          <span key={`zl-${z.id}`} aria-hidden {...part('map', 'zoneLabel', parts, 'pointer-events-none absolute z-[6] -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full ds-pill bg-card/90 px-2 py-0.5 text-[11px] font-semibold text-foreground shadow-sm ring-1 ring-border')} style={{ left: q.x, top: q.y }}>
            {name}
          </span>
        );
      })}
      {zones.length ? (
        <ul className="sr-only" aria-label={t('el.map.zones')}>
          {zones.map((z) => (
            <li key={`zs-${z.id}`}>{title?.(z.row) || tn('el.map.zoneCorners', z.area.length)}</li>
          ))}
        </ul>
      ) : null}
      {mayDraw
        ? pts.map((p, i) => {
            const q = toPx(p);
            const first = i === 0 && !closed && pts.length >= 3;
            return (
              <button
                key={`v-${i}`}
                type="button"
                aria-label={tn('el.map.drawCorner', pts.length, { i: i + 1 })}
                title={first ? t('el.map.drawCloseHere') : undefined}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (first) return;
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  vertex.current = { i, pointer: e.pointerId };
                }}
                onPointerMove={(e) => {
                  const h = vertex.current;
                  if (!h || h.pointer !== e.pointerId) return;
                  const r = box.current!.getBoundingClientRect();
                  const at = toLatLng(e.clientX - r.left, e.clientY - r.top);
                  setPts((all) => all.map((x, j) => (j === h.i ? [round6(at.lat), round6(at.lng)] : x)));
                  setDirty(true);
                }}
                onPointerUp={() => {
                  if (vertex.current) sayDraw(tn('el.map.drawCornerMoved', pts.length, { i: i + 1 }));
                  vertex.current = null;
                }}
                onClick={() => first && closeArea()}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 20 : 4;
                  const arrow: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
                  if (arrow[e.key]) {
                    const at = toLatLng(q.x + arrow[e.key][0], q.y + arrow[e.key][1]);
                    setPts((all) => all.map((x, j) => (j === i ? [round6(at.lat), round6(at.lng)] : x)));
                    setDirty(true);
                  } else if (e.key === 'Delete' || e.key === 'Backspace') {
                    setPts((all) => all.filter((_, j) => j !== i));
                    if (pts.length - 1 < 3) setClosed(false);
                    setDirty(true);
                    sayDraw(tn('el.map.drawAdded', pts.length - 1));
                    box.current?.focus();
                  } else if (e.key === 'Escape') cancelDraw();
                  else return;
                  e.preventDefault();
                  e.stopPropagation();
                }}
                {...part(
                  'map',
                  'vertex',
                  parts,
                  cn(
                    'absolute z-20 size-4 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-primary bg-background shadow outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                    first ? 'size-5 cursor-pointer bg-primary' : 'cursor-move',
                  ),
                  first ? 'first' : undefined,
                )}
                style={{ left: q.x, top: q.y }}
              />
            );
          })
        : null}
      {mayDraw && cross && !closed ? (() => {
        const q = toPx([cross.lat, cross.lng]);
        return (
          <span aria-hidden {...part('map', 'crosshair', parts, 'pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 text-primary')} style={{ left: q.x, top: q.y }}>
            <CrosshairIcon className="size-7 drop-shadow" strokeWidth={2} />
          </span>
        );
      })() : null}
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
              {...part('map', 'cluster', parts, 'absolute z-10 inline-flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--sel,var(--foreground))] text-sm font-semibold text-[var(--sel-fg,var(--background))] shadow-md ring-4 ring-background/70 transition-transform hover:scale-110')}
              style={{ left: g.px, top: g.py }}
            >
              {g.members.length}
            </button>
          );
        }
        const p = g.members[0];
        const on = p.id === selected || p.id === lifted;
        const text = label?.(p.row) ?? '';
        const tint = kindColour(p);
        if (pinStyle === 'trip') {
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
                <span className="flex size-10 items-center justify-center rounded-full bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))] shadow-lg ring-4 ring-background/70">
                  <NavigationIcon aria-hidden className="size-5 fill-current motion-safe:transition-transform motion-safe:duration-700" style={{ transform: `rotate(${turn - 45}deg)` }} />
                </span>
              ) : kind === 'dropoff' ? (
                <span className="block size-4 rounded-sm bg-[var(--sel,var(--foreground))] shadow-md ring-[3px] ring-background" />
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
            onMouseEnter={() => setLifted(p.id)}
            onMouseLeave={() => setLifted((x) => (x === p.id ? null : x))}
            aria-label={[text, title?.(p.row)].filter(Boolean).join(', ') || t('el.map.place')}
            aria-expanded={p.id === selected}
            {...part(
              'map',
              'pin',
              parts,
              cn(
                'absolute -translate-x-1/2 -translate-y-1/2 outline-none transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-ring',
                pinStyle === 'dot'
                  ? cn('size-5 rounded-full border-[3px] border-background shadow-lg ring-[10px] ring-primary/20', on ? 'z-20 scale-125 bg-[var(--sel,var(--foreground))]' : 'bg-primary')
                  : cn('inline-flex items-center gap-1.5 rounded-full ds-shape px-2.5 py-1 text-[13px] font-semibold tabular-nums shadow-md ring-1 ring-foreground/10', on ? 'z-20 scale-110 bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'bg-card text-foreground hover:scale-105'),
              ),
              on ? 'active' : undefined,
            )}
            style={{ left: p.px, top: p.py, ...(pinStyle === 'dot' && tint && !on ? { backgroundColor: tint } : {}) }}
          >
            {pinStyle === 'dot' ? null : (
              <>
                {tint ? <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: tint }} /> : null}
                {text}
              </>
            )}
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
                  {me ? <p className="text-xs text-muted-foreground">{distance(kmBetween(me, chosen))}</p> : null}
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
      {mayDraw ? (
        <div {...part('map', 'draw', parts, 'absolute inset-x-3 bottom-6 z-30 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap items-center justify-center gap-1.5 rounded-xl bg-card/95 p-1.5 shadow-lg ring-1 ring-border backdrop-blur')} role="toolbar" aria-label={t('el.map.drawTools')}>
          <p className="px-2 text-xs font-medium text-muted-foreground">
            {closed ? tn('el.map.drawClosed', pts.length) : pts.length ? tn('el.map.drawAdded', pts.length) : t('el.map.drawStart')}
          </p>
          <button type="button" onClick={undoPoint} disabled={!pts.length} aria-label={t('el.map.drawUndo')} title={t('el.map.drawUndo')} className="inline-flex size-8 items-center justify-center rounded-lg text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
            <Undo2Icon aria-hidden className="size-4" />
          </button>
          <button type="button" onClick={clearDraw} disabled={!pts.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
            <EraserIcon aria-hidden className="size-3.5" />
            {t('el.map.drawClear')}
          </button>
          <button
            type="button"
            onClick={() => void finishDraw()}
            disabled={savingArea || (!dirty && closed) || (pts.length > 0 && pts.length < 3)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <CheckIcon aria-hidden className="size-3.5" />
            {savingArea ? t('el.map.drawSaving') : t('el.map.drawDone')}
          </button>
          <p id={`${drawId}-hint`} className="sr-only">
            {t('el.map.drawHint')}
          </p>
          <p className="sr-only" aria-live="polite">
            {drawSay}
          </p>
        </div>
      ) : null}
      <div {...part('map', 'zoom', parts, cn('absolute top-3 z-20 grid overflow-hidden rounded-xl bg-card shadow-md ring-1 ring-border', look === 'full' ? 'start-3' : 'end-3'))}>
        <button type="button" onClick={() => zoomBy(1)} aria-label={t('el.map.zoomIn')} className={ctl}>
          <PlusIcon aria-hidden className="size-4" />
        </button>
        <span className="h-px bg-border" />
        <button type="button" onClick={() => zoomBy(-1)} aria-label={t('el.map.zoomOut')} className={ctl}>
          <MinusIcon aria-hidden className="size-4" />
        </button>
        {canLocate && (pick || (near && !ends)) ? (
          <>
            <span className="h-px bg-border" />
            <button
              type="button"
              onClick={() =>
                pick
                  ? navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        const at = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                        userMoved.current = true;
                        setCamera({ z: Math.max(singleZoom, 15), center: at });
                        putPin(at);
                      },
                      () => undefined,
                      { enableHighAccuracy: true, timeout: 8000 },
                    )
                  : me
                    ? setMe(null)
                    : locate()
              }
              aria-label={pick ? t('el.map.locate') : me ? t('el.map.nearOff') : t('el.map.near')}
              aria-pressed={pick ? undefined : !!me}
              title={pick ? t('el.map.locate') : t('el.map.near')}
              {...part('map', 'locate', parts, cn(ctl, me && 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))] hover:bg-[var(--sel,var(--foreground))]'))}
            >
              {pick ? <LocateFixedIcon aria-hidden className="size-4" /> : <CrosshairIcon aria-hidden className="size-4" />}
            </button>
          </>
        ) : null}
        {!pick ? (
          <>
            <span className="h-px bg-border" />
            <button type="button" onClick={toggleWhole} aria-pressed={whole} aria-label={whole ? t('el.map.exitFullscreen') : t('el.map.fullscreen')} {...part('map', 'fullscreen', parts, ctl)}>
              {whole ? <ShrinkIcon aria-hidden className="size-4" /> : <ExpandIcon aria-hidden className="size-4" />}
            </button>
          </>
        ) : null}
      </div>
      {bounds ? (
        <label {...part('map', 'search', parts, 'absolute start-1/2 top-3 z-20 inline-flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full ds-shape bg-card px-3.5 py-2 text-sm font-medium text-foreground shadow-md ring-1 ring-border')}>
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="size-4 accent-[var(--color-foreground)]" />
          {t('el.map.searchAsMove')}
        </label>
      ) : showList && moved ? (
        <button
          type="button"
          onClick={() => {
            setArea(view());
            setMoved(false);
          }}
          {...part('map', 'area', parts, 'absolute start-1/2 top-3 z-20 inline-flex -translate-x-1/2 items-center gap-2 rounded-full ds-shape bg-card px-3.5 py-2 text-sm font-semibold text-foreground shadow-md ring-1 ring-border hover:bg-muted')}
        >
          <SearchIcon aria-hidden className="size-4" />
          {t('el.map.searchArea')}
        </button>
      ) : null}
      {category && kinds.length > 1 && (look === 'frame' || look === 'stacked') ? <div className="absolute bottom-3 start-3 z-20 max-w-[calc(100%-7rem)]">{legend()}</div> : null}
      {!pick && !drawing && !zones.length && !list.loading && (source || points) && !shown.length ? (
        <p {...part('map', 'empty', parts, 'absolute inset-x-0 top-1/2 z-20 mx-auto w-fit -translate-y-1/2 rounded-full bg-card/95 px-4 py-2 text-sm font-medium text-foreground shadow-md ring-1 ring-border')}>{t('el.map.empty')}</p>
      ) : null}
      {tileFails > 3 ? (
        <p className="absolute inset-x-0 bottom-8 z-20 mx-auto w-fit rounded-full bg-card/95 px-3 py-1 text-xs text-muted-foreground shadow ring-1 ring-border">{t('el.map.offline')}</p>
      ) : null}
      <p {...part('map', 'attribution', parts, 'absolute bottom-0 end-0 z-10 rounded-tl-md bg-card/80 px-1.5 py-0.5 text-[10px] text-muted-foreground')}>
        {CREDITS.map((cr, i) => (
          <a key={cr.href} href={cr.href} target="_blank" rel="noreferrer" className={cn('hover:underline', i && 'ms-1')}>
            {cr.text}
          </a>
        ))}
      </p>
      {source && list.loading ? <span className="absolute inset-0 animate-pulse bg-muted/60" aria-hidden /> : null}
    </div>
  );

  function legend() {
    return (
      <div role="group" aria-label={t('el.map.legend')} {...part('map', 'legend', parts, 'flex flex-wrap gap-1.5')}>
        {kinds.map((k, i) => {
          const off = hidden.has(k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={!off}
              onClick={() =>
                setHidden((h) => {
                  const n = new Set(h);
                  if (n.has(k)) n.delete(k);
                  else n.add(k);
                  return n;
                })
              }
              className={cn('inline-flex items-center gap-1.5 rounded-full ds-shape bg-card px-2.5 py-1 text-xs font-medium shadow-sm ring-1 ring-border', off ? 'text-muted-foreground line-through' : 'text-foreground')}
            >
              <span aria-hidden className={cn('size-2 rounded-full', off && 'opacity-30')} style={{ backgroundColor: KIND_COLOURS[i % KIND_COLOURS.length] }} />
              {k}
            </button>
          );
        })}
      </div>
    );
  }

  /** One place in the list (or the strip): its photo, its words, how far it is; hovering lifts its pin, choosing shows it. */
  const item = (p: (typeof listed)[number], card = false) => {
    const on = p.id === selected || p.id === lifted;
    const href = to?.(p.row);
    const pic = image?.(p.row);
    const tint = kindColour(p);
    const body = (
      <>
        {pic ? (
          <img src={imageUrl(String(pic), card ? 480 : 160)} alt="" className={cn('shrink-0 bg-muted object-cover', card ? 'aspect-[16/10] w-full rounded-t-xl' : 'size-16 rounded-lg')} />
        ) : !card ? (
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <MapPinIcon className="size-4" />
          </span>
        ) : null}
        <span className={cn('grid min-w-0 flex-1 gap-0.5', card && 'p-3')}>
          {title ? <span className="truncate text-sm font-semibold text-foreground">{title(p.row)}</span> : null}
          {subtitle ? <span className="truncate text-xs text-muted-foreground">{subtitle(p.row)}</span> : null}
          <span className="flex items-center gap-2 pt-0.5 text-xs">
            {tint ? <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: tint }} /> : null}
            {label ? <span className="font-semibold text-foreground">{label(p.row)}</span> : null}
            {p.km !== undefined ? <span {...part('map', 'distance', parts, 'text-muted-foreground')}>{distance(p.km)}</span> : null}
          </span>
        </span>
      </>
    );
    const cls = part(
      'map',
      'item',
      parts,
      cn(
        'flex outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        card ? 'w-60 shrink-0 snap-center flex-col overflow-hidden rounded-xl border border-border bg-card' : 'items-center gap-3 rounded-xl p-2.5',
        on ? (card ? 'border-[var(--sel,var(--foreground))] ring-1 ring-[var(--sel,var(--foreground))]' : 'bg-muted') : !card && 'hover:bg-muted/60',
      ),
      on ? 'active' : undefined,
    );
    const events = {
      onMouseEnter: () => setLifted(p.id),
      onMouseLeave: () => setLifted((x) => (x === p.id ? null : x)),
      onFocus: () => setLifted(p.id),
    };
    return (
      <li key={p.id} data-place={p.id}>
        {href && look !== 'stacked' ? (
          <Link href={href} {...cls} {...events}>
            {body}
          </Link>
        ) : (
          <button type="button" onClick={() => focusPlace(p)} {...cls} {...events} className={cn(cls.className, 'w-full text-start', card && 'w-60')}>
            {body}
          </button>
        )}
      </li>
    );
  };
  const count = (
    <p aria-live="polite" className="text-xs font-medium text-muted-foreground">
      {tn('el.map.count', listed.length)}
      {area ? (
        <button type="button" onClick={() => setArea(null)} className="ms-2 font-semibold text-foreground underline underline-offset-4">
          {t('el.map.everywhere')}
        </button>
      ) : null}
    </p>
  );
  const emptyList = <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('el.map.empty')}</p>;

  // the strip under the map moves the map to the card in its middle
  const stripRef = React.useRef<HTMLUListElement>(null);
  const settle = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onStrip = () => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = stripRef.current;
      if (!el) return;
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best: { id: string; d: number } | null = null;
      for (const li of Array.from(el.children) as HTMLElement[]) {
        const d = Math.abs(li.offsetLeft + li.clientWidth / 2 - mid);
        if (!best || d < best.d) best = { id: li.dataset.place ?? '', d };
      }
      const p = best && listed.find((x) => x.id === best!.id);
      if (p) {
        setLifted(p.id);
        focusPlace(p, false);
      }
    }, 160);
  };

  if (look === 'frame') return canvas;
  return (
    <div
      ref={shell}
      data-variant={look}
      data-studio={studio}
      {...part('map', 'root', parts, cn('@container min-w-0', whole && 'fixed inset-0 z-50 overflow-auto bg-background p-4', className))}
    >
      {/* the arrangement sits inside the container, so it can answer to its width */}
      <div
        className={cn(
          look === 'split' && 'grid gap-4 @3xl:grid-cols-[minmax(18rem,22rem)_1fr]',
          look === 'stacked' && 'grid gap-3',
          look === 'inset' && 'grid items-start gap-5 @2xl:grid-cols-[1fr_18rem]',
          look === 'full' && 'relative',
        )}
      >
      {look === 'split' ? (
        <>
          <div {...part('map', 'list', parts, cn('order-2 grid min-w-0 content-start gap-2 @3xl:order-1 @3xl:overflow-y-auto', !whole && '@3xl:max-h-[34rem]'))}>
            {count}
            {category && kinds.length > 1 ? legend() : null}
            {listed.length ? <ul className="grid gap-1">{listed.map((p) => item(p))}</ul> : emptyList}
          </div>
          <div className="order-1 min-w-0 @3xl:order-2">{canvas}</div>
        </>
      ) : look === 'stacked' ? (
        <>
          {canvas}
          <div className="flex items-center justify-between gap-3">{count}</div>
          {listed.length ? (
            <ul ref={stripRef} onScroll={onStrip} {...part('map', 'list', parts, '-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]')}>
              {listed.map((p) => item(p, true))}
            </ul>
          ) : (
            emptyList
          )}
        </>
      ) : look === 'inset' ? (
        <>
          <div {...part('map', 'list', parts, 'grid min-w-0 content-start gap-2')}>
            {count}
            {category && kinds.length > 1 ? legend() : null}
            {listed.length ? <ul className="grid gap-1 @lg:grid-cols-2">{listed.map((p) => item(p))}</ul> : emptyList}
          </div>
          <aside className="order-first min-w-0 @2xl:sticky @2xl:top-4 @2xl:order-none">
            <div className="overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-sm">{canvas}</div>
          </aside>
        </>
      ) : (
        <>
          {canvas}
          <div {...part('map', 'panel', parts, 'absolute inset-y-3 end-3 z-30 flex w-[min(21rem,calc(100%-5.5rem))] flex-col gap-2.5 rounded-2xl bg-card/95 p-3 shadow-xl ring-1 ring-border backdrop-blur')}>
            <label className="flex items-center gap-2 rounded-xl bg-muted px-3">
              <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <input value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder={t('el.map.filter')} aria-label={t('el.map.filter')} className="h-10 w-full min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" />
            </label>
            {category && kinds.length > 1 ? legend() : null}
            {count}
            {listed.length ? <ul {...part('map', 'list', parts, 'grid min-h-0 flex-1 content-start gap-1 overflow-y-auto')}>{listed.map((p) => item(p))}</ul> : null}
          </div>
        </>
      )}
      </div>
    </div>
  );
}
