import handleResumeCheckerRequest from './_shared/resumeCheckerHandler.cjs';
import handleConvert from './_shared/documentConverterHandler.cjs';

export default async (request) => {
  const url = new URL(request.url);
  const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
  const result = url.searchParams.get('mode') === 'convert'
    ? await handleConvert({ method: request.method, body })
    : await handleResumeCheckerRequest({ method: request.method, body });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
};

export const config = { path: '/api/resume-checker', method: ['POST'] };
