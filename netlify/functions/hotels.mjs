import handleSerpApiRequest from './_shared/serpApiHotelsHandler.cjs';
import handleHotelLocationSuggestions from './_shared/hotelLocationSuggestionsHandler.cjs';

export default async (request) => {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.searchParams.get('mode') === 'location-suggestions') {
    const result = await handleHotelLocationSuggestions({
      method: request.method,
      query: Object.fromEntries(url.searchParams),
      signal: request.signal,
    });
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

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
