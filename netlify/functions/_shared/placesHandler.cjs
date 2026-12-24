const OPENTRIPMAP_BASE_URL = 'https://api.opentripmap.com/0.1/en/places';
const SERPAPI_URL = 'https://serpapi.com/search.json';
const LATLNG_API_URL = 'https://api.latlng.work';
const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';
const DEFAULT_RADIUS_MILES = 1;
const MIN_RADIUS_MILES = 1;
const MAX_RADIUS_MILES = 100;
const METERS_PER_MILE = 1609.344;
const OSM_MATCH_RADIUS_METERS = 120;
const OVERPASS_TIMEOUT_MS = 15000;
const MOVIE_LANGUAGE_OPTIONS = new Set([
  'all',
  'English',
  'Spanish',
  'Hindi',
  'Telugu',
  'Tamil',
  'Malayalam',
  'Kannada',
  'Bengali',
  'Marathi',
  'Punjabi',
  'Korean',
  'Japanese',
  'Chinese',
  'French',
]);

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

const requestSerpApi = async (url, apiKey) => {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    console.error('SerpApi gas station request failed.');
    return jsonError(502, 'Gas station search could not be reached. Please try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'Gas station search returned unreadable data.');
  }

  if (!response.ok || data?.error) {
    const apiError = typeof data?.error === 'string' ? data.error : null;
    return jsonError(
      502,
      apiError?.split(apiKey).join('[redacted]') ||
        `Gas station search returned an error (${response.status}).`
    );
  }
  return { status: 200, body: data };
};

const requestLatLng = async (url, apiKey) => {
  let response;
  try {
    response = await fetch(url, { headers: { 'X-Api-Key': apiKey } });
  } catch (error) {
    return jsonError(502, 'LatLng Places could not be reached. Please try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    return jsonError(502, 'LatLng Places returned unreadable data.');
  }

  if (!response.ok) {
    return jsonError(502, data?.error || `LatLng Places returned an error (${response.status}).`);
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

const getSearchZoom = (radiusMiles) =>
  radiusMiles <= 1 ? 14 : radiusMiles <= 10 ? 12 : radiusMiles <= 30 ? 10 : 8;

const getSerpApiFuelPrices = (station) => {
  const gasPrices = Array.isArray(station.gas_prices)
    ? station.gas_prices
    : [];
  return gasPrices.reduce((prices, item) => {
    if (!item || typeof item !== 'object' || !item.price) return prices;
    const label = String(item.name || '').toLowerCase();
    const grade = label.includes('diesel')
      ? 'diesel'
      : label.includes('mid')
        ? 'midgrade'
        : label.includes('premium')
          ? 'premium'
          : label.includes('e85')
            ? 'e85'
            : label.includes('lpg') || label.includes('propane')
              ? 'lpg'
              : label.includes('regular') || label.includes('unleaded')
                ? 'regular'
                : label || 'other';
    prices[grade] = item.price;
    return prices;
  }, {});
};

const getSerpApiFuelStation = (station, origin) => {
  const location = station.gps_coordinates;
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const coordinates = { latitude, longitude };
  return {
    xid: `serpapi-${station.place_id || `${latitude}-${longitude}`}`,
    name: station.title || 'Fuel station',
    brand: station.service_options?.brand || station.title || null,
    address: station.address || null,
    latitude,
    longitude,
    distanceMeters: getDistanceInMeters(origin, coordinates),
    rating: Number.isFinite(Number(station.rating)) ? Number(station.rating) : null,
    reviewCount: Number.isFinite(Number(station.reviews)) ? Number(station.reviews) : null,
    imageUrl: station.thumbnail || station.image || null,
    prices: getSerpApiFuelPrices(station),
    priceUpdated: station.gas_prices?.[0]?.last_updated || null,
    openNow: station.hours?.open_now ?? null,
    googleMapsUrl: station.link || null,
    phone: station.phone || null,
  };
};

const getSerpApiGroceryStore = (store, origin, query) => {
  const location = store.gps_coordinates;
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return {
    xid: `serpapi-grocery-${store.place_id || `${latitude}-${longitude}`}`,
    name: store.title || query,
    category: query,
    address: store.address || null,
    latitude,
    longitude,
    distanceMeters: getDistanceInMeters(origin, { latitude, longitude }),
    rating: Number.isFinite(Number(store.rating)) ? Number(store.rating) : null,
    reviewCount: Number.isFinite(Number(store.reviews)) ? Number(store.reviews) : null,
    imageUrl: store.thumbnail || store.image || null,
    googleMapsUrl: store.link || null,
    phone: store.phone || null,
    openNow: store.hours?.open_now ?? null,
  };
};

const getLatLngMovieTheater = (place, origin) => {
  const latitude = Number(place?.lat);
  const longitude = Number(place?.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !place?.name) return null;
  const officialWebsite =
    place.website ||
    place.website_url ||
    place.properties?.website ||
    place.properties?.website_url ||
    place.links?.website ||
    null;
  return {
    id: `latlng-theater-${latitude}-${longitude}`,
    name: place.name,
    category: place.category || 'movie_theater',
    latitude,
    longitude,
    distanceMeters: Number.isFinite(Number(place.distance_m))
      ? Number(place.distance_m)
      : getDistanceInMeters(origin, { latitude, longitude }),
    address: place.address || place.properties?.address || null,
    phone: place.phone || place.properties?.phone || null,
    website: officialWebsite || `https://www.google.com/search?q=${encodeURIComponent(`${place.name} official website`)}`,
    websiteIsSearch: !officialWebsite,
    mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`,
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${latitude},${longitude}`)}`,
  };
};

const getMovieReleaseDate = (movie, day) =>
  movie?.release_date || movie?.releaseDate || movie?.release ||
  (Array.isArray(movie?.extensions)
    ? movie.extensions.find((extension) => /release/i.test(String(extension)))
    : null) || day?.date || day?.day || null;

const getSerpApiMovieResults = (data, language) => {
  const showtimes = Array.isArray(data?.showtimes) ? data.showtimes : [];
  const results = [];

  showtimes.forEach((day) => {
    const dateLabel = day?.date || day?.day || null;
    if (Array.isArray(day?.movies)) {
      day.movies.forEach((movie) => {
        const showings = Array.isArray(movie?.showing) ? movie.showing : [];
        showings.forEach((showing) => {
          results.push({
            id: `movie-${results.length}`,
            title: movie.name || 'Movie showing',
            language,
            releaseDate: getMovieReleaseDate(movie, day),
            dateLabel,
            theater: null,
            address: null,
            theaterLink: null,
            movieLink: movie.link || null,
            format: showing.type || 'Standard',
            times: Array.isArray(showing.time) ? showing.time : [],
            bookingUrl: movie.link || null,
          });
        });
      });
    }

    if (Array.isArray(day?.theaters)) {
      day.theaters.forEach((theater) => {
        const showings = Array.isArray(theater?.showing) ? theater.showing : [];
        showings.forEach((showing) => {
          results.push({
            id: `movie-${results.length}`,
            title: showing.movie || theater.movie || 'Movies showing',
            language,
            releaseDate: getMovieReleaseDate(showing, day),
            dateLabel,
            theater: theater.name || 'Nearby theater',
            address: theater.address || null,
            theaterLink: theater.link || null,
            movieLink: showing.link || null,
            format: showing.type || 'Standard',
            times: Array.isArray(showing.time) ? showing.time : [],
            bookingUrl: showing.link || theater.link || null,
          });
        });
      });
    }
  });

  const movieMetadata = [
    ...(Array.isArray(data?.movies) ? data.movies : []),
    ...(Array.isArray(data?.movie_results) ? data.movie_results : []),
    ...(Array.isArray(data?.knowledge_graph?.movies) ? data.knowledge_graph.movies : []),
  ];
  movieMetadata.forEach((movie) => {
    if (!movie?.name || results.some((result) => result.title === movie.name)) return;
    results.push({
      id: `movie-${results.length}`,
      title: movie.name,
      language,
      releaseDate: getMovieReleaseDate(movie, null),
      dateLabel: null,
      theater: null,
      address: null,
      theaterLink: null,
      movieLink: movie.link || null,
      format: null,
      times: [],
      bookingUrl: movie.link || null,
    });
  });

  return results;
};

const formatMovieDateForSearch = (date) => {
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  return parsedDate.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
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
    const apiKey = process.env.SERPAPI_GAS_API_KEY;
    if (!apiKey) {
      return jsonError(
        503,
        'Gas stations are not configured. Set SERPAPI_GAS_API_KEY in the server environment.'
      );
    }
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

    const url = new URL(SERPAPI_URL);
    url.searchParams.set('engine', 'google_maps');
    url.searchParams.set('type', 'search');
    url.searchParams.set('device', 'desktop');
    url.searchParams.set('radius', String(Math.round(radiusMiles)));
    url.searchParams.set('q', 'gas stations');
    url.searchParams.set(
      'll',
      `@${latitude},${longitude},${getSearchZoom(radiusMiles)}z`
    );
    url.searchParams.set('api_key', apiKey);
    const result = await requestSerpApi(url.toString(), apiKey);
    if (result.status !== 200) return result;
    return {
      status: 200,
      body: (Array.isArray(result.body.local_results) ? result.body.local_results : [])
        .map((station) => getSerpApiFuelStation(station, { latitude, longitude }))
        .filter(Boolean)
        .filter((station) => station.distanceMeters <= radiusMiles * METERS_PER_MILE)
        .sort((first, second) => first.distanceMeters - second.distanceMeters),
    };
  }

  if (body.action === 'groceryStores') {
    const apiKey = process.env.SERPAPI_GAS_API_KEY;
    if (!apiKey) {
      return jsonError(
        503,
        'Grocery stores are not configured. Set SERPAPI_GAS_API_KEY in the server environment.'
      );
    }
    const { latitude, longitude } = body;
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const radiusMiles = body.radiusMiles ?? DEFAULT_RADIUS_MILES;
    if (
      typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
      !query || query.length > 100 || typeof radiusMiles !== 'number' ||
      !Number.isFinite(radiusMiles) || radiusMiles < MIN_RADIUS_MILES ||
      radiusMiles > MAX_RADIUS_MILES
    ) {
      return jsonError(400, 'A grocery category, valid coordinates, and a radius between 1 and 100 miles are required.');
    }

    const url = new URL(SERPAPI_URL);
    url.searchParams.set('engine', 'google_maps');
    url.searchParams.set('type', 'search');
    url.searchParams.set('device', 'desktop');
    url.searchParams.set('radius', String(Math.round(radiusMiles)));
    url.searchParams.set('q', query);
    url.searchParams.set('ll', `@${latitude},${longitude},${getSearchZoom(radiusMiles)}z`);
    url.searchParams.set('api_key', apiKey);
    const result = await requestSerpApi(url.toString(), apiKey);
    if (result.status !== 200) return result;
    return {
      status: 200,
      body: (Array.isArray(result.body.local_results) ? result.body.local_results : [])
        .map((store) => getSerpApiGroceryStore(store, { latitude, longitude }, query))
        .filter(Boolean)
        .filter((store) => store.distanceMeters <= radiusMiles * METERS_PER_MILE)
        .sort((first, second) => first.distanceMeters - second.distanceMeters),
    };
  }

  if (body.action === 'movies') {
    const apiKey = process.env.SERPAPI_MOVIES_API_KEY || process.env.SERPAPI_GAS_API_KEY;
    if (!apiKey) {
      return jsonError(
        503,
        'Movie showtimes are not configured. Set SERPAPI_MOVIES_API_KEY in the server environment.'
      );
    }
    const { latitude, longitude } = body;
    const language = typeof body.language === 'string' ? body.language.trim() : 'all';
    const date = typeof body.date === 'string' ? body.date.trim() : '';
    const radiusMiles = body.radiusMiles ?? DEFAULT_RADIUS_MILES;
    const today = new Date().toISOString().slice(0, 10);
    const requestedDate = new Date(`${date}T00:00:00.000Z`);
    const isValidFutureDate =
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      !Number.isNaN(requestedDate.getTime()) &&
      requestedDate.toISOString().slice(0, 10) === date &&
      // The browser enforces tomorrow-or-later in the date input. Allow the
      // server's UTC date as well because a user's local tomorrow can already
      // be today's date in UTC.
      date >= today;
    if (
      typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
      !MOVIE_LANGUAGE_OPTIONS.has(language) || !isValidFutureDate ||
      typeof radiusMiles !== 'number' ||
      !Number.isFinite(radiusMiles) || radiusMiles < MIN_RADIUS_MILES ||
      radiusMiles > MAX_RADIUS_MILES
    ) {
      return jsonError(400, 'A supported movie language, a future date, valid coordinates, and a radius between 1 and 100 miles are required.');
    }

    const languagePrefix = language === 'all' ? '' : `${language} `;
    const readableDate = formatMovieDateForSearch(date);
    const queries = [
      `${languagePrefix}movies in theaters ${readableDate}`,
      `${languagePrefix}movie showtimes ${readableDate}`,
      `${languagePrefix}movies releasing ${readableDate}`,
    ];
    let result;
    let query = queries[0];
    let movieResults = [];
    for (const candidateQuery of queries) {
      const url = new URL(SERPAPI_URL);
      url.searchParams.set('engine', 'google');
      url.searchParams.set('q', candidateQuery);
      url.searchParams.set('ll', `@${latitude},${longitude},${getSearchZoom(radiusMiles)}z`);
      url.searchParams.set('hl', 'en');
      url.searchParams.set('api_key', apiKey);
      result = await requestSerpApi(url.toString(), apiKey);
      if (result.status !== 200) return result;
      query = candidateQuery;
      movieResults = getSerpApiMovieResults(result.body, language);
      if (movieResults.length) break;
    }
    return {
      status: 200,
      body: {
        language,
        query,
        requestedDate: date,
        results: movieResults,
      },
    };
  }

  if (body.action === 'movieTheaters') {
    const apiKey = process.env.LATLNG_API_KEY;
    if (!apiKey) {
      return jsonError(
        503,
        'Nearby theaters are not configured. Set LATLNG_API_KEY in the server environment.'
      );
    }
    const { latitude, longitude } = body;
    const radiusMiles = body.radiusMiles ?? DEFAULT_RADIUS_MILES;
    if (
      typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
      typeof radiusMiles !== 'number' || !Number.isFinite(radiusMiles) ||
      radiusMiles < MIN_RADIUS_MILES || radiusMiles > MAX_RADIUS_MILES
    ) {
      return jsonError(400, 'Valid coordinates and a radius between 1 and 100 miles are required for nearby theaters.');
    }

    const url = new URL('/v1/places/nearby', LATLNG_API_URL);
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('radius', String(Math.round(radiusMiles * METERS_PER_MILE)));
    url.searchParams.set('category', 'movie_theater');
    url.searchParams.set('limit', '100');
    const result = await requestLatLng(url.toString(), apiKey);
    if (result.status !== 200) return result;
    return {
      status: 200,
      body: (Array.isArray(result.body?.places) ? result.body.places : [])
        .map((place) => getLatLngMovieTheater(place, { latitude, longitude }))
        .filter(Boolean)
        .filter((theater) => theater.distanceMeters <= radiusMiles * METERS_PER_MILE)
        .sort((first, second) => first.distanceMeters - second.distanceMeters),
    };
  }

  if (body.action === 'geocode') {
    const apiKey = process.env.LATLNG_API_KEY;
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!apiKey) return jsonError(503, 'Address search is not configured. Set LATLNG_API_KEY in the server environment.');
    if (!query || query.length > 200) return jsonError(400, 'A valid address or place name is required.');

    const url = new URL('/api', LATLNG_API_URL);
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '5');
    const result = await requestLatLng(url.toString(), apiKey);
    if (result.status !== 200) return result;
    return {
      status: 200,
      body: (Array.isArray(result.body?.features) ? result.body.features : [])
        .map((feature) => ({
          name: feature.properties?.name || query,
          label: [feature.properties?.name, feature.properties?.state, feature.properties?.country].filter(Boolean).join(', '),
          latitude: Number(feature.geometry?.coordinates?.[1]),
          longitude: Number(feature.geometry?.coordinates?.[0]),
        }))
        .filter((place) => Number.isFinite(place.latitude) && Number.isFinite(place.longitude)),
    };
  }

  const apiKey = process.env.OPENTRIPMAP_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Places is not configured. Set OPENTRIPMAP_API_KEY in the server environment.'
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
