import { bad, ok } from '../_lib';
import { createProject, listProjects } from '@/lib/mock/studio/store';

export async function GET() {
  return ok(listProjects());
}

export async function POST(req: Request) {
  const { line } = (await req.json().catch(() => ({}))) as { line?: string };
  if (!line || line.trim().length < 8) return bad('Say a little more about what you want to build');
  return ok(createProject(line), 201);
}
