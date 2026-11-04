/**
 * The design families: truly different ways of building a website, so that two sites differ with their colour and type
 * taken away. One is chosen for each site (seed.ts). Its `never` and `must` patterns are enforced on the code the agents
 * write (checker.ts), and the rest is what the art director, composers and writers read.
 *
 *   bun studio/builder/src/site/families.ts --check
 *
 * A new family: give it its own alignment, its own way of showing lists and pictures, and its own opening, ending, header
 * and footer. If it could be mistaken for another in a greyscale thumbnail, it isn't a family yet.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type DesignPattern = { regex: string; why: string; files?: string };
export type Family = {
  id: string;
  name: string;
  /** How this kind of website thinks. */
  idea: string;
  /** Who it fits and who it doesn't: the family judge reads this. */
  suits: string;
  /** lead: pictures carry it. support: some, only if they fit. none: no stock at all, it draws what it needs in code. */
  photos: 'lead' | 'support' | 'none';
  /** May its canvas be cream or a warm off-white? Refused everywhere else. */
  paper: boolean;
  structure: string[];
  headings: string;
  lists: string;
  pictures: string;
  tones: ('canvas' | 'surface' | 'ink' | 'accent')[];
  toneRule: string;
  scales: ('calm' | 'editorial' | 'display')[];
  radius: [number, number];
  buttons: ('square' | 'rounded' | 'pill')[];
  buttonRule: string;
  moves: string[];
  fonts: [string, string][];
  colours: string[];
  heroes: string[];
  innerOpenings: string[];
  closings: string[];
  headers: string[];
  footers: string[];
  rhythms: string[];
  /** For the content planner: what a home page tends to lead with here. */
  pageShape: string;
  example: string;
  never: DesignPattern[];
  must: DesignPattern[];
};

/** Sites from before families all look like this one: they count as having used it. */
export const HOUSE_STYLE = 'public-record';

export const familyById = (id: string): Family | undefined => FAMILIES.find((f) => f.id === id);

export const FAMILIES: Family[] = [
  {
    "id": "front-desk",
    "name": "Front Desk",
    "idea": "The site works like a good receptionist: it asks what you came for, sends you to the right answer, and keeps the phone number, the price and the next step in plain sight.",
    "suits": "Places people come to with a problem and some worry: dentists, GPs, vets, physios, opticians, high-street solicitors, small-firm accountants, garages, plumbers, electricians, cleaners, care homes, driving schools, council and charity help services. Needs no photographs. Wrong for luxury goods, fashion, portfolios, venues sold on atmosphere, and anything that depends on a big picture or a story.",
    "photos": "support",
    "paper": false,
    "structure": [
      "Page-level Sections are `tone=\"canvas\"` with `pad=\"sm\"`, each holding one default `Container`. There are no full-width colour bands: colour lives in panels inside the Container.",
      "A panel is `<Section as=\"div\" tone=\"surface\" pad=\"none\" className=\"rounded-site p-6 md:p-10\">`, and everything inside it follows its tone. Panels sit in `grid gap-4 md:grid-cols-2`, or `md:grid-cols-3` when they are small, and never more than three across.",
      "The first screen of the home page is routes: a centred headline in `mx-auto max-w-3xl text-center`, then 3 to 6 doors. The visitor can pick their reason for coming without scrolling.",
      "A door is one whole-surface `next/link`: `group flex items-center gap-4 rounded-site bg-surface p-5 text-left transition-colors hover:bg-accent hover:text-accent-ink`, with a lucide icon in a `grid size-12 shrink-0 place-items-center rounded-full bg-canvas text-ink` chip, a `text-lg font-semibold` title, one line in `text-muted group-hover:text-accent-ink`, and its price or wait in `ml-auto font-semibold` if the plan gives one.",
      "Practical facts are big: phone, address and hours in `text-xl font-semibold`, never `text-sm`, and the phone number is a `tel:` link wherever it appears.",
      "A section heading is centred above its panels; the words inside panels are left aligned, and no reading column is wider than `max-w-3xl`.",
      "Every page ends with something to press, so nobody scrolls back up to act."
    ],
    "headings": "Section headings: `mx-auto mb-8 max-w-2xl text-center text-title font-semibold`, with no label above, no number and no line below. Titles inside panels and doors: `text-lg font-semibold`. Small text is `text-sm text-muted` in sentence case. Hierarchy comes from filled panels and icon chips, not from lines or tiny labels.",
    "lists": "Services: doors, stacked in `max-w-3xl` or in `md:grid-cols-2`. Steps: one panel with numbered `grid size-10 place-items-center rounded-full bg-accent text-accent-ink` circles in a `md:grid-cols-4` row. Prices: a panel of `flex justify-between` rows, `rounded-button px-4 py-3 even:bg-canvas`, figures in `tabular-nums font-semibold`. People: `size-24 rounded-full` portraits with name and role centred below, `grid-cols-2 md:grid-cols-4`. FAQs: `<details className=\"rounded-site bg-surface p-5\">` panels with a `<summary className=\"cursor-pointer list-none font-semibold\">`, in `space-y-3`.",
    "pictures": "Few: at most two a page and never in the first section. A picture is `rounded-site` at `aspect=\"4/3\"`, beside a panel, and shows this practice's own room or people, so uploads first; stock only if a visitor would believe it is theirs, otherwise leave it out. Lucide icons in round chips and `MapEmbed` stand in, and the site works with no photographs at all.",
    "tones": [
      "canvas"
    ],
    "toneRule": "Every page-level section is `canvas`. Colour comes from panels: mostly `surface`, one `ink` panel for the practical facts, and one `accent` panel for the last action on a page.",
    "scales": [
      "calm"
    ],
    "radius": [
      14,
      24
    ],
    "buttons": [
      "pill",
      "rounded"
    ],
    "buttonRule": "One solid `LinkButton` per panel, labelled with a verb and a noun (\"Book a check-up\"), with no arrow of any kind. A phone number can be a `LinkButton variant=\"outline\" href=\"tel:…\"` with a lucide `Phone` icon before the number. Doors fill with the accent on hover. Text links are `underline underline-offset-4`.",
    "moves": [
      "reveal",
      "stagger",
      "count-up"
    ],
    "fonts": [
      [
        "bricolage",
        "figtree"
      ],
      [
        "lexend",
        "source-serif"
      ],
      [
        "rubik",
        "lora"
      ],
      [
        "red-hat-display",
        "nunito"
      ],
      [
        "outfit",
        "literata"
      ],
      [
        "plus-jakarta",
        "karla"
      ]
    ],
    "colours": [
      "White canvas, a clearly tinted mint or sky surface for doors and panels, deep teal or pine ink, and one clean saturated accent such as teal or coral for door hovers and buttons.",
      "Pale ice-blue canvas, white surface so doors stand off the page like cards, navy ink, and a coral or tangerine accent as the one thing to press.",
      "White canvas, soft lilac or blush surface, deep aubergine ink, and a strong tangerine or magenta accent.",
      "Pale mint canvas, white surface, bottle-green ink, and a tomato accent kept mostly for the urgent door."
    ],
    "heroes": [
      "A centred promise over a stack of doors: `text-display font-semibold` in `mx-auto max-w-3xl text-center`, one `text-lede text-muted` line, then 3 to 5 doors in `mx-auto mt-8 grid max-w-3xl gap-3`, with the phone number in `text-xl font-semibold` centred underneath.",
      "A centred promise over door tiles: the headline, then `mt-10 grid gap-4 md:grid-cols-3` of tall doors with the icon chip on top and title and line below, `p-6`; the most urgent door is `bg-accent text-accent-ink`.",
      "The urgent line first: a slim `ink` panel, `rounded-site px-6 py-4`, at the very top says what to do if it is urgent and holds the phone button; below it the centred headline and the other doors in `md:grid-cols-2`.",
      "One big panel: `rounded-site bg-surface p-8 md:p-14 text-center` holds the headline, one line, and phone and book buttons side by side; under it a `md:grid-cols-4` row of small doors."
    ],
    "innerOpenings": [
      "A `surface` panel, `rounded-site p-8 md:p-12 text-center`, with the page title in `text-title font-semibold`, one line, and the page's main action. No picture.",
      "A centred title and one line on the page, then a row of jump pills, `rounded-full bg-surface px-4 py-2`, linking to each section of the page by `#id`.",
      "A centred title and one line, then straight into the page's first doors or panels, with no gap section."
    ],
    "closings": [
      "The last door: a `tone=\"accent\"` panel, `rounded-site p-8 md:p-14 text-center`, with a one-line heading, the phone number at `text-title`, and one button.",
      "Two panels side by side: a `surface` panel holding `<SiteForm>`, and an `ink` panel with phone, address and hours in `text-xl font-semibold`.",
      "Three small doors in `md:grid-cols-3`: call, book, find us, each with its icon chip and one line."
    ],
    "headers": [
      "A solid sticky bar, `ScrollHeader className=\"bg-canvas\" scrolledClassName=\"shadow-sm\"`: logo left, links, then the phone as a `tel:` link with a `Phone` icon and `LinkButton size=\"sm\"` for `site.nav.cta`. On phones: logo, a round `tel:` button in `grid size-11 place-items-center rounded-full bg-surface`, `MobileMenu`.",
      "Phone first: logo left, the phone number in the middle in `text-xl font-semibold`, CTA right, and under them the links as a row of pills, `rounded-full bg-surface px-4 py-1.5`; on phones logo, round `tel:` button and `MobileMenu`.",
      "Two stacked rows: a `bg-surface text-sm` row with phone and email, then logo, links and CTA on `bg-canvas`; on phones the top row keeps only the phone number."
    ],
    "footers": [
      "Three `rounded-site bg-surface p-6` panels in `grid gap-4 md:grid-cols-3` inside the Container: how to reach you (phone, email), where you are (address), the pages (`site.footer.columns`), then `site.footer.note` in `text-sm text-muted`.",
      "Three small doors in `grid gap-3 md:grid-cols-3` (call, write, find us), each with its icon chip and the detail in `text-lg font-semibold`, then the footer links in one `text-sm` row and the note beneath."
    ],
    "rhythms": [
      "Short and dense: `pad=\"sm\"` throughout, one row of panels after another, never more than a screen without something to press.",
      "Answer by answer: each section opens with a centred plain heading and goes straight into its panels, widening from `max-w-3xl` stacks to full Container rows and back.",
      "One calm pause: among the panel rows, one section is only a centred `text-title` sentence with `pad=\"md\"`."
    ],
    "pageShape": "Home leads with routes and contact, not a story. hero: a plain promise under 8 words, one line, and `items` as the doors ({ title, text, price or wait if the brief gives one, page }). Then services or pricing, a contact or map section with hours and address, a small team section, a short faq, and a cta with the form. Inner pages answer in this order: what it is, what it costs, what happens, how to book. No `eyebrow`. Pictures are optional.",
    "example": "Hero in a default `Container`: `mx-auto max-w-3xl text-center` holds the h1 in `text-display font-semibold` and one `text-lede text-muted` line. Below, `Stagger as=\"ul\" className=\"mx-auto mt-8 grid max-w-3xl gap-3\"` with four doors, each a `next/link` in `group flex items-center gap-4 rounded-site bg-surface p-5 text-left transition-colors hover:bg-accent hover:text-accent-ink`: icon in a `size-12 rounded-full bg-canvas text-ink` chip, title `text-lg font-semibold`, line `text-muted group-hover:text-accent-ink`. At 390 px the same stack.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "<LinkButton\\b[^>]*\\barrow\\b|\\b(?:ArrowRight|ArrowUpRight|MoveRight)\\b|→|&rarr;",
        "why": "This design family doesn't put arrows on buttons or links: the words are enough."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      },
      {
        "regex": "-m[lrx]-\\[[^\\]]*--gutter",
        "why": "This design family doesn't run pictures off one edge of the screen: keep them inside the page, or make them truly full width."
      }
    ],
    "must": []
  },
  {
    "id": "product-stage",
    "name": "Product Stage",
    "idea": "The product is on stage: every section is one centred sentence above a large working piece of the product, drawn in code from the section's own words, so the visitor sees it operate before being asked to believe anything.",
    "suits": "B2B software, fintech, developer tools, APIs, data and AI products, apps, and any company selling a process that can be drawn as a diagram: payments, reconciliation, logistics, compliance. The buyer compares tools and wants to see how the thing works. Moods: exact, capable, modern. A freelance engineer can use it too, if the work is a product. Wrong for restaurants, hotels, clinics, schools, culture, or anyone whose offer is a place, a person or a feeling: there is no interface to show.",
    "photos": "none",
    "paper": false,
    "structure": [
      "Every section is a centred stack: heading `text-center mx-auto max-w-3xl`, at most one `text-lede text-muted` sentence (`mx-auto max-w-2xl`), then one large drawn panel in `Container width=\"wide\"` with `mt-12 md:mt-16`. Two or three small panels in `md:grid-cols-3` may replace the big one. A heading never sits beside its content.",
      "The panel is a window built in code: `overflow-hidden rounded-site border bg-canvas shadow-xl`, a `bg-surface px-5 py-3 text-sm font-medium` strip naming the view, then a `grid gap-px bg-rule` list whose rows are `grid grid-cols-[minmax(0,1fr)_auto] gap-4 bg-canvas px-5 py-4`, with status pills `rounded-full bg-accent px-3 py-1 text-sm text-accent-ink`. Make the window a signature piece that takes children.",
      "The window shows the client's own object (an invoice, a shipment, a query), not a generic dashboard. Its labels, statuses and rows use only the plan's words, and `text-sm text-muted` words in the strip say it is an illustration. No invented figures, customers or logos.",
      "A process is drawn, not listed: rounded nodes `rounded-site border bg-surface px-6 py-5` in `flex flex-col items-center md:flex-row md:justify-center`, joined by `h-8 w-0.5 md:h-0.5 md:w-16 bg-accent` connectors. Code is a `pre` in `overflow-x-auto p-5 font-mono text-sm` inside a window.",
      "On a phone every panel stays inside the screen: rows keep two columns with `min-w-0`, any third column gets `hidden md:block`, and long labels wrap."
    ],
    "headings": "`h1` `text-display font-semibold` and `h2` `text-title font-semibold`, both `text-center mx-auto max-w-3xl`, in sentence case, saying what the product does. No eyebrow, label, number or line near them. Small text lives only inside panels: `text-sm` in sentence case.",
    "lists": "Features are views of the product, not a list. Best is kit `Tabs` with up to five short labels and `className=\"[&_[role=tablist]]:justify-center [&_[role=tablist]]:shadow-none\"`, each panel a window. Otherwise three small windows in `md:grid-cols-3` with a title and one sentence under each. Pricing: `md:grid-cols-3` cards, the middle one `<Section as=\"div\" tone=\"ink\" pad=\"none\" className=\"rounded-site p-8\">`. FAQ: `Accordion` in `Container width=\"narrow\"` with `className=\"border-t-0 [&>div]:mb-3 [&>div]:rounded-site [&>div]:border-b-0 [&>div]:bg-surface [&>div]:px-6 text-left\"`. Names in a `Marquee` only if the brief gives them.",
    "pictures": "No stock photographs: the product drawn in code is the picture. The client's own uploads (screenshots, product shots) go inside a window frame or a `rounded-site` box, never as a background. Plan no `media` unless there are uploads, and give interface sections `items` whose words the panel can show.",
    "tones": [
      "canvas",
      "surface",
      "ink"
    ],
    "toneRule": "Mostly `canvas`. The section right after the hero is `surface`, so the hero's window can straddle the join. One section mid-page goes `ink` for the engine room: a diagram, code or security. The ending is a contained panel, never a full-width band, and there are no `accent` bands.",
    "scales": [
      "calm",
      "editorial"
    ],
    "radius": [
      10,
      20
    ],
    "buttons": [
      "rounded",
      "pill"
    ],
    "buttonRule": "Two actions side by side, centred: a solid `LinkButton` with no arrow for the main action, then `LinkButton variant=\"ghost\" arrow` for the second. That ghost link is the only place an arrow appears. Text links are `underline underline-offset-4`.",
    "moves": [
      "reveal",
      "stagger",
      "split-text",
      "count-up",
      "marquee",
      "tilt"
    ],
    "fonts": [
      [
        "space-grotesk",
        "inter"
      ],
      [
        "inter-tight",
        "ibm-plex-sans"
      ],
      [
        "geist",
        "figtree"
      ],
      [
        "schibsted-grotesk",
        "public-sans"
      ],
      [
        "instrument-sans",
        "ibm-plex-sans"
      ],
      [
        "sora",
        "dm-sans"
      ],
      [
        "martian-mono",
        "inter"
      ]
    ],
    "colours": [
      "Dark stage: `canvas` near-black with a cool cast, `surface` one step lighter for panels, `ink` cool white, `muted` blue-grey, `rule` a faint lighter grey; `accent` one electric colour from the product's world (signal green, amber, coral) with near-black `accentInk`. On this palette the `ink` tone is the one light band.",
      "Bright lab: `canvas` pure white, `surface` a pale cool tint of the accent's hue, `ink` near-black blue or green, `rule` pale cool grey; `accent` one saturated colour (vermilion, emerald, magenta) with white `accentInk`.",
      "Tinted room: `canvas` a very pale saturated tint (ice, mint, pale lilac), `surface` pure white so panels pop, `ink` the darkest shade of the same hue; `accent` its strong complementary colour.",
      "Brand colour: `canvas` a deep colour that belongs to the client (forest, petrol, aubergine), `surface` a lighter step of it, `ink` near-white, `muted` a pale tint; `accent` pale lime or yellow with dark `accentInk`."
    ],
    "heroes": [
      "Centred stack: `SplitText` `h1`, one `text-lede` sentence and the two actions, then a window with 4 to 6 rows in `Container width=\"wide\"` `mt-14 md:mt-20`, rows arriving with `Stagger`. The window straddles the next section: `pad=\"none\" className=\"pt-16 md:pt-24\"`, with `<div aria-hidden=\"true\" className=\"absolute inset-x-0 bottom-0 -z-10 h-1/3 bg-surface\" />` first in the section, and the next section `surface`.",
      "A demo you can click: centred `h1` and one button, then kit `Tabs` with three labels from the plan, centred, each panel a window showing a different view of the product.",
      "Request and result: centred `h1` and the two actions, then two windows `grid gap-4 md:grid-cols-2` in `Container width=\"wide\"`: left a `font-mono text-sm` code block, right the result as rows, both from the plan's words. For developer tools and APIs.",
      "Diagram first: centred `h1`, then a wide `rounded-site bg-surface p-8 md:p-14` panel holding a flow of 3 to 5 nodes named from the plan, joined by connectors, with a dot travelling the line through `motion` (transform and opacity only).",
      "Before and after: centred `h1`, then two panels `grid items-center gap-4 md:grid-cols-2`: left a muddle of small tilted cards (`-rotate-3`, `rotate-2`, `shadow-md`) with the plan's words for the old way, right the same words as tidy rows with status pills."
    ],
    "innerOpenings": [
      "Centred `h1` at `text-display` or `text-title` and one `text-lede` sentence, `pad=\"none\" className=\"pt-16\"`, then the first window straight after with `mt-12`, so the page shows something in its first screen.",
      "A contained panel: `Container width=\"wide\"` holding `rounded-site bg-surface px-6 py-16 md:py-24 text-center` with the `h1` and sentence; the next section's panel follows close below."
    ],
    "closings": [
      "A contained dark panel, not a band: `<Container width=\"wide\"><Section as=\"div\" tone=\"ink\" pad=\"none\" className=\"rounded-site px-6 py-16 text-center md:py-24\">`, with a `text-title` heading and the two actions.",
      "Form in a panel: centred `text-title` heading and a sentence, then `<SiteForm className=\"mx-auto mt-8 max-w-xl rounded-site bg-surface p-6 text-left md:p-8\" />` on `canvas`.",
      "The product again: a last, narrower window (`mx-auto max-w-3xl`) under a centred heading, whose final row holds the main action as a solid `LinkButton`."
    ],
    "headers": [
      "A floating island: `<ScrollHeader className=\"px-3 pt-3\">` around `mx-auto flex max-w-5xl items-center justify-between gap-6 rounded-full border bg-canvas/85 py-2 pr-2 pl-5 shadow-lg backdrop-blur-md`: logo left, `text-sm` links in the middle, small solid CTA right, `MobileMenu` on a phone.",
      "A full-width bar: `grid h-16 grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_1fr] items-center` in `Container width=\"wide\"`, logo left, links centred, CTA at the right; `className=\"bg-canvas\" scrolledClassName=\"bg-canvas/85 shadow-sm backdrop-blur-md\"`."
    ],
    "footers": [
      "A product footer on `canvas`: `grid grid-cols-2 gap-8 md:grid-cols-6` in `Container width=\"wide\"`, logo and note across two columns, then `site.footer.columns` as `text-sm text-muted` lists under `text-sm font-semibold` titles.",
      "Compact and centred: `flex flex-col items-center gap-4 text-center`: logo, one `flex flex-wrap justify-center gap-x-6` row of links, then email and note in `text-sm text-muted`."
    ],
    "rhythms": [
      "Stage, stage, pause: two sections with big windows, then one short centred sentence at `text-title` in `Container width=\"narrow\"`, and again.",
      "Light to dark: `canvas`, `surface`, the one `ink` engine room in the middle of the page, then back to `canvas` for proof and the ending.",
      "Shrinking panels: the hero's window is the widest, each later panel narrower (`wide`, `default`, `max-w-3xl`), ending on the contained closing panel."
    ],
    "pageShape": "Home leads with the product working, not with a claim: hero with a drawn interface, features as views, custom or timeline for how it works (the one dark section), stats or testimonials only if the brief gives them, pricing or faq, cta. Inner pages: product, pricing, security, about. No `eyebrow`. Interface sections need `items` holding the interface's own words (row labels, statuses, step names), 3 to 6 per view, and illustrative ones go in `samples`. No photographs in `media` unless the person uploaded them.",
    "example": "Heading `text-title font-semibold`, `text-center mx-auto max-w-3xl`, then kit `Tabs` in `Container width=\"wide\"` with the three item titles as centred labels. Each panel is the site's window piece: a `bg-surface` strip naming the view, then rows in `grid gap-px bg-rule`, each `bg-canvas px-5 py-4` with the item's words left and a `rounded-full bg-accent text-accent-ink` status pill right. Rows arrive with `Stagger`; on a phone the pill drops under the words.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "<LinkButton\\b[^>]*\\barrow\\b|\\b(?:ArrowRight|ArrowUpRight|MoveRight)\\b|→|&rarr;",
        "why": "This design family doesn't put arrows on buttons or links: the words are enough."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      },
      {
        "regex": "-m[lrx]-\\[[^\\]]*--gutter",
        "why": "This design family doesn't run pictures off one edge of the screen: keep them inside the page, or make them truly full width."
      }
    ],
    "must": [
      {
        "regex": "\\btext-center\\b",
        "why": "This design family centres its section heading and sentence: use text-center on them."
      }
    ]
  },
  {
    "id": "cinema",
    "name": "Cinema",
    "idea": "The site is a film: every big moment is a photograph as large as the screen with the words laid over it, and short title cards in between.",
    "suits": "Best where the place is the proof and real pictures exist or are easy to believe: hotels, lodges, destinations, vineyards, restaurants with a room worth seeing, architecture, real estate, outdoor companies, estates and landscapes. Mood: immersive, atmospheric, confident. Wrong when the client has no believable pictures, and for software, paperwork-heavy services, or anyone who needs information first.",
    "photos": "lead",
    "paper": false,
    "structure": [
      "A scene is a whole `Section`: `<Section pad=\"none\" className=\"flex min-h-[100svh] overflow-hidden text-white …\">` with `<Photo fill sizes=\"100vw\" className=\"absolute inset-0 -z-10\" />` first, then a scrim `absolute inset-0 -z-10 bg-black/40`. Low words get a stronger foot as well: `absolute inset-0 -z-10 bg-gradient-to-t from-black/70 to-transparent`.",
      "Words on a scene move. Each scene picks one position and the next picks another: centred (`items-center justify-center text-center`), low and centred (`items-end justify-center text-center pb-16 md:pb-24`), or low on the right (`items-end justify-end text-right pb-16 md:pb-24`). A scene holds one heading, at most one short line and at most one button.",
      "Between scenes are title cards: `<Section pad=\"md\">` on plain `canvas`, one sentence at `text-title`, `text-center mx-auto max-w-[28ch]`, with no picture and no grid. A page alternates them, and no two title cards touch.",
      "Facts are set like film credits: a `dl` with `mx-auto grid max-w-3xl grid-cols-2 gap-x-6 gap-y-3 text-lede`, each `dt` `text-right text-muted`, each `dd` `text-left break-words`, meeting on the page's centre line. Hours, rooms, specifications and contact all go here.",
      "The page is dark everywhere, so the pictures glow and the header's white words read on every page.",
      "Signature pieces: the idea, a small mark from the client's own world used on title cards; the rail card; the credit list."
    ],
    "headings": "On a scene: `text-display font-heading text-white` in `max-w-[16ch]`, short, sentence case. On a title card: `text-title text-center`. Nothing above a heading anywhere. On rail cards the title is `text-title`, with one plain line under it.",
    "lists": "Repeated things with pictures are a rail: `Carousel bleed itemClassName=\"w-[80%] sm:w-[48%] lg:w-[30%]\"` of tall cards, each `relative aspect-[3/4] overflow-hidden` with `Photo fill`, a `bg-gradient-to-t from-black/70 to-transparent` foot, and the title and one line in `text-white` over it. Items without pictures become credits, or a centred stack of titles at `text-title`, each with its line in `text-muted`. Never cards, rows or icon grids.",
    "pictures": "Pictures lead: three to six a page, full width or full height, never small, never in a grid, never rounded. `Photo fill` in a scene; `ImageReveal aspect=\"21/9\"` for a panorama strip. Prefer the client's own. Stock only if a visitor would believe it is this place, because a wrong scene at this size is fatal. With few pictures, use each once at full size and let title cards carry the rest. A scene with no picture becomes a title card with `GradientField` behind it.",
    "tones": [
      "canvas",
      "ink"
    ],
    "toneRule": "Everything sits on a deep `canvas`. On a dark canvas `ink` is the light tone: one title card on a page may turn to it as a flash of daylight, and never the last section.",
    "scales": [
      "editorial",
      "display"
    ],
    "radius": [
      0,
      2
    ],
    "buttons": [
      "square",
      "pill"
    ],
    "buttonRule": "On a scene a `LinkButton variant=\"outline\"` in white, with no arrow. Solid `accent` only for the site's main action, once a page. Text links are `underline underline-offset-4`.",
    "moves": [
      "reveal",
      "split-text",
      "image-reveal",
      "parallax"
    ],
    "fonts": [
      [
        "instrument-serif",
        "hanken-grotesk"
      ],
      [
        "bodoni",
        "manrope"
      ],
      [
        "tenor-sans",
        "source-serif"
      ],
      [
        "barlow-condensed",
        "karla"
      ],
      [
        "dm-serif",
        "albert-sans"
      ],
      [
        "league-spartan",
        "lora"
      ]
    ],
    "colours": [
      "From the pictures' shadows: `canvas` their deepest colour (pine, petrol, oxblood or aubergine), `surface` a step lighter, `ink` a pale tint of it, `accent` their brightest highlight (amber, coral or sea green) with dark `accentInk`.",
      "Night: `canvas` a deep night blue, `surface` a step lighter, `ink` a pale ice white, `accent` a warm lamp yellow with dark `accentInk`.",
      "Soot: `canvas` a near-black with no obvious hue, `surface` a step lighter, `ink` pure white, `accent` one warm metallic such as brass with dark `accentInk`."
    ],
    "heroes": [
      "A full-screen scene, `min-h-[100svh]`, with the `h1` centred at `text-display` by `SplitText`, one `text-lede` line and the button under it.",
      "A full-screen scene with the words low: `items-end justify-center text-center pb-16 md:pb-24`, the `h1` at `text-display` close to the foot of the picture, the button beneath.",
      "Three tall pictures side by side: `grid h-[100svh] md:grid-cols-3` (only the middle one on a phone, the others `hidden md:block`), with the `h1` centred across them over a `bg-black/40` scrim.",
      "A slow arrival: a full-screen scene whose picture settles with `Reveal scale={1.06}`, the `h1` large at the lower right, `text-right`, with no line and no button: the next section says the rest."
    ],
    "innerOpenings": [
      "A shorter scene, `min-h-[70svh]`, with the `h1` centred at `text-display` below the header (`pt-[var(--header-height)]`) and one line; no button.",
      "A panorama directly under the header: `ImageReveal aspect=\"21/9\"`, followed by a title card holding the `h1` at `text-title` and the opening sentence."
    ],
    "closings": [
      "The last scene: a full-screen picture, one sentence at `text-title` centred, one button, and nothing else.",
      "End credits on plain `canvas`: the heading centred, the credit list of address, hours and phone, one button.",
      "A panorama `aspect=\"21/9\"` with the heading and `SiteForm` below it on `canvas`, `mx-auto max-w-xl`."
    ],
    "headers": [
      "Floating over the picture: `ScrollHeader hideOnScroll className=\"fixed inset-x-0 text-white\" scrolledClassName=\"bg-canvas/90 backdrop-blur-md\"`, `Logo` left, links right and the CTA as an `outline` `LinkButton size=\"sm\"`. On a phone `Logo` and `MobileMenu`.",
      "The mark in the centre: the same behaviour, in `grid grid-cols-[1fr_auto_1fr] items-center h-20`, links on the left and the CTA on the right."
    ],
    "footers": [
      "End credits: `Logo` centred, then the credit list with `site.footer.columns` titles as `dt` and their links as `dd`, contact the same way, and the note centred in `text-sm text-muted`.",
      "One slim line: `flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-8 text-sm` with `Logo`, all the links and the contact details, and the note on the next line."
    ],
    "rhythms": [
      "Scene, card, scene, card: full-height pictures with one sentence between them.",
      "Two scenes back to back for one big moment, then a rail, then a card.",
      "Opening out: a panorama strip, then a taller scene, then the full screen at the end."
    ],
    "pageShape": "Leads with the place itself. Home: opening scene; one sentence; a rail of what is on offer; a second scene; credits of practical facts; closing scene. Few words: headings under 8 words, one short line per scene, statements of one sentence. Every page's first section needs a picture in `media`, and a rail needs a picture for each item. Don't write an `eyebrow`.",
    "example": "A scene, `pad=\"none\" flex min-h-[100svh] items-end justify-end overflow-hidden text-right text-white`: `Photo fill` of the dining room as `absolute inset-0 -z-10`, with a `bg-black/40` scrim and a `bg-gradient-to-t from-black/70 to-transparent` foot. The heading at `text-display` in `ml-auto max-w-[14ch]` sits low on the right in `Container width=\"wide\"` with `pb-16 md:pb-24`, rising by `SplitText`, with no button. At 390 px the words stay low and go `text-center`.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "<LinkButton\\b[^>]*\\barrow\\b|\\b(?:ArrowRight|ArrowUpRight|MoveRight)\\b|→|&rarr;",
        "why": "This design family doesn't put arrows on buttons or links: the words are enough."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      }
    ],
    "must": []
  },
  {
    "id": "toybox",
    "name": "Toybox",
    "idea": "The site is a box of bright objects: chunky, tilted, thick-outlined shapes drawn in code on bold colour, so a child points at it and a parent smiles.",
    "suits": "Children and joy: kids' classes, nurseries, primary schools, toy shops, family attractions, summer camps, ice cream, sweets, bakeries with a sense of humour, pet groomers, family festivals, playful consumer brands. Needs no photographs. Wrong for finance, law, medicine beyond a children's practice, luxury, government, and anything where the visitor needs to feel solemn trust.",
    "photos": "none",
    "paper": false,
    "structure": [
      "Everything sits on a centre line: headings in `mx-auto max-w-3xl text-center`, and objects arranged around it in `grid gap-8 md:grid-cols-3`, with the middle one pushed down by `md:translate-y-8`.",
      "An object is `rounded-site border-[3px] border-ink bg-surface p-6 shadow-[6px_6px_0_var(--ink)]`, tilted by position with `-rotate-2`, `rotate-1`, `-rotate-1`, and straightening on `hover:rotate-0`. The art director may instead make objects flat cut-paper shapes, with no outline or shadow; the tilt stays.",
      "Every section after the first starts with a wave, drawn in its own colour and rising over the section above: `<svg className=\"absolute inset-x-0 bottom-full block h-6 w-full fill-canvas md:h-12\" viewBox=\"0 0 1440 48\" preserveAspectRatio=\"none\">` as a signature piece, directly in the `<Section>`, which then must not be `overflow-hidden`.",
      "Each section has at least one drawn shape from the site's idea (a star, a block, a blob, a squiggle), `absolute` in a corner, `hidden md:block`, in `fill-accent` or `fill-surface`, never behind words.",
      "Numbers and ages live in big round badges: `grid size-20 place-items-center rounded-full border-[3px] border-ink bg-accent font-heading text-3xl font-bold text-accent-ink`.",
      "Sections are short and loud: `pad=\"md\"`, one idea each, no reading column wider than `max-w-2xl`."
    ],
    "headings": "Section headings: `mx-auto max-w-3xl text-center text-title font-bold`. One word of a heading can sit on a sticker: `inline-block -rotate-1 rounded-button bg-accent px-3 text-accent-ink`. No label above and no line below. Small text is `font-semibold` in sentence case, never tiny.",
    "lists": "Items are tilted objects, with a badge or drawn shape on top. Ages and classes: tickets, an object with a badge holding the number. Steps: a board-game path, numbered badges in `md:grid-cols-4` joined by a dashed SVG line. Prices: a ticket each. People: a `rounded-full border-[3px] border-ink` portrait with the name on a small tilted tag. FAQs: speech bubbles, `<details className=\"rounded-site rounded-bl-none border-[3px] border-ink bg-surface p-5\">`.",
    "pictures": "Drawn first: shapes, blocks, stars and simple characters in SVG are the imagery. A photograph only if it truly shows this client's own children, room or products, at most one or two a page, in a circle or a thick-outlined tilted frame like a snapshot stuck on a page, never full-width. Generic stock of classrooms, apples or grown-ups at laptops is worse than none.",
    "tones": [
      "canvas",
      "surface",
      "accent"
    ],
    "toneRule": "Neighbouring sections always change colour, joined by the wave rather than a straight cut. `canvas` and `surface` are both bold, and `accent` appears once on a page.",
    "scales": [
      "display",
      "editorial"
    ],
    "radius": [
      20,
      28
    ],
    "buttons": [
      "pill"
    ],
    "buttonRule": "Chunky pills: `LinkButton size=\"lg\" className=\"border-[3px] border-ink shadow-[4px_4px_0_var(--ink)] transition-transform hover:translate-y-0.5\"`, labelled with a short invitation, and with no arrow. Text links are `font-semibold underline decoration-2 underline-offset-4`.",
    "moves": [
      "tilt",
      "stagger",
      "marquee",
      "magnetic",
      "count-up",
      "reveal"
    ],
    "fonts": [
      [
        "fredoka",
        "nunito"
      ],
      [
        "baloo",
        "karla"
      ],
      [
        "shrikhand",
        "rubik"
      ],
      [
        "righteous",
        "figtree"
      ],
      [
        "unbounded",
        "outfit"
      ],
      [
        "league-spartan",
        "quicksand"
      ]
    ],
    "colours": [
      "Sunflower-yellow canvas, sky-blue surface, deep navy ink, and a tomato accent: three loud colours, with ink holding them together.",
      "Mint canvas, bubblegum-pink surface, deep plum ink, and a bright orange accent.",
      "Tangerine canvas, lemon surface, dark aubergine ink, and a turquoise accent.",
      "Lilac canvas, lime surface, deep indigo ink, and a coral accent.",
      "White canvas with loud objects: turquoise surface, near-black ink, and a hot pink accent, for a client who wants it a little more grown-up."
    ],
    "heroes": [
      "A giant centred `text-display font-bold` heading with one word on a tilted sticker, drawn shapes scattered at the corners in `absolute hidden md:block`, a chunky button below, then a row of fat chips (`rounded-full border-[3px] border-ink px-4 py-2 font-semibold`) with ages, place and time.",
      "A giant tilted ticket: one big object in the middle of the screen, `mx-auto max-w-4xl -rotate-1 p-8 md:p-14 text-center`, holding the heading, line and button, with drawn shapes peeking out from behind it.",
      "Building blocks: a centred heading over a row of 3 to 6 drawn blocks, `size-16 md:size-28 rounded-site border-[3px] border-ink`, each a different colour and tilt, spelling a short word from the site's idea, arriving with `Stagger`.",
      "A big circle: an uploaded photograph in a large `rounded-full border-[3px] border-ink` circle at the centre with stickers around it, the heading above. Only when the client uploaded a real picture."
    ],
    "innerOpenings": [
      "A bright field with the page title in `text-title font-bold` inside a tilted outlined sticker, centred, with one drawn shape beside it.",
      "A centred title and one line, then a row of fat pills linking to the sections of the page by `#id`."
    ],
    "closings": [
      "A giant tilted ticket: `mx-auto max-w-3xl -rotate-1 rounded-site border-[3px] border-ink bg-accent p-10 text-center text-accent-ink shadow-[8px_8px_0_var(--ink)] md:p-16`, with the heading and a button.",
      "A full-width `accent` section with its wave on top, a centred heading, a chunky button and drawn stars.",
      "A big speech bubble, `rounded-site rounded-bl-none`, holding `<SiteForm>`, with a drawn character from the site's idea beside it."
    ],
    "headers": [
      "A floating chunky pill: `ScrollHeader className=\"fixed inset-x-0 px-3\"` holding `mx-auto mt-3 flex max-w-5xl items-center justify-between rounded-full border-[3px] border-ink bg-canvas px-5 py-2 shadow-[4px_4px_0_var(--ink)]`, with logo, links and a small CTA.",
      "The logo centred on a tilted sticker, with links as small separate pills either side; on phones logo and `MobileMenu`."
    ],
    "footers": [
      "A wave on top, then two or three tilted outlined objects, one per `site.footer.columns` plus one for contact details, and the note in `font-semibold` below.",
      "Simple and centred under a wave: logo in a round badge, one row of fat links, the contact details as chips, the note."
    ],
    "rhythms": [
      "A colour change at every section, each with a wave: one tilted row, one big sticker, one ticker strip.",
      "Loud and quiet: a section of objects, then a single centred sentence with one drawn shape, then objects again.",
      "A board game: numbered badges run through the whole page, so the sections feel like squares along one path."
    ],
    "pageShape": "Home leads with joy and, in the same screen, the facts a parent needs: who it's for, where and when, and the first step. hero: a short promise, one line, the action, and `items` of 2 or 3 facts for chips. Then features (what children do or make, very short items), services (classes, ages, prices), a timeline of 3 or 4 steps for the first visit, a faq for parents' worries, and cta. Short, happy words. Plan `media` only if it truly shows this client. No `eyebrow`.",
    "example": "Three age tickets in `Stagger as=\"ul\" className=\"mt-12 grid gap-8 md:grid-cols-3\"`, each in a `TiltCard` with `rounded-site border-[3px] border-ink bg-surface p-8 text-center shadow-[6px_6px_0_var(--ink)]`, tilted `-rotate-2`, `rotate-1`, `-rotate-1`, the middle one `md:translate-y-8`. On each, a `grid size-24 place-items-center rounded-full bg-accent text-accent-ink` badge holds the age range in `font-heading text-3xl font-bold`, with the title in `text-2xl font-bold` and its text below. Heading above in `mx-auto max-w-3xl text-center text-title font-bold`.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "<LinkButton\\b[^>]*\\barrow\\b|\\b(?:ArrowRight|ArrowUpRight|MoveRight)\\b|→|&rarr;",
        "why": "This design family doesn't put arrows on buttons or links: the words are enough."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      },
      {
        "regex": "\\brounded-none\\b",
        "why": "Nothing in this design family has hard corners."
      }
    ],
    "must": []
  },
  {
    "id": "public-record",
    "name": "Public Record",
    "idea": "The site is a public record, ruled into columns like a national newspaper or an annual report: authority comes from how much is on the page and how well it is filed.",
    "suits": "Institutions with several audiences and a lot to file: government bodies, national parks and programmes, science and technology parks, universities, research institutes, professional associations, foundations, law firms, banks, pension funds, hospitals as institutions, trade bodies, journals. Wrong for consumer brands, restaurants, children, startups that need to look new, and anything sold on feeling.",
    "photos": "support",
    "paper": false,
    "structure": [
      "Every section is a `Container width=\"wide\"` holding `grid gap-8 md:grid-cols-12 md:gap-0 md:divide-x md:divide-rule`, with `pad=\"sm\"`. Content sits in two to four top-aligned columns, each `md:px-6 md:first:pl-0 md:last:pr-0`. A section that is one column is a table.",
      "The first screen is a front page: a lead in `md:col-span-6` (headline, picture with caption, short paragraph), short items in `md:col-span-3`, and routes by audience or key facts in `md:col-span-3`. At least three separate things are visible without scrolling.",
      "Each block opens with a heavy rule and a label: `border-t-2 border-ink pt-2` then `text-xs font-semibold uppercase tracking-wider`. Rows below it are split with `divide-y divide-rule`.",
      "Density is the point: body text `text-[0.95rem] leading-relaxed`, list rows `py-2.5`, and sections only as tall as their content.",
      "Nothing is full-bleed: no full-screen sections, no coloured bands, no picture outside its column, and nothing centred inside a section."
    ],
    "headings": "Block label: `border-t-2 border-ink pt-2 text-xs font-semibold uppercase tracking-wider`. Block or story title: `text-title font-heading`. Row title: `font-semibold underline-offset-2 hover:underline`. Only the h1 is `text-display`, at the calm scale. No heading is centred, and nothing is bigger than that.",
    "lists": "Everything repeated is a true table or ruled list: `<table className=\"w-full text-sm\">`, or `<ul className=\"divide-y divide-rule\">` / `<dl>`, with a `tabular-nums` column for dates and figures. Companies, members and people: a directory table with name, what they do, link. News: date column and title. Documents: title, format and date, only when the brief names them. Figures: a small table, never a row of giant numbers. FAQs: the kit `Accordion`.",
    "pictures": "Rectangular and square-cornered, inside a column, `aspect=\"3/2\"`, each with a `text-xs text-muted` caption under it. One large picture in the lead and small ones in side columns. Real photographs of the place, uploads first; stock only if it plainly shows the real subject. Most blocks need no picture: a table or a fact is the better stand-in.",
    "tones": [
      "canvas",
      "surface"
    ],
    "toneRule": "Nearly everything is `canvas`. `surface` marks one block or one side column at a time, never alternating bands. The footer may be `ink`. No `accent` section: accent is for links and the one button.",
    "scales": [
      "calm"
    ],
    "radius": [
      0,
      2
    ],
    "buttons": [
      "square"
    ],
    "buttonRule": "Text links do almost all the work: `underline underline-offset-2 hover:text-accent`. One square solid `LinkButton size=\"sm\"` for the main action in the header, and one in the contact block. No arrows on links or buttons; a link to a document gets a lucide `FileText` before it.",
    "moves": [
      "reveal",
      "count-up",
      "scroll-progress"
    ],
    "fonts": [
      [
        "source-serif",
        "ibm-plex-sans"
      ],
      [
        "libre-baskerville",
        "public-sans"
      ],
      [
        "ibm-plex-serif",
        "inter"
      ],
      [
        "crimson-pro",
        "roboto"
      ],
      [
        "eb-garamond",
        "work-sans"
      ],
      [
        "newsreader",
        "hanken-grotesk"
      ]
    ],
    "colours": [
      "True white canvas, pale cool blue-grey surface, near-black navy ink, an oxblood accent on links and the one button, and a pale grey-blue rule.",
      "White canvas, a faint green-tinted surface, very dark forest ink, and a deep national green accent.",
      "Very pale cool grey canvas, white surface so side blocks lift, charcoal ink, and a deep ultramarine accent kept for links."
    ],
    "heroes": [
      "A three-column front page: the lead in `md:col-span-6` with h1, picture, caption and paragraph; short items in `md:col-span-3`; routes by audience, in the plan's words, in `md:col-span-3`; all split by vertical rules.",
      "A statement and a router: one sentence in `text-title` across 8 columns under a heavy rule, then four equal columns, one per audience, each a label and 3 or 4 links.",
      "Picture and contents: a captioned picture in `md:col-span-8` with the h1 under it, and a numbered contents list of the site's parts in `md:col-span-4`.",
      "Facts first: a key facts table in `md:col-span-4`, only what the brief gives, and the h1, paragraph and picture in `md:col-span-8`."
    ],
    "innerOpenings": [
      "A document: an \"On this page\" list of links to the sections in `md:col-span-3 md:sticky md:top-24 md:self-start`, and the title, summary and content in `md:col-span-9`. On phones the list stacks above.",
      "A small trail of links in `text-sm text-muted` back to home, the title in `text-title`, then a summary in `md:col-span-8` beside a small facts table in `md:col-span-4`."
    ],
    "closings": [
      "A \"who to contact\" table: one row per kind of enquiry with its email or phone, beside a short `<SiteForm>` in `md:col-span-5`.",
      "Related reading: three ruled columns of links to other pages, each under a heavy rule. No big sentence and no band."
    ],
    "headers": [
      "Two tiers: a thin `text-xs` row with contact details, then a large `Logo` centred (the one centred thing in this family) over the nav in a single row between `border-y` rules. `ScrollHeader hideOnScroll`. On phones: logo and `MobileMenu`.",
      "Logo left with `site.description` beside it in `text-sm text-muted`, the square CTA right, and a second row with the nav in `text-sm font-semibold` under a `border-t`. On phones the description goes and `MobileMenu` takes the nav.",
      "A thin `bg-ink text-canvas text-xs` utility bar with the contact details, then logo and nav on `bg-canvas` over a `border-b-2 border-ink`."
    ],
    "footers": [
      "A full sitemap: every `site.footer.columns` in `md:grid-cols-4` under a heavy rule, an address block with phone and email, and the note in `text-xs text-muted` under a hairline.",
      "The same sitemap on a `<Section as=\"footer\" tone=\"ink\" pad=\"sm\">`, with the name in `text-lg` only."
    ],
    "rhythms": [
      "Even and dense: `pad=\"sm\"` throughout, each block opening with its rule and label, nothing taller than it needs.",
      "Broadsheet: the column split changes from section to section, 6/3/3, then 4/4/4, then 8/4, always on the same 12.",
      "Report: sections are numbered parts if the plan's words number them, each a table and a short note."
    ],
    "pageShape": "Home leads with who this is and where each kind of visitor should go. hero: the official name as the heading, one sentence, and `items` as routes by audience. Then an at-a-glance stats section (only the brief's facts) as a table, a directory of what it holds (companies, departments, programmes), news or events only if the brief has them, governance or about, and a contact table. Give each section a short `eyebrow`: it is this family's label. Keep the words plain and official.",
    "example": "In `Container width=\"wide\"`, `grid gap-8 md:grid-cols-12 md:gap-0 md:divide-x md:divide-rule`. Lead, `md:col-span-6 md:pr-6`: h1 in `text-display`, `Photo aspect=\"3/2\"`, `text-xs text-muted` caption, one `text-lede` paragraph. Next, `md:col-span-3 md:px-6`: a label in `border-t-2 border-ink pt-2 text-xs font-semibold uppercase tracking-wider`, then a `divide-y divide-rule` list of the items. Last, `md:col-span-3 md:pl-6`: the same label over the audience links, rows `py-2.5`. Phones stack in that order. `Reveal` on the lead only.",
    "never": [
      {
        "regex": "\\btext-center\\b",
        "why": "This design family is never centred: it files things in columns, flush left."
      },
      {
        "regex": "\\brounded-(?:lg|xl|2xl|3xl|full)\\b",
        "why": "This design family has square corners."
      },
      {
        "regex": "<(?:Marquee|TiltCard|Magnetic|Parallax)\\b",
        "why": "This design family doesn't use showy motion."
      },
      {
        "regex": "<LinkButton\\b[^>]*\\barrow\\b|\\b(?:ArrowRight|ArrowUpRight|MoveRight)\\b|→|&rarr;",
        "why": "This design family doesn't put arrows on buttons or links: the words are enough."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      }
    ],
    "must": []
  },
  {
    "id": "bento",
    "name": "Bento",
    "idea": "Every page is one tight mosaic of rounded tiles of different sizes, and each tile holds exactly one thing.",
    "suits": "Best for brands and people with many small things to say: apps and consumer tech, personal portfolios, studios and agencies, coworking spaces, cafes with several offers, product companies with many features. Mood: modern, quick, collected. Wrong for sober institutions, long reading, ceremony, or someone in distress who needs one clear path.",
    "photos": "support",
    "paper": false,
    "structure": [
      "Every section is `<Section pad=\"none\" className=\"pb-2 md:pb-3\">` with `<Container width=\"wide\" className=\"px-2 md:px-3\">` and a grid `grid grid-cols-2 gap-2 md:grid-cols-12 md:gap-3`. The gap is the same between tiles, sections, header and footer, so the page reads as one mosaic running almost to the screen's edges.",
      "A tile is `col-span-2 md:col-span-N rounded-site p-5 md:p-7 flex flex-col justify-end overflow-hidden`, painted with `bg-surface` or with `data-tone=\"ink\"` or `data-tone=\"accent\"` on the tile itself (`StaggerItem` passes it on). The `Section` stays on `canvas`.",
      "Nothing sits outside a tile: the section's heading is a tile's words, a button sits in a tile, a paragraph is a tile. No text ever lies directly on the page.",
      "Sizes always differ within a section: spans like 8+4, 7+5, 6+3+3 with `md:row-span-2` on the largest, and `md:auto-rows-[minmax(11rem,auto)]` on the grid. Spans in each row add up to 12, so no hole shows. Never three equal tiles in a row.",
      "A tile holds one thing: a sentence, a picture, one figure, a quote, a short list, a form, a map, or the small drawn object that is the site's idea.",
      "On a phone everything is `col-span-2`, except small figure or picture tiles, which stay `col-span-1` so the mosaic keeps two widths. Tiles are as tall as their content there, and `min-h-*` belongs behind `md:`.",
      "Signature pieces: the idea, a drawn object from the client's own world that can fill a whole tile; the figure tile."
    ],
    "headings": "A heading is the words of a tile: `text-title font-heading font-semibold` at the tile's foot; the `h1` at `text-display` in a tile of 7 columns or more. Nothing above it. Small text is `text-sm text-muted` in sentence case.",
    "lists": "Items become tiles of unequal size: the most important `md:col-span-6 md:row-span-2`, the others `md:col-span-3`, in different tones so neighbours never match. A figure is one number at `text-display` with `CountUp` and a short line. Six or more items go in one tile as a `space-y-2` list beside a picture tile. Quotes are tiles in `text-lede`. Questions are one tile each.",
    "pictures": "Pictures fill their tiles edge to edge: `relative min-h-56 overflow-hidden rounded-site` with `Photo fill`. One to three a section, each cropped hard so one detail shows, which also hides that stock is only roughly right. A picture tile may carry one caption chip, `absolute bottom-3 left-3 rounded-full bg-canvas px-3 py-1 text-sm`. With no good photograph, the tile holds the idea piece, a pattern or a figure instead.",
    "tones": [
      "canvas"
    ],
    "toneRule": "Sections stay on `canvas`, so there are never bands. Colour lives in tiles: most `bg-surface`, one `data-tone=\"accent\"` and one `data-tone=\"ink\"` per section at most, and never two alike side by side.",
    "scales": [
      "calm",
      "editorial"
    ],
    "radius": [
      18,
      28
    ],
    "buttons": [
      "pill",
      "rounded"
    ],
    "buttonRule": "A `LinkButton` sits at the foot of its tile, with no arrow. The main action may be a whole tile: a `Link` with `data-tone=\"accent\"`, its words at `text-title` and `transition-transform duration-300 hover:scale-[1.01]`. Secondary links are `underline underline-offset-4`.",
    "moves": [
      "reveal",
      "stagger",
      "image-reveal",
      "count-up",
      "tilt"
    ],
    "fonts": [
      [
        "bricolage",
        "inter-tight"
      ],
      [
        "outfit",
        "dm-sans"
      ],
      [
        "sora",
        "figtree"
      ],
      [
        "plus-jakarta",
        "karla"
      ],
      [
        "urbanist",
        "onest"
      ],
      [
        "space-grotesk",
        "manrope"
      ],
      [
        "epilogue",
        "albert-sans"
      ]
    ],
    "colours": [
      "Neutral with one loud tile: `canvas` white or a very pale cool grey, `surface` a deeper cool grey, `ink` near-black, `accent` one saturated colour from the client's world.",
      "A dark mosaic: `canvas` near-black with a hint of hue, `surface` lifted two steps, `ink` a cool pale grey, `accent` bright with dark `accentInk`.",
      "Two bold colours: `canvas` white, `surface` a bold pale colour such as lemon, mint or sky with near-black `ink` on it, `accent` a second, deep bold colour with white `accentInk`.",
      "One hue in steps: `canvas` its palest tint, `surface` a mid tint, `ink` its darkest, `accent` its full strength, so the whole mosaic looks dyed."
    ],
    "heroes": [
      "The classic mosaic: an `h1` tile `md:col-span-8 md:row-span-2` with its words at the foot; a picture or idea tile `md:col-span-4 md:row-span-3`; a tile `md:col-span-4` with the opening sentence; and a tile `md:col-span-4` in `data-tone=\"accent\"` whose whole area is the main action.",
      "The heading in the middle: three tiles across, a tall picture `md:col-span-3 md:row-span-2`, the `h1` tile `md:col-span-6 md:row-span-2 text-center`, another tall picture `md:col-span-3 md:row-span-2`; a row of three tiles 4+4+4 below. On a phone the heading tile comes first (`order-first md:order-none`) and the pictures sit side by side.",
      "A picture strip: three picture tiles 6+3+3 across the top at `md:h-[38svh]`, under them the `h1` tile `md:col-span-8` and an action tile `md:col-span-4`.",
      "No photographs: an `h1` tile `md:col-span-7 md:row-span-2`, the idea piece drawn large in a `data-tone=\"ink\"` tile `md:col-span-5 md:row-span-2`, then three small tiles 4+4+4 with what the visitor most needs: a figure, a line, the action."
    ],
    "innerOpenings": [
      "A short mosaic: an `h1` tile `md:col-span-8` with its words at the foot, beside a picture, idea or `accent` tile `md:col-span-4` holding the page's opening sentence.",
      "Two rows: an `h1` tile across the full 12, and under it three tiles 6+3+3 with the opening sentence, a figure or picture, and the action."
    ],
    "closings": [
      "The mosaic's last row: an action tile `md:col-span-8` in `data-tone=\"ink\"` or `accent`, heading at `text-title` or `text-display`, a button; and a tile `md:col-span-4` with one line or the contact details the section has.",
      "A form tile `md:col-span-7` with `SiteForm`, beside a tile `md:col-span-5` in `data-tone=\"accent\"` with the heading.",
      "A picture tile `md:col-span-5` and a heading tile `md:col-span-7` with its button; no special treatment, at the same gap as everything else."
    ],
    "headers": [
      "Three separate tiles at the mosaic's gap: `ScrollHeader className=\"px-2 pt-2 md:px-3 md:pt-3\"`, then `mx-auto flex max-w-[104rem] gap-2 md:gap-3`: a `Logo` tile, a links tile `flex-1 justify-center`, and a CTA tile in `data-tone=\"accent\"`, each `flex h-14 items-center rounded-site px-5`, the first two `bg-surface`. On a phone a `Logo` tile and a `MobileMenu` tile with `ml-auto`.",
      "One long tile: `ScrollHeader className=\"px-2 pt-2 md:px-3 md:pt-3\"` holding `mx-auto flex h-14 max-w-[104rem] items-center justify-between rounded-site bg-surface px-5`, with `Logo`, links and CTA inside."
    ],
    "footers": [
      "The mosaic's real last row, in the same grid: a `bg-surface` tile `md:col-span-5` with `Logo` and note, one tile `md:col-span-2` per `site.footer.columns`, and a `data-tone=\"ink\"` tile with the contact details.",
      "One wide `bg-surface` tile with the columns in `grid gap-8 md:grid-cols-4`, and one slim tile under it with the note."
    ],
    "rhythms": [
      "Dense, then one big thing: a section of five or six small tiles, then a section with one full-width tile holding a single picture or sentence.",
      "Shifting weight: the largest tile moves from left to right to the middle, section by section.",
      "Colour beats: exactly one `accent` tile in each section, and never in the same position twice."
    ],
    "pageShape": "Leads with a snapshot of everything: the opening mosaic already shows the offer, one picture or drawn object, one proof and the action. Then short sections of 3 to 6 tiles. Words are tile-sized: headings under 8 words, item text under 15 words. Single figures and quotes work well when the brief has them. Don't write an `eyebrow`.",
    "example": "Five tiles in the mosaic grid: the heading tile `md:col-span-5 md:row-span-2` in `data-tone=\"ink\"`, words at its foot at `text-title`; a picture tile `md:col-span-4 md:row-span-2` with `Photo fill`; a figure tile `md:col-span-3` in `data-tone=\"accent\"` with `CountUp` at `text-display`; a line tile `md:col-span-3` in `bg-surface`; then a wide tile across all 12 with the other items in a short list. Tiles arrive by `Stagger`. At 390 px the figure and line tiles sit side by side at `col-span-1`.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      }
    ],
    "must": []
  },
  {
    "id": "menu-card",
    "name": "Menu Card",
    "idea": "A printed card from a house with a tradition: perfectly symmetrical and framed, with arched windows, ornaments and a pattern from the client's own world, where everything is centred as on a menu or an invitation.",
    "suits": "Restaurants, cafes, bakeries, tea rooms, wine and spirits, florists, perfumers, heritage food brands, wedding planners, guesthouses, barbers, tailors, craftspeople, and any place with a tradition, a cuisine or a ritual. Visitors are hungry or planning an occasion: they want the menu, the hours and the reservation. Moods: gracious, crafted, rooted. Wrong for software, finance, science, or anything that should feel modern and neutral.",
    "photos": "support",
    "paper": true,
    "structure": [
      "One axis: every section is symmetrical around the page's centre, with `text-center`, `mx-auto` and `flex flex-col items-center`. Two or three columns only if they mirror each other, with equal widths (`md:grid-cols-2`, `grid-cols-3`). Nothing is placed off-axis.",
      "Frames: the hero and closing sit in a double frame, `border-4 border-double border-ink px-6 py-14 text-center`, inset from the screen by `p-3 md:p-6`.",
      "An ornament piece sits above each section heading: a small SVG, `mx-auto h-6 w-28 fill-accent stroke-accent`, drawn from the client's own craft (a diamond, a chilli, a grape leaf, a sprig).",
      "A pattern piece is a full-width strip, `block h-14 w-full md:h-20`: an inline SVG `<pattern>` from the client's culture or craft (block print, tile, weave), with its shapes in `fill-accent` and `fill-canvas`. It appears once or twice a page, between sections, with no words on it.",
      "Generous vertical air: `pad=\"lg\"`, `Container width=\"narrow\"` for words, `mx-auto max-w-5xl` for lists and arches.",
      "The idea is the pattern: it must come from this client's own culture or craft, not a generic ornament, and it recurs on every page."
    ],
    "headings": "Ornament, then `h2` `text-title font-normal text-center`, then an optional `text-lede italic text-muted` line. `h1` `text-display font-normal`. Group titles inside lists: `font-heading text-2xl italic`. No eyebrow, label, number or line. Weight stays normal: this family gets its dignity from size, italic and air.",
    "lists": "Menus and price lists use dotted leaders: `flex items-baseline gap-3` with the name `font-heading text-xl`, a leader `min-w-8 flex-1 -translate-y-1 border-b-2 border-dotted border-muted/50`, and the price `tabular-nums`, with a `text-muted` sentence under it, in a `max-w-2xl` column or two mirrored columns `md:grid-cols-2 md:gap-20`. Things with no price: a centred name in `font-heading text-xl`, a sentence under it, an ornament between groups. FAQ: `Accordion` with `className=\"border-t-0 [&>div]:border-b-0 text-left\"` in `Container width=\"narrow\"`.",
    "pictures": "Arched windows: `Photo` or `ImageReveal` with `aspect=\"3/4\"` and `className=\"rounded-t-full\"`. Best as a triptych, `mx-auto grid max-w-5xl grid-cols-3 items-end gap-3 md:gap-8`, with a taller centre (`aspect=\"3/5\"`), which keeps its three columns on a phone. 2 to 6 on a page, of the food, room or craft close up. Uploads first; stock only if it truly shows this cuisine or craft. A page with only ornament and pattern is fine. Never full-bleed, and never a rectangle beside text.",
    "tones": [
      "canvas",
      "surface",
      "ink"
    ],
    "toneRule": "`canvas` for most, and one `surface` or `ink` section in the middle for the list that matters, usually the menu. Never `accent` bands: accent is ornament, pattern and the button. The ending is a frame on `canvas`, not a colour band.",
    "scales": [
      "calm",
      "editorial"
    ],
    "radius": [
      0,
      2
    ],
    "buttons": [
      "square"
    ],
    "buttonRule": "One framed button: `LinkButton size=\"lg\" className=\"ring-1 ring-accent ring-offset-4 ring-offset-canvas\"`, its second frame echoing the card. No arrows. Text links: `italic underline underline-offset-4`.",
    "moves": [
      "reveal",
      "stagger",
      "image-reveal",
      "split-text",
      "parallax"
    ],
    "fonts": [
      [
        "young-serif",
        "karla"
      ],
      [
        "cinzel",
        "eb-garamond"
      ],
      [
        "abril-fatface",
        "lora"
      ],
      [
        "dm-serif",
        "figtree"
      ],
      [
        "gloock",
        "crimson-pro"
      ],
      [
        "prata",
        "mulish"
      ],
      [
        "shrikhand",
        "dm-sans"
      ]
    ],
    "colours": [
      "Printed card: `canvas` warm cream or parchment, `surface` a darker biscuit, `ink` brown-black, `muted` warm grey; `accent` chilli red, saffron or deep green from the client's world, with a light `accentInk`. This is the one family where cream is right.",
      "Jewel box: `canvas` deep emerald, oxblood or aubergine, `surface` a shade lighter, `ink` pale gold-white, `muted` soft tan, `rule` muted gold; `accent` saffron or brass with dark `accentInk`.",
      "Blue and white china: `canvas` white, `surface` pale blue, `ink` deep cobalt, `muted` a softer cobalt; `accent` the same cobalt with white `accentInk`, so all of it is one blue, like a plate.",
      "Block print: `canvas` a chalky pale colour that isn't cream (pale rose, pale sage), `surface` a shade deeper; `ink` indigo or madder, and `accent` the same with a pale `accentInk`, like a block-printed cloth."
    ],
    "heroes": [
      "The card: a double frame filling the first screen, `flex min-h-[calc(100svh-9rem)] flex-col items-center justify-center border-4 border-double border-ink px-6 py-16 text-center`, with ornament, `h1` `text-display font-normal`, an italic line and the framed button; the pattern strip runs right below it.",
      "Triptych: centred `h1` and italic line, then three arched pictures, the centre one taller, rising with `ImageReveal`, and the framed button beneath them.",
      "One arch: `h1` centred at `text-display font-normal`, then a single tall arched picture, `mx-auto w-[78%] max-w-md rounded-t-full`, whose foot stands on the pattern strip across the page.",
      "Pattern field: an inline SVG pattern fills the first screen behind everything (`absolute inset-0 -z-10 size-full`, shapes in `fill-accent` and `fill-surface`), and a solid `relative mx-auto w-full max-w-xl bg-canvas px-8 py-14 text-center` card in the middle holds ornament, `h1`, line and button."
    ],
    "innerOpenings": [
      "Ornament, centred `h1` at `text-title font-normal`, one italic line, `pt-16 pb-10`, then the pattern strip.",
      "A small arched picture, `mx-auto w-40 rounded-t-full md:w-56`, above a centred `h1` and italic line."
    ],
    "closings": [
      "An invitation: `Container width=\"narrow\"` holding the double frame with ornament, a `text-title font-normal` heading, an italic line saying what to do, and the framed button; then the pattern strip across the page.",
      "Hours and address in two mirrored columns round a central ornament, `mx-auto grid max-w-3xl gap-8 md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-12`, the left column `md:text-right`, the right `md:text-left`, under a `text-center` heading.",
      "One closing line: ornament, then one `text-title font-normal text-center` sentence with the reservation as an italic underlined link in it, and nothing more."
    ],
    "headers": [
      "Stacked on the axis: `relative flex flex-col items-center gap-2 py-4 text-center`, the `Logo` over a centred row of links, the CTA as an accent text link in that row, on `bg-canvas` with `hideOnScroll`. Phone: logo centred, `MobileMenu` at `absolute top-4 right-[var(--gutter)]`.",
      "Logo in the middle, links split either side: `grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-6 px-[var(--gutter)]`, the left links `justify-end`, on solid `bg-canvas`, with a very thin pattern strip, `h-3 overflow-hidden`, under the bar."
    ],
    "footers": [
      "A centred colophon on `canvas`: `flex flex-col items-center gap-5 text-center`, with ornament, `Logo`, address, phone and email, one italic row of links, then the note in `text-sm text-muted`.",
      "Mirrored columns round a central ornament, `grid gap-8 text-center md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-12`: logo and contact `md:text-right` on the left, links `md:text-left` on the right, the note centred below across all three."
    ],
    "rhythms": [
      "Course by course: ornament, list, arch, ornament, list, with long pauses at `pad=\"lg\"`.",
      "Pattern pauses: pattern strips divide the page into two or three chapters.",
      "The menu at the heart: a calm opening, a large `surface` or `ink` menu in the middle, a small quiet close."
    ],
    "pageShape": "Home leads with what's on the table and how to get a seat: hero, a short story of what makes it theirs, signature dishes or services as a priced list, the room or gallery in arches, hours and location, then the reservation. Give `items` as `{ title, text, price? }` (prices the brief lacks go in `samples`). A short sentence in `body` under each heading. No `eyebrow`. 2 to 6 close-up pictures on a page, of the real food or craft: leave `media` empty if stock shows the wrong cuisine.",
    "example": "`Section tone=\"surface\" pad=\"lg\"`, everything on the centre line: the ornament piece, then the heading in `text-title font-normal`. Below, `mx-auto grid max-w-5xl gap-14 md:grid-cols-2 md:gap-20`: each column has a group title in `font-heading text-2xl italic` over rows `flex items-baseline gap-3` with the dish name, a dotted leader `flex-1 border-b-2 border-dotted` and the price `tabular-nums`, its sentence below in `text-muted`. Rows arrive with `Stagger`; on a phone the columns stack and the leaders stay.",
    "never": [
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "<LinkButton\\b[^>]*\\barrow\\b|\\b(?:ArrowRight|ArrowUpRight|MoveRight)\\b|→|&rarr;",
        "why": "This design family doesn't put arrows on buttons or links: the words are enough."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      },
      {
        "regex": "-m[lrx]-\\[[^\\]]*--gutter",
        "why": "This design family doesn't run pictures off one edge of the screen: keep them inside the page, or make them truly full width."
      }
    ],
    "must": [
      {
        "regex": "\\btext-center\\b",
        "why": "This design family is symmetrical: centre the section's words with text-center."
      }
    ]
  },
  {
    "id": "long-letter",
    "name": "Long Letter",
    "idea": "One voice on one long sheet: a single narrow column in the middle of the screen where the writing does the persuading, and anything else (a code sample, a small diagram, a signature) sits inline, as in a good letter or paper.",
    "suits": "Software engineers and other solo professionals, writers, independent consultants and advisers, barristers, therapists, researchers, academics, small funds and foundations, early start-ups with a strong argument, newsletters. The visitor is judging a mind: a recruiter, an investor, a client who will read. Moods: plain, intelligent, unhurried. Wrong for restaurants, retail, tourism, children, or anyone with more to show than to say.",
    "photos": "none",
    "paper": true,
    "structure": [
      "One column: every `Container` is `width=\"narrow\"`, with no exceptions, header and footer included. Nothing is wider than the text. Inside it everything is left-aligned; the column itself is centred on the screen, with wide empty margins either side.",
      "One tone and one background: `canvas` for the whole site. No bands, panels or cards, except an inline sample block `rounded-site bg-surface p-5`.",
      "Reading first: body at `text-lede`, `mt-6` between paragraphs, sections at `pad=\"sm\"` with no separators. Space alone divides the page.",
      "Inline artefacts stand in for pictures: `<pre className=\"overflow-x-auto rounded-site bg-surface p-5 font-mono text-sm leading-relaxed\">` built from the plan's words and called illustrative in the sentence before it, a small SVG diagram at column width, or a quote with `border-l-2 border-accent pl-5 italic`.",
      "The first sentence is the hero: no image and no button, and the first screen is mostly words. `ScrollProgress` once on a long page.",
      "The idea is the voice: one recurring turn of thought, a way of numbering or an inline device that only this person would use, not a graphic."
    ],
    "headings": "`h1`: `text-display font-semibold`, which the calm scale keeps modest, at most two sentences long. `h2`: `text-lede font-semibold`, the same size as the body, in sentence case: hierarchy comes only from weight and space. No eyebrow, label, line or large number.",
    "lists": "In prose: an `ol` with `list-decimal space-y-5 pl-6 text-lede marker:text-muted`, each item a bold run-in title, linked if it goes somewhere, followed by its sentence in the same paragraph. Short plain lists are `ul list-disc pl-6`. Never cards, rows or columns. FAQ: question-and-answer paragraphs, the question bold and the answer right below. A testimonial is one inline quote.",
    "pictures": "None by default, and no stock at all. An uploaded portrait may appear once, small, as a `size-16 rounded-full` picture near the top, and an uploaded figure may sit at column width with a `figcaption`. Plan no `media` unless the person uploaded it.",
    "tones": [
      "canvas"
    ],
    "toneRule": "Always `canvas`: the whole site is one sheet of one colour. Colour shows only in links, the quote bar and the text selection.",
    "scales": [
      "calm"
    ],
    "radius": [
      0,
      8
    ],
    "buttons": [
      "rounded",
      "square"
    ],
    "buttonRule": "No buttons: an action is a sentence with an underlined link inside it, `underline decoration-accent decoration-2 underline-offset-4 hover:decoration-4`. The only button on the site is the kit's own submit inside `SiteForm`. No arrows.",
    "moves": [
      "reveal",
      "scroll-progress"
    ],
    "fonts": [
      [
        "ibm-plex-mono",
        "ibm-plex-serif"
      ],
      [
        "jetbrains-mono",
        "literata"
      ],
      [
        "dm-mono",
        "newsreader"
      ],
      [
        "instrument-serif",
        "karla"
      ],
      [
        "space-mono",
        "lora"
      ],
      [
        "eb-garamond",
        "ibm-plex-mono"
      ],
      [
        "fraunces",
        "mulish"
      ]
    ],
    "colours": [
      "White sheet: `canvas` pure white, `surface` a faint cool grey, `ink` near-black, `muted` mid-grey; `accent` one link colour (red, green or ultramarine) with white `accentInk`.",
      "Terminal: `canvas` near-black, `surface` one step lighter, `ink` soft white, `muted` grey; `accent` phosphor green or amber with near-black `accentInk`. For engineers.",
      "Coloured stock: `canvas` one pale flat colour (pale blue, pale green, pale pink), `surface` a shade deeper, `ink` near-black, `muted` dark grey; `accent` a deep version of the same hue with white `accentInk`, like writing on coloured paper.",
      "Blue-black: `canvas` a very pale cool grey, `surface` a shade deeper, `ink` blue-black like fountain-pen ink; `accent` oxblood with white `accentInk`."
    ],
    "heroes": [
      "Salutation: `pad=\"none\" className=\"pt-20 md:pt-32\"`, a plain `h1` sentence at `text-display font-semibold`, then two or three `text-lede` paragraphs, the action as an underlined link in the last. No picture.",
      "Prompt: a `font-mono text-sm` block showing a short session built from the plan's words (a prompt line, then the name and one-line summary) with a caret blinking through `motion`, then the `h1` as a plain sentence below it. For technical people.",
      "Contents page: `h1` and a one-paragraph abstract, then a numbered list of the page's sections linking to their `#id`s, `list-decimal pl-6 text-lede`, like a paper's table of contents.",
      "Portrait and name: an uploaded `size-16 rounded-full` portrait, left out if there is none, then the name as a `font-semibold` line, the `h1` sentence, and the first paragraph."
    ],
    "innerOpenings": [
      "A plain title: `pad=\"none\" className=\"pt-16 md:pt-24\"`, `h1` at `text-title font-semibold`, one `text-lede` sentence, then straight on with the text.",
      "Mid-letter: the `h1` as one line at `text-lede font-semibold`, followed at once by a paragraph with a drop cap, `first-letter:float-left first-letter:mr-2 first-letter:font-heading first-letter:text-6xl first-letter:leading-none`."
    ],
    "closings": [
      "A signature: one `text-lede` sentence with the email as an underlined link, then the name alone at `font-heading text-title font-semibold`.",
      "An inline form: one sentence, then `<SiteForm>` directly in the column with no panel, then the name.",
      "A short postscript: one `text-lede` paragraph beginning P.S., pointing to the next page with an underlined link."
    ],
    "headers": [
      "One line at the column's width: a plain non-sticky `<header>` with `Container width=\"narrow\"`, `flex items-center justify-between gap-6 pt-8 md:pt-12`: a small `<Logo height={24} />` or the name as plain `font-heading font-semibold` text, links `text-muted hover:underline` at the right, `MobileMenu` on a phone. No background and no button.",
      "Name over links: a plain non-sticky `<header>` with `Container width=\"narrow\"`: the name on its own line, links in a `flex flex-wrap gap-x-5 text-muted` line under it."
    ],
    "footers": [
      "One line in the column, `flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted`: name, email, socials, note.",
      "A colophon sentence: one `text-sm text-muted` paragraph in the column that names the person and weaves the email and socials into it as underlined links."
    ],
    "rhythms": [
      "One even walk: sections evenly spaced at `pad=\"sm\"`, none louder than another except the opening sentence.",
      "An argument: short paragraph, sample block, short paragraph, each artefact a breath.",
      "Numbered thoughts: `h2`s numbered in their own words (1., 2., 3.), like the sections of a paper."
    ],
    "pageShape": "Home is the argument, in one voice, often the first person: hero as one plain sentence then two short paragraphs, story on why and how, features as numbered prose (work, services), custom for one inline code sample, diagram or worked example marked as illustrative, testimonials only as one real quote, contact as a signed sentence with a form. More words than other families, in short paragraphs. No `eyebrow`. `items` have a run-in `title` and one `text` sentence. No `media` unless the person uploaded it. Few pages: 2 to 4.",
    "example": "`Section pad=\"sm\"`, `Container width=\"narrow\"`, no separator above it: heading `text-lede font-semibold`, then the body in `text-lede`. Items as an `ol` with `list-decimal space-y-5 pl-6 text-lede`, each a bold linked title with `underline decoration-accent decoration-2 underline-offset-4` running into its sentence, then a `pre` with `overflow-x-auto rounded-site bg-surface p-5 font-mono text-sm` built from the section's words. One `Reveal` on the block, and nothing else moves.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "<LinkButton\\b[^>]*\\barrow\\b|\\b(?:ArrowRight|ArrowUpRight|MoveRight)\\b|→|&rarr;",
        "why": "This design family doesn't put arrows on buttons or links: the words are enough."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      },
      {
        "regex": "-m[lrx]-\\[[^\\]]*--gutter",
        "why": "This design family doesn't run pictures off one edge of the screen: keep them inside the page, or make them truly full width."
      },
      {
        "regex": "<(?:Marquee|Carousel|Lightbox|TiltCard|Magnetic|StickySteps)\\b",
        "why": "This design family is one quiet column of words: no showy pieces."
      }
    ],
    "must": []
  },
  {
    "id": "billboard",
    "name": "Billboard",
    "idea": "Each section is a poster: one huge message in stacked capitals across a flat field of colour, readable from across the street.",
    "suits": "Things that shout and have a date or a stance: festivals, gigs, nightclubs, sports clubs, gyms, breweries, street food, record labels, activist campaigns, fashion drops, conferences with attitude, loud creative agencies. Needs no photographs. Wrong for healthcare, finance, law, children, luxury, and anything where a quiet voice builds the trust.",
    "photos": "support",
    "paper": false,
    "structure": [
      "Each section is one poster: `<Section tone=\"accent\" pad=\"none\" className=\"flex min-h-[85svh] flex-col justify-center overflow-hidden\">` with `<Container width=\"full\" className=\"py-16 text-center\">`. A list section is as tall as its list.",
      "Headings fill the width: `font-heading text-[clamp(3.25rem,15vw,15rem)] leading-[0.95] uppercase`, stacked and centred, breaking between words. Keep words short enough to fit: at 390 px the line is about 14 letters.",
      "One idea to a poster. Supporting words are far smaller, one `text-lede` sentence in `mx-auto mt-8 max-w-2xl`. Nothing sits in between the two sizes.",
      "Posters meet with hard cuts: flat tone against flat tone, no gaps, no gradients, no shadows, no rounded corners.",
      "A list is a stack of giant lines: each item `block font-heading text-[clamp(2.5rem,9vw,9rem)] leading-none uppercase`, with its detail in a small `text-lede` next to or under it, and links inverting on hover with `hover:bg-ink hover:text-canvas`.",
      "A `Marquee` strip of plain words, `font-heading text-title uppercase`, may run between posters: one on a page."
    ],
    "headings": "Section headings are posters at `text-[clamp(3.25rem,15vw,15rem)]`, or `text-display` at the display scale for a list heading; always `font-heading uppercase leading-[0.95]`, centred. There are no labels: the small text is `text-lede` in sentence case, and small uppercase is never used.",
    "lists": "Lineups, classes and dates: giant lines, one per item. Figures: giant numerals in `grid md:grid-cols-3`, each in its own flat tone block (`Section as=\"div\" tone=…`) with no gap, the label in `text-lede`. Prices: the same blocks. Steps: giant numerals, one line each. FAQs: `<details>` with a `<summary className=\"cursor-pointer list-none font-heading text-title uppercase\">` and the answer in `text-lede`.",
    "pictures": "None needed. At most one or two a page, as faint duotones on the poster's colour, so any stock photograph takes the site's colours: `<Photo fill className=\"mix-blend-multiply opacity-40\" imgClassName=\"grayscale contrast-125\" />` in a `relative` tone Section on `canvas`, `surface` or `accent`, never `ink`, with the type over it in a `relative` block. `opacity-40` keeps the field flat enough for the type to read. Never a natural-colour photograph, never rounded, never in a frame. Type, giant numerals and a drawn mark from the site's idea stand in.",
    "tones": [
      "canvas",
      "surface",
      "ink",
      "accent"
    ],
    "toneRule": "Every section changes tone with a hard cut, and neighbours never match. `accent` and `ink` appear on every page. The page may end on a full-width colour poster.",
    "scales": [
      "display"
    ],
    "radius": [
      0,
      0
    ],
    "buttons": [
      "square"
    ],
    "buttonRule": "The action is a block as wide as the page, directly in the Section with no Container: `LinkButton size=\"lg\" arrow className=\"w-full justify-between px-[var(--gutter)] py-8 font-heading text-title uppercase\"`. This giant arrow belongs to this family; almost no other family has one. Other links are `underline decoration-4 underline-offset-8`.",
    "moves": [
      "marquee",
      "split-text",
      "reveal",
      "magnetic",
      "count-up",
      "parallax"
    ],
    "fonts": [
      [
        "anton",
        "karla"
      ],
      [
        "bebas",
        "rubik"
      ],
      [
        "barlow-condensed",
        "archivo"
      ],
      [
        "archivo-black",
        "work-sans"
      ],
      [
        "oswald",
        "source-serif"
      ],
      [
        "fjalla-one",
        "figtree"
      ],
      [
        "alfa-slab",
        "dm-sans"
      ]
    ],
    "colours": [
      "Hot vermilion canvas, lemon surface, near-black ink, and an electric ultramarine accent with white accent ink: four flat fields.",
      "Acid yellow canvas, white surface, black ink, and a magenta accent.",
      "White canvas, a strong tint of sky or lime as surface, black ink, and one huge red accent, like a constructivist poster.",
      "Black canvas, a dark surface, white ink so the `ink` tone flips to a white poster, and a neon green or hot pink accent.",
      "Hot pink canvas, lime surface, near-black ink, and a deep violet accent."
    ],
    "heroes": [
      "The message as a stack: `SplitText as=\"h1\" by=\"line\"` in `text-[clamp(3.5rem,17vw,17rem)] leading-[0.95] uppercase`, filling the screen, with the place and date in `text-lede` under it and the block button at the foot.",
      "Poster and ticker: the h1 stacked on `accent`, and directly under it a `Marquee` of the plan's plain strings on `ink`, then the block button.",
      "A duotone poster: a faint picture (`mix-blend-multiply opacity-40`, `grayscale`) on a flat field, with the h1 stacked over it in `relative`.",
      "Two halves: `grid md:grid-cols-2`, each half a flat tone block holding part of the message in giant type, with the button across the bottom."
    ],
    "innerOpenings": [
      "The page title on one line at `text-[clamp(3rem,13vw,13rem)] uppercase` on a flat tone, one `text-lede` line, and content straight after, with no pause.",
      "A `Marquee` of the page title across the top, then the content."
    ],
    "closings": [
      "A full-bleed `accent` poster with a giant heading and a block button with its arrow.",
      "A full-bleed `ink` poster where the heading itself is the link: the whole giant line in a `next/link`, inverting on hover."
    ],
    "headers": [
      "A hiding accent bar: `ScrollHeader hideOnScroll className=\"bg-accent text-accent-ink\"`, logo left and links right in `font-heading text-xl uppercase`, so reading is uninterrupted. On phones: logo and `MobileMenu`.",
      "A solid sticky bar with links spread edge to edge: `flex justify-between bg-ink px-[var(--gutter)] py-3 font-heading text-xl uppercase text-canvas`, the logo as the first link; on phones logo and `MobileMenu`."
    ],
    "footers": [
      "The one giant footer in this studio, `<Section as=\"footer\" tone=\"ink\" pad=\"none\" className=\"overflow-hidden pt-10\">`: tidy small columns of links and contact details, then the site's name across the whole width in `text-center font-heading text-[clamp(4rem,20vw,24rem)] leading-none uppercase`; a long name wraps.",
      "Contact details in `font-heading text-title uppercase` and a small list of links, with no giant line."
    ],
    "rhythms": [
      "Hard cuts: loud after loud, with only tone and scale changing, one idea to a poster.",
      "Poster, list, poster, ticker.",
      "Countdown: sections led by a giant date or numeral, when the plan has them."
    ],
    "pageShape": "Home leads with the name, the date or place, and the main action at billboard size. hero: heading of at most 6 short words (each under 12 letters, since they are set huge), one sentence, cta. Then a ticker of plain strings, what it is in one sentence, a list (lineup, classes, drops) of short items, numbers if the brief has them, and a cta poster. One sentence to a poster. No `eyebrow`.",
    "example": "`Section tone=\"accent\" pad=\"none\" className=\"flex min-h-[85svh] flex-col justify-center overflow-hidden\"`, with `Container width=\"full\" className=\"py-16 text-center\"`. `SplitText as=\"h2\" by=\"line\"` in `font-heading text-[clamp(3.25rem,15vw,15rem)] leading-[0.95] uppercase`, one `text-lede` sentence under it in `mx-auto mt-8 max-w-2xl`. At the foot of the Section, outside the Container, `LinkButton size=\"lg\" arrow className=\"w-full justify-between px-[var(--gutter)] py-8 font-heading text-title uppercase\"`. At 390 px the type stays at 15vw and wraps between words.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      },
      {
        "regex": "\\brounded-(?:sm|md|lg|xl|2xl|3xl|full|site)\\b",
        "why": "Nothing in this design family has rounded corners."
      }
    ],
    "must": []
  },
  {
    "id": "diptych",
    "name": "Diptych",
    "idea": "The screen is two facing pages split down the middle: one half holds still while the other scrolls past it.",
    "suits": "Best for one person or one craft with a story to follow closely: software engineers and other personal portfolios, consultants, architects, makers, galleries, fashion labels, small practices, a single building or product. Mood: composed, intimate, deliberate. Wrong for businesses with many offers side by side, big tables, children, or a visitor who must find something fast.",
    "photos": "support",
    "paper": false,
    "structure": [
      "Every section is `<Section pad=\"none\">` with `grid md:grid-cols-2` straight inside it and no `Container`, so a seam runs down the exact middle of the whole page, header and footer included. Nothing ever spans both halves.",
      "One half pins: `flex min-h-[45svh] flex-col justify-end p-[var(--gutter)] md:sticky md:top-[var(--header-height,0px)] md:h-[calc(100svh-var(--header-height,0px))]`, and it is always filled: `data-tone=\"ink\"`, `accent` or `surface`, or a `relative` box with `Photo fill`. A pane is never left on plain `canvas`.",
      "The other half scrolls: `px-[var(--gutter)] py-24 md:py-40`, its items far apart (`space-y-24 md:space-y-48`) so the pin has a long way to hold. If it is short, `flex flex-col justify-center` so it sits in the middle of the half, with no empty foot.",
      "The pinned half can swap sides with `md:order-2`. On a phone the pane is a plain block of `min-h-[45svh]` above its list, always words first.",
      "For a real sequence use `StickySteps` directly in the Section with `px-[var(--gutter)]`: it already makes the same two halves.",
      "Signature pieces: the idea, a large drawn mark from the client's own work that can fill a pane; the pane itself."
    ],
    "headings": "Headings live in the pane: `h1` at `text-display`, `h2` at `text-title`, `font-heading font-semibold`, at the pane's foot in `max-w-[14ch]`. The scrolling half starts straight in with its content. Nothing above a heading. Small text is `text-sm text-muted` for dates and roles, in sentence case.",
    "lists": "A long column beside the pin: each item a title at `text-title` and text at `text-lede text-muted` in `max-w-[38ch]`, far apart, with an optional picture. No rules, no cards, no icons. When an item goes somewhere the whole item is a link and its title underlines on hover.",
    "pictures": "Half a screen at a time: a picture fills a pinned pane, or a column of pictures scrolls past words, flush (`aspect=\"4/5\"`, no gaps, no radius, `sizes=\"(min-width: 768px) 50vw, 100vw\"`). One to four a section. A pane with no picture is a flat tone with its words or the idea mark at large size, which is as good as a photograph, so never use a doubtful stock picture.",
    "tones": [
      "canvas",
      "surface"
    ],
    "toneRule": "The Section's tone colours only the scrolling half. Each pinned pane has its own `data-tone`, `ink`, `accent` or `surface`, changing from section to section, so neighbours never repeat. There are no full-width bands.",
    "scales": [
      "calm",
      "editorial"
    ],
    "radius": [
      0,
      4
    ],
    "buttons": [
      "square",
      "rounded"
    ],
    "buttonRule": "One `LinkButton` at most, at the pane's foot or at the end of the column, with no arrow. In a pane it is `variant=\"outline\"`. Items' links underline on hover.",
    "moves": [
      "reveal",
      "stagger",
      "split-text",
      "image-reveal",
      "sticky-steps"
    ],
    "fonts": [
      [
        "familjen-grotesk",
        "newsreader"
      ],
      [
        "syne",
        "manrope"
      ],
      [
        "fraunces",
        "inter-tight"
      ],
      [
        "epilogue",
        "bitter"
      ],
      [
        "space-grotesk",
        "source-serif"
      ],
      [
        "chivo",
        "literata"
      ],
      [
        "darker-grotesque",
        "crimson-pro"
      ]
    ],
    "colours": [
      "White and one field: `canvas` white, `surface` a very pale cool grey, `ink` near-black, `accent` one saturated colour that fills the panes, with its own `accentInk`.",
      "Two strong colours: `canvas` a pale cool tint, `surface` a bold colour such as lemon, coral or aqua with the same dark `ink` readable on both, `accent` a deep colour with white `accentInk`.",
      "After dark: `canvas` a deep charcoal blue, `surface` one step lighter, `ink` pale, `accent` a bright colour with dark `accentInk`.",
      "Colour-blocked: `canvas` a saturated mid colour such as sea green, `surface` its pale tint, `ink` near-black, `accent` near-black with `accentInk` the canvas colour."
    ],
    "heroes": [
      "Field and index: the left half in `data-tone=\"accent\"` at `md:h-[calc(100svh-var(--header-height,0px))]` with the `h1` at `text-display`, one `text-lede` and a button at its foot; the right half lists where to go as large links at `text-title`, each with one line, vertically centred.",
      "Field and picture: the left half as above; the right half a full-height `relative` box with `Photo fill`. On a phone the words come first.",
      "Picture and words: the picture half on the left, the right half on `canvas` with the `h1` at `text-display` and the line vertically centred.",
      "Identity pinned: the left half pinned in `data-tone=\"ink\"` with the name as the `h1`, one line of what this person does and contact links; the right half scrolls an introduction and the first pieces of work in one long column."
    ],
    "innerOpenings": [
      "A pinned tone pane with the `h1` at `text-display` at its foot, and in the scrolling half the opening sentence at `text-lede`, followed directly by the page's first list in the same section.",
      "A title half and a picture half side by side, both `md:h-[70svh]`, not pinned, with the opening sentence at the title's foot."
    ],
    "closings": [
      "A half-page action: the left half in `data-tone=\"accent\"` with the heading at `text-title` and one line at its foot, the right half `SiteForm` in `max-w-lg px-[var(--gutter)] py-16`.",
      "A picture pane on one side, and in the middle of the other the heading, one line and a button.",
      "Two fields: the heading in a `data-tone=\"ink\"` pane, and in the other half the email and phone set large at `text-title` as links."
    ],
    "headers": [
      "Aligned to the seam: `ScrollHeader className=\"bg-canvas\"`, `grid h-14 grid-cols-[1fr_auto] items-center md:grid-cols-2`, `Logo` in the left half with `px-[var(--gutter)]`, the links starting exactly at the seam in the right half, and the CTA as a text link with `ml-auto`.",
      "A dark bar: the same grid with `data-tone=\"ink\"` on the `ScrollHeader`'s content.",
      "The mark on the hinge: `grid h-14 grid-cols-[1fr_auto_1fr] items-center`, `Logo` centred exactly over the seam, links in the left half and the CTA in the right."
    ],
    "footers": [
      "Aligned to the seam, on `surface`: `grid md:grid-cols-2`, the left half with `Logo` and note, the right half with the link columns in `grid grid-cols-2 gap-8`, both `px-[var(--gutter)] py-12`.",
      "Two tones: the left half `data-tone=\"ink\"` with contact details and note, the right half `data-tone=\"surface\"` with the links, meeting at the seam."
    ],
    "rhythms": [
      "A checkerboard: the pinned pane flips sides on every section (`md:order-2` on alternate sections), and its tone changes each time.",
      "A steady spine: the pane stays on the left all the way down and only its tone or picture changes, like one long open book.",
      "Words, then pictures: a section with a pinned heading beside a long list, then a section with pinned words beside a column of flush pictures."
    ],
    "pageShape": "Leads with who or what this is, then invites one long read. Each section needs a short heading for the pane and something longer to scroll beside it: 3 to 6 items or two paragraphs. Home: opening; the work or services as a long list; how it works; about; contact. No thin filler sections: a section with only one sentence gets a picture pane or is dropped. Don't write an `eyebrow`.",
    "example": "`grid md:grid-cols-2`. The pinned half, on the right with `md:order-2`, is `data-tone=\"ink\"`, `flex min-h-[45svh] flex-col justify-end p-[var(--gutter)] md:sticky md:top-[var(--header-height,0px)] md:h-[calc(100svh-var(--header-height,0px))]`, with the heading at `text-title`. The left half is `space-y-24 px-[var(--gutter)] py-24 md:space-y-48 md:py-40`, each project a title at `text-title` and its text at `text-lede text-muted`, arriving by `Stagger`. At 390 px the pane sits above the list.",
    "never": [
      {
        "regex": "\\bborder-[tby](?![-\\w])|\\bdivide-[xy](?![-\\w])",
        "why": "This design family has no thin dividing lines between things: separate them with space, a change of surface, or a card."
      },
      {
        "regex": "\\buppercase\\b",
        "why": "This design family has no tracked uppercase labels: a small label is sentence case in the body face, or leave it out."
      },
      {
        "regex": "\\btext-display\\b|\\btext-\\[[^\\]]*vw|\\btext-[6-9]xl\\b",
        "files": "chrome/footer",
        "why": "This design family's footer is tidy and useful: no giant type in it."
      },
      {
        "regex": "\\bgrid-cols-12\\b|\\bcol-start-\\d",
        "why": "This design family doesn't use offset columns on a 12-column grid: use the widths and alignment its structure lines give."
      }
    ],
    "must": []
  }
];

if (import.meta.main && process.argv.includes('--check')) {
  const fontsFile = path.join(process.cwd(), 'tools', 'modctl', 'src', 'app', 'fonts.ts');
  const fonts = existsSync(fontsFile) ? readFileSync(fontsFile, 'utf8') : '';
  let wrong = 0;
  const say = (text: string) => { wrong++; console.log(text); };
  for (const f of FAMILIES) {
    for (const r of [...f.never, ...f.must]) {
      try { new RegExp(r.regex); if (r.files) new RegExp(r.files); } catch (e) { say(`${f.id}: ${r.regex}: ${(e as Error).message}`); }
    }
    for (const [h, b] of f.fonts) for (const k of [h, b]) if (!new RegExp(`^ {2}'?${k}'?: \\{`, 'm').test(fonts)) say(`${f.id}: no font ${k}`);
    const said = [...f.structure, f.headings, f.lists, f.buttonRule, f.example, ...f.heroes, ...f.innerOpenings, ...f.closings, ...f.headers, ...f.footers, ...f.rhythms].join(' ');
    for (const r of f.never) if (!r.files && new RegExp(r.regex).test(said)) say(`${f.id}: its own words break ${r.regex}`);
  }
  console.log(wrong ? `${wrong} problems` : `${FAMILIES.length} families check out`);
  process.exit(wrong ? 1 : 0);
}
