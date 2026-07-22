/**
 * Field Registry Types
 * Generic types for defining entity field metadata
 * NO PROJECT-SPECIFIC IMPORTS - Keep this generic
 */

import { ReactNode } from 'react';

/** Data types for display rendering */
export type FieldDataType = 'string' | 'email' | 'number' | 'boolean' | 'date' | 'datetime' | 'array' | 'object';

/** Input types for form fields */
export type FieldInputType = 'text' | 'email' | 'password' | 'number' | 'textarea' | 'select' | 'multiselect' | 'checkbox' | 'switch' | 'date' | 'datetime' | 'relation';

/** Field visibility configuration */
export interface FieldVisibility {
  /** Show in data table */
  table?: boolean;
  /** Show in card grid */
  card?: boolean;
  /** Show in create/edit form */
  form?: boolean;
  /** Show in view/detail modal */
  view?: boolean;
}

/** Card role for CardGrid rendering */
export type CardRole = 'title' | 'description' | 'avatar' | 'badges' | 'content';

/** Select option for dropdowns */
export interface SelectOption {
  label: string;
  value: string;
}

/**
 * Field Definition
 * Core metadata for a single entity field
 */
export interface FieldDefinition<T> {
  /** Field key (must match entity property) */
  key: keyof T & string;

  /** Display label */
  label: string;

  /** Data type for rendering */
  dataType: FieldDataType;

  /** Form input type (required if showIn.form is true) */
  inputType?: FieldInputType;

  /** Which views show this field */
  showIn?: FieldVisibility;

  /** Card-specific role */
  cardRole?: CardRole;

  /** Enable sorting in table */
  sortable?: boolean;

  /** Enable filtering in table */
  filterable?: boolean;

  /** Filter options (for faceted filters) */
  filterOptions?: SelectOption[];

  /** Form placeholder text */
  placeholder?: string;

  /** Form field is required */
  required?: boolean;

  /** Form field is disabled */
  disabled?: boolean;

  /** Select/multiselect options */
  options?: SelectOption[];

  /** Form field description/help text */
  description?: string;

  /** Column span in form (1 or 2) */
  colSpan?: 1 | 2;

  /** Custom table cell renderer */
  renderCell?: (value: unknown, row: T) => ReactNode;

  /** Custom card value renderer */
  renderCard?: (value: unknown, row: T) => ReactNode;

  /** Custom view modal renderer */
  renderView?: (value: unknown, row: T) => ReactNode;

  /** Custom accessor function (for computed fields) */
  accessor?: (row: T) => unknown;

  /** Related model name (for relation fields) */
  relatedModel?: string;
}

/** Actions passed to builders */
export interface EntityActions<T> {
  onView?: (row: T) => void;
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => void;
}
