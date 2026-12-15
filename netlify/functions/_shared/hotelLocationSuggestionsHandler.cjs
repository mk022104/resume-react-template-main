const jsonError = (status, error) => ({ status, body: { error } });

const handleHotelLocationSuggestions = async ({ method, query, signal }) => {
  if (method !== 'GET') return jsonError(405, 'Method not allowed.');

  const search = typeof query?.q === 'string' ? query.q.trim() : '';
  const country = typeof query?.country === 'string' ? query.country.trim() : '';
  if (search.length < 3) return { status: 200, body: { suggestions: [] } };

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', country ? `${search}, ${country}` : search);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', '6');
  url.searchParams.set('featuretype', 'city');

  try {
    const response = await fetch(url, {
      signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'portfolio-hotel-location-search/1.0',
      },
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(data)) {
      return jsonError(502, 'Address suggestions are temporarily unavailable.');
    }
    return {
      status: 200,
      body: {
        suggestions: data.map((place) => ({
          displayName: place.display_name,
          city: place.address?.city || place.address?.town || place.address?.village || search,
          latitude: Number(place.lat),
          longitude: Number(place.lon),
        })),
      },
    };
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return jsonError(502, 'Address suggestions are temporarily unavailable.');
  }
};

module.exports = handleHotelLocationSuggestions;
