/**
 * Kit elements ("widgets"): professional, reusable UI that a view places with one node, e.g.
 * `{ "el": "calendar", "mode": "range", "from": "checkIn", "to": "checkOut", "listing": "$page.listing" }`.
 *
 * Unlike plain view markup (the app's own HTML), a widget is drawn by the kit (runtime/web/el-<module>.tsx)
 * with design tokens only, so every app's `frontend.design` restyles it, in light and dark, with no markup.
 * Each part carries `data-el` / `data-part` / `data-state` attributes; a use can add classes per part
 * (`parts: { day: "…" }`) and an app can set a look for every use (`design.elements.<el>.style`).
 *
 * This table is the single source of truth for each widget: its manifest schema (src/app/schema.ts), its
 * compile-time checks (./compile.ts), and the reference half of docs/app-spec/ELEMENTS.md (`app:schemas`).
 * It holds no zod and no compiler code, so every one of those can read it.
 */

/** How a prop is written in the manifest and compiled. */
export type PropKind =
  /** a literal: one of `values`, or of `type` */
  | { k: 'lit'; type: 'string' | 'number' | 'boolean' | 'strings' | 'numbers'; values?: readonly string[] }
  /** a template string ("{$x.title}"), shown as text */
  | { k: 'text' }
  /** a value: a $path, a template, or a literal */
  | { k: 'value'; ty?: 'number' | 'date' | 'datetime' | 'string' | 'boolean' | 'row' | 'list' | 'any' }
  /** the name of one of the enclosing form's inputs */
  | { k: 'input'; kinds?: readonly string[] }
  /** an entity data source (like an each's) */
  | { k: 'source' }
  /** a page link */
  | { k: 'to' }
  /** an action: a procedure or a transition */
  | { k: 'run' }
  /** child nodes, the app's own markup */
  | { k: 'slot' }
  /** per row of the widget's data (`as` names the row): a template, a value, a link */
  | { k: 'rowText' }
  | { k: 'rowValue' }
  | { k: 'rowTo' }
  /** a list of objects, each with these props */
  | { k: 'items'; of: Record<string, Prop>; min?: number }
  /** one object with these props */
  | { k: 'object'; of: Record<string, Prop> }
  /** a map of names to literal strings (e.g. role → value) */
  | { k: 'record' }
  /** a lucide icon name ("Wifi"), compiled to that icon's component */
  | { k: 'icon' }
  /** a role expression ("HOST", "@STAFF"), compiled to the roles it means */
  | { k: 'roles' };

export interface Prop {
  kind: PropKind;
  required?: boolean;
  doc: string;
}

export interface WidgetSpec {
  /** runtime/web/el-<module>.tsx, exporting `component` */
  module: string;
  component: string;
  /** one line for the catalog */
  summary: string;
  /** the simple tier and the professional tier, as manifest JSON (docs and tests) */
  simple: Record<string, unknown>;
  pro: Record<string, unknown>;
  /** sits inside a form or wizard (its inputs are form inputs) */
  form?: 'required' | 'optional';
  props: Record<string, Prop>;
  /** data-part names, for `parts` and design.css */
  parts: readonly string[];
  /** variants (`variant`), the first being the default */
  variants: readonly string[];
  aria: string;
  keyboard: readonly string[];
  /** apps it fits beyond HAVEN */
  fits: string;
}

const lit = (type: 'string' | 'number' | 'boolean' | 'strings' | 'numbers', doc: string, values?: readonly string[], required = false): Prop => ({ kind: { k: 'lit', type, values }, doc, required });
const text = (doc: string, required = false): Prop => ({ kind: { k: 'text' }, doc, required });
const value = (ty: NonNullable<Extract<PropKind, { k: 'value' }>['ty']>, doc: string, required = false): Prop => ({ kind: { k: 'value', ty }, doc, required });
const input = (doc: string, kinds?: readonly string[], required = false): Prop => ({ kind: { k: 'input', kinds }, doc, required });
const source = (doc: string, required = false): Prop => ({ kind: { k: 'source' }, doc, required });
const to = (doc: string, required = false): Prop => ({ kind: { k: 'to' }, doc, required });
const run = (doc: string, required = false): Prop => ({ kind: { k: 'run' }, doc, required });
const slot = (doc: string, required = false): Prop => ({ kind: { k: 'slot' }, doc, required });
const rowText = (doc: string, required = false): Prop => ({ kind: { k: 'rowText' }, doc, required });
const rowValue = (doc: string, required = false): Prop => ({ kind: { k: 'rowValue' }, doc, required });
const rowTo = (doc: string): Prop => ({ kind: { k: 'rowTo' }, doc });
const items = (of: Record<string, Prop>, doc: string, required = false, min?: number): Prop => ({ kind: { k: 'items', of, min }, doc, required });
const object = (of: Record<string, Prop>, doc: string, required = false): Prop => ({ kind: { k: 'object', of }, doc, required });

const SIZES = ['sm', 'md', 'lg'] as const;
const TONES = ['auto', 'primary', 'success', 'warning', 'danger', 'neutral'] as const;
const ICON = (doc = 'a lucide icon name, e.g. "Wifi"'): Prop => ({ kind: { k: 'icon' }, doc });
const ROLES = (doc = 'only for these roles, e.g. "HOST" or "@STAFF"'): Prop => ({ kind: { k: 'roles' }, doc });
const SIGNED = lit('string', 'only when signed in, or only when signed out', ['signedIn', 'signedOut']);
const AS = lit('string', 'the name of one row in the row templates (default "p"), e.g. "{$p.title}"');

/** Every widget, by its `el`. */
export const WIDGETS = {
  pageHeader: {
    module: 'header',
    component: 'ElPageHeader',
    summary: "A page's heading: a way back, an eyebrow, the title, a lead line and actions, in the app's own look.",
    simple: { el: 'pageHeader', eyebrow: 'Inbox', lead: 'Saved answers you can drop into any conversation.' },
    pro: {
      el: 'pageHeader',
      back: { to: 'host-reservations', label: 'All reservations' },
      eyebrow: 'Reservation {$page.r.number}',
      title: '{$page.r.guestName} · {$page.r.listingTitle}',
      lead: '{date:$page.r.checkIn} – {date:$page.r.checkOut}',
      actions: [{ label: 'Message the guest', to: { page: 'host-message', params: { id: '$page.r.conversationId' } }, icon: 'MessageSquare' }],
      variant: 'split',
    },
    props: {
      title: text("the heading (default: the page's title); words between *asterisks* are emphasised"),
      eyebrow: text('a short line above the title'),
      lead: text('a sentence under the title'),
      icon: ICON(),
      back: object({ to: to('the page to go back to', true), label: text('its words, e.g. "All reservations"', true) }, 'a link back, above the title'),
      actions: items(
        {
          label: text('the words', true),
          to: to('the page it opens', true),
          icon: ICON(),
          variant: lit('string', 'primary (the first one, unless another says so), outline or ghost', ['primary', 'outline', 'ghost']),
        },
        'links drawn as buttons, beside the title',
      ),
      size: lit('string', 'sm, md or lg', SIZES),
      children: slot('anything else beside the title: a button, a toggle, a status'),
    },
    parts: ['root', 'back', 'row', 'icon', 'eyebrow', 'title', 'emphasis', 'lead', 'actions', 'action'],
    variants: ['standard', 'centered', 'split', 'banner'],
    aria: "a header with the page's one h1; the back link says where it goes",
    keyboard: [],
    fits: 'every page of every app: lists, details, settings, dashboards',
  },
  siteHeader: {
    module: 'nav',
    component: 'ElSiteHeader',
    summary:
      "A surface's top bar from data: the brand, links, actions, the account menu (frontend.navbar.account), a row of tabs (frontend.menus), the theme switch and a phone drawer.",
    simple: { el: 'siteHeader', links: [{ label: 'Stays', to: 'search' }], account: 'menu' },
    pro: {
      el: 'siteHeader',
      variant: 'centered',
      label: 'Hosting',
      links: [
        { label: 'Today', to: 'hosting-today', icon: 'Sun' },
        { label: 'Calendar', to: 'host-calendars', icon: 'CalendarDays' },
      ],
      actions: [
        { label: 'Sign in', to: { page: 'login', next: true }, when: 'signedOut' },
        { label: 'Reserve', to: 'reserve', variant: 'primary' },
      ],
      tabs: 'hosting',
      notes: [{ label: '14 Kiln Yard, London SE1' }],
      account: 'name',
      theme: 'menu',
      bell: true,
    },
    props: {
      links: items(
        { label: text('the words', true), to: to('the page', true), icon: ICON(), roles: ROLES(), when: SIGNED, exact: lit('boolean', 'active only on this exact path') },
        'the main links (in the bar from md up, in the drawer on phones)',
      ),
      drawerLinks: items(
        { label: text('the words', true), to: to('the page', true), icon: ICON(), roles: ROLES(), when: SIGNED, exact: lit('boolean', 'active only on this exact path') },
        'the drawer\'s links, when they differ from the bar\'s (default: the same links)',
      ),
      actions: items(
        {
          label: text('the words', true),
          to: to('the page', true),
          icon: ICON(),
          roles: ROLES(),
          when: SIGNED,
          variant: lit('string', 'a plain link (default), a primary button or an outlined one', ['link', 'primary', 'outline']),
        },
        'links on the right: sign in, a call to action',
      ),
      label: text('a word beside the brand ("Hosting")'),
      home: to('where the brand goes (default: the home page)'),
      tabs: lit('string', 'a frontend.menus key: its entries as a row of tabs under the bar, with their badges'),
      notes: items({ label: text('the line', true) }, 'lines at the foot of the drawer: an address, opening hours'),
      account: lit('string', 'the account menu (frontend.navbar.account: signed out, its links; signed in, the links for your roles, and sign out), opened by a menu icon and a face, or a face, a name and a chevron', ['menu', 'name']),
      theme: lit('string', 'a light / dark switch: an icon in the bar, words in the drawer only, or an item in the account menu (each also in the drawer)', ['bar', 'drawer', 'menu']),
      bell: lit('boolean', "the notifications bell (frontend.navbar.notifications' page)"),
      drawer: lit('string', 'when the menu button shows: on phones (default) or always', ['phone', 'always']),
      sticky: lit('boolean', 'stays at the top while the page scrolls (default true)'),
      top: slot('above the bar: an announcement, a ticker'),
      bottom: slot('under the bar, above the tabs: a status line'),
      children: slot('more on the right, before the account menu'),
    },
    parts: ['root', 'top', 'bar', 'bottom', 'brand', 'mark', 'wordmark', 'label', 'links', 'link', 'actions', 'action', 'tabs', 'tabList', 'tab', 'account', 'accountFace', 'theme', 'drawerButton', 'drawer', 'drawerLink', 'drawerAction', 'note'],
    variants: ['bar', 'centered', 'stacked', 'floating', 'transparent'],
    aria: 'a banner with labelled navigation; the active link has aria-current="page"; the drawer is a dialog that gives focus back',
    keyboard: ['Tab moves through the links', 'Enter / Space opens the account menu or the drawer', 'Escape closes them'],
    fits: 'every app: a storefront bar, a host stand, an operations console',
  },
  field: {
    module: 'field',
    component: 'ElField',
    summary:
      "One input of the form, with its label, hint and the right control for its kind (text, long text, number, money, date, a choice, a switch, a card). A form with no markup draws a field for every input of its action, its error and its submit button.",
    simple: { el: 'field', name: 'email' },
    pro: { el: 'field', name: 'message', label: 'Say hello to your host', hint: 'Share why you are travelling and who is coming.', rows: 5, variant: 'inline' },
    form: 'required',
    props: {
      name: input('the input', undefined, true),
      label: text("its label (default: the action's label for the input)"),
      hint: text('a line under it'),
      type: lit('string', 'a different control: a text area, a select, pills, a phone number, a link', ['text', 'textarea', 'select', 'pills', 'tel', 'url']),
      placeholder: text('a hint inside the empty control'),
      rows: lit('number', "a text area's height in lines"),
      autoComplete: lit('string', 'the autocomplete token (email, name, tel …)'),
      wide: lit('boolean', 'spans both columns of a two-column form'),
    },
    parts: ['root', 'label', 'optional', 'control', 'hint', 'option', 'grid', 'error', 'submit'],
    variants: ['stacked', 'inline'],
    aria: 'a label for every control; hints are its description; a required input is aria-required; pills are a radiogroup',
    keyboard: ['Tab moves between fields', 'Arrow keys move between pills', 'Enter submits'],
    fits: 'every form: sign-up, checkout, settings, a request, a review',
  },
  card: {
    module: 'card',
    component: 'ElCard',
    summary: 'A thing to open — a photo, a title, a line or two, a badge, a rating and a price — linked as one: stacked, side by side, over its photo or compact.',
    simple: { el: 'card', image: '$p.coverUrl', title: '{$p.title}', subtitle: '{$p.city}', to: { page: 'listing', params: { slug: '$p.slug' } } },
    pro: {
      el: 'card',
      image: '$p.coverUrl',
      title: '{$p.title}',
      subtitle: '{$p.city}, {$p.country}',
      meta: '{plural:$p.bedrooms|# bedroom|# bedrooms}',
      badge: 'Guest favourite',
      badgeWhen: '$p.guestFavorite',
      rating: '$p.ratingX100',
      ratingScale: 100,
      ratingCount: '$p.reviewCount',
      price: '$p.nightlyCents',
      priceNote: 'night',
      to: { page: 'listing', params: { slug: '$p.slug' } },
      ratio: 'square',
      overlay: [{ el: 'toggle', entity: 'WishlistItem', field: 'listing', target: '$p', variant: 'heart' }],
    },
    props: {
      title: text('the heading', true),
      to: to('the page it opens (the whole card is the link)'),
      image: value('string', 'the photo: unsplash:<id>, a URL, or a field holding one'),
      alt: text('the photo in words (default: none, the title says it)'),
      subtitle: text('a line under the title'),
      meta: text('a small line: dates, a count'),
      badge: text('a chip on the photo'),
      badgeWhen: value('boolean', 'show the badge only when this is true'),
      status: value('string', "the row's workflow state, as a status pill on the photo ($r.state)"),
      audience: lit('string', "whose words for the state: staff's (default) or the customer's", ['staff', 'customer']),
      rating: value('number', 'a score'),
      ratingScale: lit('number', 'what the score is out of ×5: 100 for a score stored ×100'),
      ratingCount: value('number', 'how many reviews'),
      price: value('number', 'a price, in cents'),
      priceNote: text('after the price: "night", "per person"'),
      ratio: lit('string', "the photo's shape", ['square', 'landscape', 'portrait', 'wide']),
      overlay: slot('over the photo, top right: a save toggle'),
      children: slot('more, at the foot of the card'),
    },
    parts: ['root', 'media', 'image', 'badge', 'overlay', 'body', 'title', 'subtitle', 'meta', 'rating', 'price', 'footer'],
    variants: ['stacked', 'horizontal', 'overlay', 'compact'],
    aria: 'one link per card (its title) stretched over it; overlay controls sit above the link and stay reachable',
    keyboard: ['Tab reaches the card, then its overlay controls'],
    fits: 'homes, products, events, classes, articles, people — every grid and rail of things',
  },
  facts: {
    module: 'facts',
    component: 'ElFacts',
    summary: "Key facts as label and value: a record's fields (labels and formats from the model) or facts written out; a list, tiles or one dotted line.",
    simple: { el: 'facts', record: '$page.listing', fields: ['bedrooms', 'beds', 'baths'] },
    pro: {
      el: 'facts',
      variant: 'tiles',
      items: [
        { label: 'Check-in', value: 'After {$page.listing.checkInHour}:00', icon: 'KeyRound' },
        { label: 'Checkout', value: 'Before {$page.listing.checkOutHour}:00', icon: 'DoorOpen' },
      ],
    },
    props: {
      record: value('row', 'the record the fields are on'),
      fields: lit('strings', 'its fields, in order: each label and value come from the model'),
      items: items({ label: text('the label'), value: text('the value', true), icon: ICON(), hint: text('a line under it') }, 'facts written out (after the fields)'),
    },
    parts: ['root', 'item', 'icon', 'label', 'value', 'hint'],
    variants: ['list', 'tiles', 'inline'],
    aria: 'a description list (dl, dt, dd); inline: one line of text',
    keyboard: [],
    fits: 'detail pages: a home, an order, a booking, a class, a profile',
  },
  featureList: {
    module: 'facts',
    component: 'ElFeatureList',
    summary: 'What a thing has, with icons: its boolean fields that are true (labels from frontend.labels.fields, icons from frontend.labels.icons), the first few and the rest in a "Show all" dialog.',
    simple: { el: 'featureList', record: '$page.listing', fields: ['wifi', 'kitchen', 'washer', 'freeParking'] },
    pro: {
      el: 'featureList',
      record: '$page.listing',
      limit: 10,
      showAll: 'Show all {count} amenities',
      groups: [
        { title: 'Essentials', fields: ['wifi', 'kitchen', 'washer'] },
        { title: 'Safety', fields: ['smokeAlarm', 'firstAidKit'] },
      ],
    },
    props: {
      record: value('row', 'the record', true),
      fields: lit('strings', 'its boolean fields, in order (or give `groups`)'),
      groups: items({ title: text("the group's heading", true), fields: lit('strings', 'its boolean fields', undefined, true) }, 'the fields by group (headings in the dialog)'),
      limit: lit('number', 'how many show before "Show all" (default: all of them)'),
      columns: lit('number', '1 or 2 columns (default 2)'),
      showAll: lit('string', 'the button\'s words, as written; {count} is how many it has'),
      title: text("the dialog's heading (default: the button's words)"),
    },
    parts: ['root', 'list', 'item', 'icon', 'label', 'more', 'dialog', 'group'],
    variants: ['list', 'tiles'],
    aria: 'a list; the dialog has a title and gives focus back to its button',
    keyboard: ['Enter / Space opens the dialog', 'Escape closes it'],
    fits: 'amenities, a plan\'s perks, a room\'s equipment, a product\'s features',
  },
  status: {
    module: 'status',
    component: 'ElStatus',
    summary: "A workflow state as a pill: the app's words for it (staff's, or the customer's), its tone and icon (frontend.labels.states).",
    simple: { el: 'status', value: '$r.state' },
    pro: { el: 'status', value: '$r.state', audience: 'customer', variant: 'dot', size: 'sm' },
    props: {
      value: value('string', 'a state field ($r.state)', true),
      audience: lit('string', "whose words: staff's (default) or the customer's", ['staff', 'customer']),
      size: lit('string', 'sm, md or lg', SIZES),
    },
    parts: ['root', 'dot', 'icon', 'text'],
    variants: ['pill', 'dot', 'text'],
    aria: 'plain text (the state in words); the colour is never the only signal',
    keyboard: [],
    fits: 'every list and detail page with a workflow: orders, bookings, tickets',
  },
  emptyState: {
    module: 'status',
    component: 'ElEmptyState',
    summary: 'Nothing here yet: an icon, a heading, a line and a way forward.',
    simple: { el: 'emptyState', title: 'No trips yet', text: 'When you book a stay it shows up here.' },
    pro: { el: 'emptyState', icon: 'Luggage', title: 'No trips booked… yet', text: 'Time to dust off your bags.', action: { label: 'Start searching', to: 'search' }, variant: 'card' },
    props: {
      title: text('the heading', true),
      text: text('a line under it'),
      icon: ICON(),
      action: object({ label: text('its words', true), to: to('the page', true) }, 'a link onward, drawn as a button'),
    },
    parts: ['root', 'icon', 'title', 'text', 'action'],
    variants: ['plain', 'dashed', 'card'],
    aria: 'a status message: a heading and text',
    keyboard: [],
    fits: "every list's empty slot (`each.empty`)",
  },
  dataTable: {
    module: 'table',
    component: 'ElTable',
    summary: 'Rows as a table: columns of templates and status pills, a link per row and an empty state; on phones each row stacks into a card.',
    simple: {
      el: 'dataTable',
      source: { entity: 'Reservation', sort: 'checkIn:desc' },
      as: 'r',
      columns: [
        { label: 'Guest', value: '{$r.guestName}' },
        { label: 'Dates', value: '{date:$r.checkIn} – {date:$r.checkOut}' },
      ],
    },
    pro: {
      el: 'dataTable',
      source: { entity: 'Reservation', sort: 'checkIn:desc', limit: 50 },
      as: 'r',
      columns: [
        { label: 'Guest', value: '{$r.guestName}' },
        { label: 'Dates', value: '{date:$r.checkIn} – {date:$r.checkOut}', hide: 'sm' },
        { label: 'Total', value: '{money:$r.totalCents}', align: 'end' },
        { label: 'Status', status: '$r.state' },
      ],
      to: { page: 'host-reservation', params: { id: '$r.id' } },
      empty: 'No reservations yet',
      caption: 'Reservations',
      variant: 'striped',
    },
    props: {
      source: source('the rows', true),
      as: AS,
      columns: items(
        {
          label: text('the heading', true),
          value: rowText("the cell: a template of the row (\"{money:$r.totalCents}\")"),
          status: rowValue('a state field, drawn as a status pill'),
          align: lit('string', 'start (default) or end (numbers)', ['start', 'end']),
          hide: lit('string', 'hidden below this width', ['sm', 'md', 'lg']),
        },
        'the columns',
        true,
        1,
      ),
      to: rowTo('the page a row opens'),
      empty: text('the line when there are no rows'),
      caption: text('what the table holds (read out, and the heading of the phone layout)'),
    },
    parts: ['root', 'table', 'head', 'row', 'cell', 'empty', 'card'],
    variants: ['lined', 'striped', 'cards'],
    aria: 'a table with a caption and column headers; a row link is the first cell\'s link, stretched over the row',
    keyboard: ['Tab moves between row links'],
    fits: 'every staff list: reservations, payouts, members, orders',
  },
  siteFooter: {
    module: 'nav',
    component: 'ElSiteFooter',
    summary: "A surface's footer from data: the brand and a line about it, columns of links and lines, the small print and the theme switch.",
    simple: { el: 'siteFooter' },
    pro: {
      el: 'siteFooter',
      variant: 'bigBrand',
      about: 'Sixty covers around a two-tonne wood-fired oven.',
      columns: [
        { title: 'Find us', lines: [{ label: '14 Kiln Yard, London SE1' }, { label: '020 7946 0321', href: 'tel:+442079460321' }] },
        { title: 'The house', lines: [{ label: 'The menu', to: 'menu' }, { label: 'Your table', to: 'my-table', roles: 'GUEST' }] },
      ],
      note: 'A demo app: reservations are real, the restaurant is not.',
      theme: true,
    },
    props: {
      about: text('a line under the brand (default: frontend.footer.about)'),
      columns: items(
        {
          title: text('the column heading', true),
          lines: items(
            { label: text('the words', true), to: to('a page'), href: lit('string', 'outside the app: https://, mailto: or tel:'), roles: ROLES(), when: SIGNED },
            'its lines: a link (to or href) or plain text',
            true,
          ),
        },
        'columns of links and lines (default: frontend.footer.columns)',
      ),
      note: text('the small print beside the copyright (default: frontend.footer.note)'),
      theme: lit('boolean', 'a light / dark switch, with words (el.nav.theme)'),
      children: slot('more, above the small print'),
    },
    parts: ['root', 'body', 'brand', 'mark', 'wordmark', 'about', 'columns', 'column', 'title', 'line', 'bottom', 'note', 'theme'],
    variants: ['columns', 'minimal', 'bigBrand'],
    aria: 'a contentinfo landmark; each column is a labelled list',
    keyboard: [],
    fits: 'every public surface',
  },
  avatar: {
    module: 'avatar',
    component: 'ElAvatar',
    summary: 'A person or a place: their photo, or initials on a tinted disc, with an optional status badge.',
    simple: { el: 'avatar', name: '{$page.listing.hostName}' },
    pro: { el: 'avatar', name: '{$page.listing.hostName}', src: '$page.listing.hostAvatarUrl', size: 'lg', badge: { when: '$page.listing.hostSuperhost', label: 'Superhost', icon: 'Award' } },
    props: {
      name: text('who it is: alt text, initials and the tint come from it', true),
      src: value('string', 'a photo URL; initials while it loads or when it fails'),
      size: lit('string', 'xs, sm, md, lg or xl', ['xs', 'sm', 'md', 'lg', 'xl']),
      badge: object({ when: value('boolean', 'show the badge while this holds'), label: text('the badge text (also its accessible name)', true), icon: ICON() }, 'a status badge on the avatar'),
    },
    parts: ['root', 'image', 'initials', 'badge'],
    variants: ['circle', 'rounded', 'square'],
    aria: 'img with the person\'s name; the badge is announced with it',
    keyboard: [],
    fits: 'profiles, reviews, message threads, team pages in every app',
  },
  avatars: {
    module: 'avatar',
    component: 'ElAvatarGroup',
    summary: 'A stack of avatars with "+N" for the rest.',
    simple: { el: 'avatars', items: '$page.trip.guests', name: '{$p.name}' },
    pro: { el: 'avatars', source: { entity: 'Guest', limit: 8 }, name: '{$p.firstName}', src: '$p.avatarUrl', max: 4, size: 'sm' },
    props: {
      items: value('list', 'a list in scope (or give `source`)'),
      source: source('rows to show (or give `items`)'),
      as: AS,
      name: rowText('each person\'s name', true),
      src: rowValue('each photo URL'),
      max: lit('number', 'how many before "+N" (default 4)'),
      size: lit('string', 'xs, sm or md', ['xs', 'sm', 'md']),
    },
    parts: ['root', 'item', 'more'],
    variants: ['overlap', 'spaced'],
    aria: 'group labelled with the count',
    keyboard: [],
    fits: 'attendees (AFTERGLOW), class members (VOLT), teams',
  },
  meter: {
    module: 'meter',
    component: 'ElMeter',
    summary: 'A value against its maximum: a bar, segments or a ring, with a label and tone.',
    simple: { el: 'meter', value: '$page.listing.cleanlinessX100', max: 500, label: 'Cleanliness' },
    pro: { el: 'meter', value: '$page.host.responseRatePct', max: 100, label: 'Response rate', format: 'percent', variant: 'ring', tone: 'auto', target: 90 },
    props: {
      value: value('number', 'the value', true),
      max: value('number', 'the maximum (default 100)'),
      label: text('what it measures'),
      hint: text('a line under the label'),
      format: lit('string', 'how the value reads', ['number', 'percent', 'money', 'rating', 'hidden']),
      scale: lit('number', 'divide the shown value (ratings stored ×100: 100)'),
      tone: lit('string', 'auto colours by how close to the target it is', TONES),
      target: value('number', 'the goal (a tick on the bar; auto tone is measured against it)'),
      segments: lit('number', 'segmented variant: how many segments (default 5)'),
      size: lit('string', 'sm, md or lg', SIZES),
    },
    parts: ['root', 'label', 'value', 'track', 'fill', 'target', 'hint'],
    variants: ['bar', 'segmented', 'ring'],
    aria: 'meter with aria-valuenow/min/max and the formatted value as valuetext',
    keyboard: [],
    fits: 'rating categories, progress to a goal, capacity (EMBER covers, VOLT spots), KPIs',
  },
  countdown: {
    module: 'countdown',
    component: 'ElCountdown',
    summary: 'Time left until a moment, live, changing tone as the deadline nears.',
    simple: { el: 'countdown', to: '$page.reservation.expiresAt' },
    pro: { el: 'countdown', to: '$page.reservation.expiresAt', prefix: 'Respond within', variant: 'pill', warnBelow: 180, doneText: 'This request has expired' },
    props: {
      to: value('datetime', 'the deadline', true),
      prefix: text('words before the time'),
      doneText: text('shown once the moment has passed'),
      warnBelow: lit('number', 'minutes left when it turns to the warning tone (default 60)'),
    },
    parts: ['root', 'prefix', 'time', 'unit'],
    variants: ['text', 'pill', 'clock'],
    aria: 'timer; updates are not announced each second (polite once a minute)',
    keyboard: [],
    fits: 'holds (ATLAS deposits), offers, request expiry, auction ends',
  },
  rating: {
    module: 'rating',
    component: 'ElRating',
    summary: 'Stars that show a score (half stars, the count) or take one (hover preview, words per star).',
    simple: { el: 'rating', value: '$x.ratingX100', scale: 100 },
    pro: { el: 'rating', name: 'cleanliness', labels: ['Terrible', 'Poor', 'Okay', 'Good', 'Spotless'], size: 'lg' },
    form: 'optional',
    props: {
      value: value('number', 'the score to show (display)'),
      name: input('the int input to set (1–5) — makes it an input', ['int']),
      scale: lit('number', 'what the value is out of ×5: 100 for a score stored ×100 (4.83 → 483)'),
      count: value('number', 'how many reviews, shown beside the stars'),
      labels: lit('strings', 'a word for each star, shown while hovering and announced'),
      size: lit('string', 'sm, md or lg', SIZES),
    },
    parts: ['root', 'star', 'value', 'count', 'label'],
    variants: ['stars', 'compact', 'badge'],
    aria: 'display: img "4.8 out of 5"; input: radiogroup of five radios',
    keyboard: ['Arrow keys move and pick', 'Home / End pick 1 or 5'],
    fits: 'every review flow (ShopCart, NORDE products), feedback forms',
  },
  tabs: {
    module: 'tabs',
    component: 'ElTabs',
    summary: 'Sections behind tabs: underlined, pills or a segmented control, with counts and URL sync.',
    simple: { el: 'tabs', tabs: [{ id: 'upcoming', label: 'Upcoming', children: [] }, { id: 'past', label: 'Past', children: [] }] },
    pro: { el: 'tabs', variant: 'pills', param: 'tab', tabs: [{ id: 'upcoming', label: 'Upcoming', icon: 'CalendarClock', count: { entity: 'Reservation', filter: { state: ['CONFIRMED'] } }, children: [] }] },
    props: {
      tabs: items(
        {
          id: lit('string', 'the tab\'s id (in the URL with `param`)', undefined, true),
          label: text('the tab\'s name', true),
          icon: ICON(),
          count: source('a live count beside the label'),
          children: slot('the panel', true),
        },
        'the tabs, in order',
        true,
        2,
      ),
      param: lit('string', 'keep the open tab in this URL query param'),
      default: lit('string', 'the tab open first (default the first)'),
    },
    parts: ['root', 'list', 'tab', 'count', 'panel'],
    variants: ['underline', 'pills', 'segmented'],
    aria: 'tablist / tab / tabpanel; the open tab has aria-selected',
    keyboard: ['Arrow keys move between tabs (roving focus)', 'Home / End jump to the first / last tab'],
    fits: 'every list with states (orders, bookings, requests), settings',
  },
  dialog: {
    module: 'dialog',
    component: 'ElDialog',
    summary: 'A modal, side sheet, bottom sheet or full-screen panel opened by the app\'s own trigger.',
    simple: { el: 'dialog', title: 'What this place offers', trigger: ['Show all amenities'], children: [] },
    pro: { el: 'dialog', variant: 'bottom', size: 'lg', title: 'Report this listing', description: 'We review every report within a day.', trigger: [], children: [], footer: [] },
    props: {
      title: text('the heading (also the dialog\'s accessible name)', true),
      description: text('a line under the heading'),
      trigger: slot('the trigger\'s content (a button is drawn around it)', true),
      children: slot('the body', true),
      footer: slot('a sticky footer (actions)'),
      size: lit('string', 'sm, md, lg or xl', ['sm', 'md', 'lg', 'xl']),
      side: lit('string', 'sheet variant: left or right', ['left', 'right']),
    },
    parts: ['trigger', 'overlay', 'content', 'header', 'title', 'description', 'body', 'footer', 'close'],
    variants: ['modal', 'sheet', 'bottom', 'fullscreen'],
    aria: 'dialog with aria-labelledby / aria-describedby; focus is trapped and returns to the trigger',
    keyboard: ['Esc closes', 'Tab cycles inside the dialog'],
    fits: 'details, confirmations, filters, forms on top of a page — everywhere',
  },
  accordion: {
    module: 'accordion',
    component: 'ElAccordion',
    summary: 'Questions that open to their answers: one at a time or several, plain, separated or as cards.',
    simple: { el: 'accordion', items: [{ title: 'Can I bring my dog?', children: ['Yes — up to two pets.'] }] },
    pro: { el: 'accordion', type: 'multiple', variant: 'card', items: [{ title: 'House rules', icon: 'ScrollText', children: [] }], defaultOpen: 0 },
    props: {
      items: items({ title: text('the question or heading', true), icon: ICON(), children: slot('the answer', true) }, 'the sections', true, 1),
      type: lit('string', 'single (one open at a time) or multiple', ['single', 'multiple']),
      defaultOpen: lit('number', 'the section open first (its index)'),
    },
    parts: ['root', 'item', 'trigger', 'icon', 'chevron', 'panel'],
    variants: ['plain', 'separated', 'card'],
    aria: 'buttons with aria-expanded / aria-controls; panels are regions',
    keyboard: ['Enter / Space toggle', 'Arrow keys move between headers'],
    fits: 'FAQs in every app (×22 hand-built today), policies, settings groups',
  },
  steps: {
    module: 'steps',
    component: 'ElSteps',
    summary: 'Where a visitor is in a wizard: numbered, dots, a progress bar or a vertical list.',
    simple: { el: 'steps' },
    pro: { el: 'steps', variant: 'vertical', clickable: true },
    props: {
      clickable: lit('boolean', 'done steps can be revisited (wizards)'),
      items: items({ label: text('the step', true) }, 'outside a wizard: the steps'),
      current: value('number', 'outside a wizard: the current step (1-based)'),
    },
    parts: ['root', 'step', 'marker', 'label', 'connector', 'bar'],
    variants: ['numbered', 'dots', 'bar', 'vertical'],
    aria: 'an ordered list; the current step has aria-current="step"',
    keyboard: [],
    fits: 'every wizard (all six view apps hand-build one today), checkouts, onboarding',
  },
  pagination: {
    module: 'pagination',
    component: 'ElPagination',
    summary: 'Pages of a list, kept in the URL: numbered with gaps, or previous / next with a count.',
    simple: { el: 'pagination', source: { entity: 'Listing', public: true }, pageSize: 18 },
    pro: { el: 'pagination', source: { entity: 'Listing', public: true, query: { q: '$query.q' } }, pageSize: 18, variant: 'numbered', param: 'page' },
    props: {
      source: source('the list being paged (the same source its each uses)', true),
      pageSize: lit('number', 'rows per page (the each\'s limit)'),
      param: lit('string', 'the page\'s query param (default "page")'),
    },
    parts: ['root', 'prev', 'next', 'page', 'gap', 'summary'],
    variants: ['numbered', 'simple'],
    aria: 'nav "Pagination"; the current page has aria-current="page"',
    keyboard: [],
    fits: 'every catalog and back-office list',
  },
  counter: {
    module: 'counter',
    component: 'ElCounter',
    summary: 'Steppers for counts that share a cap: adults, children, infants, pets; rows or a popover with a summary.',
    simple: { el: 'counter', rows: [{ name: 'guests', label: 'Guests', min: 1 }] },
    pro: {
      el: 'counter',
      variant: 'popover',
      max: '$page.listing.maxGuests',
      rows: [
        { name: 'adults', label: 'Adults', hint: 'Ages 13 or above', min: 1 },
        { name: 'children', label: 'Children', hint: 'Ages 2–12' },
        { name: 'infants', label: 'Infants', hint: 'Under 2', counts: false, max: 5 },
        { name: 'pets', label: 'Pets', counts: false, max: 3 },
      ],
    },
    form: 'required',
    props: {
      rows: items(
        {
          name: input('the int input this row sets', ['int'], true),
          label: text('what is counted', true),
          hint: text('a line under it'),
          min: lit('number', 'the least (default 0)'),
          max: lit('number', 'the most for this row'),
          counts: lit('boolean', 'counts toward the shared `max` (default true)'),
        },
        'one row per count',
        true,
        1,
      ),
      max: value('number', 'the shared cap for the rows that count'),
      summary: text('popover trigger text when nothing is chosen (default from the labels)'),
    },
    parts: ['root', 'row', 'label', 'hint', 'value', 'decrease', 'increase', 'trigger', 'summary', 'popover'],
    variants: ['rows', 'compact', 'popover'],
    aria: 'each row is a spinbutton with its label; the buttons say what they change',
    keyboard: ['Arrow up / down change the focused count', 'Home / End jump to min / max', 'Popover: Enter opens it on the first count; Esc closes it and focus returns to the trigger'],
    fits: 'party size (EMBER), tickets (AFTERGLOW), pets (Fluff), quantities (ShopCart)',
  },
  combobox: {
    module: 'combobox',
    component: 'ElCombobox',
    summary: 'A text input with suggestions: fixed options or distinct values from data, with recent searches.',
    simple: { el: 'combobox', name: 'where', options: [{ value: 'Lisbon', label: 'Lisbon' }] },
    pro: { el: 'combobox', name: 'where', source: { entity: 'Listing', public: true, limit: 100 }, field: 'city', hint: 'country', icon: 'MapPin', recent: true, placeholder: 'Search destinations' },
    form: 'required',
    props: {
      name: input('the string input it fills', ['string', 'text', 'enum'], true),
      options: items({ value: lit('string', 'the value', undefined, true), label: text('what is shown', true), hint: text('a second line'), icon: ICON() }, 'fixed options'),
      source: source('rows to take suggestions from'),
      field: lit('string', 'with `source`: the field whose distinct values are suggested'),
      hint: lit('string', 'with `source`: a field shown as each suggestion\'s second line'),
      icon: ICON('an icon before each suggestion'),
      placeholder: text('the input\'s placeholder'),
      recent: lit('boolean', 'remember the last choices on this device'),
    },
    parts: ['root', 'input', 'list', 'option', 'icon', 'hint', 'empty', 'clear'],
    variants: ['input', 'pill'],
    aria: 'combobox with a listbox popup; the active option is aria-activedescendant',
    keyboard: ['Arrow keys move through suggestions', 'Enter picks', 'Esc closes the suggestions (a panel around the field closes on the next Esc)'],
    fits: 'any search box, city / venue / product pickers',
  },
  range: {
    module: 'range',
    component: 'ElRange',
    summary: 'A two-handle slider for a min and max, with a histogram of the data and typed inputs that stay in sync.',
    simple: { el: 'range', min: 'minPrice', max: 'maxPrice', bounds: [0, 100000] },
    pro: { el: 'range', min: 'minPrice', max: 'maxPrice', bounds: [0, 100000], step: 500, format: 'money', histogram: { entity: 'Listing', public: true, limit: 100 }, field: 'nightlyCents' },
    form: 'required',
    props: {
      min: input('the lower input', ['int', 'money'], true),
      max: input('the upper input', ['int', 'money'], true),
      bounds: lit('numbers', 'the slider\'s [lowest, highest]', undefined, true),
      step: lit('number', 'the step (default 1)'),
      format: lit('string', 'how values read', ['number', 'money']),
      histogram: source('rows whose `field` values draw the histogram'),
      field: lit('string', 'with `histogram`: the numeric field'),
      label: text('what is chosen'),
    },
    parts: ['root', 'histogram', 'bar', 'track', 'range', 'thumb', 'inputs'],
    variants: ['default', 'inputs'],
    aria: 'two sliders with aria-valuetext in the format, each bounded by the other thumb; the inputs are labelled minimum / maximum',
    keyboard: ['Arrow keys move a thumb by a step', 'Page up / down by ten steps', 'Home / End to the thumb\'s bounds'],
    fits: 'price, size and distance filters in any catalog',
  },
  toggle: {
    module: 'toggle',
    component: 'ElToggle',
    summary: 'Save, follow or favourite a row: adds or removes the viewer\'s link to it, instantly, with undo and a sign-in gate.',
    simple: { el: 'toggle', entity: 'WishlistItem', field: 'listing', target: '$p' },
    pro: { el: 'toggle', entity: 'WishlistItem', field: 'listing', target: '$p', variant: 'heart', label: 'Save', labelOn: 'Saved', undo: true },
    props: {
      entity: lit('string', 'the link entity (one row per viewer and target)', undefined, true),
      field: lit('string', 'its relation to the target', undefined, true),
      target: value('row', 'the row to save', true),
      label: text('the accessible name when off (and the pill text)'),
      labelOn: text('… when on'),
      undo: lit('boolean', 'offer "Undo" after removing'),
    },
    parts: ['root', 'icon', 'label'],
    variants: ['heart', 'bookmark', 'star', 'pill'],
    aria: 'a toggle button with aria-pressed; aria-busy while it saves',
    keyboard: ['Enter / Space toggle'],
    fits: 'wishlists, favourites, follows, bookmarks',
  },
  calendar: {
    module: 'calendar',
    component: 'ElCalendar',
    summary:
      'Dates: a one-date picker, a range with nightly prices, booked and minimum-stay days and presets, or the host\'s editable calendar.',
    simple: { el: 'calendar', name: 'startsOn' },
    pro: { el: 'calendar', mode: 'range', from: 'checkIn', to: 'checkOut', listing: '$page.listing', months: 2, prices: true, presets: true },
    form: 'optional',
    props: {
      mode: lit('string', 'picker (one date), range, or host (edit availability and prices)', ['picker', 'range', 'host']),
      name: input('picker: the date input', ['date']),
      from: input('range: the first date', ['date']),
      to: input('range: the last date', ['date']),
      listing: value('row', 'a stay resource: its availability, prices and stay rules'),
      months: lit('number', 'months shown side by side (1 or 2; host: up to 12, scrolling)'),
      prices: lit('boolean', 'show each night\'s price'),
      presets: lit('boolean', 'quick choices: this weekend, next week, next month'),
      min: value('date', 'the earliest date (default today)'),
      block: run('host: block the selected nights'),
      open: run('host: open the selected nights'),
      price: run('host: set the selected nights\' price (an int/money input named "price")'),
      bookingPage: lit('string', 'host: the page a booked night opens; its path takes the booking\'s id (e.g. "host-reservation")'),
    },
    parts: ['root', 'header', 'nav', 'month', 'grid', 'weekday', 'day', 'price', 'booking', 'legend', 'presets', 'footer', 'actions', 'trigger', 'popover', 'sheet'],
    variants: ['inline', 'popover'],
    aria: 'grid of days (APG date picker); unavailable days are aria-disabled with the reason',
    keyboard: ['Arrow keys move by day / week', 'Page up / down by month', 'Home / End to the week\'s start / end', 'Enter picks', 'Popover: Enter opens it on the selected day (or today); Esc closes it and focus returns to the trigger'],
    fits: 'seatings (EMBER), class days (VOLT), desks (FOUNDRY), departures (ATLAS), appointments (Fluff)',
  },
  rail: {
    module: 'rail',
    component: 'ElRail',
    summary: 'A horizontal row of the app\'s own cards or chips: snap scrolling, arrows, dots, a "see all" link.',
    simple: { el: 'rail', children: [] },
    pro: { el: 'rail', title: 'Guest favourites', action: { label: 'Show all', to: 'search' }, dots: true, children: [] },
    props: {
      children: slot('the items (an each without a tag puts each row straight in)', true),
      title: text('a heading over the rail'),
      action: object({ label: text('the link', true), to: to('where it goes', true) }, 'a "see all" link'),
      dots: lit('boolean', 'page dots under the rail'),
      label: text('the rail\'s accessible name (default the title)'),
    },
    parts: ['root', 'header', 'title', 'action', 'viewport', 'prev', 'next', 'edge', 'dots'],
    variants: ['cards', 'chips'],
    aria: 'a region with its label; arrows are buttons that say where they scroll',
    keyboard: ['Tab reaches each item; the rail scrolls it into view'],
    fits: 'category strips and card rows in every app',
  },
  gallery: {
    module: 'gallery',
    component: 'ElGallery',
    summary: 'Photos as a mosaic, a swipeable carousel or a grid, opening a full-screen viewer and a tour by room.',
    simple: { el: 'gallery', photos: '$page.listing.photos' },
    pro: { el: 'gallery', photos: '$page.listing.photos', src: 'url', caption: 'caption', group: 'room', variant: 'mosaic', alt: '{$page.listing.title}' },
    props: {
      photos: value('list', 'the photo rows (or give `cover` alone)'),
      cover: value('string', 'a single photo URL when there is no list'),
      src: lit('string', 'each row\'s URL field (default "url")'),
      caption: lit('string', 'each row\'s caption field'),
      group: lit('string', 'each row\'s room / section field: the tour groups by it'),
      alt: text('what the photos show'),
      link: to('carousel cards: the page the photo opens (instead of the viewer)'),
      tourTo: to('mosaic: the page "Show all photos" opens (a page with the `tour` variant) instead of the tour dialog'),
    },
    parts: ['root', 'tile', 'image', 'more', 'dots', 'prev', 'next', 'viewer', 'tour', 'caption', 'counter'],
    variants: ['mosaic', 'carousel', 'grid', 'single', 'tour'],
    aria: 'images with alt text; the viewer is a dialog announcing "photo 3 of 12"',
    keyboard: ['Arrow keys move between photos in the viewer', 'Esc closes the viewer or the tour, and focus returns to the photo or button that opened it'],
    fits: 'products (ShopCart, NORDE), venues (AFTERGLOW), spaces (FOUNDRY), portfolios',
  },
  map: {
    module: 'map',
    component: 'ElMap',
    summary: 'Places on a real map: price or dot pins, a card for the chosen one, clustering, zoom, and search as the map moves.',
    simple: { el: 'map', points: '$page.listing', lat: 'latE6', lng: 'lngE6', scale: 1000000 },
    pro: {
      el: 'map',
      source: { entity: 'Listing', public: true, limit: 60, query: { checkIn: '$query.checkIn' } },
      lat: 'latE6',
      lng: 'lngE6',
      scale: 1000000,
      as: 'p',
      label: '{money:$p.nightlyCents}',
      title: '{$p.title}',
      subtitle: '{$p.city}',
      image: '$p.coverUrl',
      to: { page: 'listing', params: { slug: '$p.slug' } },
      bounds: { minLat: 'south', maxLat: 'north', minLng: 'west', maxLng: 'east' },
      cluster: true,
    },
    props: {
      source: source('the places (or give `points`)'),
      points: value('any', 'a list of rows, or one row'),
      as: AS,
      lat: lit('string', 'each row\'s latitude field (a map of places)'),
      lng: lit('string', 'each row\'s longitude field (a map of places)'),
      scale: lit('number', 'stored as an int ×scale (1000000 for microdegrees)'),
      label: rowText('the pin\'s label (e.g. a price)'),
      title: rowText('the card title'),
      subtitle: rowText('the card\'s second line'),
      image: rowValue('the card photo'),
      to: rowTo('where the card goes'),
      zoom: lit('number', 'the zoom level for a single place (default 13)'),
      bounds: object(
        { minLat: lit('string', 'param', undefined, true), maxLat: lit('string', 'param', undefined, true), minLng: lit('string', 'param', undefined, true), maxLng: lit('string', 'param', undefined, true) },
        '"search as I move the map": the URL query params that take the visible box',
      ),
      cluster: lit('boolean', 'group nearby pins'),
      height: lit('string', 'the map\'s height class (default "h-80")'),
      pick: object(
        {
          lat: input('the int input the latitude goes into (×scale)', ['int'], true),
          lng: input('the int input the longitude goes into (×scale)', ['int'], true),
          by: value('any', 'a value that chooses where the pin starts, e.g. "$form.place"'),
          starts: items(
            { value: lit('string', 'a value of `by`', undefined, true), lat: lit('number', 'its latitude', undefined, true), lng: lit('number', 'its longitude', undefined, true) },
            'where the pin starts for each value of `by` (and starts again when `by` moves far away)',
          ),
        },
        'in a form: the pin stays in the middle and the map moves under it; the middle goes into these inputs',
      ),
    },
    parts: ['root', 'tiles', 'pin', 'cluster', 'card', 'zoom', 'search', 'attribution', 'pick', 'hint'],
    variants: ['price', 'dot'],
    aria: 'a region "Map"; pins are buttons named by their label and title; tiles are decorative; a picking map says how to move the pin',
    keyboard: ['Tab reaches each pin', 'Enter opens its card', '+ / − zoom', 'Arrow keys pan (picking: they move the map under the pin)'],
    fits: 'venues (AFTERGLOW), studios (VOLT), coworking spaces (FOUNDRY), stores, delivery zones',
  },
  searchBar: {
    module: 'search',
    component: 'ElSearchBar',
    summary: 'Where, when and who in one bar: suggestions, a range calendar and guest counters, writing the search page\'s query.',
    simple: { el: 'searchBar', page: 'search', where: { param: 'where' } },
    pro: {
      el: 'searchBar',
      page: 'search',
      variant: 'pill',
      where: { param: 'where', source: { entity: 'Listing', public: true, limit: 100 }, field: 'city', hint: 'country', placeholder: 'Search destinations' },
      dates: { from: 'checkIn', to: 'checkOut' },
      guests: { param: 'guests', rows: [{ param: 'adults', label: 'Adults', hint: 'Ages 13 or above', min: 1 }, { param: 'children', label: 'Children', hint: 'Ages 2–12' }] },
    },
    props: {
      page: lit('string', 'the search page (it declares the params in its `query`)', undefined, true),
      where: object(
        {
          param: lit('string', 'the place param', undefined, true),
          label: text('the field\'s label'),
          placeholder: text('its placeholder'),
          source: source('suggestions'),
          field: lit('string', 'the suggested field'),
          hint: lit('string', 'a field shown under each suggestion'),
        },
        'the place',
      ),
      dates: object({ from: lit('string', 'the first date param', undefined, true), to: lit('string', 'the last date param', undefined, true), label: text('the field\'s label') }, 'the dates'),
      guests: object(
        {
          param: lit('string', 'the total param (the rows that count)', undefined, true),
          label: text('the field\'s label'),
          rows: items(
            {
              param: lit('string', 'this count\'s param', undefined, true),
              label: text('what is counted', true),
              hint: text('a line under it'),
              min: lit('number', 'the least'),
              max: lit('number', 'the most'),
              counts: lit('boolean', 'counts toward the total (default true)'),
            },
            'the counters',
            true,
          ),
        },
        'the party',
      ),
      button: text('the search button\'s text (default "Search")'),
    },
    parts: ['root', 'segment', 'label', 'value', 'divider', 'button', 'panel', 'sheet'],
    variants: ['pill', 'compact', 'stacked'],
    aria: 'a search landmark; each segment is a button opening a labelled panel',
    keyboard: ['Tab moves between segments', 'Enter opens a segment\'s panel and moves focus into it', 'Esc closes it and focus returns to the segment', 'Tabbing out of the bar closes the panel'],
    fits: 'trips (ATLAS), events (AFTERGLOW), spaces (FOUNDRY), tables (EMBER)',
  },
  filters: {
    module: 'filters',
    component: 'ElFilters',
    summary: 'A filter panel: price range with histogram, segmented choices, counters, chips and switches, a live result count and clear all.',
    simple: { el: 'filters', page: 'search', sections: [{ kind: 'chips', title: 'Amenities', params: [{ param: 'wifi', label: 'Wifi', icon: 'Wifi' }] }] },
    pro: {
      el: 'filters',
      page: 'search',
      count: { entity: 'Listing', public: true },
      sections: [
        { kind: 'range', title: 'Price range', min: 'minPrice', max: 'maxPrice', bounds: [0, 100000], step: 500, histogram: { entity: 'Listing', public: true, limit: 100 }, field: 'nightlyCents' },
        { kind: 'choice', title: 'Type of place', param: 'type' },
        { kind: 'counters', title: 'Rooms and beds', params: [{ param: 'bedrooms', label: 'Bedrooms' }] },
        { kind: 'chips', title: 'Amenities', params: [{ param: 'wifi', label: 'Wifi', icon: 'Wifi' }] },
      ],
    },
    props: {
      page: lit('string', 'the page whose query the filters write', undefined, true),
      sections: items(
        {
          kind: lit('string', 'range, choice, counters, chips or switches', ['range', 'choice', 'counters', 'chips', 'switches'], true),
          title: text('the section heading', true),
          hint: text('a line under the heading'),
          min: lit('string', 'range: the lower param'),
          max: lit('string', 'range: the upper param'),
          bounds: lit('numbers', 'range: [lowest, highest]'),
          step: lit('number', 'range: the step'),
          histogram: source('range: rows for the histogram'),
          field: lit('string', 'range: the histogram\'s numeric field'),
          param: lit('string', 'choice: the param (an enum query param)'),
          of: lit('string', 'choice: the entity enum ("Listing.placeType"); filled in from the page\'s query param'),
          multiple: lit('boolean', 'choice: several values may be picked; filled in from the page\'s query param'),
          params: items({ param: lit('string', 'the param', undefined, true), label: text('its label', true), icon: ICON() }, 'counters / chips / switches: one per param'),
        },
        'the sections, in order',
        true,
        1,
      ),
      count: source('the list being filtered: shows "Show 312 places" live'),
      trigger: text('the button that opens the panel (default "Filters")'),
    },
    parts: ['trigger', 'badge', 'panel', 'section', 'title', 'chip', 'switch', 'footer', 'clear', 'apply'],
    variants: ['dialog', 'sheet', 'inline'],
    aria: 'a dialog; chips are toggle buttons, switches are switches; the count is a polite live region',
    keyboard: ['Tab through the controls', 'Esc closes without applying'],
    fits: 'every catalog: products, trips, classes, venues',
  },
  priceSummary: {
    module: 'price',
    component: 'ElPriceSummary',
    summary: 'A stay\'s price, itemised live from the server: nights × rate, discounts, cleaning, service fee, taxes, total.',
    simple: { el: 'priceSummary', listing: '$page.listing', checkIn: '$form.checkIn', checkOut: '$form.checkOut' },
    pro: { el: 'priceSummary', listing: '$page.listing', checkIn: '$form.checkIn', checkOut: '$form.checkOut', guests: '$form.adults', variant: 'full', note: 'You won’t be charged yet' },
    form: 'optional',
    props: {
      listing: value('row', 'the stay resource (live quote)'),
      checkIn: value('date', 'the first night'),
      checkOut: value('date', 'the day of departure'),
      guests: value('number', 'the party (extra-guest fees)'),
      record: value('row', 'a booking that stores its breakdown (a receipt) instead of a live quote'),
      note: text('a line under the total'),
      payout: lit('boolean', 'the host\'s view: their fee and payout instead of the guest\'s fees'),
    },
    parts: ['root', 'row', 'label', 'amount', 'discount', 'total', 'note', 'problem', 'details'],
    variants: ['full', 'compact', 'receipt'],
    aria: 'a definition list; the total is announced when it changes (polite)',
    keyboard: ['Enter on "Show price details" expands the rows (compact)'],
    fits: 'any priced booking or checkout (ATLAS deposits, FOUNDRY rooms, ShopCart)',
  },
  reviewSummary: {
    module: 'reviews',
    component: 'ElReviewSummary',
    summary: 'A rating at a glance: the score, the count, category meters with icons, and a "guest favourite" laurel.',
    simple: { el: 'reviewSummary', rating: '$page.listing.ratingX100', count: '$page.listing.reviewCount', scale: 100 },
    pro: {
      el: 'reviewSummary',
      rating: '$page.listing.ratingX100',
      count: '$page.listing.reviewCount',
      scale: 100,
      favorite: '$page.listing.guestFavorite',
      favoriteText: 'One of the most loved homes, by ratings, reviews and reliability',
      categories: [{ label: 'Cleanliness', value: '$page.listing.cleanlinessX100', icon: 'Sparkles' }],
    },
    props: {
      rating: value('number', 'the overall score', true),
      count: value('number', 'how many reviews', true),
      scale: lit('number', '100 for scores stored ×100'),
      categories: items({ label: text('the category', true), value: value('number', 'its score', true), icon: ICON() }, 'category scores'),
      favorite: value('boolean', 'show the laurel'),
      favoriteText: text('the laurel\'s line'),
    },
    parts: ['root', 'score', 'stars', 'count', 'laurel', 'categories', 'category', 'meter'],
    variants: ['full', 'compact', 'hero'],
    aria: 'the score as text ("4.86 out of 5, 142 reviews"); category meters are meters',
    keyboard: [],
    fits: 'ShopCart and NORDE products, every review page',
  },
  thread: {
    module: 'thread',
    component: 'ElThread',
    summary: 'A conversation: day separators, grouped bubbles, system events, quick replies, optimistic send with retry, live updates.',
    simple: { el: 'thread', conversation: '$page.convo', entity: 'Message', field: 'conversation', send: { procedure: 'sendMessage', record: '$page.convo' } },
    pro: {
      el: 'thread',
      conversation: '$page.convo',
      entity: 'Message',
      field: 'conversation',
      body: 'body',
      sender: 'sender',
      time: 'sentAt',
      mine: { GUEST: 'GUEST', HOST: 'HOST' },
      system: 'SYSTEM',
      send: { procedure: 'sendMessage', record: '$page.convo' },
      quickReplies: { entity: 'QuickReply', title: 'title', body: 'body', sort: 'sortOrder:asc' },
      live: 8,
    },
    props: {
      conversation: value('row', 'the conversation', true),
      entity: lit('string', 'the message entity', undefined, true),
      field: lit('string', 'its relation to the conversation', undefined, true),
      body: lit('string', 'the message text field (default "body")'),
      sender: lit('string', 'the field saying who wrote it (default "sender")'),
      time: lit('string', 'the sent-at field (default "createdAt")'),
      mine: { kind: { k: 'record' }, doc: 'viewer role → the sender value that is "mine", e.g. { "GUEST": "GUEST" }', required: true },
      system: lit('string', 'the sender value of system messages'),
      send: run('the procedure that sends (takes a text input named like `body`)'),
      quickReplies: object(
        {
          entity: lit('string', 'saved replies', undefined, true),
          title: lit('string', 'their title field', undefined, true),
          body: lit('string', 'their text field', undefined, true),
          sort: lit('string', 'their order, as "field:asc"'),
        },
        'a tray of saved replies (the sender\'s own rows)',
      ),
      live: lit('number', 'refresh every N seconds while open (default 10)'),
      placeholder: text('the composer\'s placeholder'),
    },
    parts: ['root', 'log', 'day', 'group', 'bubble', 'system', 'time', 'composer', 'input', 'send', 'replies', 'reply', 'newer', 'failed'],
    variants: ['bubbles', 'flat'],
    aria: 'the messages are a log (polite); the composer is a labelled textbox; failed messages say so and offer retry',
    keyboard: ['Enter sends, Shift+Enter adds a line', 'Tab reaches quick replies'],
    fits: 'support tickets, order chats, any marketplace',
  },
  chart: {
    module: 'chart',
    component: 'ElChart',
    summary: 'A number over time: columns, an area or a line by month, week or day, with tooltips and the previous period to compare.',
    simple: { el: 'chart', source: { entity: 'Payout', limit: 100 }, field: 'amountCents', date: 'releaseAt' },
    pro: { el: 'chart', source: { entity: 'Payout', limit: 100 }, field: 'amountCents', date: 'releaseAt', by: 'month', periods: 12, variant: 'area', format: 'money', title: 'Earnings', compare: true },
    props: {
      source: source('the rows', true),
      field: lit('string', 'the numeric field summed per period (or "count")', undefined, true),
      date: lit('string', 'the date field that places each row', undefined, true),
      by: lit('string', 'month, week or day', ['month', 'week', 'day']),
      periods: lit('number', 'how many periods back from now (default 12)'),
      format: lit('string', 'money or number', ['money', 'number']),
      title: text('the chart\'s title (also its accessible name)'),
      compare: lit('boolean', 'the total against the previous span'),
    },
    parts: ['root', 'header', 'title', 'total', 'delta', 'plot', 'bar', 'area', 'axis', 'tooltip'],
    variants: ['column', 'area', 'line'],
    aria: 'a figure with a caption; the data is also a visually hidden table; the period the arrow keys are on is announced (polite)',
    keyboard: ['Arrow keys move between periods and show their values', 'Esc hides the value'],
    fits: 'every dashboard: earnings, sales, sign-ups, bookings',
  },
} satisfies Record<string, WidgetSpec>;

export type WidgetEl = keyof typeof WIDGETS;
export const WIDGET_ELS = Object.keys(WIDGETS) as WidgetEl[];
