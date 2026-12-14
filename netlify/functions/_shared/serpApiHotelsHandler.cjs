const MAX_RESULTS = 20;

const jsonError = (status, error) => ({ status, body: { error } });

const asNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const getLocation = (body) =>
  [body?.location, body?.city, body?.country, body?.address]
    .filter((value) => typeof value === 'string' && value.trim())
    .map((value) => value.trim())
    .join(', ');

const normalizeHotel = (hotel, currency) => {
  const rate = hotel?.rate_per_night || {};
  const images = Array.isArray(hotel?.images)
    ? hotel.images.map((image) => image?.thumbnail || image?.original_image).filter(Boolean)
    : [];
  return {
    ...hotel,
    source: 'serpapi',
    hotel_id: String(hotel?.property_token || hotel?.name || ''),
    name: hotel?.name || 'Hotel name unavailable',
    address: hotel?.nearby_places?.[0]?.name || hotel?.description || '',
    star_rating: hotel?.hotel_class || null,
    guest_rating: asNumber(hotel?.overall_rating || hotel?.rating),
    review_count: asNumber(hotel?.reviews),
    nightly_price: asNumber(rate?.extracted_lowest || rate?.extracted_before_taxes_fees),
    currency: hotel?.currency || currency,
    photos: images,
    url: hotel?.link || '',
    amenities: hotel?.amenities || [],
  };
};

const handleSerpApiRequest = async ({ method, body, signal }) => {
  if (method !== 'POST') return jsonError(405, 'Method not allowed.');

  const apiKey = process.env.SERPAPI_HOTELS_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'Hotels are not configured. Set SERPAPI_HOTELS_API_KEY in the server environment.'
    );
  }

  const location = getLocation(body);
  if (!location) return jsonError(400, 'Provide a city, country, or hotel area.');
  const checkIn = body?.check_in;
  const checkOut = body?.check_out;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut) || checkIn >= checkOut) {
    return jsonError(400, 'Check-in and check-out dates are required and must be valid.');
  }

  const currency = String(body?.currency || 'USD').toUpperCase();
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_hotels');
  url.searchParams.set('q', location);
  url.searchParams.set('check_in_date', checkIn);
  url.searchParams.set('check_out_date', checkOut);
  url.searchParams.set('adults', String(Math.max(1, Math.min(9, Number(body?.guests) || 2))));
  url.searchParams.set('rooms', String(Math.max(1, Math.min(9, Number(body?.rooms) || 1))));
  url.searchParams.set('currency', currency);
  url.searchParams.set('api_key', apiKey);
  const nextPageToken = body?.next_page_token || body?.page_token;
  if (typeof nextPageToken === 'string' && nextPageToken.trim()) {
    url.searchParams.set('next_page_token', nextPageToken);
  }

  try {
    const response = await fetch(url, { signal });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.error) {
      return jsonError(response.ok ? 502 : response.status, data?.error || `SerpApi returned an error (${response.status}).`);
    }
    const allHotels = (Array.isArray(data?.properties) ? data.properties : [])
      .slice(0, MAX_RESULTS)
      .map((hotel) => normalizeHotel(hotel, currency));
    return {
      status: 200,
      body: {
        hotels: allHotels,
        location: { address: location },
        totalResults: allHotels.length,
        next_offset: null,
        next_page_token: data?.serpapi_pagination?.next_page_token || null,
      },
    };
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return jsonError(502, error.message || 'SerpApi hotel search failed.');
  }
};

module.exports = handleSerpApiRequest;
