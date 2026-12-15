import handleSerpApiFinanceRequest from './_shared/serpApiFinanceHandler.cjs';

export default async (request) => {
  const url = new URL(request.url);
  let body;
  if (request.method === 'POST') {
    body = await request.json().catch(() => null);
  }
  const result = await handleSerpApiFinanceRequest({
    method: request.method,
    query: Object.fromEntries(url.searchParams),
    body,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=60',
    },
  });
};

export const config = {
  path: '/api/stocks',
  method: ['GET', 'POST'],
};
