const OPENTRIPMAP_BASE_URL = 'https://api.opentripmap.com/0.1/en/places';
const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';
const DEFAULT_RADIUS_MILES = 1;
const MIN_RADIUS_MILES = 1;
const MAX_RADIUS_MILES = 100;
const METERS_PER_MILE = 1609.344;
const OSM_MATCH_RADIUS_METERS = 120;
const OVERPASS_TIMEOUT_MS = 15000;
const FUEL_PRICE_TAGS = {
  diesel: ['fuel:diesel:price', 'price:diesel', 'diesel:price'],
  regular: [
    'fuel:octane_87:price',
    'fuel:octane_91:price',
    'fuel:octane_95:price',
    'fuel:regular:price',
    'price:regular',
  ],
  premium: ['fuel:octane_98:price', 'fuel:premium:price', 'price:premium'],
  midgrade: ['fuel:octane_89:price', 'fuel:midgrade:price', 'price:midgrade'],
  e85: ['fuel:e85:price', 'price:e85'],
  lpg: ['fuel:lpg:price', 'price:lpg'],
};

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

const getFuelPrices = (tags) =>
  Object.entries(FUEL_PRICE_TAGS).reduce((prices, [grade, keys]) => {
    const key = keys.find((candidate) => typeof tags[candidate] === 'string');
    if (key) prices[grade] = tags[key];
    return prices;
  }, {});

const getFuelStation = (element, origin) => {
  const location = getElementCoordinates(element);
  if (!location) return null;
  const tags = element.tags || {};
  const prices = getFuelPrices(tags);
  return {
    xid: `osm-${element.type}-${element.id}`,
    type: element.type,
    id: element.id,
    name: tags.name || tags.brand || tags.operator || 'Fuel station',
    brand: tags.brand || null,
    operator: tags.operator || null,
    address: [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']]
      .filter(Boolean)
      .join(' ') || null,
    latitude: location.latitude,
    longitude: location.longitude,
    distanceMeters: getDistanceInMeters(origin, location),
    openingHours: tags.opening_hours || null,
    prices,
    priceUpdated: tags['fuel:price:date'] || tags['price:date'] || null,
    osmUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
  };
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

    const query = [
      '[out:json][timeout:12];',
      `nwr(around:${Math.round(radiusMiles * METERS_PER_MILE)},${latitude},${longitude})["amenity"="fuel"];`,
      'out center tags;',
    ].join('');
    const result = await requestOverpass(query);
    if (result.status !== 200) return result;
    return {
      status: 200,
      body: result.body.elements
        .map((element) => getFuelStation(element, { latitude, longitude }))
        .filter(Boolean)
        .sort((first, second) => first.distanceMeters - second.distanceMeters),
    };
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
