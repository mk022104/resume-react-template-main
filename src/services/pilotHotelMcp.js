const MCP_ENDPOINT = 'https://mcp.pilotplans.com/mcp';
const ACCEPT_HEADER = 'application/json, text/event-stream';

let initializationPromise;
let nextRequestId = 1;

const parseEventStream = (body) => {
  const messages = body
    .split(/\r?\n\r?\n/)
    .map((event) =>
      event
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n')
    )
    .filter(Boolean);

  if (!messages.length) return null;

  for (const message of messages) {
    try {
      return JSON.parse(message);
    } catch (error) {
      throw new Error('Pilot returned an invalid MCP event-stream response.');
    }
  }
  return null;
};

const requestMcp = async (request, signal) => {
  let response;
  try {
    response = await fetch(MCP_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: ACCEPT_HEADER,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error(
      'Could not connect to Pilot Hotels. Check your internet connection and try again.'
    );
  }

  const body = await response.text();
  if (!response.ok) {
    throw new Error(
      `Pilot Hotels returned an HTTP ${response.status} response. Try again later.`
    );
  }

  if (!body.trim()) return null;

  const contentType = response.headers.get('content-type') || '';
  let envelope;
  try {
    envelope = contentType.includes('text/event-stream')
      ? parseEventStream(body)
      : JSON.parse(body);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('Pilot Hotels returned an unreadable MCP response.');
    }
    throw error;
  }

  if (envelope?.error) {
    throw new Error(envelope.error.message || 'Pilot Hotels request failed.');
  }
  return envelope;
};

const initializeMcp = async () => {
  const response = await requestMcp({
    jsonrpc: '2.0',
    id: nextRequestId++,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'portfolio-hotels', version: '1.0.0' },
    },
  });
  const protocolVersion = response?.result?.protocolVersion;
  if (!protocolVersion) {
    throw new Error('Pilot Hotels did not complete MCP initialization.');
  }

  await requestMcp({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  });
  return protocolVersion;
};

const ensureInitialized = () => {
  if (!initializationPromise) {
    initializationPromise = initializeMcp().catch((error) => {
      initializationPromise = null;
      throw error;
    });
  }
  return initializationPromise;
};

const getToolPayload = (envelope) => {
  const result = envelope?.result;
  if (!result) throw new Error('Pilot Hotels returned an empty tool response.');
  if (result.isError) {
    const message = result.content
      ?.filter((item) => item.type === 'text')
      .map((item) => item.text)
      .join('\n');
    throw new Error(message || 'Pilot Hotels could not complete this request.');
  }
  if (result.structuredContent !== undefined) return result.structuredContent;

  const text = result.content
    ?.filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('\n');
  if (!text) return result;

  try {
    return JSON.parse(text);
  } catch (error) {
    return text;
  }
};

export const callPilotTool = async (name, arguments_, signal) => {
  await ensureInitialized();
  const response = await requestMcp(
    {
      jsonrpc: '2.0',
      id: nextRequestId++,
      method: 'tools/call',
      params: { name, arguments: arguments_ },
    },
    signal
  );
  if (!response) throw new Error('Pilot Hotels returned an empty tool response.');
  return getToolPayload(response);
};

export const searchHotels = (arguments_, signal) =>
  callPilotTool('search_hotels', arguments_, signal);

export const getHotelDetails = (hotelId, signal) =>
  callPilotTool('get_hotel_details', { hotel_id: hotelId }, signal);

export const getRoomRates = (hotelId, search, signal) =>
  callPilotTool(
    'get_room_rates_for_hotel',
    {
      hotel_id: hotelId,
      check_in: search.check_in,
      check_out: search.check_out,
      guests: search.guests,
    },
    signal
  );
