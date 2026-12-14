import handleHotelLocationSuggestions from './_shared/hotelLocationSuggestionsHandler.cjs';

export default async (request) => {
  const url = new URL(request.url);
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
};

export const config = {
  path: '/api/hotel-location-suggestions',
  method: ['GET'],
};
