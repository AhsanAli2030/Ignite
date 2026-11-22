'use client';

/**
 * Kit element `gallery`: photos as a mosaic (one large and four small), a swipeable carousel, a grid or one image. Every
 * variant opens the full-screen viewer — swipe, arrow keys, a counter, captions, the next photo preloaded — and a mosaic
 * also opens the photo tour, grouped by room: a dialog, or a page of its own (`tourTo`) that draws the `tour` variant.
 */
import * as React from 'react';
import { ChevronLeftIcon, ChevronRightIcon, GridIcon, XIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { imageUrl, srcOf } from './image';
import { t } from './text';
import type { ViewRow } from './view-hooks';

interface Photo {
  url: string;
  caption?: string;
  group?: string;
}

function photosOf(photos: unknown, cover: unknown, src: string, caption?: string, group?: string): Photo[] {
  const list: Photo[] = Array.isArray(photos)
    ? (photos as ViewRow[])
        .map((p) => ({ url: String(p?.[src] ?? ''), caption: caption ? (p?.[caption] as string | undefined) : undefined, group: group ? (p?.[group] as string | undefined) : undefined }))
        .filter((p) => p.url)
    : [];
  if (!list.length && typeof cover === 'string' && cover) list.push({ url: cover });
  return list;
}

/** The full-screen viewer: one photo at a time, swipe / arrows / keys, a counter and the caption. */
function Viewer({ photos, at, setAt, onClose, alt, parts, tour, onTour }: { photos: Photo[]; at: number; setAt(n: number): void; onClose(): void; alt: string; parts?: Record<string, string>; tour: boolean; onTour(): void }) {
  const touch = React.useRef<number | null>(null);
  const go = (d: number) => setAt((at + d + photos.length) % photos.length);
  const p = photos[at];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') go(document.dir === 'rtl' ? -1 : 1);
          else if (e.key === 'ArrowLeft') go(document.dir === 'rtl' ? 1 : -1);
        }}
        {...part('gallery', 'viewer', parts, 'flex h-svh max-h-svh w-screen max-w-none flex-col gap-0 rounded-none border-0 bg-[var(--scrim,#000)] p-0 text-white sm:max-w-none')}
      >
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        <DialogDescription className="sr-only">{t('el.gallery.counter', { at: String(at + 1), count: String(photos.length) })}</DialogDescription>
        <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="inline-flex size-10 items-center justify-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white">
            <XIcon aria-hidden className="size-5" />
          </button>
          <span aria-live="polite" {...part('gallery', 'counter', parts, 'text-sm tabular-nums text-white/80')}>
            {t('el.gallery.counter', { at: String(at + 1), count: String(photos.length) })}
          </span>
          {tour ? (
            <button type="button" onClick={onTour} className="inline-flex items-center gap-2 rounded-full ds-shape px-3 py-2 text-sm font-medium outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white">
              <GridIcon aria-hidden className="size-4" />
              {t('el.gallery.tour')}
            </button>
          ) : (
            <span className="w-10" />
          )}
        </div>
        <div
          className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-20"
          onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touch.current === null) return;
            const dx = e.changedTouches[0].clientX - touch.current;
            if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
            touch.current = null;
          }}
        >
          <img key={srcOf(p.url) || at} src={imageUrl(p.url, 2000)} alt={p.caption ?? alt} className="max-h-full max-w-full object-contain animate-in fade-in-0 duration-300" />
          {/* the next photo, ready before it is asked for */}
          <link rel="preload" as="image" href={imageUrl(photos[(at + 1) % photos.length].url, 2000)} />
          {photos.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label={t('el.gallery.previous')}
                {...part('gallery', 'prev', parts, 'absolute start-3 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white sm:inline-flex')}
              >
                <ChevronLeftIcon aria-hidden className="size-5 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label={t('el.gallery.next')}
                {...part('gallery', 'next', parts, 'absolute end-3 top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white sm:inline-flex')}
              >
                <ChevronRightIcon aria-hidden className="size-5 rtl:rotate-180" />
              </button>
            </>
          ) : null}
        </div>
        <p {...part('gallery', 'caption', parts, 'min-h-12 px-6 py-4 text-center text-sm text-white/85')}>{p.caption ?? ''}</p>
      </DialogContent>
    </Dialog>
  );
}

/** The photo tour's body: a jump bar of rooms, then every photo grouped by room (in a dialog, or on a page: `inline`). */
function TourBody({ photos, onOpen, alt, inline }: { photos: Photo[]; onOpen(i: number): void; alt: string; inline?: boolean }) {
  const groups = React.useMemo(() => {
    const m = new Map<string, { photo: Photo; i: number }[]>();
    photos.forEach((p, i) => {
      const g = p.group ?? '';
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push({ photo: p, i });
    });
    return [...m];
  }, [photos]);
  const label = (g: string) => (g ? g.charAt(0) + g.slice(1).toLowerCase().replace(/_/g, ' ') : t('el.gallery.all'));
  const Heading = inline ? 'h2' : 'h3';
  return (
    <>
      {groups.length > 1 ? (
        <nav
          aria-label={t('el.gallery.rooms')}
          className={cn('flex gap-3 overflow-x-auto [scrollbar-width:none]', inline ? 'pb-2' : 'sticky top-0 z-10 border-b border-border bg-background/95 px-4 py-3 backdrop-blur sm:px-8')}
        >
          {groups.map(([g, items]) => (
            <a key={g} href={`#tour-${g || 'all'}`} className="flex shrink-0 flex-col items-center gap-1.5 rounded-xl p-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <img src={imageUrl(items[0].photo.url, 240)} alt="" className="h-16 w-24 rounded-lg object-cover" />
              {label(g)}
            </a>
          ))}
        </nav>
      ) : null}
      <div className={cn('grid gap-12 py-8', !inline && 'mx-auto max-w-5xl px-4 sm:px-8')}>
        {groups.map(([g, items]) => (
          <section key={g} id={`tour-${g || 'all'}`} className="grid scroll-mt-28 gap-4 md:grid-cols-[14rem_1fr]">
            <Heading className="ds-display text-xl font-semibold text-foreground">{label(g)}</Heading>
            <div className="grid grid-cols-2 gap-2">
              {items.map(({ photo, i }, k) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onOpen(i)}
                  aria-label={photo.caption ?? t('el.gallery.open', { at: String(i + 1), count: String(photos.length) })}
                  className={cn('overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring', k % 3 === 0 && 'col-span-2')}
                >
                  <img src={imageUrl(photo.url, 1200)} alt={photo.caption ?? alt} loading="lazy" className="aspect-[3/2] w-full object-cover transition-transform duration-500 hover:scale-[1.02]" />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

/** The photo tour in a full-screen dialog. */
function Tour({ photos, onOpen, onClose, alt, parts }: { photos: Photo[]; onOpen(i: number): void; onClose(): void; alt: string; parts?: Record<string, string> }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} {...part('gallery', 'tour', parts, 'flex h-svh max-h-svh w-screen max-w-none flex-col gap-0 rounded-none bg-background p-0 sm:max-w-none')}>
        <div className="flex items-center gap-4 border-b border-border px-4 py-3 sm:px-8">
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="inline-flex size-10 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            <XIcon aria-hidden className="size-5" />
          </button>
          <DialogTitle className="ds-display text-lg font-semibold text-foreground">{t('el.gallery.tour')}</DialogTitle>
          <DialogDescription className="sr-only">{alt}</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TourBody photos={photos} onOpen={onOpen} alt={alt} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

const MORE = 'absolute bottom-4 end-4 hidden items-center gap-2 rounded-lg border border-foreground/80 bg-card px-3.5 py-2 text-sm font-medium text-foreground shadow-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex';

export function ElGallery({
  photos: photosRaw,
  cover,
  src = 'url',
  caption,
  group,
  alt = '',
  link,
  tourTo,
  variant = 'mosaic',
  studio,
  parts,
  className,
}: ElBase & { photos?: unknown; cover?: unknown; src?: string; caption?: string; group?: string; alt?: string; link?: string; tourTo?: string }) {
  const router = useRouter();
  const photos = React.useMemo(() => photosOf(photosRaw, cover, src, caption, group), [photosRaw, cover, src, caption, group]);
  const [viewer, setViewer] = React.useState<number | null>(null);
  const [tour, setTour] = React.useState(false);
  const [slide, setSlide] = React.useState(0);
  const track = React.useRef<HTMLDivElement>(null);
  // whatever opened the viewer or the tour has focus again once both are closed
  const opener = React.useRef<HTMLElement | null>(null);
  if (!photos.length) {
    return <div aria-hidden data-variant={variant} {...part('gallery', 'root', parts, cn('aspect-[4/3] rounded-2xl bg-muted', className), 'empty')} data-studio={studio} />;
  }
  const remember = () => {
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
  };
  const giveBack = () => {
    const el = opener.current;
    opener.current = null;
    if (el) requestAnimationFrame(() => el.isConnected && el.focus());
  };
  const open = (i: number) => (remember(), setViewer(i));
  const overlays = (
    <>
      {viewer !== null ? (
        <Viewer
          photos={photos}
          at={viewer}
          setAt={setViewer}
          onClose={() => (setViewer(null), giveBack())}
          alt={alt}
          parts={parts}
          tour={variant === 'mosaic'}
          onTour={() => (tourTo ? router.push(tourTo) : (setViewer(null), setTour(true)))}
        />
      ) : null}
      {tour ? <Tour photos={photos} alt={alt} parts={parts} onClose={() => (setTour(false), giveBack())} onOpen={(i) => (setTour(false), setViewer(i))} /> : null}
    </>
  );
  const tile = (i: number, cls: string, w: number, eager = false) => (
    <button
      key={i}
      type="button"
      onClick={() => open(i)}
      aria-label={t('el.gallery.open', { at: String(i + 1), count: String(photos.length) })}
      {...part('gallery', 'tile', parts, cn('group/tile relative overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', cls))}
    >
      <img
        src={imageUrl(photos[i].url, w)}
        alt={photos[i].caption ?? alt}
        loading={eager ? 'eager' : 'lazy'}
        {...part('gallery', 'image', parts, 'size-full object-cover transition-[transform,filter] duration-500 group-hover/tile:scale-[1.03] group-hover/tile:brightness-90 motion-reduce:transition-none')}
      />
    </button>
  );
  if (variant === 'carousel' || variant === 'single') {
    const one = variant === 'single' || photos.length === 1;
    const go = (d: number) => {
      const el = track.current;
      if (!el) return;
      const next = Math.max(0, Math.min(photos.length - 1, slide + d));
      el.scrollTo({ left: next * el.clientWidth * (getComputedStyle(el).direction === 'rtl' ? -1 : 1), behavior: 'smooth' });
    };
    const img = (p: Photo, i: number) => <img src={imageUrl(p.url, 900)} alt={p.caption ?? alt} loading={i === 0 ? 'eager' : 'lazy'} draggable={false} {...part('gallery', 'image', parts, 'size-full object-cover')} />;
    return (
      <div data-variant={variant} {...part('gallery', 'root', parts, cn('group/gallery relative overflow-hidden rounded-2xl bg-muted', className))} data-studio={studio}>
        <div
          ref={track}
          onScroll={(e) => setSlide(Math.round(Math.abs(e.currentTarget.scrollLeft) / Math.max(1, e.currentTarget.clientWidth)))}
          className="flex size-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {(one ? photos.slice(0, 1) : photos.slice(0, 8)).map((p, i) =>
            link ? (
              <Link key={i} href={link} tabIndex={i === slide ? 0 : -1} className="size-full shrink-0 snap-start">
                {img(p, i)}
              </Link>
            ) : (
              <button key={i} type="button" onClick={() => open(i)} tabIndex={i === slide ? 0 : -1} className="size-full shrink-0 snap-start" aria-label={t('el.gallery.open', { at: String(i + 1), count: String(photos.length) })}>
                {img(p, i)}
              </button>
            ),
          )}
        </div>
        {!one && photos.length > 1 ? (
          <>
            <button
              type="button"
              onClick={(e) => (e.preventDefault(), go(-1))}
              aria-label={t('el.gallery.previous')}
              className={cn('absolute start-2 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-card/90 text-foreground opacity-0 shadow transition-opacity group-hover/gallery:opacity-100 focus-visible:opacity-100', slide === 0 && 'hidden')}
            >
              <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={(e) => (e.preventDefault(), go(1))}
              aria-label={t('el.gallery.next')}
              className={cn('absolute end-2 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-card/90 text-foreground opacity-0 shadow transition-opacity group-hover/gallery:opacity-100 focus-visible:opacity-100', slide >= Math.min(photos.length, 8) - 1 && 'hidden')}
            >
              <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
            </button>
            <div aria-hidden {...part('gallery', 'dots', parts, 'pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center gap-1')}>
              {photos.slice(0, Math.min(photos.length, 8)).map((_, i) => (
                <span key={i} className={cn('size-1.5 rounded-full bg-white shadow transition-opacity', i === slide ? 'opacity-100' : 'opacity-55')} />
              ))}
            </div>
          </>
        ) : null}
        {overlays}
      </div>
    );
  }
  // the tour as a page's content: every photo by room, each opening the viewer
  if (variant === 'tour') {
    return (
      <div data-variant={variant} {...part('gallery', 'root', parts, className)} data-studio={studio}>
        <TourBody photos={photos} onOpen={open} alt={alt} inline />
        {overlays}
      </div>
    );
  }
  if (variant === 'grid') {
    return (
      <div data-variant={variant} {...part('gallery', 'root', parts, cn('grid grid-cols-2 gap-2 sm:grid-cols-3', className))} data-studio={studio}>
        {photos.map((_, i) => tile(i, 'aspect-[4/3] rounded-xl', 800, i < 3))}
        {overlays}
      </div>
    );
  }
  // mosaic: one large, four small (fewer photos: a simpler layout); a carousel on phones
  const n = Math.min(photos.length, 5);
  return (
    <div data-variant={variant} {...part('gallery', 'root', parts, cn('relative', className))} data-studio={studio}>
      <div className="sm:hidden">
        <ElGallery v={undefined as never} photos={photosRaw} cover={cover} src={src} caption={caption} group={group} alt={alt} variant="carousel" className="aspect-[4/3] rounded-none" />
      </div>
      <div
        className={cn(
          'hidden gap-2 overflow-hidden rounded-2xl sm:grid',
          n >= 5 ? 'h-[min(28rem,60vh)] grid-cols-4 grid-rows-2' : n >= 3 ? 'h-[min(26rem,55vh)] grid-cols-3 grid-rows-2' : 'h-[min(26rem,55vh)] grid-cols-2',
        )}
      >
        {tile(0, n >= 3 ? 'col-span-2 row-span-2' : '', 1400, true)}
        {Array.from({ length: n - 1 }, (_, k) => tile(k + 1, '', 700))}
      </div>
      {photos.length > 1 && tourTo ? (
        <Link href={tourTo} {...part('gallery', 'more', parts, MORE)}>
          <GridIcon aria-hidden className="size-4" />
          {t('el.gallery.showAll', { count: String(photos.length) })}
        </Link>
      ) : photos.length > 1 ? (
        <button type="button" onClick={() => (remember(), setTour(true))} {...part('gallery', 'more', parts, MORE)}>
          <GridIcon aria-hidden className="size-4" />
          {t('el.gallery.showAll', { count: String(photos.length) })}
        </button>
      ) : null}
      {overlays}
    </div>
  );
}
