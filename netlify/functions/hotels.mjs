import handleSerpApiRequest from './_shared/serpApiHotelsHandler.cjs';

export default async (request) => {
  const body = request.method === 'POST' ? await request.json() : undefined;
  const result = await handleSerpApiRequest({
    method: request.method,
    body,
    signal: request.signal,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
};
