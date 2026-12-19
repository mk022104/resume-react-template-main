import handleConvert from './_shared/documentConverterHandler.cjs';

export default async (request) => {
  const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
  const result = await handleConvert({ method: request.method, body });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
};
