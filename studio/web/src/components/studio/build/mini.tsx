/**
 * The Build map's page miniatures as markup (page-sketch.tsx `PageMini`, rendered to a string), for the engine's content()
 * hook: the engine owns the slot and draws it again on every redraw, so it takes markup, not React. Only the Build view
 * imports this file, so react-dom/server stays in the Build view's chunk.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import type { MapNode } from '@/components/studio/map/types';
import { PageMini, type MiniCtx, type MiniPart } from './page-sketch';

export const miniHTML = (node: MapNode, parts: MiniPart[], ctx: MiniCtx) => renderToStaticMarkup(<PageMini node={node} parts={parts} ctx={ctx} />);
