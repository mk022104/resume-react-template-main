const TOMTOM_SEARCH_URL = 'https://api.tomtom.com/search/2/nearbySearch';
const TOMTOM_GEOCODE_URL = 'https://api.tomtom.com/search/2/geocode';
const TOMTOM_REVERSE_GEOCODE_URL = 'https://api.tomtom.com/search/2/reverseGeocode';
const MIN_RADIUS_MILES = 1;
const MAX_RADIUS_MILES = 30;
const METERS_PER_MILE = 1609.344;
const MAX_RESULTS = 20;
const MAX_OFFSET = 1900;

const jsonError = (status, error) => ({ status, body: { error } });

const isValidCoordinate = (value, minimum, maximum) =>
  typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;

const normalizePlace = (place) => ({
  id: place.id,
  name: place.poi?.name || 'Restaurant',
  address: place.address?.freeformAddress || '',
  latitude: place.position?.lat,
  longitude: place.position?.lon,
  distanceMeters: Number.isFinite(place.dist) ? place.dist : null,
  rating: null,
  userRatingCount: 0,
  priceLevel: '',
  googleMapsUri: Number.isFinite(place.position?.lat) && Number.isFinite(place.position?.lon)
    ? `https://www.google.com/maps/search/?api=1&query=${place.position.lat},${place.position.lon}`
    : '',
  websiteUri: place.poi?.url
    ? (/^https?:\/\//i.test(place.poi.url) ? place.poi.url : `https://${place.poi.url}`)
    : '',
  phone: place.poi?.phone || '',
  openNow: null,
  types: Array.isArray(place.poi?.categories) ? place.poi.categories.slice(0, 4) : [],
  brands: Array.isArray(place.poi?.brands)
    ? place.poi.brands.map((brand) => brand?.name).filter(Boolean).slice(0, 3)
    : [],
  hours: Array.isArray(place.poi?.openingHours?.timeRanges)
    ? place.poi.openingHours.timeRanges
        .slice(0, 7)
        .map((range) => {
          const start = range?.startTime;
          const end = range?.endTime;
          const startHour = Number(start?.hour);
          const endHour = Number(end?.hour);
          const startMinute = Number(start?.minute || 0);
          const endMinute = Number(end?.minute || 0);
          const hasStart = Number.isFinite(startHour);
          const hasEnd = Number.isFinite(endHour);
          if (!hasStart || !hasEnd) return null;
          return {
            date: start.date || end.date || '',
            start: `${String(startHour).padStart(2, '0')}:${String(startMinute).padStart(2, '0')}`,
            end: `${String(endHour).padStart(2, '0')}:${String(endMinute).padStart(2, '0')}`,
          };
        })
        .filter(Boolean)
    : [],
});

const getApproximateAddress = async (latitude, longitude, apiKey) => {
  const url = new URL(`${TOMTOM_REVERSE_GEOCODE_URL}/${latitude},${longitude}.json`);
  url.searchParams.set('key', apiKey);

  try {
    const response = await fetch(url);
    if (!response.ok) return '';
    const data = await response.json();
    return data?.addresses?.[0]?.address?.freeformAddress || '';
  } catch (error) {
    return '';
  }
};

const handleRestaurantsRequest = async ({ method, body }) => {
  if (method !== 'POST') return jsonError(405, 'Method not allowed.');

  const apiKey = process.env.TOMTOM_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Restaurants are not configured. Set TOMTOM_API_KEY in your server environment.'
    );
  }

  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (error) {
      return jsonError(400, 'Request body must be valid JSON.');
    }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonError(400, 'A request body is required.');
  }

  if (body.action === 'geocode') {
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query || query.length > 200) {
      return jsonError(400, 'Enter a valid address to search.');
    }

    try {
      const url = new URL(`${TOMTOM_GEOCODE_URL}/${encodeURIComponent(query)}.json`);
      url.searchParams.set('limit', '1');
      url.searchParams.set('language', 'en-US');
      url.searchParams.set('key', apiKey);
      const response = await fetch(url);
      const data = await response.json();
      const result = Array.isArray(data)
        ? data[0]
        : data?.results?.[0] || data?.addresses?.[0] || data;
      const position = result?.position || result?.location || {};
      const latitude = Number(position.lat ?? position.latitude);
      const longitude = Number(position.lon ?? position.lng ?? position.longitude);
      if (!response.ok || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return jsonError(404, 'That address could not be found. Try adding a city or ZIP code.');
      }
      return {
        status: 200,
        body: {
          location: {
            latitude,
            longitude,
            address:
              result.address?.freeformAddress ||
              result.formattedAddress ||
              query,
          },
        },
      };
    } catch (error) {
      return jsonError(502, 'TomTom address search could not be reached. Please try again.');
    }
  }

  const { latitude, longitude } = body;
  const radiusMiles = body.radiusMiles ?? 5;
  const offset = body.offset ?? 0;
  if (
    !isValidCoordinate(latitude, -90, 90) ||
    !isValidCoordinate(longitude, -180, 180)
  ) {
    return jsonError(400, 'Valid latitude and longitude are required.');
  }
  if (
    typeof radiusMiles !== 'number' ||
    !Number.isFinite(radiusMiles) ||
    radiusMiles < MIN_RADIUS_MILES ||
    radiusMiles > MAX_RADIUS_MILES
  ) {
    return jsonError(
      400,
      `Search radius must be between ${MIN_RADIUS_MILES} and ${MAX_RADIUS_MILES} miles.`
    );
  }
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > MAX_OFFSET
  ) {
    return jsonError(400, `Result offset must be between 0 and ${MAX_OFFSET}.`);
  }

  let response;
  try {
    const url = new URL(`${TOMTOM_SEARCH_URL}/.json`);
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('radius', String(Math.round(radiusMiles * METERS_PER_MILE)));
    url.searchParams.set('categorySet', '7315');
    url.searchParams.set('limit', String(MAX_RESULTS));
    url.searchParams.set('ofs', String(offset));
    url.searchParams.set('language', 'en-US');
    url.searchParams.set('openingHours', 'nextSevenDays');
    url.searchParams.set('timezone', 'iana');
    url.searchParams.set('key', apiKey);
    response = await fetch(url);
  } catch (error) {
    return jsonError(502, 'TomTom restaurant search could not be reached. Please try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'TomTom returned an unreadable restaurant response.');
  }

  if (!response.ok) {
    return jsonError(
      502,
      data?.error?.description || `TomTom returned an error (${response.status}).`
    );
  }

  const restaurants = Array.isArray(data?.results)
    ? data.results.map(normalizePlace)
    : [];
  const totalResults = Number(data?.summary?.totalResults);
  const hasMore = Number.isFinite(totalResults)
    ? offset + restaurants.length < totalResults
    : restaurants.length === MAX_RESULTS;
  const address = offset === 0 ? await getApproximateAddress(latitude, longitude, apiKey) : '';

  return {
    status: 200,
    body: {
      restaurants,
      location: { latitude, longitude, address },
      pagination: {
        offset,
        limit: MAX_RESULTS,
        totalResults: Number.isFinite(totalResults) ? totalResults : null,
        hasMore,
        nextOffset: hasMore ? offset + restaurants.length : null,
      },
    },
  };
};

module.exports = handleRestaurantsRequest;
