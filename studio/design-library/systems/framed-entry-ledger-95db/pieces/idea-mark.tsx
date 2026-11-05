import { ImageReveal, Photo, cn } from '@/kit';

/**
 * The site's idea: a item seen through a framed mark with a entry sticker on it.
 *
 * IdeaMark frames a photograph, or draws an empty framed mark with the item's name
 * across it when no photograph clearly shows that item.
 *   Large:  <IdeaMark entry="Ref 12" src="unsplash:…" alt="…" aspect="16/9" reveal sizes="(min-width: 768px) 60vw, 100vw" />
 *   Thumb:  <IdeaMark thumb src="unsplash:…" alt="…" aspect="4/3" sizes="112px" className="w-20 md:w-28" />
 *
 * ExampleIdeaMark is the home page's opening drawing.
 */
export function IdeaMark({
  src,
  alt = '',
  name,
  entry,
  aspect = '16/9',
  sizes = '100vw',
  reveal = false,
  priority = false,
  thumb = false,
  className,
}: {
  src?: string;
  alt?: string;
  name?: string;
  entry?: string;
  aspect?: '16/9' | '4/3';
  sizes?: string;
  reveal?: boolean;
  priority?: boolean;
  thumb?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      {src ? (
        <div className="[clip-path:polygon(9%_0,91%_0,100%_100%,0_100%)]">
          {reveal ? (
            <ImageReveal src={src} alt={alt} aspect={aspect} direction="up" sizes={sizes} priority={priority} />
          ) : (
            <Photo src={src} alt={alt} aspect={aspect} sizes={sizes} priority={priority} />
          )}
        </div>
      ) : (
        <div className="relative" style={{ aspectRatio: aspect.replace('/', ' / ') }}>
          <svg
            viewBox={['0', '0', '100', '100'].join(' ')}
            preserveAspectRatio="none"
            aria-hidden="true"
            className="absolute inset-0 h-full w-full"
          >
            <polygon
              points={['9,1', '91,1', '99.5,99', '0.5,99'].join(' ')}
              vectorEffect="non-scaling-stroke"
              strokeWidth={thumb ? 1.5 : 3}
              className="fill-surface stroke-ink"
            />
          </svg>
          {name && !thumb ? (
            <p className="absolute inset-0 flex items-center px-[14%] font-heading text-xl font-bold uppercase leading-tight text-ink md:text-4xl">
              {name}
            </p>
          ) : null}
        </div>
      )}
      {entry ? (
        <span className="absolute left-0 top-0 bg-accent px-3 py-1 font-heading tabular-nums text-accent-ink">
          {entry}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The home page's opening: a drawn framed mark with tab, bars and a large sticker,
 * holding an illustrative entry ticket. The ticket's words sit in the drawing from md: up
 * and in plain HTML beneath it on a phone. Leave `value` out to draw a blank line to fill in.
 */
export function ExampleIdeaMark({
  title,
  sticker,
  ticket,
  fields,
  className,
}: {
  title: string;
  sticker: string;
  ticket: string;
  fields: { label: string; value?: string }[];
  className?: string;
}) {
  const rows = fields.slice(0, 3);
  return (
    <div className={cn('w-full', className)}>
      <svg viewBox={['0', '0', '1200', '570'].join(' ')} role="img" aria-label={title} className="h-auto w-full">
        {/* glass */}
        <polygon
          points={['110,24', '1090,24', '1190,500', '10,500'].join(' ')}
          strokeWidth="8"
          strokeLinejoin="round"
          className="fill-surface stroke-ink"
        />
        {/* base curve */}
        <path d="M10,512 Q600,575 1190,512" fill="none" strokeWidth="6" className="stroke-rule" />
        {/* tab */}
        <rect x="592" y="24" width="16" height="26" className="fill-ink" />
        <rect x="520" y="48" width="160" height="44" rx="14" className="fill-ink" />
        {/* bars */}
        <g strokeLinecap="round" className="stroke-ink">
          <path d="M210,494 L590,462" fill="none" strokeWidth="8" />
          <path d="M640,494 L1020,462" fill="none" strokeWidth="8" />
        </g>
        <circle cx="210" cy="494" r="10" className="fill-ink" />
        <circle cx="640" cy="494" r="10" className="fill-ink" />
        {/* ticket */}
        <g>
          <rect x="370" y="118" width="520" height="320" rx="6" className="fill-ink" />
          <g className="hidden md:block">
            <text x="400" y="172" fontSize="34" fontWeight="700" className="fill-canvas font-heading uppercase">
              {ticket}
            </text>
            {rows.map((f, i) => {
              const y = 244 + i * 72;
              const value = f.value ?? '';
              return (
                <g key={f.label}>
                  <text x="400" y={y} fontSize="24" className="fill-canvas font-body">
                    {f.label}
                  </text>
                  {value ? (
                    <text
                      x="590"
                      y={y}
                      fontSize="28"
                      textLength={value.length > 18 ? 270 : undefined}
                      lengthAdjust="spacingAndGlyphs"
                      className="fill-canvas font-heading tabular-nums"
                    >
                      {value}
                    </text>
                  ) : null}
                  <line x1="590" x2="860" y1={y + 12} y2={y + 12} strokeWidth="2" strokeDasharray="8 8" className="stroke-rule" />
                </g>
              );
            })}
          </g>
        </g>
        {/* sticker */}
        <g transform="rotate(-5 230 130)">
          <rect x="130" y="74" width="210" height="116" className="fill-accent" />
          <text x="150" y="150" fontSize="50" fontWeight="700" className="fill-accent-ink font-heading uppercase">
            {sticker}
          </text>
        </g>
      </svg>
      <div className="mt-6 md:hidden">
        <p className="font-heading text-xl font-bold uppercase">{ticket}</p>
        <dl className="mt-3">
          {rows.map((f) => (
            <div key={f.label} className="flex justify-between gap-4 border-b border-rule py-3">
              <dt className="text-muted">{f.label}</dt>
              <dd className="font-heading tabular-nums">{f.value ?? ''}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
