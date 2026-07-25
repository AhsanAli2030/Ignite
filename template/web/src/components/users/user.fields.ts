/**
 * User Field Definitions
 * Single source of truth for User entity metadata
 * GENERATED FILE - Can be customized after generation
 */

import { FieldDefinition } from '@/lib/field-registry';
import { User } from './user.types';

/**
 * User entity field definitions
 * Used to derive table columns, form fields, card config, and view fields
 */
export const userFields: FieldDefinition<User>[] = [
  // Name fields
  {
    key: 'firstName',
    label: 'First Name',
    dataType: 'string',
    inputType: 'text',
    showIn: { table: false, form: true, view: true },
    placeholder: 'John',
    required: true,
    colSpan: 1,
  },
  {
    key: 'lastName',
    label: 'Last Name',
    dataType: 'string',
    inputType: 'text',
    showIn: { form: true, view: true },
    placeholder: 'Doe',
    required: true,
    colSpan: 1,
  },

  // Email
  {
    key: 'email',
    label: 'Email',
    dataType: 'email',
    inputType: 'email',
    showIn: { table: true, form: true, view: true, card: true },
    cardRole: 'description',
    placeholder: 'john@example.com',
    sortable: true,
    required: true,
    colSpan: 2,
  },

  // Password (form only)
  {
    key: 'password' as keyof User,
    label: 'Password',
    dataType: 'string',
    inputType: 'password',
    showIn: { form: true },
    placeholder: '••••••••',
    colSpan: 2,
  },

  // Avatar
  {
    key: 'avatar',
    label: 'Avatar',
    dataType: 'string',
    showIn: { card: true },
    cardRole: 'avatar',
  },

  // Roles
  {
    key: 'roles',
    label: 'Roles',
    dataType: 'array',
    showIn: { table: true, view: true, card: true },
    cardRole: 'badges',
  },

  // Status
  {
    key: 'isActive',
    label: 'Status',
    dataType: 'boolean',
    inputType: 'switch',
    showIn: { table: true, form: true, view: true },
    filterable: true,
    filterOptions: [
      { label: 'Active', value: 'true' },
      { label: 'Inactive', value: 'false' },
    ],
    colSpan: 2,
  },

  // Timestamps
  {
    key: 'createdAt',
    label: 'Created',
    dataType: 'date',
    showIn: { view: true },
  },
  {
    key: 'updatedAt',
    label: 'Updated',
    dataType: 'date',
    showIn: { view: true },
  },
];

/**
 * Virtual field for full name (used in card title)
 * This is a computed field that doesn't exist on the entity
 */
export const userFullNameField: FieldDefinition<User> = {
  key: 'firstName', // Base key (not used with accessor)
  label: 'Full Name',
  dataType: 'string',
  showIn: { card: true, view: true },
  cardRole: 'title',
  accessor: (user) => `${user.firstName} ${user.lastName}`,
};
