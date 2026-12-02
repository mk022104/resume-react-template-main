const RENTCAST_URL =
  'https://api.rentcast.io/v1/listings/rental/long-term';
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RESULTS = 20;
const ALLOWED_PROPERTY_TYPES = new Set([
  'Apartment|Condo',
  'Apartment',
  'Condo',
  'Townhouse',
  'Single Family',
  'Multi-Family',
  'Manufactured',
]);

const jsonError = (status, error) => ({ status, body: { error } });

const parseBody = (body) => {
  if (typeof body !== 'string') return { body };
  try {
    return { body: JSON.parse(body) };
  } catch (error) {
    return { error: 'Request body must be valid JSON.' };
  }
};

const validateSearch = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'A rental search request is required.';
  }

  const { latitude, longitude, radiusMiles, propertyType } = body;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return 'Enter a valid latitude and longitude.';
  }
  if (
    typeof radiusMiles !== 'number' ||
    !Number.isFinite(radiusMiles) ||
    radiusMiles < 1 ||
    radiusMiles > 100
  ) {
    return 'Choose a search radius from 1 to 100 miles.';
  }
  if (!ALLOWED_PROPERTY_TYPES.has(propertyType)) {
    return 'Choose a valid rental property type.';
  }
  return null;
};

const mapListing = (listing) => ({
  id:
    typeof listing.id === 'string'
      ? listing.id
      : `${listing.latitude},${listing.longitude},${listing.formattedAddress || ''}`,
  formattedAddress: listing.formattedAddress || '',
  propertyType: listing.propertyType || 'Rental property',
  bedrooms: Number.isFinite(listing.bedrooms) ? listing.bedrooms : null,
  bathrooms: Number.isFinite(listing.bathrooms) ? listing.bathrooms : null,
  squareFootage: Number.isFinite(listing.squareFootage)
    ? listing.squareFootage
    : null,
  price: Number.isFinite(listing.price) ? listing.price : null,
  status: listing.status || '',
  listedDate: listing.listedDate || '',
  daysOnMarket: Number.isFinite(listing.daysOnMarket)
    ? listing.daysOnMarket
    : null,
  latitude: Number.isFinite(listing.latitude) ? listing.latitude : null,
  longitude: Number.isFinite(listing.longitude) ? listing.longitude : null,
});

const handleRentalsRequest = async ({ method, body }) => {
  if (method !== 'POST') {
    return jsonError(405, 'Method not allowed.');
  }

  const parsed = parseBody(body);
  if (parsed.error) return jsonError(400, parsed.error);
  const validationError = validateSearch(parsed.body);
  if (validationError) return jsonError(400, validationError);

  const apiKey = process.env.RENT_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Rentals are not configured. Set RENT_API_KEY in the server environment.'
    );
  }

  const { latitude, longitude, radiusMiles, propertyType } = parsed.body;
  const url = new URL(RENTCAST_URL);
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    radius: String(radiusMiles),
    propertyType,
    limit: String(MAX_RESULTS),
  }).toString();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response;

  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'X-Api-Key': apiKey,
      },
      signal: controller.signal,
    });
  } catch (error) {
    return jsonError(
      error.name === 'AbortError' ? 504 : 502,
      error.name === 'AbortError'
        ? 'RentCast took too long to respond. Please try again.'
        : 'RentCast could not be reached. Please try again.'
    );
  } finally {
    clearTimeout(timeout);
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'RentCast returned an unreadable response.');
  }

  if (!response.ok) {
    return jsonError(
      502,
      `RentCast returned an error (${response.status}). Check the server API key and account access.`
    );
  }
  if (!Array.isArray(data)) {
    return jsonError(502, 'RentCast returned incomplete rental listings.');
  }

  return {
    status: 200,
    body: data.map(mapListing),
  };
};

module.exports = handleRentalsRequest;
