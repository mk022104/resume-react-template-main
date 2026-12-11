const TOMTOM_SEARCH_URL = 'https://api.tomtom.com/search/2/nearbySearch';
const TOMTOM_REVERSE_GEOCODE_URL = 'https://api.tomtom.com/search/2/reverseGeocode';
const MIN_RADIUS_MILES = 1;
const MAX_RADIUS_MILES = 30;
const METERS_PER_MILE = 1609.344;
const MAX_RESULTS = 20;

const jsonError = (status, error) => ({ status, body: { error } });

const isValidCoordinate = (value, minimum, maximum) =>
  typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;

const normalizePlace = (place) => ({
  id: place.id,
  name: place.poi?.name || 'Restaurant',
  address: place.address?.freeformAddress || '',
  latitude: place.position?.lat,
  longitude: place.position?.lon,
  rating: null,
  userRatingCount: 0,
  priceLevel: '',
  googleMapsUri: Number.isFinite(place.position?.lat) && Number.isFinite(place.position?.lon)
    ? `https://www.google.com/maps/search/?api=1&query=${place.position.lat},${place.position.lon}`
    : '',
  websiteUri: place.websiteUri || '',
  phone: place.poi?.phone || '',
  openNow: null,
  types: Array.isArray(place.poi?.categories) ? place.poi.categories.slice(0, 4) : [],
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

  const { latitude, longitude } = body;
  const radiusMiles = body.radiusMiles ?? 5;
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

  let response;
  try {
    const url = new URL(`${TOMTOM_SEARCH_URL}/.json`);
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('radius', String(Math.round(radiusMiles * METERS_PER_MILE)));
    url.searchParams.set('categorySet', '7315');
    url.searchParams.set('limit', String(MAX_RESULTS));
    url.searchParams.set('language', 'en-US');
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
  const address = await getApproximateAddress(latitude, longitude, apiKey);

  return {
    status: 200,
    body: {
      restaurants,
      location: { latitude, longitude, address },
    },
  };
};

module.exports = handleRestaurantsRequest;
