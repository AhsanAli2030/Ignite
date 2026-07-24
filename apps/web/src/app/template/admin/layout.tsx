/**
 * Admin section guard — client-side role gate for /template/admin/*.
 * Nests under the parent (auth-only) template layout; middleware.ts also gates
 * these routes at the edge, and the API's @Roles('ADMIN') is the real boundary.
 */

'use client';

import { AuthGuard } from '@/components/auth';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard requiredRoles={['ADMIN']}>{children}</AuthGuard>;
}
