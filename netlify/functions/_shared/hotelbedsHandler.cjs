const crypto = require('crypto');

const MILES_TO_KM = 1.609344;
const DEFAULT_RADIUS_MILES = 10;
const MAX_RESULTS = 10;
const MAX_OFFSET = 1000;

const getHotelbedsBaseUrl = () => {
  if (process.env.HOTELBEDS_BASE_URL) return process.env.HOTELBEDS_BASE_URL.replace(/\/$/, '');
  const environment = String(process.env.HOTELBEDS_ENVIRONMENT || 'test').toLowerCase();
  return ['production', 'live'].includes(environment)
    ? 'https://api.hotelbeds.com'
    : 'https://api.test.hotelbeds.com';
};

const jsonError = (status, error) => ({ status, body: { error } });

const numberInRange = (value, min, max) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
};

const createSignature = (apiKey, secret) =>
  crypto
    .createHash('sha256')
    .update(`${apiKey}${secret}${Math.floor(Date.now() / 1000)}`)
    .digest('hex');

const geocodeWithTomTom = async (query, signal, apiKey) => {
  const url = new URL('https://api.tomtom.com/search/2/geocode');
  url.searchParams.set('query', query);
  url.searchParams.set('limit', '1');
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('key', apiKey);
  const response = await fetch(url, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`TomTom geocoding returned ${response.status}.`);
  const result = data?.results?.[0];
  const position = result?.position;
  const latitude = numberInRange(position?.lat, -90, 90);
  const longitude = numberInRange(position?.lon, -180, 180);
  if (latitude === null || longitude === null) {
    throw new Error('TomTom returned no usable coordinates.');
  }
  return {
    latitude,
    longitude,
    address: result.address?.freeformAddress || query,
  };
};

const geocodeWithOpenMeteo = async (query, signal) => {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', query);
  url.searchParams.set('count', '1');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  const response = await fetch(url, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Open-Meteo geocoding returned ${response.status}.`);
  const result = data?.results?.[0];
  const latitude = numberInRange(result?.latitude, -90, 90);
  const longitude = numberInRange(result?.longitude, -180, 180);
  if (latitude === null || longitude === null) {
    throw new Error('Open-Meteo returned no usable coordinates.');
  }
  return {
    latitude,
    longitude,
    address: [result.name, result.admin1, result.country].filter(Boolean).join(', ') || query,
  };
};

const geocodeWithNominatim = async (query, signal) => {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  const response = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'portfolio-hotel-search/1.0',
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Nominatim geocoding returned ${response.status}.`);
  const result = data?.[0];
  const latitude = numberInRange(result?.lat, -90, 90);
  const longitude = numberInRange(result?.lon, -180, 180);
  if (latitude === null || longitude === null) {
    throw new Error('Nominatim returned no usable coordinates.');
  }
  return {
    latitude,
    longitude,
    address: result.display_name || query,
  };
};

const geocodeAddress = async (query, signal) => {
  const errors = [];
  const tomtomKey = process.env.TOMTOM_API_KEY;
  if (tomtomKey) {
    try {
      return await geocodeWithTomTom(query, signal, tomtomKey);
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      errors.push(error);
    }
  }

  try {
    return await geocodeWithNominatim(query, signal);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    errors.push(error);
  }

  try {
    return await geocodeWithOpenMeteo(query, signal);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    errors.push(error);
  }

  const noCoordinates = errors.some((error) => /no usable coordinates/i.test(error.message));
  throw new Error(
    noCoordinates
      ? 'The address service returned no usable coordinates.'
      : 'The address service could not be reached. Try browser location or include a city and country.'
  );
};

const getCoordinates = async (body, signal) => {
  const latitude = numberInRange(body?.latitude, -90, 90);
  const longitude = numberInRange(body?.longitude, -180, 180);
  if (latitude !== null && longitude !== null) {
    return { latitude, longitude, address: body?.address || '' };
  }
  const query = typeof body?.location === 'string' ? body.location.trim() : '';
  if (!query) throw new Error('Provide browser coordinates or a worldwide address.');
  return geocodeAddress(query, signal);
};

const getHotelList = (data) => {
  const hotels = data?.hotels;
  if (Array.isArray(hotels)) return hotels;
  if (Array.isArray(hotels?.hotels)) return hotels.hotels;
  if (Array.isArray(data?.results)) return data.results;
  return [];
};

const normalizeHotel = (hotel) => {
  const coordinates = hotel?.coordinates || hotel?.geolocation || {};
  const rooms = Array.isArray(hotel?.rooms) ? hotel.rooms : [];
  const firstRoom = rooms[0];
  const firstRate = firstRoom?.rates?.[0] || firstRoom?.rates?.[0]?.rate || {};
  const name =
    typeof hotel?.name === 'string'
      ? hotel.name
      : hotel?.name?.content || hotel?.hotelName || 'Hotel name unavailable';
  const address =
    typeof hotel?.address === 'string'
      ? hotel.address
      : hotel?.address?.content || hotel?.city || '';
  return {
    ...hotel,
    hotel_id: String(hotel?.code || hotel?.hotelCode || hotel?.hotel_id || hotel?.id || ''),
    name,
    address,
    latitude: Number(coordinates?.latitude),
    longitude: Number(coordinates?.longitude),
    star_rating: hotel?.categoryCode || hotel?.category || hotel?.stars,
    nightly_price: hotel?.minRate || firstRate?.net || firstRate?.sellingRate || null,
    currency: hotel?.currency || firstRate?.currency || '',
    rooms,
    offers: hotel?.offers || firstRoom?.rates || [],
  };
};

const handleHotelbedsRequest = async ({ method, body, signal }) => {
  if (method !== 'POST') return jsonError(405, 'Method not allowed.');

  const apiKey = process.env.HOTELBEDS_API_KEY;
  const secret = process.env.HOTELBEDS_API_SECRET;
  if (!apiKey || !secret) {
    return jsonError(
      503,
      'Hotels are not configured. Set HOTELBEDS_API_KEY and HOTELBEDS_API_SECRET in the server environment.'
    );
  }

  try {
    const coordinates = await getCoordinates(body, signal);
    const checkIn = body?.check_in;
    const checkOut = body?.check_out;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut) || checkIn >= checkOut) {
      return jsonError(400, 'Check-in and check-out dates are required and must be valid.');
    }

    const guests = Math.max(1, Math.min(9, Number(body?.guests) || 2));
    const rooms = Math.max(1, Math.min(9, Number(body?.rooms) || 1));
    const radiusMiles = numberInRange(body?.radiusMiles, 1, 10) || DEFAULT_RADIUS_MILES;
    const offset = Math.max(0, Math.min(MAX_OFFSET, Number(body?.offset) || 0));
    const payload = {
      stay: { checkIn, checkOut },
      occupancies: [{ rooms, adults: guests, children: 0 }],
      geolocation: {
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        radius: Number((radiusMiles * MILES_TO_KM).toFixed(3)),
        unit: 'km',
      },
      language: 'ENG',
      sourceMarket: 'US',
      currency: String(body?.currency || 'USD').toUpperCase(),
    };

    const response = await fetch(`${getHotelbedsBaseUrl()}/hotel-api/1.0/hotels`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Api-key': apiKey,
        'X-Signature': createSignature(apiKey, secret),
      },
      body: JSON.stringify(payload),
      signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail =
        data?.error?.description ||
        data?.error?.message ||
        (typeof data?.error === 'string' ? data.error : '') ||
        data?.message;
      if (response.status === 401 || response.status === 403) {
        const environment = String(process.env.HOTELBEDS_ENVIRONMENT || 'test');
        return jsonError(
          response.status,
          `Hotelbeds denied access (${response.status}) in the ${environment} environment. ` +
            'Use the Hotel API key and matching secret for this environment, verify the Hotel Booking API is enabled, and confirm the server clock is accurate.' +
            (detail ? ` Provider message: ${detail}` : '')
        );
      }
      return jsonError(response.status, detail || `Hotelbeds returned an error (${response.status}).`);
    }

    const allHotels = getHotelList(data).map(normalizeHotel);
    const hotels = allHotels.slice(offset, offset + MAX_RESULTS);
    const nextOffset = offset + MAX_RESULTS < allHotels.length ? offset + MAX_RESULTS : null;
    return {
      status: 200,
      body: {
        hotels,
        location: coordinates,
        radiusMiles,
        totalResults: allHotels.length,
        next_offset: nextOffset,
      },
    };
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return jsonError(502, error.message || 'Hotel search failed.');
  }
};

module.exports = handleHotelbedsRequest;
