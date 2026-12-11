import handleRestaurantsRequest from './_shared/restaurantsHandler.cjs';

export default async (request) => {
  const body = request.method === 'POST' ? await request.json() : undefined;
  const result = await handleRestaurantsRequest({
    method: request.method,
    body,
  });

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
};
