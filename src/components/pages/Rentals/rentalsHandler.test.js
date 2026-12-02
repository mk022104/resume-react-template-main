const handleRentalsRequest = require('../../../../netlify/functions/_shared/rentalsHandler.cjs');

describe('RentCast rentals handler', () => {
  const originalApiKey = process.env.RENT_API_KEY;
  let originalFetch;

  beforeEach(() => {
    process.env.RENT_API_KEY = 'test-rentcast-key';
    originalFetch = global.fetch;
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.RENT_API_KEY;
    } else {
      process.env.RENT_API_KEY = originalApiKey;
    }
  });

  it('searches RentCast by coordinates and maps safe rental details', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve([
          {
            id: 'listing-1',
            formattedAddress: '100 Main St, Raleigh, NC 27601',
            propertyType: 'Apartment',
            bedrooms: 2,
            bathrooms: 1,
            squareFootage: 900,
            price: 1800,
            status: 'Active',
            listedDate: '2026-01-10T00:00:00.000Z',
            daysOnMarket: 4,
            latitude: 35.7,
            longitude: -78.8,
            listingAgent: { email: 'private@example.com' },
          },
        ]),
    });

    const result = await handleRentalsRequest({
      method: 'POST',
      body: {
        latitude: 35.7,
        longitude: -78.8,
        radiusMiles: 10,
        propertyType: 'Apartment|Condo',
      },
    });

    expect(result.status).toBe(200);
    expect(result.body[0]).toEqual(
      expect.objectContaining({
        formattedAddress: '100 Main St, Raleigh, NC 27601',
        propertyType: 'Apartment',
        bedrooms: 2,
        bathrooms: 1,
        squareFootage: 900,
        price: 1800,
      })
    );
    expect(result.body[0].listingAgent).toBeUndefined();
    const [url, options] = global.fetch.mock.calls[0];
    expect(url.toString()).toContain('latitude=35.7');
    expect(url.toString()).toContain('propertyType=Apartment%7CCondo');
    expect(options.headers['X-Api-Key']).toBe('test-rentcast-key');
  });

  it('rejects invalid coordinates before calling the provider', async () => {
    const result = await handleRentalsRequest({
      method: 'POST',
      body: {
        latitude: 91,
        longitude: -78.8,
        radiusMiles: 10,
        propertyType: 'Apartment|Condo',
      },
    });

    expect(result.status).toBe(400);
    expect(result.body.error).toContain('valid latitude and longitude');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('reports a missing server key without making a provider request', async () => {
    delete process.env.RENT_API_KEY;
    const result = await handleRentalsRequest({
      method: 'POST',
      body: {
        latitude: 35.7,
        longitude: -78.8,
        radiusMiles: 10,
        propertyType: 'Apartment|Condo',
      },
    });

    expect(result.status).toBe(503);
    expect(result.body.error).toContain('RENT_API_KEY');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
