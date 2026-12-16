import handleResumeCheckerRequest from './_shared/resumeCheckerHandler.cjs';

export default async (request) => {
  const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
  const result = await handleResumeCheckerRequest({ method: request.method, body });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
};

export const config = { path: '/api/resume-checker', method: ['POST'] };
