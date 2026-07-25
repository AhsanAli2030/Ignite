import type { ModuleManifest } from '../../tools/modctl/src/types';

/**
 * Chat — a UI-only module. Ships the messenger UI + its in-memory mock API
 * (/api/mock/chat); the only pin is the nav section. No backend, no DB: contrast
 * with the full-stack eCommerce module. Promote to real endpoints later by
 * replacing the mock route with a NestJS controller (the mock→endpoint seam).
 */
export const manifest: ModuleManifest = {
  name: 'chat',
  description: 'Team messaging — conversations + live composer (mock-backed).',
  uses: ['ui'],
  files: [
    'web/src/app/(app)/chat/**',
    'web/src/components/chat/**',
    'web/src/lib/mock/chat/**',
    'web/src/app/api/mock/chat/**',
  ],
  pins: {
    nav: [{ export: 'chatNav', from: '@/components/chat/chat.nav', into: 'moduleNav' }],
  },
};
