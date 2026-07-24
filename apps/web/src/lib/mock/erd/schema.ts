/**
 * ERD "Schema Atlas" data contract (PRD §7). The viewer is decoupled from any
 * source of truth by this single document; a fixture stands in for the ingest job.
 */

export type DetailLevel = 'compact' | 'keys' | 'full';

export interface ErdModule {
  id: string;
  name: string;
  color: string; // per-module accent (header top-border + tint)
  description?: string;
}

export interface ErdColumn {
  name: string;
  type: string;
  nullable: boolean;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  isUnique?: boolean;
}

export interface ErdIndex {
  name: string;
  columns: string[];
  unique: boolean;
}

export interface ErdTable {
  id: string; // "module.table"
  name: string;
  moduleId: string;
  comment?: string;
  rowCountEstimate?: number;
  columns: ErdColumn[];
  indexes?: ErdIndex[];
}

export interface ErdRelationship {
  id: string;
  fromTable: string;
  fromColumns: string[];
  toTable: string;
  toColumns: string[];
  onDelete?: string;
  crossModule?: boolean;
}

export interface SchemaDoc {
  schemaVersion: string;
  generatedAt: string;
  schemaHash: string;
  modules: ErdModule[];
  tables: ErdTable[];
  relationships: ErdRelationship[];
}

export const DETAIL_LEVELS: { id: DetailLevel; label: string }[] = [
  { id: 'compact', label: 'Compact' },
  { id: 'keys', label: 'Keys' },
  { id: 'full', label: 'Full' },
];
