const TOMTOM_ROUTING_URL = 'https://api.tomtom.com/maps/orbis/routing/calculateRoute';

const jsonError = (status, error) => ({ status, body: { error } });

const isCoordinate = (value, minimum, maximum) =>
  typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;

const isValidLocation = (location) =>
  location &&
  isCoordinate(location.latitude, -90, 90) &&
  isCoordinate(location.longitude, -180, 180);

const formatRoute = (route) => {
  const summary = route?.summary || {};
  return {
    distanceMeters: Number.isFinite(summary.lengthInMeters)
      ? summary.lengthInMeters
      : null,
    travelTimeSeconds: Number.isFinite(summary.travelTimeInSeconds)
      ? summary.travelTimeInSeconds
      : null,
    trafficDelaySeconds: Number.isFinite(summary.trafficDelayInSeconds)
      ? summary.trafficDelayInSeconds
      : 0,
  };
};

const handleRestaurantRouteRequest = async ({ method, body }) => {
  if (method !== 'POST') return jsonError(405, 'Method not allowed.');

  const apiKey = process.env.TOMTOM_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Directions are not configured. Set TOMTOM_API_KEY in your server environment.'
    );
  }

  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (error) {
      return jsonError(400, 'Request body must be valid JSON.');
    }
  }

  const { origin, destination } = body || {};
  if (!isValidLocation(origin) || !isValidLocation(destination)) {
    return jsonError(400, 'Valid origin and destination coordinates are required.');
  }

  const routePath = `${origin.latitude},${origin.longitude}:${destination.latitude},${destination.longitude}`;
  const url = new URL(`${TOMTOM_ROUTING_URL}/${routePath}/json`);
  url.searchParams.set('apiVersion', '2');
  url.searchParams.set('key', apiKey);
  // Orbis v2 uses `fast`; `fastest` belongs to the legacy Routing API.
  url.searchParams.set('routeType', 'fast');
  url.searchParams.set('traffic', 'true');

  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    return jsonError(502, 'TomTom directions could not be reached. Please try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'TomTom returned an unreadable directions response.');
  }

  if (!response.ok || !Array.isArray(data?.routes) || !data.routes[0]) {
    return jsonError(
      502,
      data?.detailedError?.message || data?.error?.description || `TomTom returned an error (${response.status}).`
    );
  }

  return { status: 200, body: formatRoute(data.routes[0]) };
};

module.exports = handleRestaurantRouteRequest;
