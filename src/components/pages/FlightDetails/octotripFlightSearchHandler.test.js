const handleOctoTripFlightSearch = require('../../../../netlify/functions/_shared/octotripFlightSearchHandler.cjs');

const eventStreamResponse = (message) => ({
  ok: true,
  headers: { get: () => 'text/event-stream' },
  text: () => Promise.resolve(`event: message\ndata: ${JSON.stringify(message)}\n\n`),
});

const makeSearch = (overrides = {}) => ({
  origin: 'Raleigh-Durham International Airport (RDU)',
  destination: 'John F. Kennedy International Airport (JFK)',
  departureDate: '2099-01-10',
  returnDate: '2099-01-15',
  passengers: 2,
  tripType: 'round-trip',
  ...overrides,
});

describe('OctoTrip flight search handler', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('initializes the MCP session and sends OctoTrip flight search arguments', async () => {
    global.fetch
      .mockResolvedValueOnce(eventStreamResponse({ jsonrpc: '2.0', id: 1, result: {} }))
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce(
        eventStreamResponse({
          jsonrpc: '2.0',
          id: 2,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify({ results: [], total_available: 0 }),
              },
            ],
          },
        })
      );

    const response = await handleOctoTripFlightSearch({
      method: 'POST',
      body: makeSearch(),
    });

    expect(response).toEqual({
      status: 200,
      body: { results: [], total_available: 0 },
    });
    expect(global.fetch).toHaveBeenCalledTimes(3);
    const initializeRequest = JSON.parse(global.fetch.mock.calls[0][1].body);
    const toolRequest = JSON.parse(global.fetch.mock.calls[2][1].body);
    expect(initializeRequest.method).toBe('initialize');
    expect(toolRequest.params).toEqual({
      name: 'search',
      arguments: {
        origin: 'RDU',
        destination: 'JFK',
        departure_date: '2099-01-10',
        return_date: '2099-01-15',
        adults: 2,
        children: 0,
        infants: 0,
        trip_class: 'Y',
        currency: 'USD',
        locale: 'en',
      },
    });
  });

  it('sends one-way searches without a return date and maps the passenger count', async () => {
    global.fetch
      .mockResolvedValueOnce(eventStreamResponse({ jsonrpc: '2.0', id: 1, result: {} }))
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce(
        eventStreamResponse({
          jsonrpc: '2.0',
          id: 2,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ results: [] }) }],
          },
        })
      );

    await handleOctoTripFlightSearch({
      method: 'POST',
      body: makeSearch({ tripType: 'one-way' }),
    });

    const toolRequest = JSON.parse(global.fetch.mock.calls[2][1].body);
    expect(toolRequest.params.arguments).toEqual({
      origin: 'RDU',
      destination: 'JFK',
      departure_date: '2099-01-10',
      adults: 2,
      children: 0,
      infants: 0,
      trip_class: 'Y',
      currency: 'USD',
      locale: 'en',
    });
  });

  it('rejects invalid dates and passenger counts before contacting OctoTrip', async () => {
    const response = await handleOctoTripFlightSearch({
      method: 'POST',
      body: makeSearch({ returnDate: '2099-01-10', passengers: 10 }),
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Return date must be after the departure date.');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns OctoTrip disambiguation options to the page', async () => {
    global.fetch
      .mockResolvedValueOnce(eventStreamResponse({ jsonrpc: '2.0', id: 1, result: {} }))
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce(
        eventStreamResponse({
          jsonrpc: '2.0',
          id: 2,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  error: 'disambiguation_needed',
                  message: 'Choose an airport.',
                  airports: [{ iata: 'JFK', name: 'John F. Kennedy International Airport' }],
                }),
              },
            ],
          },
        })
      );

    const response = await handleOctoTripFlightSearch({
      method: 'POST',
      body: makeSearch(),
    });

    expect(response.body.airports[0].iata).toBe('JFK');
  });
});
