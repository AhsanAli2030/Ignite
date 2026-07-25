import { NextRequest, NextResponse } from 'next/server';

import { submitForm, toFormSubmissionError } from '@/lib/forms/submission';

type RouteContext = {
  params: Promise<{ formId: string }> | { formId: string };
};

function getRequestSourcePath(request: NextRequest): string | undefined {
  const referer = request.headers.get('referer');
  if (!referer) return undefined;

  try {
    const url = new URL(referer);
    return `${url.pathname}${url.search}`;
  } catch {
    return undefined;
  }
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  try {
    const params = await Promise.resolve(context.params);
    let body: unknown = {};
    try {
      body = (await request.json()) as unknown;
    } catch {
      body = {};
    }

    const result = await submitForm({
      formId: params.formId,
      payload: body && typeof body === 'object' ? (body as Record<string, unknown>) : {},
      sourcePath: getRequestSourcePath(request),
      userAgent: request.headers.get('user-agent') || undefined,
    });

    return NextResponse.json(
      {
        success: true,
        accepted: result.accepted,
        provider: result.provider,
      },
      { status: 200 }
    );
  } catch (error) {
    const submissionError = toFormSubmissionError(error);

    return NextResponse.json(
      {
        success: false,
        code: submissionError.code,
        message: submissionError.message,
      },
      { status: submissionError.statusCode }
    );
  }
}
