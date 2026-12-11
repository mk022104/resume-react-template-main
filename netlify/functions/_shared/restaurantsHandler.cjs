const GOOGLE_PLACES_URL = 'https://places.googleapis.com/v1/places:searchNearby';
const GOOGLE_GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json';
const MIN_RADIUS_MILES = 1;
const MAX_RADIUS_MILES = 30;
const METERS_PER_MILE = 1609.344;
const MAX_RESULTS = 20;

const jsonError = (status, error) => ({ status, body: { error } });

const isValidCoordinate = (value, minimum, maximum) =>
  typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;

const getText = (value) => (typeof value?.text === 'string' ? value.text : '');

const normalizePriceLevel = (value) => {
  const levels = {
    PRICE_LEVEL_FREE: '$',
    PRICE_LEVEL_INEXPENSIVE: '$',
    PRICE_LEVEL_MODERATE: '$$',
    PRICE_LEVEL_EXPENSIVE: '$$$',
    PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
  };
  return levels[value] || '';
};

const normalizePlace = (place) => ({
  id: place.id,
  name: getText(place.displayName) || 'Restaurant',
  address: place.formattedAddress || '',
  latitude: place.location?.latitude,
  longitude: place.location?.longitude,
  rating: Number.isFinite(place.rating) ? place.rating : null,
  userRatingCount: Number.isFinite(place.userRatingCount)
    ? place.userRatingCount
    : 0,
  priceLevel: normalizePriceLevel(place.priceLevel),
  googleMapsUri: place.googleMapsUri || '',
  websiteUri: place.websiteUri || '',
  phone: place.nationalPhoneNumber || '',
  openNow: place.currentOpeningHours?.openNow ?? null,
  types: Array.isArray(place.types) ? place.types.slice(0, 4) : [],
});

const getApproximateAddress = async (latitude, longitude, apiKey) => {
  const url = new URL(GOOGLE_GEOCODE_URL);
  url.searchParams.set('latlng', `${latitude},${longitude}`);
  url.searchParams.set('key', apiKey);

  try {
    const response = await fetch(url);
    if (!response.ok) return '';
    const data = await response.json();
    return data?.status === 'OK' ? data.results?.[0]?.formatted_address || '' : '';
  } catch (error) {
    return '';
  }
};

const handleRestaurantsRequest = async ({ method, body }) => {
  if (method !== 'POST') return jsonError(405, 'Method not allowed.');

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Restaurants are not configured. Set GOOGLE_PLACES_API_KEY in your server environment.'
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
    response = await fetch(GOOGLE_PLACES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': [
          'places.id',
          'places.displayName',
          'places.formattedAddress',
          'places.location',
          'places.rating',
          'places.userRatingCount',
          'places.priceLevel',
          'places.googleMapsUri',
          'places.websiteUri',
          'places.nationalPhoneNumber',
          'places.currentOpeningHours.openNow',
          'places.types',
        ].join(','),
      },
      body: JSON.stringify({
        includedTypes: ['restaurant'],
        maxResultCount: MAX_RESULTS,
        rankPreference: 'DISTANCE',
        locationRestriction: {
          circle: {
            center: { latitude, longitude },
            radius: radiusMiles * METERS_PER_MILE,
          },
        },
      }),
    });
  } catch (error) {
    return jsonError(502, 'Google Places could not be reached. Please try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'Google Places returned an unreadable response.');
  }

  if (!response.ok) {
    return jsonError(
      502,
      data?.error?.message || `Google Places returned an error (${response.status}).`
    );
  }

  const restaurants = Array.isArray(data?.places)
    ? data.places.map(normalizePlace)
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
