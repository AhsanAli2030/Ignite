/**
 * Schema Atlas — an alternative, self-contained ERD design (custom SVG canvas,
 * its own dark visual language). Full-bleed inside the shell's main area.
 */

import SchemaAtlas from './schema-atlas';

export default function ErdAtlasPage() {
  return (
    <div className="h-[calc(100vh-6rem)] overflow-hidden">
      <SchemaAtlas />
    </div>
  );
}
