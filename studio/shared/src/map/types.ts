/**
 * The flow map's data: the shape of `FlowMap.HARBOUR` in studio/design/screens/assets/flowmap.js (its header documents every
 * field). Pairs are [Simple, Technical] words, picked by `html[data-view]`.
 */

export type Pair = [simple: string, technical: string];

/** The flow map's stage: which of the three pages it is drawn for. */
export type MapStage = 'brief' | 'plan' | 'build';

/** A node's or a record's state. Notes are always planned; edges derive theirs from their ends. */
export type PieceState = 'raw' | 'firing' | 'planned' | 'built' | 'failed' | 'stopped' | 'ghost';

/** Initial states: one for every piece, or some by id (`'today'`, `'rec:patients'`); the rest start raw. */
export type StateInit = PieceState | Record<string, PieceState>;

export type SecKind =
  | 'nums' | 'list' | 'table' | 'cal' | 'chips' | 'times' | 'search' | 'form' | 'rec'
  /* a website's sections */
  | 'hero' | 'ticker' | 'cards' | 'band' | 'story' | 'text' | 'map' | 'shop';

/** A section of a page plan: `id` is its grid area name in the node's `areas`. */
export type MapSection = {
  id: string;
  kind: SecKind;
  label?: Pair;
  /** A count beside the label. */
  n?: number;
  /** The counts a `nums` section draws. */
  nums?: string[];
  tip: Pair;
  /** The record ids it shows. */
  uses: string[];
  /** A warning on the section (its tooltip), e.g. words written without facts. */
  flag?: string;
};

export type MapNode = {
  id: string;
  /** Lanes layout: its lane (role) and its row along the journey. Not on the gate. */
  lane?: number;
  col?: number;
  /** Tree layout (a website): 0 the home page, 1 a page under it, `idx` its place in that row. */
  depth?: 0 | 1;
  idx?: number;
  /** The Sign in gate across `MapData.gate`'s lanes. */
  gate?: boolean;
  /**
   * A piece a preview adds (`holdPlaces`): its `lane`/`col` or `idx` are only where it would like to be. The engine puts it on the nearest free cell that lies
   * wholly in the visible map, and past the map only when none does, so a preview shows it whole without panning or moving what is real.
   */
  free?: boolean;
  name: string;
  /** A Kiln sprite icon (`#ph-<name>`). */
  icon: string;
  route: string;
  /** What happens there, in the brief stage. */
  sub?: string;
  file?: string;
  /** grid-template-areas for its sections. */
  areas?: string;
  secs: MapSection[];
};

/** An example record (Simple): initials, name, detail, avatar colour ('' for none), an optional icon before the detail. */
export type RecordRow = [initials: string, name: string, detail: string, avatar?: string, icon?: string];
/** A column (Technical): name, type, true when the change just added it. */
export type RecordCol = [name: string, type: string, added?: boolean];

export type MapRecord = {
  id: string;
  /** Its row: the page named after it. */
  col: number;
  name: string;
  table: string;
  n: number;
  /** What `n` counts (default "examples"). */
  unit?: string;
  tip?: string;
  rows: RecordRow[];
  /** The rows are its details (column and type, `withDetails`), not examples: a page draws no values from them. */
  details?: boolean;
  /** What the rows' two values are ("Name", "Phone"): the Build's page miniatures head their tables with them. */
  heads?: [string, string];
  cols: RecordCol[];
};

/** end-side: leave along the journey, enter the other's side; side-start: leave by the side, enter the other's start; u: along a lane; v: across, same row; note: to a note (a question's: across the lanes in its row, or by the gutter beside the screen's lane to its row, so it crosses no screen). */
export type EdgePath = 'end-side' | 'side-start' | 'u' | 'v' | 'note';

export type MapEdge = {
  id: string;
  /** Ends: node ids, or `note:<id>`. */
  a: string;
  b: string;
  /** Lanes layout only; a tree's edges run from the home page down into each page. */
  path?: EdgePath;
  /** The journey has none (1.5px, small heads); soft: a quiet link; dot: a watching link. */
  kind?: 'soft' | 'dot';
  /** Away from the middle of the node: -1 | 1. */
  off?: number;
  /** A line the answer being pointed at would add (a preview): drawn dashed, in state `ghost`. */
  ghost?: boolean;
};

/** A small verb riding segment `seg` of an edge. */
export type MapVerb = { id: string; edge: string; seg: number; t: Pair };

/**
 * What the interview put beside the journey: a rule on an edge or a badge in a lane (decided), or a question it left open (`ask`, drawn
 * dashed in the brief stage only: see `questionNotes`).
 */
export type MapNote = {
  id: string;
  kind: 'rule' | 'badge' | 'ask';
  icon?: string;
  t: Pair;
  tip: string;
  uses: string[];
  /** The rule: the edge it hangs from. */
  on?: string;
  /** The node it sits by (and takes its state from; an `ask` note keeps its own). */
  anchor: string;
  /** The badge's lane; an `ask` note's lane (a website's tree has none). */
  lane?: number;
  /** An `ask` note's column along the journey (a website's tree has none). */
  col?: number;
  /** An `ask` note: the question being asked right now, drawn brighter than the ones still open. */
  asking?: boolean;
};

/** An app's look, worn by the nodes' pages (`--a-*`). */
export type MapLook = {
  name?: string;
  canvas: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  on: string;
  soft?: string;
  rule: string;
  head: string;
  body: string;
  serif?: boolean;
};

export type MapData = {
  name: string;
  /** Rows along the journey. */
  cols: number;
  /** One per role: [label, key]. */
  lanes: [label: string, key: string][];
  /** The records lane's label. */
  keeps: Pair;
  /** Sign in: the node id and the lanes it spans. */
  gate?: { id: string; from: number; to: number };
  nodes: MapNode[];
  records: MapRecord[];
  edges: MapEdge[];
  verbs: MapVerb[];
  notes?: MapNote[];
  look?: MapLook;
  layout?: 'lanes' | 'tree';
  /** A website's header, as its plan has it: the words of its links and its call to action (a tile draws them in its nav). */
  nav?: { links: string[]; cta?: string };
  /**
   * The grid the layout is sized for, when it is not the data's own: a map drawn for a preview (`holdPlaces`) keeps the real map's cells, so what the real
   * map has does not move. Its lanes, its rows (`cols`) and its row of pages (a tree's `kids`); pieces past them are laid on the same cells and the board grows.
   */
  held?: { lanes: number; cols: number; kids: number };
};
