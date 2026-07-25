/**
 * Field Builders
 * Functions to derive table, form, card, and view configs from field definitions
 * NO PROJECT-SPECIFIC IMPORTS - Keep this generic
 */

import { ColumnDef } from '@tanstack/react-table';
import { ReactNode } from 'react';
import { FieldDefinition, EntityActions } from './field-registry.types';

/**
 * Build TanStack Table column definitions from field definitions
 */
export function buildTableColumns<T>(
  fields: FieldDefinition<T>[],
  actions?: EntityActions<T>
): ColumnDef<T>[] {
  const columns: ColumnDef<T>[] = fields
    .filter((f) => f.showIn?.table)
    .map((field) => ({
      accessorKey: field.key,
      header: field.label,
      enableSorting: field.sortable ?? false,
      cell: field.renderCell
        ? ({ row }) => field.renderCell!(row.getValue(field.key), row.original)
        : undefined,
    }));

  // Add actions column if actions provided
  if (actions && (actions.onView || actions.onEdit || actions.onDelete)) {
    columns.push({
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
    });
  }

  return columns;
}

/**
 * Form field configuration (matches existing FieldConfig type)
 */
export interface FormFieldConfig {
  name: string;
  label: string;
  type: string;
  placeholder?: string;
  description?: string;
  disabled?: boolean;
  colSpan?: 1 | 2;
  options?: { label: string; value: string }[];
  rows?: number;
  /** For relation fields: the related model name */
  relatedModel?: string;
}

/**
 * Build form field configurations from field definitions
 */
export function buildFormFields<T>(fields: FieldDefinition<T>[]): FormFieldConfig[] {
  return fields
    .filter((f) => f.showIn?.form && f.inputType)
    .map((field) => ({
      name: field.key,
      label: field.label,
      type: field.inputType!,
      placeholder: field.placeholder,
      description: field.description,
      disabled: field.disabled,
      colSpan: field.colSpan,
      options: field.options,
      rows: field.inputType === 'textarea' ? 4 : undefined,
      relatedModel: field.relatedModel,
    }));
}

/**
 * Card configuration (matches existing CardConfig type)
 */
export interface CardConfigBuilt<T> {
  title: (row: T) => string;
  description?: (row: T) => string;
  avatar?: (row: T) => string | undefined;
  badges?: (row: T) => string[];
  content?: (row: T) => ReactNode;
  onView?: (row: T) => void;
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => void;
}

/**
 * Build card configuration from field definitions
 */
export function buildCardConfig<T>(
  fields: FieldDefinition<T>[],
  actions?: EntityActions<T>
): CardConfigBuilt<T> {
  const titleField = fields.find((f) => f.cardRole === 'title');
  const descField = fields.find((f) => f.cardRole === 'description');
  const avatarField = fields.find((f) => f.cardRole === 'avatar');
  const badgesField = fields.find((f) => f.cardRole === 'badges');

  return {
    title: (row) => {
      if (titleField?.accessor) return String(titleField.accessor(row));
      if (titleField) return String(row[titleField.key as keyof T]);
      return '';
    },
    description: descField
      ? (row) => {
          if (descField.accessor) return String(descField.accessor(row));
          return String(row[descField.key as keyof T]);
        }
      : undefined,
    avatar: avatarField
      ? (row) => {
          if (avatarField.accessor) return avatarField.accessor(row) as string | undefined;
          return row[avatarField.key as keyof T] as string | undefined;
        }
      : undefined,
    badges: badgesField
      ? (row) => {
          if (badgesField.accessor) return badgesField.accessor(row) as string[];
          return row[badgesField.key as keyof T] as string[];
        }
      : undefined,
    ...actions,
  };
}

/**
 * View field configuration 
 */
export interface ViewFieldConfig<T> {
  key: keyof T | string | ((row: T) => unknown);
  label: string;
  type?: 'text' | 'boolean' | 'date' | 'badges' | 'avatar';
  colSpan?: 1 | 2;
}

/**
 * Build view modal field configurations from field definitions
 */
export function buildViewFields<T>(fields: FieldDefinition<T>[]): ViewFieldConfig<T>[] {
  return fields
    .filter((f) => f.showIn?.view)
    .map((field) => ({
      key: field.accessor ?? field.key,
      label: field.label,
      type: mapDataTypeToViewType(field.dataType),
      colSpan: field.colSpan,
    }));
}

/** Map field data type to view render type */
function mapDataTypeToViewType(dataType: string): 'text' | 'boolean' | 'date' | 'badges' {
  switch (dataType) {
    case 'boolean':
      return 'boolean';
    case 'date':
    case 'datetime':
      return 'date';
    case 'array':
      return 'badges';
    default:
      return 'text';
  }
}

/**
 * Get filterable fields with their options
 */
export function getFilterableFields<T>(
  fields: FieldDefinition<T>[]
): Array<{ key: string; label: string; options: { label: string; value: string }[] }> {
  return fields
    .filter((f) => f.filterable && f.filterOptions)
    .map((field) => ({
      key: field.key,
      label: field.label,
      options: field.filterOptions!,
    }));
}
