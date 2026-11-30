# The site kit

You are writing the pages of one public website: real TSX on top of this kit. The kit owns the root layout, fonts,
colours, smooth scroll, forms and SEO files. You write `src/site/chrome/{header,footer}.tsx` (exporting `Header` and
`Footer`), `src/app/(pages)/**/page.tsx`, `src/sections/<page>/<id>.tsx` and, rarely, `src/components/*.tsx`.
A page composes sections, and exports `metadata` with its `title` and `description`.

## Imports

- Kit pieces: `@/kit`, and no deeper path.
- Site facts: `import { site } from '@/site/config'`. It holds `name`, `description`, `nav: { links, cta }`, `footer: { columns: [{ title, links }], note, hours?: string[], action?: { label, href } }`, `contact: { email, phone, address, socials: [{ network, url }] }` and `pages`. A link is `{ label, href }`; `cta` may be null, and any contact value may be empty.
- Also allowed: `motion/react`, `lucide-react`, `next/link`, your own `@/sections/*` and `@/components/*`. Nothing else.
- Kit pieces work from server components: import and use them, passing strings, numbers, arrays and JSX.
- A section needs `'use client'` only if it uses hooks, event handlers or `motion` directly. Pages are never client
  components. No handlers on anything in a server component. Copy stays in the server's HTML either way.

## Tokens

Colours, type and radii come from the site's tokens. Use these utilities, never hex values or Tailwind's palette.

| Utility | Means |
|---|---|
| `bg-canvas` `bg-surface` | the page; a raised or alternate area |
| `text-ink` `text-muted` | main text; secondary text |
| `bg-accent text-accent-ink` | the one strong colour, and text on it. `text-accent` only for large figures and marks: only `accent-ink` on `accent` is sure to read |
| `text-mark` `bg-mark` `text-mark-text` | the accent made sure to read on this tone, on any palette: `mark` for drawn marks and large figures (3:1), `mark-text` for words (4.5:1) |
| `border-rule` | thin lines (`border` alone already uses it) |
| `font-heading` `font-body` | the two faces. `h1`–`h6` already use the heading face |
| `text-display` `text-title` `text-lede` | hero size, section heading size, opening sentence. All fluid; they set their own line height |
| `rounded-site` `rounded-button` | the site's corner, the buttons' corner |
| `px-[var(--gutter)]` | the page gutter, when you aren't in a `Container` |

Inside a `Section`, every utility above follows its `tone`: don't re-colour by hand. Opacity works: `bg-canvas/90`.

## The pieces

Every animation honours reduced motion and shows its content with no JavaScript. `as` takes a tag name as a string
(`as="h1"`, `as="ul"`). All take `className`; wrappers pass on `id`, `style` and `aria-*`.

**Entrances**
- `Reveal({ as?, delay?, y?, x?, blur?, scale?, once?, amount?, children })`: fades and slides a block in on scrolling to it. Use it only where the section's `motion` names reveal, on one block, not on every section; some sites don't fade anything in.
- `Stagger({ as?, gap?, delay?, once?, amount?, children })` + `StaggerItem({ as?, children })`: items arrive one after another. `as="ul"` with `as="li"` for lists. Items may be nested in other elements.
- `SplitText({ text, as?, by?: 'word'|'char'|'line', delay?, gap?, once?, amount? })`: a headline rising by word, character or wrapped line. `\n` in `text` forces a break. `as` defaults to `span`, so write `as="h1"`. `char` loses kerning: only for a few large words.
- `ImageReveal({ src, alt, aspect?, direction?: 'up'|'down'|'left'|'right', sizes?, priority?, position?, delay?, once?, imgClassName? })`: a clip wipes a picture open as its scale settles. For one or two pictures that matter.

**Scroll**
- `Parallax({ speed?, children })`: content drifts against the scroll, `0.1` subtle, `0.3` strong, negative the other way. It moves its box, so give the box room or let it overlap on purpose.
- `StickySteps({ steps: { title, text, media? }[], mediaSide?: 'left'|'right' })`: pinned picture beside passing steps; a large pinned number if no step has `media`. A plain stack on phones. For a real sequence of 3 to 6 steps. No `overflow-hidden` on any ancestor: it breaks the pin.
- `ScrollProgress()`: thin bar at the top of the viewport. For long reads; put it once in a page.

**Movement and hover**
- `Marquee({ speed?, reverse?, pauseOnHover?, gap?, children })`: endless strip of its children; `speed` in pixels a second, `gap` in pixels. Give text `whitespace-nowrap`. For logos, names, a phrase.
- `CountUp({ value: string | number, duration? })`: counts to the number inside `"38"`, `"2,400"`, `"£13.50"`, `"24 h"`. Takes its size from the parent's text classes.
- `TiltCard({ max?, children })`: a card that leans to the mouse. `Magnetic({ strength?, children })`: a small target that leans to the mouse. Neither does anything on touch.

**Interactive**
- `Carousel({ label?, itemClassName?, bleed?, children })`: each child is a slide; native swipe, mouse drag, buttons, arrow keys. `itemClassName` sets slide width (default about three on desktop). `bleed` runs it edge to edge from the gutter: put it directly in a `Section`, outside `Container`.
- `Accordion({ items: { title: string, content: ReactNode }[], single?, defaultOpen? })`: questions and answers. `content` may be JSX.
- `Tabs({ items: { label: string, content: ReactNode }[], label? })`: one panel at a time. Up to five short labels.
- `Lightbox({ photos: { src, alt }[], columns?, aspect? })`: grid of pictures that open full screen.
- `ImageCompare({ before: { src, alt }, after: { src, alt }, beforeLabel?, afterLabel?, aspect?, start?, sizes? })`: two pictures of the same thing with a divide to drag between them. For a real before and after, with both pictures in the section's `media`.
- `Countdown({ to, ended?, labels? })`: days, hours, minutes and seconds to `to` (ISO 8601). Only for a date the brief gives, never an invented one. `ended` is what it says afterwards.

**Pictures and brand**
- `Photo({ src, alt?, aspect?, fill?, width?, height?, sizes?, priority?, position?, imgClassName? })`: see Pictures below.
- `Logo({ height?, mode?: 'image'|'wordmark' })`: the uploaded logo, or the name in the heading face. Wrap it in your own link.

**Building blocks**
- `Section({ as?, tone?: 'canvas'|'surface'|'ink'|'accent', pad?: 'none'|'sm'|'md'|'lg', id?, children })`: one band of a page, default `md` on `canvas`. `id` makes it a link target. It is positioned, so `absolute` children sit inside it.
- `Container({ width?: 'narrow'|'default'|'wide'|'full', children })`: centres and keeps the gutter. `narrow` for reading, `wide` for big layouts.
- `Button({ variant?: 'solid'|'outline'|'ghost', size?: 'sm'|'md'|'lg', ...buttonProps })`: for actions; needs a client section for its handler.
- `LinkButton({ href, variant?, size?, arrow?, magnetic?, children })`: for going somewhere. Other sites open in a new tab.
- `SiteForm({ id, submitLabel?, look? })`: a form from `src/site/forms.ts`. `look`: `boxed` (two columns of boxed fields, the default), `underline` (fields as a single rule under the words), `ledger` (one field a row, the label in a column on the left), `single` (one wide column of large fields, a full-width button); the variety card names it. See Forms.
- `MapEmbed({ address, title?, aspect? })`: Google map of an address.
- `Grain({ opacity? })`: film grain over a positioned parent. `GradientField({ intensity? })`: slow drift of accent and surface; put it first inside a `Section`.
- `cn(...classes)`: joins classes; of two that conflict, the later wins.

**Effects.** Only when the section's `motion` names one: most would read as a template on most sites.
- `Highlight({ children })`: words marked as if with a highlighter, swept in on scrolling to them. A phrase, not a sentence.
- `WordRotate({ words, every? })`: one word in a sentence that changes while on screen. Inline: put it in a heading, next to fixed words.
- `StackCards({ items, cardClassName? })`: cards that pin and slide over each other as the page scrolls. 3 to 6, for a real sequence. No `overflow-hidden` on any ancestor.
- `TextPath({ text, path?: 'wave'|'arc'|'rise', speed? })`: a short phrase running along a curve, in the heading face and current colour.
- `Pattern({ kind?: 'dots'|'grid'|'lines', gap?, fade?: 'none'|'edges'|'bottom' })`: a quiet field behind a section, in the line colour. First inside a `Section`.
- `Globe({ markers?: { location: [lat, lng], size? }[], className? })`: a slowly turning globe in the site's colours, for an organisation that really works across places. Give its box a size.
- `RollingNumber({ value })`: a figure whose digits roll into place on scrolling to it: `"2,400"`, `"£13.50"`.
- `ShaderField({ kind: 'dot-terrain'|'contour-lines'|'ridgeline'|'halftone-screen'|'grain-gradient', textAt?: 'left'|'right'|'center'|'none', seed?, className? })`: a field drawn in code behind a section, in the site's colours, kept quiet where `textAt` says the words are. First inside a `Section`. Only when the section's `motion` names `shader`, and once on a page. `dot-terrain` is a laser scan of rolling land, `contour-lines` a topographic map, `ridgeline` stacked lines rising into peaks, `halftone-screen` a magazine print, `grain-gradient` soft colour under film grain.

**Pictures of a product**: `DeviceFrame({ kind?: 'browser'|'phone', address?, children })`: a screen in a browser window or phone, in the site's colours. Put a `Photo` or something drawn inside.

**Charts** (server components only: never in a file with `'use client'`)
- `Chart({ type, rows, id?, title?, summary?, legend? })`: drawn on the server as SVG in the site's colours and face, on any tone, with no JavaScript needed; a narrow column gets its own layout. `rows` is a table of strings, figures as they are read ("£1,200", "48K", "72%"). `bars`, `line`, `area`, `donut`, `funnel`: `{ label, value }`. `stackedBars`, `radar`: `{ label, <series>: value }`. `slope`: `{ label, <before>: value, <after>: value }`. `treemap`: `{ label, value, group? }`. `sankey`: `{ from, to, value }`. `waterfall`: `{ label, value }`, first and last are totals. `gauge`: one `{ label, value, of }`. `progressRing`: first row `{ label, value: "72%" }`. `milestoneTrack`: `{ label, value: "72%", when? }`. `starRatings`: `{ label: "5", value }`. `calendarHeatmap`: `{ label: "2026-05-04", value }`. Two of one type on a page need different `id`s. A chart states numbers as true: only figures from the plan.

**Ready-made sections.** A whole section from props, in the site's design: `FeatureList`, `StatsBand`, `FaqList`, `CtaBand`, `ContactBlock`, `MapBlock`, `Timeline`, `PriceTable`, `CompareTable`, `DataTable`, `GalleryGrid`, `LogoWall`, `TeamGrid`, `Testimonials`, `ChartBlock`. A section file holding one of these (it starts `// @studio-block`) was drawn from the plan: change its props, or replace it with your own markup if a change needs more than they offer.

**Openings**
- `HomeOpening({ layout, heading, body?, eyebrow?, cta?, second?, photos?, media?, side?, items?, aside?, split?, tone?, className?, headingClassName?, bodyClassName? })`: the home page's opening section in one of eight layouts: `statement` (one huge centred line), `caption` (a picture or film filling the screen, words small at its foot), `split` (words in one half, picture or film in the other; `side`), `overlap` (a large picture, a panel of words over its corner), `collage` (three or four `photos` scattered round the heading), `index` (`items`: the site's contents as a large numbered list), `marquee` (the heading as a slow ticker), `form` (the heading beside `aside`: the SiteForm). In the other layouts `aside` is a small live piece set with the words, over the buttons (a `Countdown`, one figure). `media` takes a film (`BackgroundVideo`), a depth scene or the design's mark in place of the lead photo. Its h1 is the page's.

**Chrome**
- `ScrollHeader({ hideOnScroll?, threshold?, className, scrolledClassName, children })`: the `<header>`. Sticky; add `fixed inset-x-0` to float over a hero. Style the scrolled state in `scrolledClassName`.
- `MobileMenu({ links, cta? })`: menu button and full-screen panel, only below `md`. Pass `site.nav.links` and `site.nav.cta`.
- `ActiveLink({ href, className, activeClassName, children })`: a nav link that knows its page is open.
- `SiteHeader({ form, links, cta?, strip?, floating?, hideOnScroll?, className?, scrolledClassName?, linkClassName?, activeClassName?, logoHeight? })`: the whole header in one of nine forms: `bar`, `centred` (links either side of the mark), `pill` (floating), `strip` (a thin strip of `strip` words above a bar), `overlay` (a Menu button at every width), `rail` (a rail down the left on wide screens; the page moves beside it), `bottom` (a tab bar at the foot of phones), `stacked` (a large mark on its own row, the links across a ruled row under it, the action as a text link), `ledger` (numbered links between thin rules, the action as a text link). Pass `site.nav.links` and `site.nav.cta`; the design styles it, the form stays.
- `SiteFooter({ form, tone?, className?, headingClassName?, linkClassName?, nameClassName?, nameSize?, panelClassName?, labels?, logoHeight?, children? })`: the whole footer in one of five forms, drawn from `site` (footer columns, note, hours and action; contact; the name), each contact detail once: `columns` (the mark and the note, a column for each group of links, contact details and hours, small print under a rule), `one-line` (a single row: the mark, a few links, one way to reach them, the year), `giant-type` (a short row of links and the contact details, then the name set as wide as the page; `nameClassName` for its face, `nameSize` under 1 for a wide or uppercase face), `panels` (two or three tinted panels: how to visit or reach them, the pages, the main action), `colophon` (a quiet centred block: the mark, the note, the links inline, the details). `tone` as a Section's; `children` add one quiet line above the small print. The design styles it, the form stays.

```tsx
<ScrollHeader hideOnScroll scrolledClassName="bg-canvas/90 backdrop-blur-md">
  <Container width="wide" className="flex h-[4.5rem] items-center justify-between gap-6">
    <Link href="/" aria-label={`${site.name}, home`}><Logo height={32} /></Link>
    <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
      {site.nav.links.map((l) => <ActiveLink key={l.href} href={l.href} className="text-muted hover:text-ink" activeClassName="text-ink">{l.label}</ActiveLink>)}
    </nav>
    <MobileMenu links={site.nav.links} cta={site.nav.cta} />
  </Container>
</ScrollHeader>
```

## Pictures

- `src` is `unsplash:<id>`, `asset:<key>` (an upload, from `src/site/assets.ts`) or `/path`. Use the ids and keys you were given.
- `aspect="4/5"` makes a box of that shape, cropped to fill. `fill` fills the nearest `relative` parent, which must have a height. With neither, an asset takes its own shape and anything else is 4/3.
- `className` styles the box (rounding, placement), `imgClassName` the image (`object-contain`, hover scale), `position` the crop (`'center top'`).
- `sizes` says how wide it shows and picks the file, e.g. `sizes="(min-width: 768px) 50vw, 100vw"`. Give it whenever you know.
- `priority` on the hero picture only. `alt` describes the picture; `alt=""` for decoration.
- A wrong key shows a quiet block with the alt text, so check keys rather than rely on that.

## Forms

`<SiteForm id="enquiry" />` draws the fields, checks them, stops spam, sends, and shows the success sentence in its place.
Lay out only what's around it. The ids are the keys of `src/site/forms.ts`. There is no other way to send anything.

## Examples

These show how the pieces are used, not how a site should look: a site's layout comes from its design family and its composition.

Words over a picture that fills the band, a heading in the middle.

```tsx
import { Container, LinkButton, Photo, Reveal, Section, SplitText } from '@/kit';

export function Hero() {
  return (
    <Section tone="ink" pad="none" className="relative flex min-h-[80svh] items-center overflow-hidden">
      <Photo fill priority src="unsplash:1442512595331-e89e73853f31" alt="A kettle poured over a glass brewer" sizes="100vw" className="absolute inset-0 -z-10" imgClassName="opacity-50" />
      <Container className="py-24 text-center">
        <SplitText as="h1" by="line" text={'Slow coffee,\npoured to order.'} className="mx-auto max-w-[16ch] text-display font-semibold" />
        <Reveal delay={0.4}>
          <LinkButton href="/menu" size="lg" className="mt-8">See the menu</LinkButton>
        </Reveal>
      </Container>
    </Section>
  );
}
```

Cards that arrive one after another, and a figure counted up inside each.

```tsx
import { Container, CountUp, Section, Stagger, StaggerItem } from '@/kit';

const FIGURES = [{ value: '38', label: 'farms we buy from' }, { value: '2,400', label: 'kilos roasted last year' }, { value: '£13.50', label: 'for a typical bag' }];

export function Figures() {
  return (
    <Section tone="surface" pad="md">
      <Container>
        <Stagger as="ul" className="grid gap-4 md:grid-cols-3">
          {FIGURES.map((f) => (
            <StaggerItem as="li" key={f.label} className="rounded-site bg-canvas p-8">
              <p className="text-title font-semibold"><CountUp value={f.value} /></p>
              <p className="mt-2 text-muted">{f.label}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  );
}
```

A gallery that runs off the edge of the page.

```tsx
import { Carousel, Container, Photo, Reveal, Section } from '@/kit';

const PHOTOS = [{ src: 'unsplash:1501339847302-ac426a4a7cbb', alt: 'The bar under its lit sign', caption: 'The bar' }, { src: 'unsplash:1509042239860-f550ce710b93', alt: 'Cups among potted plants', caption: 'The back room' }, { src: 'unsplash:1447933601403-0c6688de566e', alt: 'Roasted coffee beans', caption: 'This week’s roast' }];

export function Gallery() {
  return (
    <Section pad="lg">
      <Container>
        <Reveal as="h2" className="mb-10 text-title font-semibold">The bar is at the front of the roastery</Reveal>
      </Container>
      <Carousel bleed label="Photos of the bar">
        {PHOTOS.map((p) => (
          <figure key={p.src}>
            <Photo src={p.src} alt={p.alt} aspect="4/5" sizes="(min-width: 1024px) 36vw, 84vw" className="rounded-site" />
            <figcaption className="mt-3 text-sm text-muted">{p.caption}</figcaption>
          </figure>
        ))}
      </Carousel>
    </Section>
  );
}
```

A sticky story: the page slows down around one process.

```tsx
import { Container, Reveal, Section, StickySteps } from '@/kit';

const STEPS = [
  { title: 'Green coffee arrives in jute', text: 'Every lot is sample-roasted and cupped before we commit to a sack.', media: 'unsplash:1447933601403-0c6688de566e' },
  { title: 'Fourteen minutes on the drum', text: 'It takes longer to bring the heat through, which keeps these coffees sweet.', media: 'unsplash:1514432324607-a09d9b4aefdd' },
  { title: 'Three days of rest', text: 'We hold each roast for three days and cup it again before it goes on the list.', media: 'unsplash:1509042239860-f550ce710b93' },
];

export function Story() {
  return (
    <Section id="roast" tone="surface" pad="lg">
      <Container>
        <Reveal as="h2" className="text-title font-semibold">How a sack becomes a bag</Reveal>
        <StickySteps steps={STEPS} className="mt-12 md:mt-0" />
      </Container>
    </Section>
  );
}
```

## Rules

- Never `<img>`, `dangerouslySetInnerHTML`, `process.env` or raw `fetch`. Pictures through `Photo`, forms through `SiteForm`.
- Motion must never hide content for good or shift the layout. Using `motion` yourself: animate only `opacity` and `transform`, start from values that keep the element's space, and never leave it at `opacity: 0`.
- Nothing wider than the screen at 390 px: no fixed widths over about 340 px, `whitespace-nowrap` only inside `Marquee`, grid columns collapse with `md:` prefixes.
- No raw colours. Contrast comes from `Section` tones, not from new colours.
- One memorable moment on a page. Reveal a heading or a block, not every line, and don't put the same entrance on every section. Vary the layout between sections, within what the site's design family allows.
- Links to pages in the site go through `next/link`, `LinkButton` or `ActiveLink`. In-page links are `#id` of a `Section`.
