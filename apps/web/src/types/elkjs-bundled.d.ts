declare module 'elkjs/lib/elk.bundled.js' {
  interface ElkNode {
    id: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    children?: ElkNode[];
    edges?: unknown[];
    layoutOptions?: Record<string, string>;
  }
  export default class ELK {
    constructor(opts?: unknown);
    layout(graph: ElkNode, opts?: unknown): Promise<ElkNode>;
  }
}
