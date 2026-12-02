const handleSerpApiFlightSearch = require('../../../../netlify/functions/_shared/serpApiFlightSearchHandler.cjs');

const makeSearch = (overrides = {}) => ({
  origin: 'RDU',
  destination: 'JFK',
  departureDate: '2099-01-10',
  returnDate: '2099-01-15',
  passengers: 2,
  tripType: 'round-trip',
  ...overrides,
});

describe('SerpApi flight search handler', () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.SERPAPI_API_KEY;

  beforeEach(() => {
    global.fetch = jest.fn();
    process.env.SERPAPI_API_KEY = 'test-api-key';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.SERPAPI_API_KEY = originalApiKey;
  });

  it('searches Google Flights with the configured SerpApi key', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          search_metadata: {
            google_flights_link: 'https://www.google.com/travel/flights',
          },
          best_flights: [
            {
              total_duration: 125,
              price: 250,
              type: 'Best',
              airline_logo: 'https://www.gstatic.com/flights/airline_logos/70px/EA.png',
              extensions: ['Checked baggage for a fee'],
              carbon_emissions: {
                this_flight: 450000,
                typical_for_this_route: 500000,
                difference_percent: -10,
              },
              flights: [
                {
                  departure_airport: {
                    id: 'RDU',
                    name: 'Raleigh-Durham International Airport',
                    time: '2026-01-10 09:00',
                  },
                  arrival_airport: {
                    id: 'JFK',
                    name: 'John F. Kennedy International Airport',
                    time: '2026-01-10 11:05',
                  },
                  airline: 'Example Airways',
                  airline_logo: 'https://www.gstatic.com/flights/airline_logos/70px/EA.png',
                  flight_number: 'EA123',
                  duration: 125,
                  airplane: 'Airbus A320',
                  travel_class: 'Economy',
                  legroom: '31 in',
                  extensions: ['Meal provided', 'Free Wi-Fi'],
                },
              ],
            },
          ],
        }),
    });

    const response = await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch(),
    });

    expect(response.status).toBe(200);
    expect(response.body.results).toHaveLength(1);
    expect(response.body.results[0]).toMatchObject({
      airline: 'Example Airways',
      flight_numbers: ['EA123'],
      is_direct: true,
      price: 250,
      currency: 'USD',
      meal_information: ['Meal provided'],
      baggage: 'Checked baggage for a fee',
      carbon_emissions: {
        this_flight: 450000,
        typical_for_this_route: 500000,
        difference_percent: -10,
      },
      outbound: {
        departure_name: 'Raleigh-Durham International Airport',
        arrival_name: 'John F. Kennedy International Airport',
        legs: [
          expect.objectContaining({
            airplane: 'Airbus A320',
            travel_class: 'Economy',
            legroom: '31 in',
            details: ['Meal provided', 'Free Wi-Fi'],
          }),
        ],
      },
    });

    const requestedUrl = new URL(global.fetch.mock.calls[0][0]);
    expect(requestedUrl.origin + requestedUrl.pathname).toBe(
      'https://serpapi.com/search.json'
    );
    expect(requestedUrl.searchParams.get('engine')).toBe('google_flights');
    expect(requestedUrl.searchParams.get('api_key')).toBe('test-api-key');
    expect(requestedUrl.searchParams.get('departure_id')).toBe('RDU');
    expect(requestedUrl.searchParams.get('arrival_id')).toBe('JFK');
    expect(requestedUrl.searchParams.get('outbound_date')).toBe('2099-01-10');
    expect(requestedUrl.searchParams.get('type')).toBe('1');
    expect(requestedUrl.searchParams.get('return_date')).toBe('2099-01-15');
    expect(requestedUrl.searchParams.get('stops')).toBe('0');
    expect(requestedUrl.searchParams.get('gl')).toBe('us');
    expect(requestedUrl.searchParams.get('deep_search')).toBe('true');
  });

  it('maps stopover airports and durations into the itinerary', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          best_flights: [
            {
              total_duration: 300,
              price: 400,
              flights: [
                {
                  departure_airport: { id: 'RDU', time: '2099-01-10 08:00' },
                  arrival_airport: { id: 'CLT', time: '2099-01-10 09:00' },
                  duration: 60,
                  flight_number: 'EA100',
                },
                {
                  departure_airport: { id: 'CLT', time: '2099-01-10 10:30' },
                  arrival_airport: { id: 'JFK', time: '2099-01-10 12:00' },
                  duration: 90,
                  flight_number: 'EA200',
                },
              ],
              layovers: [
                {
                  id: 'CLT',
                  name: 'Charlotte Douglas International Airport',
                  duration: 90,
                },
              ],
            },
          ],
        }),
    });

    const response = await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch(),
    });

    expect(response.body.results[0].outbound).toMatchObject({
      departure: 'RDU',
      arrival: 'JFK',
      legs: [{ flight_number: 'EA100' }, { flight_number: 'EA200' }],
      layovers: [
        {
          airport: 'Charlotte Douglas International Airport',
          code: 'CLT',
          duration_minutes: 90,
          overnight: false,
        },
      ],
    });
  });

  it('marks one-way searches as type 2 and omits the return date', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ best_flights: [], other_flights: [] }),
    });

    await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch({ tripType: 'one-way', stops: 'one-stop' }),
    });

    const requestedUrl = new URL(global.fetch.mock.calls[0][0]);
    expect(requestedUrl.searchParams.get('type')).toBe('2');
    expect(requestedUrl.searchParams.get('stops')).toBe('2');
    expect(requestedUrl.searchParams.has('return_date')).toBe(false);
  });

  it('returns a no-results response when Google Flights has no matching fares', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          error: "Google Flights hasn't returned any results for this query.",
        }),
    });

    const response = await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch(),
    });

    expect(response).toEqual({
      status: 200,
      body: { results: [], total: 0, total_available: 0 },
    });
  });

  it('returns a configuration error before calling SerpApi', async () => {
    delete process.env.SERPAPI_API_KEY;

    const response = await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch({ tripType: 'one-way' }),
    });

    expect(response.status).toBe(503);
    expect(response.body.error).toContain('SERPAPI_API_KEY');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects invalid search input before calling SerpApi', async () => {
    const response = await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch({ passengers: 10 }),
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Choose between 1 and 9 passengers.');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('requires an airport selection or a three-letter IATA code', async () => {
    const response = await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch({ origin: 'London' }),
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe(
      'Select an airport suggestion or enter its 3-letter IATA code.'
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects unsupported stop preferences', async () => {
    const response = await handleSerpApiFlightSearch({
      method: 'POST',
      body: makeSearch({ stops: 'three-stops' }),
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Choose a valid maximum number of stops.');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
