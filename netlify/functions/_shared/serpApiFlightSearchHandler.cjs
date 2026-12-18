const SERPAPI_URL = 'https://serpapi.com/search.json';
const REQUEST_TIMEOUT_MS = 25000;
const SERPAPI_STOPS_BY_PREFERENCE = {
  any: '0',
  nonstop: '1',
  'one-stop': '2',
  'two-stops': '3',
};
const SERPAPI_TRAVEL_CLASS = {
  economy: '1',
  'premium-economy': '2',
  business: '3',
  first: '4',
};

const jsonError = (status, error) => ({ status, body: { error } });

const isValidDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const normalizeAirport = (value) => {
  const trimmedValue = value.trim();
  const match = trimmedValue.match(/\(([A-Za-z]{3})\)$/);
  if (match) return match[1].toUpperCase();
  return /^[A-Za-z]{3}$/.test(trimmedValue)
    ? trimmedValue.toUpperCase()
    : trimmedValue;
};

const validateSearch = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'A flight search request is required.';
  }
  if (
    typeof body.origin !== 'string' ||
    !body.origin.trim() ||
    body.origin.length > 200 ||
    typeof body.destination !== 'string' ||
    !body.destination.trim() ||
    body.destination.length > 200
  ) {
    return 'Enter both a departure and arrival airport.';
  }
  if (
    !/^[A-Za-z]{3}$/.test(normalizeAirport(body.origin)) ||
    !/^[A-Za-z]{3}$/.test(normalizeAirport(body.destination))
  ) {
    return 'Select an airport suggestion or enter its 3-letter IATA code.';
  }
  if (!isValidDate(body.departureDate)) {
    return 'Choose a valid departure date.';
  }
  if (body.tripType !== 'one-way' && body.tripType !== 'round-trip') {
    return 'Choose one-way or round-trip travel.';
  }
  if (body.tripType === 'round-trip') {
    if (!isValidDate(body.returnDate)) {
      return 'Choose a valid return date.';
    }
    if (body.returnDate <= body.departureDate) {
      return 'Return date must be after the departure date.';
    }
  }
  if (!Number.isInteger(body.passengers) || body.passengers < 1 || body.passengers > 9) {
    return 'Choose between 1 and 9 passengers.';
  }
  if (
    body.stops !== undefined &&
    !Object.prototype.hasOwnProperty.call(SERPAPI_STOPS_BY_PREFERENCE, body.stops)
  ) {
    return 'Choose a valid maximum number of stops.';
  }
  if (
    body.cabinClass !== undefined &&
    body.cabinClass !== 'all' &&
    !Object.prototype.hasOwnProperty.call(SERPAPI_TRAVEL_CLASS, body.cabinClass)
  ) {
    return 'Choose a valid cabin class.';
  }
  return null;
};

const splitDateTime = (value) => {
  if (typeof value !== 'string') return { date: '', time: '' };
  const [date, time] = value.split(' ');
  return { date: date || '', time: time || '' };
};

const mapSegment = (legs, fallbackReturnDate, layovers = []) => {
  if (!Array.isArray(legs) || !legs.length) return null;
  const first = legs[0];
  const last = legs[legs.length - 1];
  const firstDeparture = splitDateTime(first.departure_airport?.time);
  const lastArrival = splitDateTime(last.arrival_airport?.time);

  return {
    departure: first.departure_airport?.id || first.departure_airport?.name || '',
    arrival: last.arrival_airport?.id || last.arrival_airport?.name || '',
    departure_name: first.departure_airport?.name || '',
    arrival_name: last.arrival_airport?.name || '',
    departure_date: firstDeparture.date,
    departure_time: firstDeparture.time,
    arrival_date: lastArrival.date || fallbackReturnDate,
    arrival_time: lastArrival.time,
    duration_minutes: legs.reduce(
      (total, leg) => total + (Number(leg.duration) || 0),
      0
    ),
    legs: legs.map((leg) => {
      const departure = splitDateTime(leg.departure_airport?.time);
      const arrival = splitDateTime(leg.arrival_airport?.time);
      return {
        airline: leg.airline || '',
        airline_logo: leg.airline_logo || '',
        flight_number: leg.flight_number || '',
        departure: leg.departure_airport?.id || '',
        departure_name: leg.departure_airport?.name || '',
        departure_date: departure.date,
        departure_time: departure.time,
        arrival: leg.arrival_airport?.id || '',
        arrival_name: leg.arrival_airport?.name || '',
        arrival_date: arrival.date,
        arrival_time: arrival.time,
        duration_minutes: Number(leg.duration) || 0,
        airplane: leg.airplane || '',
        travel_class: leg.travel_class || '',
        legroom: leg.legroom || '',
        details: Array.isArray(leg.extensions)
          ? leg.extensions.filter((detail) => typeof detail === 'string')
          : [],
      };
    }),
    layovers: Array.isArray(layovers)
      ? layovers.map((layover) => ({
          airport: layover.name || layover.id || 'Airport unavailable',
          code: layover.id || '',
          duration_minutes: Number(layover.duration) || 0,
          overnight: Boolean(layover.overnight),
        }))
      : [],
  };
};

const mapOption = (option, bookingUrl, tripType, departureDate, returnDate) => {
  const legs = Array.isArray(option.flights) ? option.flights : [];
  let outboundLegs = legs;
  let returnLegs = [];

  if (tripType === 'round-trip' && legs.length > 1) {
    const returnIndex = legs.findIndex((leg) =>
      String(leg.departure_airport?.time || '').startsWith(`${returnDate} `)
    );
    if (returnIndex > 0) {
      outboundLegs = legs.slice(0, returnIndex);
      returnLegs = legs.slice(returnIndex);
    }
  }

  const outbound = mapSegment(outboundLegs, departureDate, option.layovers);
  const returnSegment = mapSegment(returnLegs, returnDate);
  const details = [
    ...(Array.isArray(option.extensions) ? option.extensions : []),
    ...legs.flatMap((leg) => (Array.isArray(leg.extensions) ? leg.extensions : [])),
  ].filter((detail) => typeof detail === 'string');
  const uniqueDetails = [...new Set(details)];
  const mealInformation = uniqueDetails.filter((detail) =>
    /meal|food|snack|beverage|drink|refreshment/i.test(detail)
  );
  const baggageInformation = uniqueDetails.filter((detail) =>
    /baggage|carry-on|checked bag/i.test(detail)
  );
  const airlineNames = [
    ...new Set(
      legs.map((leg) => leg.airline).filter((airline) => typeof airline === 'string')
    ),
  ];
  const flightNumbers = [
    ...new Set(
      legs.map((leg) => leg.flight_number).filter((flightNumber) => flightNumber)
    ),
  ];
  const cabinClasses = [
    ...new Set(
      legs
        .map((leg) => leg.travel_class)
        .filter((travelClass) => typeof travelClass === 'string' && travelClass.trim())
    ),
  ];

  return {
    airline: airlineNames.length ? airlineNames.join(' · ') : 'Airline unavailable',
    airline_logo:
      option.airline_logo || legs.find((leg) => leg.airline_logo)?.airline_logo || '',
    flight_numbers: flightNumbers,
    cabin_classes: cabinClasses,
    is_direct: legs.length === 1,
    stops: legs.length > 1 ? legs.length - 1 : 0,
    total_duration_minutes: Number(option.total_duration) || 0,
    outbound,
    return: returnSegment,
    meal_information: mealInformation,
    baggage: baggageInformation.join(' · '),
    other_details: uniqueDetails,
    carbon_emissions: option.carbon_emissions || null,
    price: Number(option.price),
    currency: 'USD',
    booking_url: bookingUrl,
    gate: option.type || '',
  };
};

const handleSerpApiFlightSearch = async ({ method, body }) => {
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

  const validationError = validateSearch(body);
  if (validationError) return jsonError(400, validationError);

  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    return jsonError(
      503,
      'SerpApi is not configured. Add SERPAPI_API_KEY to the server environment.'
    );
  }

  const params = new URLSearchParams({
    engine: 'google_flights',
    api_key: apiKey,
    departure_id: normalizeAirport(body.origin),
    arrival_id: normalizeAirport(body.destination),
    outbound_date: body.departureDate,
    type: body.tripType === 'round-trip' ? '1' : '2',
    adults: String(body.passengers),
    currency: 'USD',
    gl: 'us',
    hl: 'en',
    deep_search: 'true',
    stops: SERPAPI_STOPS_BY_PREFERENCE[body.stops || 'any'],
  });
  if (body.tripType === 'round-trip') {
    params.set('return_date', body.returnDate);
  }
  if (body.cabinClass && body.cabinClass !== 'all') {
    params.set('travel_class', SERPAPI_TRAVEL_CLASS[body.cabinClass]);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${SERPAPI_URL}?${params}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const data = await response.json();

    if (!response.ok) {
      const message =
        data?.error ||
        (response.status === 429
          ? 'SerpApi is rate limiting flight searches. Please wait and try again.'
          : 'SerpApi flight search is temporarily unavailable.');
      return jsonError(response.status === 429 ? 429 : 502, message);
    }

    if (data.error) {
      if (/hasn't returned any results/i.test(data.error)) {
        return {
          status: 200,
          body: { results: [], total: 0, total_available: 0 },
        };
      }
      return jsonError(502, data.error);
    }

    const options = [
      ...(Array.isArray(data.best_flights) ? data.best_flights : []),
      ...(Array.isArray(data.other_flights) ? data.other_flights : []),
    ];
    const bookingUrl =
      data.search_metadata?.google_flights_link ||
      'https://www.google.com/travel/flights';

    const results = options.map((option) =>
      mapOption(
        option,
        bookingUrl,
        body.tripType,
        body.departureDate,
        body.returnDate
      )
    );

    return {
      status: 200,
      body: {
        results,
        total: results.length,
        total_available: results.length,
        origin_resolved: data.search_parameters
          ? { iata: normalizeAirport(body.origin), city: body.origin }
          : null,
        destination_resolved: data.search_parameters
          ? { iata: normalizeAirport(body.destination), city: body.destination }
          : null,
        validity: 'Prices and booking links may change.',
      },
    };
  } catch (error) {
    return jsonError(
      error.name === 'AbortError' ? 504 : 502,
      error.name === 'AbortError'
        ? 'SerpApi flight search timed out. Please try again.'
        : 'SerpApi returned an unreadable response.'
    );
  } finally {
    clearTimeout(timeout);
  }
};

module.exports = handleSerpApiFlightSearch;
