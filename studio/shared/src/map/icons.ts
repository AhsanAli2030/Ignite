/** The Kiln sprite glyph (`#ph-<name>`) a page is drawn with on the flow map, by what the page is. Brief screen kinds and plan page kinds share one table. */
const BY_KIND: Record<string, string> = {
  dashboard: 'squares-four', list: 'list-bullets', record: 'identification-card', board: 'kanban', calendar: 'calendar-blank',
  form: 'note-pencil', public: 'globe', auth: 'lock-simple', home: 'house', content: 'file-text', inbox: 'envelope-simple', settings: 'gear-six',
};

export const iconOf = (kind: string) => BY_KIND[kind] ?? 'file-text';

/** A website page has no kind: its key and title say what it is. */
export function pageIcon(key: string, title: string): string {
  const s = `${key} ${title}`;
  return /\bhome\b/i.test(s) ? 'house'
    : /contact|enquir|message|talk/i.test(s) ? 'envelope-simple'
    : /visit|find|location|map|where/i.test(s) ? 'map-pin'
    : /shop|store|coffee|menu|product|buy|order/i.test(s) ? 'storefront'   // site-plan.html: Coffees
    : /wholesale|trade|business|partner|client|company/i.test(s) ? 'buildings'   // Wholesale
    : /about|studio|team|people|story of/i.test(s) ? 'users-three'
    : 'file-text';
}
