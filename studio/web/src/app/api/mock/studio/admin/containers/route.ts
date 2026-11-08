import { mockRoute, ok } from '../../_lib';
import { containers } from '@/lib/mock/studio/store';

export const GET = mockRoute(async () => {
  return ok(containers());
});
