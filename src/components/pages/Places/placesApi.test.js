const handlePlacesRequest = require('../../../../netlify/functions/_shared/placesHandler.cjs');

describe('OpenTripMap Places API handler', () => {
  let originalApiKey;
  let originalGasApiKey;
  let originalFetch;

  beforeEach(() => {
    originalApiKey = process.env.OPENTRIPMAP_API_KEY;
    originalGasApiKey = process.env.SERPAPI_GAS_API_KEY;
    process.env.OPENTRIPMAP_API_KEY = 'test-opentripmap-key';
    process.env.SERPAPI_GAS_API_KEY = 'test-serpapi-gas-key';
    originalFetch = global.fetch;
    global.fetch = jest.fn();
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.OPENTRIPMAP_API_KEY;
    } else {
      process.env.OPENTRIPMAP_API_KEY = originalApiKey;
    }
    if (originalGasApiKey === undefined) {
      delete process.env.SERPAPI_GAS_API_KEY;
    } else {
      process.env.SERPAPI_GAS_API_KEY = originalGasApiKey;
    }
    global.fetch = originalFetch;
  });

  it('validates coordinates before requesting nearby places', async () => {
    const result = await handlePlacesRequest({
      method: 'POST',
      body: { action: 'nearby', latitude: 91, longitude: -78 },
    });

    expect(result.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('finds nearby fuel stations and returns mapped fuel prices', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          local_results: [
            {
              place_id: 'station-44',
              title: 'Main Street Fuel',
              address: '10 Main Street',
              thumbnail: 'https://images.example.com/fuel.jpg',
              gps_coordinates: { latitude: 35.701, longitude: -78.801 },
              gas_prices: [
                { name: 'Regular', price: '$3.29' },
                { name: 'Diesel', price: '$3.49' },
              ],
            },
          ],
        }),
    });

    const result = await handlePlacesRequest({
      method: 'POST',
      body: { action: 'gasStations', latitude: 35.7, longitude: -78.8 },
    });
    expect(result.status).toBe(200);
    expect(result.body[0]).toEqual(
      expect.objectContaining({
        name: 'Main Street Fuel',
        address: '10 Main Street',
        prices: { diesel: '$3.49', regular: '$3.29' },
        imageUrl: 'https://images.example.com/fuel.jpg',
      })
    );
    const requestUrl = new URL(global.fetch.mock.calls[0][0]);
    expect(requestUrl.origin).toBe('https://serpapi.com');
    expect(requestUrl.pathname).toBe('/search.json');
    expect(requestUrl.searchParams.get('engine')).toBe('google_maps');
    expect(requestUrl.searchParams.get('device')).toBe('desktop');
    expect(requestUrl.searchParams.get('radius')).toBe('1');
    expect(requestUrl.searchParams.get('q')).toBe('gas stations');
    expect(requestUrl.searchParams.get('ll')).toBe('@35.7,-78.8,14z');
    expect(requestUrl.searchParams.get('api_key')).toBe('test-serpapi-gas-key');
  });

  it('finds grocery stores with the shared Google Maps Search key', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        local_results: [{
          place_id: 'grocery-1',
          title: 'Fresh Market',
          address: '20 Main Street',
          gps_coordinates: { latitude: 35.701, longitude: -78.801 },
          rating: 4.6,
          reviews: 120,
        }],
      }),
    });

    const result = await handlePlacesRequest({
      method: 'POST',
      body: {
        action: 'groceryStores',
        query: 'Organic & Health Food Stores',
        latitude: 35.7,
        longitude: -78.8,
      },
    });

    expect(result.status).toBe(200);
    expect(result.body[0]).toEqual(expect.objectContaining({
      name: 'Fresh Market',
      category: 'Organic & Health Food Stores',
      rating: 4.6,
    }));
    const requestUrl = new URL(global.fetch.mock.calls[0][0]);
    expect(requestUrl.searchParams.get('engine')).toBe('google_maps');
    expect(requestUrl.searchParams.get('q')).toBe('Organic & Health Food Stores');
    expect(requestUrl.searchParams.get('api_key')).toBe('test-serpapi-gas-key');
  });

  it('returns movie release/showing dates, theaters, formats, times, and booking links', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        showtimes: [{
          day: 'Today',
          date: 'Dec 24',
          theaters: [{
            name: 'Downtown Cinema',
            address: '20 Main Street',
            link: 'https://www.google.com/search?q=downtown+cinema',
            showing: [{ type: 'IMAX', time: ['6:00pm', '9:15pm'] }],
          }],
        }],
      }),
    });

    const result = await handlePlacesRequest({
      method: 'POST',
      body: { action: 'movies', language: 'all', date: '2027-01-15', latitude: 35.7, longitude: -78.8 },
    });

    expect(result.status).toBe(200);
    expect(result.body.results[0]).toEqual(expect.objectContaining({
      language: 'all',
      dateLabel: 'Dec 24',
      theater: 'Downtown Cinema',
      format: 'IMAX',
      times: ['6:00pm', '9:15pm'],
      bookingUrl: 'https://www.google.com/search?q=downtown+cinema',
    }));
    const requestUrl = new URL(global.fetch.mock.calls[0][0]);
    expect(requestUrl.searchParams.get('engine')).toBe('google');
    expect(requestUrl.searchParams.get('q')).toBe('movies in theaters January 15, 2027');
    expect(requestUrl.searchParams.get('ll')).toBe('@35.7,-78.8,14z');
  });

  it('searches around browser coordinates and ranks popular places first', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve([
          { xid: 'far-popular', rate: '3', dist: 2000 },
          { xid: 'near-basic', rate: '2', dist: 300 },
          { xid: 'near-popular', rate: '3', dist: 100 },
        ]),
    });

    const result = await handlePlacesRequest({
      method: 'POST',
      body: { action: 'nearby', latitude: 35.7, longitude: -78.8 },
    });
    const requestUrl = new URL(global.fetch.mock.calls[0][0]);

    expect(result.status).toBe(200);
    expect(result.body.map(({ xid }) => xid)).toEqual([
      'near-popular',
      'far-popular',
      'near-basic',
    ]);
    expect(requestUrl.origin).toBe('https://api.opentripmap.com');
    expect(requestUrl.pathname).toBe('/0.1/en/places/radius');
    expect(requestUrl.searchParams.get('radius')).toBe('1609');
    expect(requestUrl.searchParams.get('lon')).toBe('-78.8');
    expect(requestUrl.searchParams.get('lat')).toBe('35.7');
    expect(requestUrl.searchParams.get('kinds')).toBe('interesting_places');
    expect(requestUrl.searchParams.get('format')).toBe('json');
    expect(requestUrl.searchParams.get('apikey')).toBe('test-opentripmap-key');
  });

  it('converts a selected 100-mile radius to meters', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([]),
    });

    await handlePlacesRequest({
      method: 'POST',
      body: {
        action: 'nearby',
        latitude: 35.7,
        longitude: -78.8,
        radiusMiles: 100,
      },
    });

    const requestUrl = new URL(global.fetch.mock.calls[0][0]);
    expect(requestUrl.searchParams.get('radius')).toBe('160934');
  });

  it('rejects radii outside the supported 1-to-100-mile range', async () => {
    const result = await handlePlacesRequest({
      method: 'POST',
      body: {
        action: 'nearby',
        latitude: 35.7,
        longitude: -78.8,
        radiusMiles: 101,
      },
    });

    expect(result.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects radii below 1 mile', async () => {
    const result = await handlePlacesRequest({
      method: 'POST',
      body: {
        action: 'nearby',
        latitude: 35.7,
        longitude: -78.8,
        radiusMiles: 0,
      },
    });

    expect(result.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('loads details using an OpenTripMap xid', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ xid: 'N123', name: 'Local Museum' }),
    });

    const result = await handlePlacesRequest({
      method: 'POST',
      body: { action: 'details', xid: 'N123' },
    });

    expect(result.body.name).toBe('Local Museum');
    expect(global.fetch.mock.calls[0][0]).toContain('/places/xid/N123?');
  });

  it('finds matching OpenStreetMap hours and image tags near a place', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          elements: [
            {
              type: 'way',
              id: 12,
              center: { lat: 35.701, lon: -78.8 },
              tags: {
                name: 'Local Theatre',
                opening_hours: 'Mo-Fr 10:00-22:00',
                wikimedia_commons: 'File:Local Theatre.jpg',
              },
            },
            {
              type: 'node',
              id: 34,
              lat: 35.7,
              lon: -78.8,
              tags: { name: 'Local Theatre' },
            },
          ],
        }),
    });

    const result = await handlePlacesRequest({
      method: 'POST',
      body: {
        action: 'osmDetails',
        name: 'Local Theatre',
        latitude: 35.7,
        longitude: -78.8,
      },
    });
    const [requestUrl, requestOptions] = global.fetch.mock.calls[0];
    const query = new URLSearchParams(requestOptions.body).get('data');

    expect(result.status).toBe(200);
    expect(result.body.place).toEqual({
      type: 'way',
      id: 12,
      name: 'Local Theatre',
      openingHours: 'Mo-Fr 10:00-22:00',
      image: null,
      wikimediaCommons: 'File:Local Theatre.jpg',
    });
    expect(requestUrl).toBe('https://overpass-api.de/api/interpreter');
    expect(requestOptions.method).toBe('POST');
    expect(query).toContain('around:120,35.7,-78.8');
    expect(query).toContain('"^Local Theatre$"');
  });

  it('rejects invalid OpenStreetMap lookup input', async () => {
    const result = await handlePlacesRequest({
      method: 'POST',
      body: {
        action: 'osmDetails',
        name: ' ',
        latitude: 35.7,
        longitude: -78.8,
      },
    });

    expect(result.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('requires server configuration and rejects unsupported methods', async () => {
    delete process.env.OPENTRIPMAP_API_KEY;
    const missingKey = await handlePlacesRequest({
      method: 'POST',
      body: { action: 'nearby', latitude: 35.7, longitude: -78.8 },
    });
    const wrongMethod = await handlePlacesRequest({
      method: 'GET',
      body: {},
    });

    expect(missingKey.status).toBe(503);
    expect(wrongMethod.status).toBe(405);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
