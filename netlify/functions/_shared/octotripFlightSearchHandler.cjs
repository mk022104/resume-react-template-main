const OCTOTRIP_MCP_URL = 'https://mcp.octotrip.app/flights/mcp';
const MCP_PROTOCOL_VERSION = '2025-03-26';
const REQUEST_TIMEOUT_MS = 25000;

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

const parseMcpResponse = async (response) => {
  const responseText = await response.text();
  if (!response.ok) {
    const error = new Error(
      response.status === 429
        ? 'OctoTrip is rate limiting flight searches. Please wait a moment and try again.'
        : 'OctoTrip flight search is temporarily unavailable. Please try again.'
    );
    error.status = response.status === 429 ? 429 : 502;
    throw error;
  }

  const contentType = response.headers?.get?.('content-type') || '';
  let message;
  try {
    if (contentType.includes('text/event-stream')) {
      const eventData = responseText
        .split(/\r?\n\r?\n/)
        .flatMap((event) =>
          event
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
        )
        .filter(Boolean);
      const parsedEvents = eventData.map((value) => JSON.parse(value));
      message = parsedEvents[parsedEvents.length - 1];
    } else {
      message = JSON.parse(responseText);
    }
  } catch (error) {
    const invalidResponse = new Error('OctoTrip returned an unreadable response.');
    invalidResponse.status = 502;
    throw invalidResponse;
  }

  if (!message || message.error) {
    const error = new Error(
      message?.error?.message || 'OctoTrip could not process the flight search.'
    );
    error.status = 502;
    throw error;
  }
  return message;
};

const postMcpMessage = async (body, signal) =>
  fetch(OCTOTRIP_MCP_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  });

const extractFlightSearchResult = (message) => {
  const result = message.result;
  if (!result || result.isError) {
    const toolMessage = result?.content?.find((item) => item.type === 'text')?.text;
    const error = new Error(toolMessage || 'OctoTrip could not complete the flight search.');
    error.status = 502;
    throw error;
  }

  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }

  const text = result.content?.find((item) => item.type === 'text')?.text;
  if (typeof text !== 'string') {
    const error = new Error('OctoTrip returned no flight-search results.');
    error.status = 502;
    throw error;
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    const invalidResult = new Error(
      'OctoTrip returned flight results in an unexpected format.'
    );
    invalidResult.status = 502;
    throw invalidResult;
  }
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
  return null;
};

const handleOctoTripFlightSearch = async ({ method, body }) => {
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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const initialization = await postMcpMessage(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'portfolio-flight-search', version: '1.0.0' },
        },
      },
      controller.signal
    );
    await parseMcpResponse(initialization);

    const initialized = await postMcpMessage(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      controller.signal
    );
    if (!initialized.ok) {
      const error = new Error(
        'OctoTrip could not initialize the flight search. Please try again.'
      );
      error.status = initialized.status === 429 ? 429 : 502;
      throw error;
    }

    const toolResponse = await postMcpMessage(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'search',
          arguments: {
            origin: normalizeAirport(body.origin),
            destination: normalizeAirport(body.destination),
            departure_date: body.departureDate,
            ...(body.tripType === 'round-trip'
              ? { return_date: body.returnDate }
              : {}),
            adults: body.passengers,
            children: 0,
            infants: 0,
            trip_class: 'Y',
            currency: 'USD',
            locale: 'en',
          },
        },
      },
      controller.signal
    );
    const result = extractFlightSearchResult(await parseMcpResponse(toolResponse));
    return { status: 200, body: result };
  } catch (error) {
    return jsonError(
      error.status || (error.name === 'AbortError' ? 504 : 502),
      error.name === 'AbortError'
        ? 'OctoTrip flight search timed out. Please try again.'
        : error.message
    );
  } finally {
    clearTimeout(timeout);
  }
};

module.exports = handleOctoTripFlightSearch;
