/**
 * User Zod Schema
 */

import { z } from 'zod';

export const userSchema = z.object({
    email: z.string().email('Invalid email address'),
    firstName: z.string().min(1, 'First name is required'),
    lastName: z.string().min(1, 'Last name is required'),
    password: z.string().min(8, 'Password must be at least 8 characters').optional().or(z.literal('')),
    roles: z.array(z.string()).optional(),
    isActive: z.boolean().optional(),
});

export type UserFormValues = z.infer<typeof userSchema>;
