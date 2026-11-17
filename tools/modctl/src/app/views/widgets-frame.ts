/** The frame blocks (runtime/web/el-frame.tsx): what gives a signed-in area a shape of its own (see chrome-lint.ts FRAMES). */
import { ICON, ROLES, SIGNED, items, lit, slot, text, to, type WidgetSpec } from './widgets-kit';

const LINKS = items(
  { label: text('the words', true), to: to('the page', true), icon: ICON(), roles: ROLES(), when: SIGNED, exact: lit('boolean', 'current only on this exact path') },
  'the links (or `menu`)',
);

export const FRAME_WIDGETS = {
  tabBar: {
    module: 'frame',
    component: 'ElTabBar',
    summary:
      "The area's sections as tabs with icons and live counts: a bar along the bottom of every screen (`bottom`), a floating dock (`floating`), or a column of icon tabs down the side from md up that is a bottom bar on phones (`side`). The first few sit on the bar; the rest, and the person's own links and sign out, open in a sheet from a last \"More\" / \"Me\" tab. Placed by the compiler at the top level of a chrome's header; the page is padded so nothing hides under it.",
    simple: { el: 'tabBar', menu: '<menus key>' },
    pro: { el: 'tabBar', variant: 'side', menu: '<menus key>', max: 6, label: '<what these sections are>' },
    props: {
      links: LINKS,
      menu: lit('string', "a frontend.menus key: its entries for the viewer's roles, with their badges (or `links`)"),
      label: text('the navigation\'s name, read out'),
      account: lit('boolean', "the person's own links and sign out in the last tab's sheet (default true)"),
      max: lit('number', 'how many tabs the bar holds, the last one included (default 5; side 7)'),
    },
    parts: ['root', 'list', 'tab', 'icon', 'label', 'badge', 'more', 'face', 'sheet', 'sheetTitle', 'account', 'link', 'signOut'],
    variants: ['bottom', 'floating', 'side'],
    aria: 'a labelled navigation landmark; the current section has aria-current="page"; the last tab is a button opening a dialog that gives focus back',
    keyboard: ['Tab moves through the tabs', 'Enter opens a tab, or the sheet from the last one; Escape closes it'],
    fits: 'mobile-first apps (field staff, members, drivers, patients), any area with a handful of main sections',
  },
  breadcrumbs: {
    module: 'frame',
    component: 'ElBreadcrumbs',
    summary:
      "Where this page sits, from the address: the area's home, then each level that is a page of the app, the last one this page (marked current). `back` shows only a link to the level above. The way around in a frame with no lasting menu (a launcher home), and above a record in any frame.",
    simple: { el: 'breadcrumbs' },
    pro: { el: 'breadcrumbs', variant: 'slash', home: '<page id>', label: '<words>' },
    props: {
      home: to('the first crumb (default: the area\'s home page)'),
      label: text('the navigation\'s name, read out (default "Breadcrumb")'),
    },
    parts: ['root', 'list', 'link', 'separator', 'current', 'back'],
    variants: ['chevron', 'slash', 'back'],
    aria: 'a labelled navigation landmark holding an ordered list; the last crumb is aria-current="page"; separators are hidden from screen readers',
    keyboard: ['Tab moves through the crumbs'],
    fits: 'every signed-in area: the bar of a launcher frame, the top of record pages',
  },
  launcher: {
    module: 'frame',
    component: 'ElLauncher',
    summary:
      "An area's menu as a page: each section a heading over its pages as tiles (`tiles`), rows (`list`) or big icons (`icons`), each with its live count of what waits there. The home of a launcher frame (no lasting menu: people start here and come back with the breadcrumbs), or a section index.",
    simple: { el: 'launcher' },
    pro: { el: 'launcher', variant: 'icons', menu: '<menus key>', label: '<words>' },
    props: {
      menu: lit('string', "a frontend.menus key (default: the area's own menu)"),
      label: text('its name, read out (default "Sections")'),
    },
    parts: ['root', 'section', 'heading', 'grid', 'tile', 'iconBox', 'icon', 'label', 'count'],
    variants: ['tiles', 'list', 'icons'],
    aria: 'a labelled navigation landmark; each section a labelled region with a heading; counts are read with their words ("3 waiting")',
    keyboard: ['Tab moves through the tiles; Enter opens one'],
    fits: 'the home of an area people use by task: back offices, school and club admin, kiosks',
  },
  dualSide: {
    module: 'frame',
    component: 'ElDualSide',
    summary:
      "Two columns down the side from md up: the menu's sections as icon tabs, and the chosen section's pages beside them under its heading (the section of the current page is chosen on arrival). Its children sit at the foot of the icon column (the account control, the bell, the theme). Placed by the compiler like a sideBar; on phones a mobileNav or a tabBar carries the menu.",
    simple: { el: 'dualSide', menu: '<menus key>', children: [{ el: 'accountMenu', variant: 'face' }] },
    pro: { el: 'dualSide', variant: 'compact', menu: '<menus key>', label: '<what this area is>', children: [{ el: 'bell' }, { el: 'themeToggle' }, { el: 'accountMenu', variant: 'face', align: 'start' }] },
    props: {
      menu: lit('string', "a frontend.menus key with two or more sections (default: the area's own menu)"),
      label: text('the landmark\'s name, read out (default "Sidebar")'),
      children: slot('the foot of the icon column: the account control, the bell, the theme switch'),
    },
    parts: ['root', 'icons', 'section', 'foot', 'panel', 'heading', 'link', 'icon', 'badge'],
    variants: ['panel', 'compact'],
    aria: 'a labelled complementary landmark; the sections are a vertical tablist (aria-selected), the pages a tabpanel named by its section, the current page aria-current',
    keyboard: ['↑ ↓ (Home, End) move between the sections and show their pages', 'Tab moves into the pages of the chosen section'],
    fits: 'big staff consoles: many sections of many pages (operations, clinics, schools, agencies)',
  },
} satisfies Record<string, WidgetSpec>;
