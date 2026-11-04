import { handleFormPost } from '@/kit/server/forms';

export async function POST(request: Request, context: { params: Promise<{ form: string }> }) {
  const { form } = await context.params;
  return handleFormPost(request, form);
}
