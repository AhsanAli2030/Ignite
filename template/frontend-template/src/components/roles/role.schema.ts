/**
 * Role Zod Schema
 */

import { z } from 'zod';

export const roleSchema = z.object({
    name: z.string().min(1, 'Name is required').max(50, 'Name is too long'),
    description: z.string().max(200, 'Description is too long').optional(),
    permissions: z.array(z.string()).optional(),
    isActive: z.boolean().optional(),
});

export type RoleFormValues = z.infer<typeof roleSchema>;
