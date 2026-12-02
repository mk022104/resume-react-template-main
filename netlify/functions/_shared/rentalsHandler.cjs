const LISTINGRAIL_URL = 'https://listingrail.com/v1/listings/search';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';
const GEOCODE_TIMEOUT_MS = 8000;
const LISTING_TIMEOUT_MS = 30000;
const MAX_RESULTS = 20;
const RENTAL_SOURCES = {
  'zillow-rentals': ['US'],
  realtor: ['US'],
  'redfin-rentals': ['US'],
  zumper: ['US'],
  padmapper: ['US', 'CA'],
  'apartments-com': ['US'],
  rightmove: ['GB'],
  zoopla: ['GB'],
  idealista: ['ES', 'IT', 'PT'],
  immobiliare: ['IT'],
  immobilienscout24: ['DE'],
  kleinanzeigen: ['DE'],
  fotocasa: ['ES'],
  funda: ['NL'],
  leboncoin: ['FR'],
  daft: ['IE'],
  otodom: ['PL'],
  imovirtual: ['PT'],
  bayut: ['AE'],
  propertyfinder: ['AE'],
};

const jsonError = (status, error, extra = {}) => ({
  status,
  body: { error, ...extra },
});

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
  if (
    typeof body.latitude !== 'number' ||
    !Number.isFinite(body.latitude) ||
    body.latitude < -90 ||
    body.latitude > 90 ||
    typeof body.longitude !== 'number' ||
    !Number.isFinite(body.longitude) ||
    body.longitude < -180 ||
    body.longitude > 180
  ) {
    return 'Enter a valid latitude and longitude.';
  }
  if (!Object.prototype.hasOwnProperty.call(RENTAL_SOURCES, body.source)) {
    return 'Choose a supported ListingRail rental source.';
  }
  return null;
};

const fetchJson = async (url, options, timeoutMs, serviceName) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    let data;
    try {
      data = await response.json();
    } catch (error) {
      return {
        error: `${serviceName} returned an unreadable response.`,
        status: 502,
      };
    }
    return { response, data };
  } catch (error) {
    return {
      error:
        error.name === 'AbortError'
          ? `${serviceName} took too long to respond. Please try again.`
          : `${serviceName} could not be reached. Please try again.`,
      status: error.name === 'AbortError' ? 504 : 502,
    };
  } finally {
    clearTimeout(timeout);
  }
};

const getLocationName = (address, countryCode) => {
  const locality =
    address.city ||
    address.town ||
    address.village ||
    address.municipality ||
    address.hamlet ||
    address.county;
  const regionCode =
    address['ISO3166-2-lvl4']?.replace(`${countryCode}-`, '') ||
    address.state_code ||
    address.province_code;

  if (countryCode === 'US' && /^\d{5}(?:-\d{4})?$/.test(address.postcode || '')) {
    return address.postcode.slice(0, 5);
  }
  if (
    countryCode === 'GB' &&
    typeof address.postcode === 'string' &&
    address.postcode.trim()
  ) {
    return address.postcode.trim();
  }
  if (
    (countryCode === 'US' || countryCode === 'CA') &&
    locality &&
    (regionCode || address.state)
  ) {
    return `${locality}, ${regionCode || address.state}`;
  }
  return locality || address.postcode || '';
};

const resolveSearchLocation = async (latitude, longitude) => {
  const url = new URL(NOMINATIM_URL);
  url.search = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    lat: String(latitude),
    lon: String(longitude),
    zoom: '10',
  }).toString();
  const result = await fetchJson(
    url,
    {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'en',
        'User-Agent': 'MadhukarGangaPortfolio/1.0',
      },
    },
    GEOCODE_TIMEOUT_MS,
    'OpenStreetMap location lookup'
  );
  if (result.error) return { error: result.error, status: result.status };

  const address = result.data?.address;
  const countryCode = address?.country_code?.toUpperCase();
  const location = address ? getLocationName(address, countryCode) : '';
  if (!location || !countryCode) {
    return {
      error: 'The browser location could not be resolved to a searchable city or postal code.',
      status: 502,
    };
  }
  return { location, countryCode };
};

const mapListing = (listing) => {
  if (!listing || typeof listing !== 'object' || Array.isArray(listing)) {
    return null;
  }
  const url =
    typeof listing.url === 'string' && listing.url.startsWith('https://')
      ? listing.url
      : '';
  const photo = Array.isArray(listing.photos)
    ? listing.photos.find(
        (value) => typeof value === 'string' && value.startsWith('https://')
      ) || ''
    : '';

  return {
    id:
      (typeof listing.id === 'string' && listing.id) ||
      url ||
      `${listing.source || 'listing'}:${listing.address || listing.title || 'item'}`,
    url,
    source: listing.source || '',
    title: listing.title || '',
    address: listing.address || '',
    city: listing.city || '',
    region: listing.region || '',
    postalCode: listing.postal_code || '',
    country: listing.country || '',
    latitude: Number.isFinite(listing.lat) ? listing.lat : null,
    longitude: Number.isFinite(listing.lng) ? listing.lng : null,
    price: Number.isFinite(listing.price) ? listing.price : null,
    currency: listing.currency || '',
    pricePeriod: listing.price_period || '',
    bedrooms: Number.isFinite(listing.beds) ? listing.beds : null,
    bathrooms: Number.isFinite(listing.baths) ? listing.baths : null,
    area: Number.isFinite(listing.area) ? listing.area : null,
    areaUnit: listing.area_unit || '',
    propertyType: listing.property_type || '',
    listedDate: listing.listed_at || '',
    photo,
  };
};

const getProviderError = (response, data) => {
  if (response.status === 401) {
    return {
      status: 503,
      error:
        'ListingRail rejected LISTINGRAIL_API_KEY. Check the key in the server environment.',
    };
  }
  if (response.status === 402) {
    const detail = data.detail || data;
    return {
      status: 402,
      error:
        detail.message ||
        data.message ||
        'ListingRail has no remaining credits for this search.',
      buyUrl: detail.buy_url || data.buy_url || detail.topup_url || data.topup_url,
      upgradeUrl: detail.upgrade_url || data.upgrade_url,
    };
  }
  if (response.status === 502) {
    return {
      status: 502,
      error:
        'The selected rental portal could not be reached. ListingRail did not charge credits; try again shortly.',
    };
  }
  const detail = data.detail;
  const providerMessage =
    typeof detail === 'string'
      ? detail
      : typeof detail?.message === 'string'
        ? detail.message
        : '';
  return {
    status: response.status >= 400 && response.status < 500 ? 400 : 502,
    error:
      providerMessage ||
      `ListingRail returned an error (${response.status}). Check the source and location.`,
  };
};

const handleRentalsRequest = async ({ method, body }) => {
  if (method !== 'POST') {
    return jsonError(405, 'Method not allowed.');
  }

  const parsed = parseBody(body);
  if (parsed.error) return jsonError(400, parsed.error);
  const validationError = validateSearch(parsed.body);
  if (validationError) return jsonError(400, validationError);

  const apiKey = process.env.LISTINGRAIL_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Rentals are not configured. Set LISTINGRAIL_API_KEY in the server environment.'
    );
  }

  const { latitude, longitude, source } = parsed.body;
  const locationResult = await resolveSearchLocation(latitude, longitude);
  if (locationResult.error) {
    return jsonError(locationResult.status, locationResult.error);
  }

  if (!RENTAL_SOURCES[source].includes(locationResult.countryCode)) {
    return jsonError(
      400,
      `The ${source} source does not cover this location. Choose a source that supports ${locationResult.countryCode}.`
    );
  }

  const result = await fetchJson(
    LISTINGRAIL_URL,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source,
        location: locationResult.location,
        type: 'rent',
        limit: MAX_RESULTS,
      }),
    },
    LISTING_TIMEOUT_MS,
    'ListingRail'
  );
  if (result.error) return jsonError(result.status, result.error);

  if (!result.response.ok) {
    const providerError = getProviderError(result.response, result.data);
    return jsonError(providerError.status, providerError.error, {
      buyUrl: providerError.buyUrl,
      upgradeUrl: providerError.upgradeUrl,
    });
  }
  if (!Array.isArray(result.data?.listings)) {
    return jsonError(502, 'ListingRail returned incomplete rental listings.');
  }

  return {
    status: 200,
    body: {
      listings: result.data.listings.map(mapListing).filter(Boolean),
      source,
      location: locationResult.location,
      countryCode: locationResult.countryCode,
      creditsRemaining: Number.isFinite(result.data.credits_remaining)
        ? result.data.credits_remaining
        : null,
      notice: typeof result.data.notice === 'string' ? result.data.notice : '',
    },
  };
};

module.exports = handleRentalsRequest;
