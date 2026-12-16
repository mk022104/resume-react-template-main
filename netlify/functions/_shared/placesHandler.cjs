const OPENTRIPMAP_BASE_URL = 'https://api.opentripmap.com/0.1/en/places';
const SERPAPI_URL = 'https://serpapi.com/search.json';
const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';
const DEFAULT_RADIUS_MILES = 1;
const MIN_RADIUS_MILES = 1;
const MAX_RADIUS_MILES = 100;
const METERS_PER_MILE = 1609.344;
const OSM_MATCH_RADIUS_METERS = 120;
const OVERPASS_TIMEOUT_MS = 15000;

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

const requestOverpass = async (query) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
  let response;

  try {
    response = await fetch(OVERPASS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: query }).toString(),
      signal: controller.signal,
    });
  } catch (error) {
    return jsonError(
      502,
      error.name === 'AbortError'
        ? 'OpenStreetMap lookup timed out. Please try again.'
        : 'OpenStreetMap data could not be reached. Please try again.'
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    return jsonError(
      502,
      `OpenStreetMap lookup returned an error (${response.status}).`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'OpenStreetMap returned unreadable place data.');
  }

  if (!Array.isArray(data?.elements)) {
    return jsonError(502, 'OpenStreetMap returned incomplete place data.');
  }

  return { status: 200, body: data };
};

const getElementCoordinates = (element) => {
  const latitude = element.lat ?? element.center?.lat;
  const longitude = element.lon ?? element.center?.lon;
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { latitude, longitude }
    : null;
};

const getDistanceInMeters = (first, second) => {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(second.latitude - first.latitude);
  const longitudeDelta = radians(second.longitude - first.longitude);
  const latitude1 = radians(first.latitude);
  const latitude2 = radians(second.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitude1) *
      Math.cos(latitude2) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

const findOpenStreetMapPlace = (elements, name, coordinates) => {
  const normalizedName = name.trim().toLocaleLowerCase();
  const candidates = elements
    .map((element) => {
      const location = getElementCoordinates(element);
      const tags = element.tags || {};
      if (
        !location ||
        typeof tags.name !== 'string' ||
        tags.name.trim().toLocaleLowerCase() !== normalizedName
      ) {
        return null;
      }

      const completeness = [
        tags.opening_hours,
        tags.image,
        tags.wikimedia_commons,
      ].filter(Boolean).length;
      return {
        distance: getDistanceInMeters(coordinates, location),
        completeness,
        place: {
          type: element.type,
          id: element.id,
          name: tags.name,
          openingHours: tags.opening_hours || null,
          image: tags.image || null,
          wikimediaCommons: tags.wikimedia_commons || null,
        },
      };
    })
    .filter(Boolean)
    .sort(
      (first, second) =>
        second.completeness - first.completeness ||
        first.distance - second.distance
    );

  return candidates[0]?.place || null;
};

const getSerpApiFuelPrices = (result) => {
  const text = [
    result?.description,
    result?.snippet,
    result?.price,
    result?.rich_snippet?.top,
    result?.rich_snippet?.bottom,
    ...(result?.extensions || []),
  ]
    .filter((value) => typeof value === 'string')
    .join(' ');
  const prices = {};
  const grades = [
    ['diesel', /diesel[^$€£\d]{0,15}([$€£]?\s?\d+(?:\.\d{1,3})?)/i],
    ['regular', /(?:regular|unleaded)[^$€£\d]{0,15}([$€£]?\s?\d+(?:\.\d{1,3})?)/i],
    ['midgrade', /(?:mid[- ]?grade|plus)[^$€£\d]{0,15}([$€£]?\s?\d+(?:\.\d{1,3})?)/i],
    ['premium', /premium[^$€£\d]{0,15}([$€£]?\s?\d+(?:\.\d{1,3})?)/i],
    ['e85', /e85[^$€£\d]{0,15}([$€£]?\s?\d+(?:\.\d{1,3})?)/i],
    ['lpg', /(?:lpg|propane)[^$€£\d]{0,15}([$€£]?\s?\d+(?:\.\d{1,3})?)/i],
  ];
  grades.forEach(([grade, pattern]) => {
    const match = text.match(pattern);
    if (match) prices[grade] = match[1].replace(/\s+/g, '');
  });
  if (result?.price && !Object.keys(prices).length) prices.price = result.price;
  return prices;
};

const requestSerpApi = async (url, apiKey) => {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    return jsonError(502, 'Gas station search could not be reached. Please try again.');
  }
  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'Gas station search returned unreadable data.');
  }
  if (!response.ok || data?.error) {
    const message = typeof data?.error === 'string' ? data.error : `SerpApi returned an error (${response.status}).`;
    return jsonError(502, message.split(apiKey).join('[redacted]'));
  }
  return { status: 200, body: data };
};

const handlePlacesRequest = async ({ method, body }) => {
  if (method !== 'POST') {
    return jsonError(405, 'Method not allowed.');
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

  if (body.action === 'gasStations') {
    const { latitude, longitude } = body;
    const radiusMiles = body.radiusMiles ?? DEFAULT_RADIUS_MILES;
    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 ||
      longitude < -180 || longitude > 180 ||
      typeof radiusMiles !== 'number' ||
      !Number.isFinite(radiusMiles) ||
      radiusMiles < MIN_RADIUS_MILES || radiusMiles > MAX_RADIUS_MILES
    ) {
      return jsonError(400, 'Valid coordinates and a radius between 1 and 100 miles are required.');
    }

    const apiKey = process.env.SERPAPI_GAS_API_KEY;
    if (!apiKey) {
      return jsonError(
        503,
        'Gas stations are not configured. Set SERPAPI_GAS_API_KEY in your server environment.'
      );
    }
    const url = new URL(SERPAPI_URL);
    url.searchParams.set('engine', 'google');
    url.searchParams.set('q', 'gas stations gas prices diesel prices');
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('radius', String(Math.round(radiusMiles * METERS_PER_MILE)));
    url.searchParams.set('num', '20');
    url.searchParams.set('hl', 'en');
    url.searchParams.set('api_key', apiKey);
    const result = await requestSerpApi(url.toString(), apiKey);
    if (result.status !== 200) return result;
    return {
      status: 200,
      body: (result.body.local_results || result.body.local_map?.local_results || [])
        .map((station) => {
          const location = station.gps_coordinates;
          if (!Number.isFinite(location?.latitude) || !Number.isFinite(location?.longitude)) return null;
          return {
            xid: station.place_id || station.data_id || `serp-${station.position}`,
            name: station.title || 'Fuel station',
            address: station.address || null,
            latitude: location.latitude,
            longitude: location.longitude,
            distanceMeters: getDistanceInMeters(
              { latitude, longitude },
              location
            ),
            image: station.thumbnail || station.image || station.images?.[0]?.thumbnail || null,
            prices: getSerpApiFuelPrices(station),
            rating: station.rating || null,
            reviews: station.reviews || null,
            openState: station.open_state || null,
            hours: station.hours || null,
            phone: station.phone || null,
            website: station.links?.website || null,
            serpApiUrl: station.link || station.maps_link || (station.place_id
              ? `https://www.google.com/maps/search/?api=1&query=Google&query_place_id=${encodeURIComponent(station.place_id)}`
              : null),
          };
        })
        .filter((station) => station && station.distanceMeters <= radiusMiles * METERS_PER_MILE)
        .sort((first, second) => first.distanceMeters - second.distanceMeters),
    };
  }

  const apiKey = process.env.OPENTRIPMAP_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Places is not configured. Set OPENTRIPMAP_API_KEY in your server environment.'
    );
  }

  if (body.action === 'osmDetails') {
    const { latitude, longitude, name } = body;
    if (
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180 ||
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 200
    ) {
      return jsonError(
        400,
        'A place name and valid coordinates are required for OpenStreetMap details.'
      );
    }

    const escapedName = name
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query = [
      '[out:json][timeout:12];',
      `nwr(around:${OSM_MATCH_RADIUS_METERS},${latitude},${longitude})`,
      `["name"~${JSON.stringify(`^${escapedName}$`)},i];`,
      'out center tags;',
    ].join('');
    const result = await requestOverpass(query);
    if (result.status !== 200) return result;

    return {
      status: 200,
      body: {
        place: findOpenStreetMapPlace(
          result.body.elements,
          name,
          { latitude, longitude }
        ),
      },
    };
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
