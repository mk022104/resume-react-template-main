import handleSerpApiFinanceRequest from './_shared/serpApiFinanceHandler.cjs';
import handleUsStocksUniverseRequest from './_shared/usStocksUniverseHandler.cjs';
const handleYahooBarsRequest = handleUsStocksUniverseRequest.handleYahooBarsRequest;

export default async (request) => {
  const url = new URL(request.url);
  let body;
  if (request.method === 'POST') {
    body = await request.json().catch(() => null);
  }
  const query = Object.fromEntries(url.searchParams);
  if (['charts', 'yahoo-bars'].includes(query.view)) {
    const result = await handleYahooBarsRequest({ query });
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60, s-maxage=60' },
    });
  }
  if (query.view === 'all-us-stocks' || body?.view === 'all-us-stocks') {
    const result = await handleUsStocksUniverseRequest({ query: request.method === 'GET' ? query : body || {} });
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60, s-maxage=60' },
    });
  }
  const result = await handleSerpApiFinanceRequest({
    method: request.method,
    query,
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
