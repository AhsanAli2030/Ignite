/**
 * Every word the kit shows that is not data: the defaults of the manifest's `frontend.text`.
 *
 * A manifest overrides any key (`"frontend": { "text": { "cart.title": "Your bag" } }`); the generator
 * validates the keys and placeholders against this table (src/app/text.ts) and the kit reads the
 * merged result through t()/tn()/tr() (./text.ts). This file has no imports so both can load it.
 *
 * - Keys are `area.leaf` or `area.sub.leaf`; the area is the block type that owns the text.
 * - `{name}` is a placeholder; `{name|lower}`, `{name|upper}` and `{name|cap}` change its case.
 *   `{brand}` (the brand name) is always available; plural texts also get `{n}`.
 * - A value that is an object is count-dependent: CLDR forms (`zero`, `one`, `two`, `few`, `many`,
 *   `other`; `other` required) or an exact count (`"0": "No items"`).
 */
export type PluralForms = { other: string; zero?: string; one?: string; two?: string; few?: string; many?: string; [exact: `${number}`]: string };
export type TextValue = string | PluralForms;

export const TEXT_DEFAULTS = {
  // common
  'common.declined': 'Declined',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.optional': 'Optional',
  'common.loading': 'Loading…',
  'common.remove': 'Remove',
  'common.back': 'Back',
  'common.continue': 'Continue',
  'common.edit': 'Edit',
  'common.delete': 'Delete',
  // page
  'page.forbidden.title': 'No access',
  'page.notFound.title': 'Page not found',
  'page.notFound.text': 'We couldn\'t find what you were looking for.',
  'page.error.title': 'Something went wrong',
  'page.goHome': 'Go home',
  'page.documentTitle': '{title} · {brand}',
  // breadcrumb
  'breadcrumb.label': 'Breadcrumb',
  'breadcrumb.home': 'Home',
  // shell
  'shell.copyright': '© {year} {brand}',
  'shell.toggleTheme': 'Toggle theme',
  'shell.signOut': 'Sign out',
  'shell.search': 'Search',
  'shell.searchPlaceholder': 'Search…',
  'shell.cart': { one: 'Cart ({n} item)', other: 'Cart ({n} items)' },
  'shell.menu': 'Menu',
  'shell.mainNav': 'Main',
  'shell.sectionNav': 'Section',
  'shell.paymentMethods': 'Payment methods',
  'shell.viewSite': 'View site',
  // auth
  'auth.backTo': 'Back to {brand}',
  'auth.email': 'Email',
  'auth.emailPlaceholder': 'you@example.com',
  'auth.password': 'Password',
  'auth.showPassword': 'Show password',
  'auth.hidePassword': 'Hide password',
  'auth.demo.title': 'Try a demo account',
  'auth.signIn.title': 'Welcome back',
  'auth.signIn.subtitle': 'Sign in to your {brand} account.',
  'auth.signIn.passwordPlaceholder': 'Your password',
  'auth.signIn.submit': 'Sign in',
  'auth.signIn.failed': 'Invalid email or password',
  'auth.signIn.noAccount': 'New to {brand}?',
  'auth.signIn.registerLink': 'Create an account',
  'auth.register.title': 'Create your account',
  'auth.register.subtitle': 'Join {brand} — it takes less than a minute.',
  'auth.register.passwordPlaceholder': 'Create a password',
  'auth.register.passwordHint': { other: 'At least {n} characters.' },
  'auth.register.submit': 'Create account',
  'auth.register.haveAccount': 'Already have an account?',
  'auth.register.signInLink': 'Sign in',
  'auth.register.welcome': 'Welcome, {name}!',
  // time
  'time.justNow': 'just now',
  'time.minutesAgo': { other: '{n} min ago' },
  'time.inMinutes': { other: 'in {n} min' },
  'time.hoursAgo': { other: '{n} h ago' },
  'time.inHours': { other: 'in {n} h' },
  'time.daysAgo': { other: '{n} d ago' },
  'time.inDays': { other: 'in {n} d' },
  // field
  'field.state': 'Status',
  'field.createdAt': 'Created',
  'field.updatedAt': 'Updated',
  // error
  'error.generic': 'Something went wrong',
  // query
  'query.forbidden': 'You don\'t have access to this.',
  'query.notFound': 'Not found.',
  // rating
  'rating.aria': '{rating} out of 5',
  // record
  'record.new': 'New {entity|lower}',
  'record.edit': 'Edit {entity|lower}',
  'record.saved': '{entity} saved',
  'record.created': '{entity} created',
  'record.confirmDelete': 'Delete this {entity|lower}?',
  'record.deleted': '{entity} deleted',
  // form
  'form.saveChanges': 'Save changes',
  'form.create': 'Create {entity|lower}',
  'form.createHint': 'Fill in the details below.',
  'form.editHint': 'Update the details and save.',
  'form.required': '{field} is required',
  // input
  'input.choose': 'Choose {field|lower}',
  'input.search': 'Search…',
  'input.noResults': 'Nothing found.',
  'input.clear': 'Clear',
  'input.ratingStar': { one: '{n} star', other: '{n} stars' },
  'input.lines.empty': 'Nothing to choose from.',
  'input.lines.item': 'item',
  'input.lines.none': 'nothing left to choose',
  'input.lines.upTo': 'up to {n}',
  'input.lines.fewer': 'Fewer: {item}',
  'input.lines.more': 'More: {item}',
  'input.card.name': 'Name on card',
  'input.card.namePlaceholder': 'Jane Doe',
  'input.card.number': 'Card number',
  'input.card.expiry': 'Expiry (MM/YY)',
  'input.card.cvc': 'CVC',
  'input.qty.decrease': 'Decrease',
  'input.qty.increase': 'Increase',
  // action
  'action.done': '{action} — done',
  'action.menu': 'Actions',
  'action.note': 'Note',
  'action.noteRequired': 'Please add a note',
  // table
  'table.search.placeholder': 'Search {entities|lower}…',
  'table.search.label': 'Search {entities|lower}',
  'table.empty': 'No {entities|lower} yet.',
  'table.showing': 'Showing {from}–{to} of {total}',
  'table.facet.all': 'All {fields}',
  'table.facet.any': '{field}: any',
  'table.facet.yes': '{field}: yes',
  'table.facet.no': '{field}: no',
  'table.prev': 'Prev',
  'table.next': 'Next',
  'table.prevPage': 'Previous page',
  'table.nextPage': 'Next page',
  // related
  'related.empty': 'Nothing here yet.',
  // kpi
  'kpi.today': 'Today',
  'kpi.lastDays': { other: 'Last {n} days' },
  'kpi.allTime': 'All time',
  'kpi.vsPrevious': 'vs previous · {period|lower}',
  // chart
  'chart.empty': 'No data for this period.',
  'chart.total': 'total',
  // queue
  'queue.waiting': { other: '{n} waiting' },
  'queue.empty': 'Nothing waiting.',
  // diagram
  'diagram.title': 'Workflows',
  // erd
  'erd.title': 'Data model',
  // workflowActions
  'workflowActions.title': 'Actions',
  'workflowActions.empty': 'Nothing to do right now.',
  // timeline
  'timeline.title': 'History',
  'timeline.empty': 'No history yet.',
  'timeline.created': 'Created',
  'timeline.you': 'You',
  'timeline.triggeredBy': 'triggered by {cause}',
  // progress
  'progress.title': '{entity} progress',
  'progress.current': 'In progress',
  'progress.pending': 'Pending',
  // notifications
  'notifications.title': 'Notifications',
  'notifications.bellUnread': { other: 'Notifications ({n} unread)' },
  'notifications.markAllRead': 'Mark all read',
  'notifications.empty': 'You\'re all caught up.',
  'notifications.viewAll': 'View all notifications',
  // features
  'features.open': 'Open',
  // testimonials
  'testimonials.on': 'on {product}',
  // categoryTiles
  'categoryTiles.shopNow': 'Shop now',
  // productGrid
  'productGrid.new': 'New',
  'productGrid.unavailable': 'Unavailable',
  'productGrid.facetAll': 'All {entities|lower}',
  'productGrid.count': { one: '{n} {entity|lower}', other: '{n} {entities|lower}' },
  'productGrid.search.placeholder': 'Search {entities|lower}…',
  'productGrid.search.label': 'Search {entities|lower}',
  'productGrid.sort': 'Sort',
  'productGrid.empty.title': 'No {entities|lower} match',
  'productGrid.empty.text': 'Try a different search or clear the filters.',
  'productGrid.pagination': 'Pagination',
  'productGrid.previous': 'Previous',
  'productGrid.page': 'Page {page} of {pages}',
  'productGrid.next': 'Next',
  // productDetail
  'productDetail.added': { other: 'Added {n} × {product} to your cart' },
  'productDetail.viewCart': 'View cart',
  'productDetail.photos': 'Product photos',
  'productDetail.photo': 'Photo {n}',
  'productDetail.reviews': { one: '{n} review', other: '{n} reviews' },
  'productDetail.save': 'Save {amount}',
  'productDetail.option': 'Option',
  'productDetail.optionOut': '{option} (out of stock)',
  'productDetail.outOfStock': 'Out of stock',
  'productDetail.add': 'Add to cart',
  'productDetail.buy': 'Buy now',
  'productDetail.description': 'Description',
  // reviews
  'reviews.title': 'Reviews',
  'reviews.signIn': 'Sign in to review',
  'reviews.basedOn': { one: 'Based on {n} review', other: 'Based on {n} reviews' },
  'reviews.noRatings': 'No ratings yet',
  'reviews.breakdown': 'Rating breakdown',
  'reviews.empty.title': 'No reviews yet',
  'reviews.empty.text': 'Be the first to share what you think.',
  'reviews.anonymous': 'Customer',
  'reviews.verified': 'Verified purchase',
  // cart
  'cart.continue': 'Continue shopping',
  'cart.title': 'Your cart',
  'cart.empty.title': '{title} is empty',
  'cart.empty.text': 'Looks like you haven\'t added anything yet.',
  'cart.empty.cta': 'Start shopping',
  'cart.items': { one: '{n} item', other: '{n} items' },
  'cart.line.unavailable': 'An item in your cart is no longer available.',
  'cart.line.each': '{price} each',
  'cart.line.lowStock': { other: 'Only {n} left — reduce the quantity' },
  'cart.line.remove': 'Remove {item}',
  'cart.freeShipping.remaining': 'You\'re {amount} away from free shipping',
  'cart.freeShipping.unlocked': 'You\'ve unlocked free shipping',
  'cart.shippingAndTax': 'Shipping & tax',
  'cart.atCheckout': 'At checkout',
  'cart.customersOnly': 'Checkout is for customer accounts.',
  'cart.checkout': 'Checkout',
  'cart.signInToCheckout': 'Sign in to check out',
  'cart.secure': 'Secure checkout',
  // checkout
  'checkout.empty.title': 'Your cart is empty',
  'checkout.choose.empty': 'Nothing saved yet.',
  'checkout.choose.emptyCreate': 'Nothing saved yet — add one below.',
  'checkout.choose.save': 'Save {entity|lower}',
  'checkout.free': 'Free',
  'checkout.line.lowStock': { other: 'Only {n} left' },
  'checkout.line.unavailable': 'No longer available',
  'checkout.coupon.placeholder': 'e.g. WELCOME10',
  'checkout.coupon.apply': 'Apply',
  'checkout.coupon.applied': 'Coupon {code} applied',
  'checkout.unavailable': 'Some items in your cart are unavailable — update your cart to continue.',
  'checkout.placeOrder': 'Place order',
  'checkout.placed': 'Order {number} placed.',
  'checkout.changeSomething': 'Need to change something?',
  'checkout.backToCart': 'Back to cart',
  // order
  'order.summary': 'Order summary',
  'order.subtotal': 'Subtotal',
  'order.discount': 'Discount',
  'order.discountCode': 'Discount ({code})',
  'order.shipping': 'Shipping',
  'order.shippingPending': 'Choose a delivery option',
  'order.tax': 'Tax',
  'order.total': 'Total',
  // payment
  'payment.title': 'Pay by card',
  'payment.declined': 'Your card was declined.',
  'payment.approved': 'Payment approved',
  'payment.testMode': 'Test mode — use {approved} (approved) or {declined} (declined), any future expiry and any CVC.',
  'payment.pay': 'Pay {amount}',
  'payment.later': 'Pay later',
  // staff
  'staff.name': 'Name',
  'staff.email': 'Email',
  'staff.role': 'Role',
  'staff.status': 'Status',
  'staff.joined': 'Joined',
  'staff.active': 'Active',
  'staff.inactive': 'Inactive',
  'staff.search': 'Search staff…',
  'staff.empty': 'No staff accounts yet.',
  // diagram
  'diagram.steps': 'Steps',
  'diagram.automatic': 'Automatic',
  'diagram.by': 'By {roles}',
  'diagram.checks': 'Checks',
  'diagram.then': 'Then',
  'diagram.rule.note': 'A note is required',
  'diagram.rule.fields': 'Needs {fields}',
  'diagram.timeout': 'Automatic after {after}',
  'diagram.effect.set': 'Sets {fields}',
  'diagram.effect.create': 'Creates a {entity|lower}',
  'diagram.effect.update': 'Updates matching {entity|lower} records',
  'diagram.effect.adjust': 'Adjusts the {entity|lower} {field|lower}',
  'diagram.effect.aggregate': 'Recomputes the {entity|lower} {fields|lower}',
  'diagram.effect.transition': '{entity}: {action|lower}',
  'diagram.effect.notify': 'Notifies: {title}',
  // form
  'form.cardIncomplete': 'Enter the card number, expiry and CVC',
  // kit elements (el-*.tsx) — every word they show
  'el.avatars.label': { one: '{n} person', other: '{n} people' },
  'el.avatars.more': { one: 'and {n} more person', other: 'and {n} more people' },
  'el.meter.target': 'Target: {value}',
  'el.nav.home': '{brand}, home',
  'el.nav.account': 'Account menu',
  'el.nav.theme': 'Light or dark',
  'el.field.optional': 'optional',
  'el.field.cardNumber': 'Card number',
  'el.field.cardNumberPlaceholder': '1234 1234 1234 1234',
  'el.field.cardExpiry': 'Expiry',
  'el.field.cardExpiryPlaceholder': 'MM / YY',
  'el.field.cardCvc': 'CVC',
  'el.field.cardCvcPlaceholder': '123',
  'el.card.new': 'New',
  'el.card.score': 'Rated {value} out of 5',
  'el.card.rated': { one: 'Rated {value} out of 5 from {n} review', other: 'Rated {value} out of 5 from {n} reviews' },
  'el.features.showAll': { other: 'Show all {n}' },
  'el.table.empty': 'Nothing here yet',
  'el.countdown.days': { one: '{n} day', other: '{n} days' },
  'el.countdown.hours': { one: '{n} hr', other: '{n} hrs' },
  'el.countdown.minutes': { one: '{n} min', other: '{n} min' },
  'el.countdown.underMinute': 'under a minute',
  'el.countdown.done': 'Time is up',
  'el.rating.new': 'New',
  'el.rating.outOf': '{value} out of 5',
  'el.rating.reviews': { one: '{n} review', other: '{n} reviews' },
  'el.rating.star': { one: '{n} star', other: '{n} stars' },
  'el.rating.inputLabel': 'Your rating',
  'el.steps.progress': 'Step {step} of {count}',
  'el.pagination.label': 'Pagination',
  'el.pagination.previous': 'Previous',
  'el.pagination.next': 'Next',
  'el.pagination.page': 'Page {page}',
  'el.pagination.range': '{from}–{to} of {total}',
  'el.counter.total': { one: '{n} guest', other: '{n} guests' },
  'el.counter.empty': 'Add guests',
  'el.counter.decrease': 'Fewer: {what}',
  'el.counter.increase': 'More: {what}',
  'el.counter.capped': 'The most this place takes is {n}.',
  'el.combobox.label': 'Search',
  'el.combobox.clear': 'Clear',
  'el.combobox.empty': 'Nothing matches “{q}”',
  'el.range.minimum': 'Minimum',
  'el.range.maximum': 'Maximum',
  'el.toggle.off': 'Save',
  'el.toggle.on': 'Saved',
  'el.toggle.added': 'Saved',
  'el.toggle.removed': 'Removed',
  'el.toggle.undo': 'Undo',
  'el.calendar.title': 'Dates',
  'el.calendar.previous': 'Previous month',
  'el.calendar.next': 'Next month',
  'el.calendar.earlier': 'Earlier months',
  'el.calendar.later': 'Later months',
  'el.calendar.past': 'In the past',
  'el.calendar.unavailable': 'Not available',
  'el.calendar.checkoutOnly': 'Check-out only',
  'el.calendar.minNights': { one: '{n}-night minimum', other: '{n}-night minimum' },
  'el.calendar.maxNights': { one: '{n}-night maximum', other: '{n}-night maximum' },
  'el.calendar.nights': { one: '{n} night', other: '{n} nights' },
  'el.calendar.nightsSelected': { one: '{n} night', other: '{n} nights' },
  'el.calendar.pickCheckin': 'Select check-in date',
  'el.calendar.pickCheckout': 'Select check-out date',
  'el.calendar.pickDate': 'Pick a date',
  'el.calendar.addDates': 'Add your travel dates for exact pricing',
  'el.calendar.checkout': 'Check-out',
  'el.calendar.weekend': 'This weekend',
  'el.calendar.week': 'A week',
  'el.calendar.month': 'A month',
  'el.calendar.legend': 'Unavailable',
  'el.calendar.clear': 'Clear dates',
  'el.calendar.booked': 'Booked',
  'el.calendar.bookedBy': 'Booked by {name}',
  'el.calendar.blocked': 'Blocked',
  'el.calendar.actions': 'Selected nights',
  'el.calendar.block': 'Block',
  'el.calendar.open': 'Open',
  'el.calendar.setPrice': 'Set price',
  'el.calendar.priceLabel': 'Nightly price',
  'el.calendar.pricePlaceholder': 'Price',
  'el.calendar.priceInvalid': 'Enter a price above zero',
  'el.calendar.didBlock': 'Nights blocked',
  'el.calendar.didOpen': 'Nights open again',
  'el.calendar.didPrice': 'Price updated',
  'el.rail.label': 'More to see',
  'el.rail.previous': 'Scroll back',
  'el.rail.next': 'Scroll on',
  'el.gallery.open': 'Open photo {at} of {count}',
  'el.gallery.counter': '{at} / {count}',
  'el.gallery.previous': 'Previous photo',
  'el.gallery.next': 'Next photo',
  'el.gallery.tour': 'Photo tour',
  'el.gallery.rooms': 'Rooms',
  'el.gallery.all': 'All photos',
  'el.gallery.showAll': 'Show all {count} photos',
  'el.map.label': 'Map',
  'el.map.place': 'A place',
  'el.map.cluster': { one: '{n} place here — zoom in', other: '{n} places here — zoom in' },
  'el.map.zoomIn': 'Zoom in',
  'el.map.zoomOut': 'Zoom out',
  'el.map.searchAsMove': 'Search as I move the map',
  'el.map.pickHint': 'Drag the map to put the pin on the spot',
  'el.map.pickLabel': 'Map: drag it, or use the arrow keys, to put the pin on the spot',
  'el.search.title': 'Plan your stay',
  'el.search.where': 'Where',
  'el.search.wherePlaceholder': 'Search destinations',
  'el.search.when': 'When',
  'el.search.who': 'Who',
  'el.search.checkIn': 'Check in',
  'el.search.checkOut': 'Check out',
  'el.search.addDates': 'Add dates',
  'el.search.addGuests': 'Add guests',
  'el.search.anywhere': 'Anywhere',
  'el.search.anyWeek': 'Any week',
  'el.search.button': 'Search',
  'el.search.clearAll': 'Clear all',
  'el.filters.title': 'Filters',
  'el.filters.trigger': 'Filters',
  'el.filters.any': 'Any type',
  'el.filters.clear': 'Clear all',
  'el.filters.apply': 'Apply',
  'el.filters.counting': 'Counting…',
  'el.filters.show': { zero: 'No matches', one: 'Show {count} result', other: 'Show {count} results' },
  'el.price.addDates': 'Add dates to see the total.',
  'el.price.nights': { one: '{rate} × {n} night', other: '{rate} × {n} nights' },
  'el.price.weekly': 'Weekly stay discount ({pct}%)',
  'el.price.monthly': 'Monthly stay discount ({pct}%)',
  'el.price.cleaning': 'Cleaning fee',
  'el.price.cleaningTip': 'A one-time fee the host charges to clean before you arrive.',
  'el.price.extraGuests': 'Extra guests',
  'el.price.serviceFee': 'Service fee',
  'el.price.serviceFeeTip': 'Keeps the platform running: support around the clock, secure payments and protection for your stay.',
  'el.price.hostFee': 'Host service fee',
  'el.price.hostFeeTip': 'The platform’s share, taken from the stay before your payout.',
  'el.price.taxes': 'Taxes',
  'el.price.total': 'Total',
  'el.price.payout': 'You earn',
  'el.price.refund': 'Refunded',
  'el.price.showDetails': 'Show price details',
  'el.price.hideDetails': 'Hide price details',
  'el.reviews.count': { one: '{n} review', other: '{n} reviews' },
  'el.reviews.favorite': 'Guest favourite',
  'el.reviews.favoriteText': 'One of the most loved homes, by ratings, reviews and reliability.',
  'el.reviews.noneTitle': 'No reviews yet',
  'el.reviews.noneText': 'Be among the first guests to stay and share what it was like.',
  'el.thread.label': 'Messages',
  'el.thread.empty': 'No messages yet — say hello.',
  'el.thread.composer': 'Write a message',
  'el.thread.placeholder': 'Write a message…',
  'el.thread.send': 'Send',
  'el.thread.sending': 'Sending…',
  'el.thread.retry': 'Not sent — tap to retry',
  'el.thread.newer': 'New messages',
  'el.thread.replies': 'Quick replies',
  'el.chart.label': 'Chart',
  'el.chart.delta': '{pct} vs the period before',
} as const satisfies Record<string, TextValue>;

export type TextKey = keyof typeof TEXT_DEFAULTS;
/** Keys whose default is count-dependent (use tn()). */
export type PluralKey = { [K in TextKey]: (typeof TEXT_DEFAULTS)[K] extends string ? never : K }[TextKey];
export type PlainKey = Exclude<TextKey, PluralKey>;

export const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)(?:\|([a-z]+))?\}/g;
export const TEXT_FILTERS = ['lower', 'upper', 'cap'] as const;
export const PLURAL_FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;

/** The placeholder names a text uses (across all its plural forms). */
export function placeholdersOf(v: TextValue): string[] {
  const out = new Set<string>();
  for (const s of typeof v === 'string' ? [v] : Object.values(v)) for (const m of String(s).matchAll(PLACEHOLDER)) out.add(m[1]);
  return [...out];
}

/** The form of a text for count `n`: an exact match, else the locale's plural category, else `other`. */
export function pickForm(v: TextValue, n: number | undefined, locale: string): string {
  if (typeof v === 'string') return v;
  if (n === undefined) return v.other;
  const forms = v as Record<string, string>;
  if (forms[String(n)] !== undefined) return forms[String(n)];
  let form = 'other';
  try {
    form = new Intl.PluralRules(locale).select(n);
  } catch {
    /* unknown locale: other */
  }
  return forms[form] ?? v.other;
}

/** Fills `{name}` / `{name|filter}`. Numbers are formatted for the locale; a missing value stays visible. */
export function fillText(tpl: string, params: Record<string, string | number | undefined>, locale: string): string {
  return tpl.replace(PLACEHOLDER, (whole, name: string, filter?: string) => {
    const raw = params[name];
    if (raw === undefined || raw === null) return whole;
    let s = typeof raw === 'number' ? raw.toLocaleString(locale) : String(raw);
    if (filter === 'lower') s = s.toLocaleLowerCase(locale);
    else if (filter === 'upper') s = s.toLocaleUpperCase(locale);
    else if (filter === 'cap') s = s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
    return s;
  });
}
