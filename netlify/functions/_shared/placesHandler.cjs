const OPENTRIPMAP_BASE_URL = 'https://api.opentripmap.com/0.1/en/places';
const DEFAULT_RADIUS_MILES = 100;
const MIN_RADIUS_MILES = 100;
const MAX_RADIUS_MILES = 500;
const METERS_PER_MILE = 1609.344;

const jsonError = (status, error) => ({ status, body: { error } });

const getRate = (place) => {
  const rate = Number.parseInt(place.rate, 10);
  return Number.isFinite(rate) ? rate : 0;
};

const comparePlaces = (first, second) =>
  getRate(second) - getRate(first) ||
  (Number.isFinite(first.dist) ? first.dist : Infinity) -
    (Number.isFinite(second.dist) ? second.dist : Infinity);

const requestOpenTripMap = async (url, apiKey) => {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    console.error('OpenTripMap request failed.');
    return jsonError(502, 'OpenTripMap could not be reached. Please try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    console.error('OpenTripMap returned invalid JSON.');
    return jsonError(502, 'OpenTripMap returned an unreadable response.');
  }

  if (!response.ok) {
    const apiError =
      typeof data?.error === 'string' ? data.error : data?.error?.message;
    const safeError = apiError?.split(apiKey).join('[redacted]');
    return jsonError(
      502,
      safeError || `OpenTripMap returned an error (${response.status}).`
    );
  }

  return { status: 200, body: data };
};

const handlePlacesRequest = async ({ method, body }) => {
  if (method !== 'POST') {
    return jsonError(405, 'Method not allowed.');
  }

  const apiKey = process.env.OPENTRIPMAP_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Places is not configured. Set OPENTRIPMAP_API_KEY in your server environment.'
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

  if (body.action === 'nearby') {
    const { latitude, longitude } = body;
    const radiusMiles = body.radiusMiles ?? DEFAULT_RADIUS_MILES;
    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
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

    const url = new URL(`${OPENTRIPMAP_BASE_URL}/radius`);
    url.searchParams.set(
      'radius',
      String(Math.round(radiusMiles * METERS_PER_MILE))
    );
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('kinds', 'interesting_places');
    url.searchParams.set('format', 'json');
    url.searchParams.set('apikey', apiKey);

    const result = await requestOpenTripMap(url.toString(), apiKey);
    if (result.status !== 200 || !Array.isArray(result.body)) {
      return result;
    }

    return {
      ...result,
      body: [...result.body].sort(comparePlaces),
    };
  }

  if (body.action === 'details') {
    if (
      typeof body.xid !== 'string' ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(body.xid)
    ) {
      return jsonError(400, 'A valid OpenTripMap place ID is required.');
    }

    const url = new URL(
      `${OPENTRIPMAP_BASE_URL}/xid/${encodeURIComponent(body.xid)}`
    );
    url.searchParams.set('apikey', apiKey);
    return requestOpenTripMap(url.toString(), apiKey);
  }

  return jsonError(400, 'A supported Places action is required.');
};

module.exports = handlePlacesRequest;
