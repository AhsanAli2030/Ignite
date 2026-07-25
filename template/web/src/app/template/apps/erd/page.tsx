/**
 * ERD viewer ("Schema Atlas") — a read-only entity-relationship diagram driven
 * by a schema document (mock fixture), auto-laid-out with ELK so tables never
 * overlap. Module rail + three detail levels + zoom/pan/fit + inspector.
 * Implements the MVP subset of docs/erd-viewer-prd.md.
 */

import { ErdView } from './erd-view';

export default function ErdPage() {
  // Full-bleed: the canvas fills the shell's main area (header 4rem + status bar 2rem).
  return (
    <div className="h-[calc(100vh-6rem)]">
      <ErdView />
    </div>
  );
}
