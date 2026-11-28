/**
 * The component catalogue (Studio; the elements are the kit's, tools/modctl/src/app/views/widgets*.ts): the UI things people ask for in their own words ("a calendar I can drag appointments on",
 * "they sign with their finger"), each mapped to the kit element that delivers it and the field kind it needs.
 *
 * It is the single source for:
 *   - the interview: which asks to record as components of the Brief (Studio's interviewer prompt lists them);
 *   - finding asks in a Brief's prose when the interview didn't record them (`componentsIn`);
 *   - the Spec: the field kind each component needs on its record (`kind`), and the page that shows it;
 *   - the Build: what a page writer must place (`node`, an example view node) and the deterministic check that every
 *     component a Brief holds is on some page (`delivers`).
 *
 * `via`: how a component reaches the screen. `element`: a page places the element. `field`: a field of that kind is
 * enough, because every form and record page draws the kind's own control and display (a signature field gets the pad
 * in forms and the drawn signature on the record page); a page may still place the element for a richer layout.
 */

export interface ComponentSpec {
  /** what it is, in a few words */
  label: string;
  /** words people use for it (lower case, matched as whole-word regular expressions) */
  words: readonly string[];
  /** the kit element that delivers it */
  el: string;
  /** other elements that deliver it as well (a ring is a meter or a chart) */
  alsoEls?: readonly string[];
  /** what one of `alsoEls` must be set to, to be this component (a chart is a ring only as a ring, gauge or donut); a list is any of */
  alsoNeeds?: Readonly<Record<string, Readonly<Record<string, string | readonly string[]>>>>;
  /** the field kind (or storage type) its record needs, when it needs one */
  kind?: string;
  /** the type a field must have when no kind says it (a date for a countdown) */
  type?: string;
  via: 'element' | 'field';
  /** fields it needs that no single kind says: a place on the map is two ints (latitude and longitude ×1,000,000) */
  place?: boolean;
  /** settings it needs on the element (a donut is a chart of `type: donut`) */
  needs?: Record<string, unknown>;
  /** what the data model needs, when it is more than one field: the schema agent hears it word for word */
  schema?: string;
  /** a second record it needs: one with a json field and a link to the record of `kind` (a quiz's attempts) */
  answers?: boolean;
  /** one example node, for the page writer */
  node: Record<string, unknown>;
}

export const COMPONENTS = {
  // ── time and booking ──────────────────────────────────────────────────────────
  eventCalendar: { label: 'calendar of events or appointments', words: ['calendar', 'diary', 'month view', 'week view', 'agenda'], el: 'schedule', alsoEls: ['calendar'], via: 'element', node: { el: 'schedule', source: { entity: 'Appointment' }, start: 'startsAt', end: 'endsAt', title: '{$p.title}' } },
  dragReschedule: { label: 'drag an appointment to another time or person', words: ['drag (an |the )?(appointment|booking|event|shift)', 'reschedul\\w*', 'move (an |the )?(appointment|booking)'], el: 'schedule', via: 'element', needs: { move: true }, node: { el: 'schedule', source: { entity: 'Appointment' }, start: 'startsAt', end: 'endsAt', by: 'stylist', move: true } },
  resourceSchedule: { label: 'schedule with a row per person or room', words: ['rota', 'roster', 'row per (person|room|table|staff)', 'resource schedule', 'who is working'], el: 'schedule', via: 'element', node: { el: 'schedule', source: { entity: 'Booking' }, start: 'startsAt', end: 'endsAt', by: 'room', variant: 'timeline' } },
  dateRangePicker: { label: 'pick a start and end date', words: ['date range', 'start and end date', 'from .* to .* date', 'check-?in .* check-?out'], el: 'calendar', via: 'element', needs: { mode: 'range' }, node: { el: 'calendar', mode: 'range', from: 'startDate', to: 'endDate' } },
  timeSlotPicker: { label: 'free time slots to pick and book', words: ['free (time )?slots?', 'available (times|slots)', 'pick a (time|slot)', 'book a slot', 'open times'], el: 'slotPicker', via: 'element', node: { el: 'slotPicker', bookings: { entity: 'Appointment' }, start: 'startsAt', end: 'endsAt', hours: ['09:00', '17:00'], length: 30, input: 'startsAt' } },
  availabilityGrid: { label: 'paint the hours you are free', words: ['when2meet', 'availability grid', 'paint (the |my )?hours', 'when (i am|everyone is) free', 'best time for everyone'], el: 'availabilityGrid', via: 'element', node: { el: 'availabilityGrid', source: { entity: 'Availability' }, start: 'startsAt', end: 'endsAt', person: 'person' } },
  recurringEditor: { label: 'repeat rule (every Mon and Wed until …)', words: ['recurring', 'repeat(s|ing)? (every|weekly)', 'every (monday|week|tuesday|wednesday|thursday|friday)', 'series of (bookings|classes)'], el: 'recurrence', kind: 'recurrence', via: 'field', node: { el: 'recurrence', record: '$page.class', field: 'repeats' } },
  heatmapCalendar: { label: 'activity heatmap by day', words: ['heat ?map', 'github[- ]style', 'streak', 'activity (grid|calendar)'], el: 'chart', via: 'element', needs: { type: 'calendarHeatmap' }, node: { el: 'chart', type: 'calendarHeatmap', source: { entity: 'Session' }, date: 'day', field: 'count' } },
  countdown: { label: 'live countdown to a date', words: ['countdown', 'count ?down', 'days (left|to go|until)', 'time left'], el: 'countdown', type: 'datetime', via: 'element', node: { el: 'countdown', to: '$page.event.startsAt' } },
  stopwatch: { label: 'stopwatch or interval timer', words: ['stopwatch', 'interval timer', 'timer', 'rest timer', 'work.{0,10}rest', 'tabata', 'hiit'], el: 'timer', via: 'element', node: { el: 'timer', mode: 'intervals', work: 40, rest: 20, rounds: 8 } },
  // ── boards and plans ─────────────────────────────────────────────────────────
  kanban: { label: 'kanban board with draggable cards', words: ['kanban', 'board', 'drag (cards?|tickets?|tasks?) between'], el: 'board', via: 'element', node: { el: 'board', source: { entity: 'Task' }, title: '{$p.title}' } },
  kanbanSwimlanes: { label: 'kanban with swimlanes', words: ['swim ?lanes?', 'rows? per (person|project|team) on the board'], el: 'board', via: 'element', node: { el: 'board', source: { entity: 'Task' }, title: '{$p.title}', variant: 'swimlanes', lane: 'assignee' } },
  gantt: { label: 'gantt chart with dependencies', words: ['gantt', 'project plan', 'dependencies', 'critical path', 'timeline of tasks'], el: 'gantt', via: 'element', node: { el: 'gantt', source: { entity: 'Task' }, start: 'startDate', end: 'endDate', title: '{$p.title}' } },
  dragSort: { label: 'reorder a list by dragging', words: ['reorder', 're-order', 'drag to (sort|order|reorder)', 'change the order', 'drag (them|items) up'], el: 'sortableList', via: 'element', node: { el: 'sortableList', source: { entity: 'Exercise' }, title: '{$p.name}' } },
  floorPlan: { label: 'floor plan to drag tables or desks onto', words: ['floor ?plan', 'table layout', 'desk layout', 'drag (tables|desks)', 'seating plan editor'], el: 'plan', via: 'element', needs: { mode: 'edit' }, node: { el: 'plan', source: { entity: 'Table' }, x: 'x', y: 'y', label: '{$p.name}', mode: 'edit' } },
  seatPicker: { label: 'seat map to click seats on', words: ['seat ?map', 'pick (a |your )?seats?', 'choose (a |your )?seats?', 'seating chart', 'pick a table'], el: 'plan', via: 'element', needs: { mode: 'pick' }, node: { el: 'plan', source: { entity: 'Seat' }, x: 'x', y: 'y', label: '{$p.label}', mode: 'pick', input: 'seat' } },
  whiteboard: { label: 'whiteboard of sticky notes', words: ['whiteboard', 'sticky notes?', 'mind ?map', 'mood ?board', 'brainstorm'], el: 'whiteboard', via: 'element', node: { el: 'whiteboard', source: { entity: 'Note' }, x: 'x', y: 'y', text: 'text' } },
  treeView: { label: 'tree or org chart', words: ['org(anisation|anization)? chart', 'tree', 'hierarchy', 'folders?', 'reports to', 'expand and collapse'], el: 'tree', via: 'element', node: { el: 'tree', source: { entity: 'Person' }, parent: 'manager', title: '{$p.name}' } },
  bracket: { label: 'tournament bracket', words: ['bracket', 'knock-?out', 'tournament (tree|draw)', 'playoffs?'], el: 'bracket', via: 'element', node: { el: 'bracket', source: { entity: 'Match' }, round: 'round', slot: 'slot', home: '{$p.home}', away: '{$p.away}' } },
  // ── maps ────────────────────────────────────────────────────────────────────
  mapPins: { label: 'map with pins', words: ['map', 'pins?', 'on a map', 'locations'], el: 'map', place: true, via: 'element', node: { el: 'map', points: { entity: 'Site' }, lat: 'latE6', lng: 'lngE6', title: '{$p.name}' } },
  mapRoute: { label: 'map with a route line', words: ['route', 'stops? on a map', 'directions', 'path between'], el: 'map', place: true, via: 'element', node: { el: 'map', points: { entity: 'Stop' }, lat: 'latE6', lng: 'lngE6', route: true } },
  mapDrawArea: { label: 'draw a zone on a map', words: ['draw (an? )?(area|zone|boundary|polygon)', 'delivery zones?', 'service area', 'geofence'], el: 'map', kind: 'area', via: 'element', needs: { draw: 'area' }, node: { el: 'map', draw: 'area', record: '$page.zone', field: 'area' } },
  liveTracking: { label: 'live moving marker on a map', words: ['live (location|tracking|map)', 'track (the )?(driver|courier|van)', 'where (is|are) (the|my) (driver|van|courier)'], el: 'map', alsoEls: ['locationReporter'], place: true, via: 'element', node: { el: 'map', points: { entity: 'Driver' }, lat: 'latE6', lng: 'lngE6', live: 10 } },
  // ── people and talk ─────────────────────────────────────────────────────────
  chat: { label: 'chat between people', words: ['chat', 'messag(e|es|ing)', 'dm', 'conversation'], el: 'chat', via: 'element', node: { el: 'chat' } },
  mentions: { label: 'comments with @mentions', words: ['@ ?mentions?', 'mention (someone|people|a colleague)', 'tag (a )?colleague', 'comments?'], el: 'comments', via: 'element', node: { el: 'comments', record: '$page.task' } },
  notificationCenter: { label: 'notification centre with a bell', words: ['notification (centre|center|bell)', 'bell', 'unread', 'mark (as|all) read'], el: 'notificationCenter', alsoEls: ['bell'], via: 'element', node: { el: 'notificationCenter' } },
  emojiReactions: { label: 'emoji reactions', words: ['emoji', 'reactions?', 'react with', 'thumbs up'], el: 'reactions', alsoEls: ['emojiPicker'], via: 'element', node: { el: 'reactions', record: '$p', entity: 'Post' } },
  socialFeed: { label: 'social feed with likes', words: ['feed', 'infinite scroll', 'likes?', 'timeline of posts', 'wall'], el: 'feed', via: 'element', node: { el: 'feed', source: { entity: 'Post' }, text: '{$p.body}', at: 'createdAt' } },
  stories: { label: 'stories of short updates', words: ['stories', 'instagram', 'story (circles|bubbles)'], el: 'stories', via: 'element', node: { el: 'stories', source: { entity: 'Update' }, image: 'photo', title: '{$p.title}' } },
  leaderboard: { label: 'ranked leaderboard', words: ['leaderboard', 'league table', 'ranking', 'top (players|scorers|students)', 'standings'], el: 'leaderboard', via: 'element', node: { el: 'leaderboard', source: { entity: 'Player' }, score: 'points', name: '{$p.name}' } },
  // ── charts and figures ───────────────────────────────────────────────────────
  lineChart: { label: 'line or area chart over time', words: ['line (chart|graph)', 'trend', 'over time', 'area chart'], el: 'chart', via: 'element', node: { el: 'chart', source: { entity: 'Order' }, date: 'createdAt', field: 'count', mark: 'line' } },
  donutChart: { label: 'donut or pie chart', words: ['donut', 'doughnut', 'pie( chart)?', 'share of', 'breakdown by'], el: 'chart', via: 'element', needs: { type: 'donut' }, node: { el: 'chart', type: 'donut', source: { entity: 'Expense' }, group: 'category', field: 'amount' } },
  funnelChart: { label: 'funnel chart of stages', words: ['funnel', 'conversion'], el: 'chart', via: 'element', needs: { type: 'funnel' }, node: { el: 'chart', type: 'funnel', source: { entity: 'Lead' }, group: 'state' } },
  progressRing: { label: 'progress ring or gauge', words: ['progress (ring|circle)', 'gauge', 'ring', 'goal progress', '% (done|complete)'], el: 'meter', alsoEls: ['chart'], alsoNeeds: { chart: { type: ['progressRing', 'gauge', 'donut'] } }, via: 'element', node: { el: 'meter', value: '$page.goal.done', max: '$page.goal.target', variant: 'ring' } },
  // ── pictures, media and documents ────────────────────────────────────────────
  lightbox: { label: 'photo gallery with a full-screen view', words: ['lightbox', 'gallery', 'full ?screen (photo|image)', 'photo viewer', 'swipe (through )?photos'], el: 'gallery', via: 'element', node: { el: 'gallery', images: '$page.listing.photos' } },
  masonry: { label: 'masonry photo grid', words: ['masonry', 'pinterest', 'pin ?board'], el: 'gallery', via: 'element', node: { el: 'gallery', images: '$page.board.photos', variant: 'grid' } },
  imageCompare: { label: 'before and after slider', words: ['before (and|&|/) ?after', 'compare (two )?(photos|images)', 'slider between'], el: 'imageCompare', via: 'element', node: { el: 'imageCompare', before: '$page.job.beforePhoto', after: '$page.job.afterPhoto' } },
  imageCrop: { label: 'crop a picture before saving', words: ['crop', 'cropp(ing|er)', 'square (photo|picture)'], el: 'fileInput', kind: 'image', via: 'field', needs: { crop: 1 }, node: { el: 'fileInput', record: '$page.member', field: 'photo', crop: 1 } },
  imageAnnotate: { label: 'draw marks on a photo', words: ['annotat\\w*', 'mark (up|on) (the )?photo', 'draw (arrows|circles) on', 'markup'], el: 'sketch', kind: 'image', via: 'element', needs: { variant: 'annotate' }, node: { el: 'sketch', variant: 'annotate', record: '$page.defect', photo: 'photo', field: 'markup' } },
  drawingCanvas: { label: 'freehand drawing canvas', words: ['draw(ing)? (a picture|canvas|pad)', 'sketch', 'doodle', 'paint'], el: 'sketch', kind: 'image', via: 'element', node: { el: 'sketch', record: '$page.drawing', field: 'picture' } },
  videoPlayer: { label: 'video player', words: ['videos?', 'watch', 'film', 'clip', 'lesson video'], el: 'mediaPlayer', kind: 'video', via: 'field', node: { el: 'mediaPlayer', record: '$page.lesson', field: 'video' } },
  audioPlayer: { label: 'audio player or playlist', words: ['audio', 'podcast', 'tracks?', 'playlist', 'recording', 'listen'], el: 'mediaPlayer', kind: 'audio', via: 'field', node: { el: 'mediaPlayer', record: '$page.episode', field: 'audio', variant: 'mini' } },
  pdfViewer: { label: 'PDF shown in the page', words: ['pdf', 'view (the )?(document|contract|letter) in', 'read (the )?(document|contract)'], el: 'pdfViewer', kind: 'pdf', via: 'field', node: { el: 'pdfViewer', record: '$page.contract', field: 'document' } },
  fileDrop: { label: 'drag-and-drop file upload', words: ['drag and drop (files|photos)', 'drop (files|photos)', 'upload (files|photos|documents)', 'attach(ments?)?'], el: 'attachments', alsoEls: ['fileInput'], kind: 'file', via: 'element', node: { el: 'attachments', record: '$page.job' } },
  printable: { label: 'printable document', words: ['print(able)?', 'certificate', 'invoice', 'a4'], el: 'document', via: 'element', node: { el: 'document', title: 'Certificate' } },
  qrGenerate: { label: 'QR code for a record', words: ['qr( code)?', 'scan to (open|join|check in)'], el: 'qrCode', via: 'element', node: { el: 'qrCode', to: { page: 'ticket', params: { id: '$page.ticket.id' } } } },
  qrScan: { label: 'scan a code with the camera', words: ['scan(ning|ner)?', 'barcode reader', 'camera'], el: 'scanner', via: 'element', schema: 'when the scan picks a record (a ticket at the door, an item off a shelf): that record has a unique code field printed on its QR or label (`reference`, `sku`), and the scanner sits in the form of the action it starts, with `lookup` naming that field so the code is turned into the record', node: { el: 'scanner', input: 'ticket', lookup: 'reference' } },
  barcodeLabels: { label: 'printable barcode labels', words: ['barcodes?', 'labels?', 'sku labels', 'shelf labels', 'print labels'], el: 'labels', alsoEls: ['barcode'], via: 'element', node: { el: 'labels', source: { entity: 'Product' }, code: 'sku', title: '{$p.name}' } },
  // ── writing and entering ──────────────────────────────────────────────────────
  signaturePad: { label: 'signature pad', words: ['signatures?', 'signature pad', 'sign with (a |their |your )?(finger|mouse|pen)', 'sign on (the )?(screen|tablet|phone)', 'e-?sign', 'signed by'], el: 'signaturePad', kind: 'signature', via: 'field', node: { el: 'signaturePad', record: '$page.form', field: 'signature' } },
  richText: { label: 'rich text editor', words: ['rich text', 'bold', 'headings?', 'formatt(ed|ing)', 'editor', 'wysiwyg'], el: 'richText', kind: 'richtext', via: 'field', node: { el: 'richText', record: '$page.doc', field: 'body' } },
  formattedContent: { label: 'formatted text for readers', words: ['article', 'lesson (text|content)', 'formatted (text|content)', 'read(ing)? page'], el: 'prose', kind: 'richtext', via: 'field', node: { el: 'prose', record: '$page.lesson', field: 'body' } },
  codeEditor: { label: 'code editor with highlighting', words: ['code editor', 'syntax highlight\\w*', 'write code', 'sql', 'snippet'], el: 'codeEditor', kind: 'source', via: 'field', node: { el: 'codeEditor', record: '$page.exercise', field: 'starter', language: 'javascript' } },
  colorPicker: { label: 'colour picker', words: ['colou?r pick\\w*', 'pick a colou?r', 'brand colou?r', 'choose (a )?colou?r'], el: 'colorPicker', kind: 'color', via: 'field', node: { el: 'colorPicker', record: '$page.brand', field: 'colour' } },
  tagInput: { label: 'tags as chips', words: ['tags?', 'chips?', 'labels? (people|you) type', 'skills'], el: 'field', kind: 'string[]', via: 'field', node: { el: 'form', create: 'Candidate' } },
  formBuilder: { label: 'form builder', words: ['form builder', 'build (a |their own )?forms?', 'custom (forms|questions)', 'drag (fields|questions)', 'questionnaire builder'], el: 'formBuilder', kind: 'form', via: 'element', node: { el: 'formBuilder', record: '$page.survey', field: 'form' } },
  quiz: { label: 'quiz that scores itself', words: ['quiz', 'test (with|that) (scores?|marks?)', 'multiple choice', 'exam'], el: 'formRenderer', kind: 'form', via: 'element', needs: { mode: 'quiz' }, answers: true, schema: 'a `form` field (its questions, with the right answers) on the record the quiz belongs to (the lesson, or a Quiz of it); and an attempt record with a relation to that record, `answers: "json"` and `score: {"type": "int", "computed": {"score": ["$row.<link>.form", "$row.answers"]}}` (the server marks it; the right answers never reach the student)', node: { el: 'formRenderer', mode: 'quiz', form: '$page.quiz.form', record: '$page.quiz', create: 'Attempt', answers: 'answers', link: 'quiz' } },
  poll: { label: 'poll with live results', words: ['poll', 'vote', 'voting', 'live results'], el: 'formRenderer', kind: 'form', via: 'element', needs: { mode: 'poll' }, answers: true, schema: 'a `form` field (one choice question) on the poll\'s record; and a vote record with a relation to it and `answers: "json"`', node: { el: 'formRenderer', mode: 'poll', form: '$page.poll.form', record: '$page.poll', create: 'Vote', answers: 'answers', link: 'poll' } },
  wizard: { label: 'multi-step form with progress', words: ['wizard', 'step[- ]by[- ]step', 'multi-?step', 'progress bar'], el: 'wizard', alsoEls: ['steps'], via: 'element', node: { el: 'wizard', create: 'Application', steps: [] } },
  checklist: { label: 'checklist with a progress count', words: ['checklist', 'tick (off|list)', 'to-?do list'], el: 'steps', via: 'element', needs: { variant: 'checklist' }, node: { el: 'steps', variant: 'checklist', items: [] } },
  rating: { label: 'star rating', words: ['stars?', 'rating', 'rate (it|them|the)'], el: 'rating', via: 'element', node: { el: 'rating', value: '$page.place.ratingAvg' } },
  rangeSlider: { label: 'range slider filter', words: ['range slider', 'price (range|slider)', 'min(imum)? and max(imum)?', 'slider'], el: 'filters', alsoEls: ['range'], via: 'element', node: { el: 'filters', page: 'search', sections: [{ kind: 'range', title: 'Price', min: 'minPrice', max: 'maxPrice', field: 'price' }] } },
  searchAutocomplete: { label: 'search with suggestions', words: ['search (box|bar)', 'autocomplete', 'type-?ahead', 'suggestions'], el: 'searchBar', alsoEls: ['combobox', 'commandPalette'], via: 'element', node: { el: 'combobox', source: { entity: 'Product' }, label: '{$p.name}' } },
  // ── tables ───────────────────────────────────────────────────────────────────
  spreadsheetGrid: { label: 'spreadsheet-like grid', words: ['spreadsheet', 'excel', 'grid of cells', 'edit many (cells|rows)'], el: 'dataTable', via: 'element', needs: { variant: 'grid' }, node: { el: 'dataTable', source: { entity: 'Item' }, variant: 'grid', columns: [{ label: 'Qty', value: '{$p.qty}', edit: 'qty' }] } },
  inlineEditTable: { label: 'edit a table cell in place', words: ['edit (a |the )?cell', 'inline edit\\w*', 'click (a |the )?cell'], el: 'dataTable', via: 'element', node: { el: 'dataTable', source: { entity: 'Item' }, columns: [{ label: 'Status', value: '{$p.status}', edit: 'status' }] } },
  bulkSelect: { label: 'select many rows and act on them', words: ['select (many|several|multiple) (rows|items)', 'bulk', 'tick (several|many)', 'select all'], el: 'dataTable', via: 'element', needs: { select: true }, node: { el: 'dataTable', source: { entity: 'Lead' }, select: true, bulk: [{ set: 'owner' }] } },
  importWizard: { label: 'import records from a spreadsheet', words: ['import (from )?(a )?(csv|xlsx|spreadsheet|excel)', 'csv import', 'upload (a )?(csv|spreadsheet)', 'bulk upload', 'import (contacts|products|pupils|customers|items)'], el: 'importWizard', via: 'element', schema: 'the imported entity says `"import": { "key": "<a unique field>" }` (or `"import": true`), and the staff who import may create it', node: { el: 'importWizard', entity: 'Contact' } },
  rowMenu: { label: 'a menu of actions on each row', words: ['row (menu|actions)', 'actions? (on|for) each row', 'three[- ]dots? menu', 'kebab menu', '(edit|archive|duplicate),? (or )?delete (from|on) (the )?(list|table)'], el: 'rowActions', via: 'element', node: { el: 'rowActions', record: '$p' } },
  jobProgress: { label: 'long task with a progress bar', words: ['progress bar for', 'background (task|job)', 'runs? in the background', 'recalculate (all|every)', 'bulk (update|change) of'], el: 'jobProgress', via: 'element', schema: 'a `job` workflow file (FORMAT §5.13) that walks the rows a batch at a time, started by an `enqueue` step or its roles', node: { el: 'jobProgress', job: 'recalculate' } },
  counter: { label: 'plus and minus counters (guests, tickets)', words: ['counters?', 'plus and minus', '\\+ ?(and|/) ?-', 'number of (guests|tickets|people|seats)', 'how many (guests|tickets|people)'], el: 'counter', via: 'element', node: { el: 'counter', rows: [{ name: 'guests', label: 'Guests', min: 1 }] } },
  commandPalette: { label: 'command palette (Ctrl/⌘K)', words: ['command palette', 'ctrl\\+?k', 'cmd\\+?k', '⌘k', 'jump anywhere', 'quick switcher'], el: 'commandPalette', via: 'element', node: { el: 'commandPalette' } },
  timeline: { label: 'vertical timeline', words: ['timeline', 'history', 'activity (log|feed)'], el: 'timeline', alsoEls: ['activityLog'], via: 'element', node: { el: 'activityLog', record: '$page.deal' } },
} as const satisfies Record<string, ComponentSpec>;

export type ComponentId = keyof typeof COMPONENTS;
export const COMPONENT_IDS = Object.keys(COMPONENTS) as ComponentId[];

/** The elements that deliver a component. */
export function componentEls(id: string): string[] {
  const c = (COMPONENTS as Record<string, ComponentSpec>)[id];
  return c ? [c.el, ...(c.alsoEls ?? [])] : [];
}

/**
 * Asks found in free text (a field's notes, a screen's purpose, a rule), for when the interview wrote a component into
 * prose instead of the Brief's `components`. Only words that can't mean something ordinary count: a phrase ("seat
 * map", "drag to reorder") or one of the distinctive single words below. "Map", "board", "sign", "tags", "watch" and
 * "calendar" alone are everyday words ("map out", "the board approves", "sign up"), so prose never invents those.
 */
const DISTINCT = new Set(['signatures?', 'videos?', 'audio', 'calendar', 'kanban', 'gantt', 'whiteboard', 'brainstorm', 'masonry', 'pinterest', 'lightbox', 'when2meet', 'stopwatch', 'tabata', 'hiit', 'leaderboard', 'wysiwyg', 'podcast', 'playlist', 'geofence', 'countdown', 'donut', 'doughnut', 'funnel', 'heat ?map', 'streak', 'spreadsheet', 'wizard', 'quiz', 'poll', 'bracket', 'checklist', 'emoji', 'pdf', 'qr( code)?', 'barcodes?', 'autocomplete', 'annotat\\w*', 'reorder', 're-order', 'e-?sign', 'mind ?map', 'swim ?lanes?', 'instagram', 'stories', 'reschedul\\w*', 'recurring', 'cropp(ing|er)', 'doodle', 'standings', 'gauge', 'rota', 'roster', 'playoffs?', 'knock-?out', 'markup']);
const strict = (w: string) => /[\s\\]/.test(w) || DISTINCT.has(w);

/** Whole-word, case-insensitive matchers for each component's distinctive words. */
const MATCHERS: [ComponentId, RegExp][] = COMPONENT_IDS.flatMap((id) => {
  const words = (COMPONENTS[id] as ComponentSpec).words.filter(strict);
  return words.length ? [[id, new RegExp(`(^|[^a-z0-9])(${words.join('|')})($|[^a-z0-9])`, 'i')] as [ComponentId, RegExp]] : [];
});

export function componentsIn(text: string): ComponentId[] {
  if (!text.trim()) return [];
  return MATCHERS.filter(([, re]) => re.test(text)).map(([id]) => id);
}

/** One line per component for a prompt: `signaturePad — signature pad (signaturePad element; a signature field)` */
export function componentLines(ids: readonly string[] = COMPONENT_IDS): string[] {
  return ids.flatMap((id) => {
    const c = (COMPONENTS as Record<string, ComponentSpec>)[id];
    if (!c) return [];
    const field = c.kind ? `; a ${c.kind} field${c.via === 'field' ? ' (forms and record pages draw it by themselves)' : ''}` : '';
    return [`${id} — ${c.label} (${c.el}${c.needs ? ` ${JSON.stringify(c.needs)}` : ''}${field})`];
  });
}
