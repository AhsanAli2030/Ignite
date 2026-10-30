import { ok } from '../../_lib';
import { containers } from '@/lib/mock/studio/store';

export async function GET() {
  return ok(containers());
}
