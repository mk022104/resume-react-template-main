import handleRestaurantRouteRequest from './_shared/restaurantRouteHandler.cjs';

export default async (request) => {
  const body = request.method === 'POST' ? await request.json() : undefined;
  const result = await handleRestaurantRouteRequest({
    method: request.method,
    body,
  });

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
};
