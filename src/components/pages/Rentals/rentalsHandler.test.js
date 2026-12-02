const handleRentalsRequest = require('../../../../netlify/functions/_shared/rentalsHandler.cjs');

describe('ListingRail rentals handler', () => {
  const originalApiKey = process.env.LISTINGRAIL_API_KEY;
  let originalFetch;

  beforeEach(() => {
    process.env.LISTINGRAIL_API_KEY = 'test-listingrail-key';
    originalFetch = global.fetch;
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.LISTINGRAIL_API_KEY;
    } else {
      process.env.LISTINGRAIL_API_KEY = originalApiKey;
    }
  });

  const validRequest = {
    method: 'POST',
    body: {
      latitude: 35.7,
      longitude: -78.8,
      source: 'zillow-rentals',
    },
  };

  const geocodeResponse = {
    address: {
      city: 'Raleigh',
      postcode: '27601',
      state: 'North Carolina',
      'ISO3166-2-lvl4': 'US-NC',
      country_code: 'us',
    },
  };

  const listingResponse = {
    credits_remaining: 230,
    listings: [
      {
        id: 'listing-1',
        url: 'https://rentals.example.com/listing/1',
        source: 'zillow-rentals',
        title: 'Downtown Raleigh apartment',
        address: '100 Main St, Raleigh, NC 27601',
        city: 'Raleigh',
        region: 'NC',
        country: 'US',
        lat: 35.7,
        lng: -78.8,
        price: 1800,
        currency: 'USD',
        price_period: 'month',
        beds: 2,
        baths: 1,
        area: 900,
        area_unit: 'sqft',
        property_type: 'Apartment',
        listed_at: '2026-01-10T00:00:00.000Z',
        photos: ['https://images.example.com/rental.jpg'],
        raw: { private: 'provider-specific data' },
        agent: { phone: '5550100' },
      },
    ],
  };

  it('reverse-geocodes coordinates and searches the selected ListingRail rental source', async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(geocodeResponse),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(listingResponse),
      });

    const result = await handleRentalsRequest(validRequest);

    expect(result.status).toBe(200);
    expect(result.body).toEqual(
      expect.objectContaining({
        source: 'zillow-rentals',
        location: '27601',
        countryCode: 'US',
        creditsRemaining: 230,
      })
    );
    expect(result.body.listings[0]).toEqual(
      expect.objectContaining({
        address: '100 Main St, Raleigh, NC 27601',
        propertyType: 'Apartment',
        bedrooms: 2,
        bathrooms: 1,
        area: 900,
        currency: 'USD',
        photo: 'https://images.example.com/rental.jpg',
      })
    );
    expect(result.body.listings[0].raw).toBeUndefined();
    expect(result.body.listings[0].agent).toBeUndefined();
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch.mock.calls[0][0].toString()).toContain(
      'nominatim.openstreetmap.org/reverse'
    );
    expect(global.fetch.mock.calls[0][1].headers['User-Agent']).toContain(
      'MadhukarGangaPortfolio'
    );
    expect(global.fetch.mock.calls[1][0]).toBe(
      'https://listingrail.com/v1/listings/search'
    );
    expect(global.fetch.mock.calls[1][1].headers.Authorization).toBe(
      'Bearer test-listingrail-key'
    );
    expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toEqual({
      source: 'zillow-rentals',
      location: '27601',
      type: 'rent',
      limit: 20,
    });
  });

  it('rejects invalid coordinates before contacting providers', async () => {
    const result = await handleRentalsRequest({
      ...validRequest,
      body: { ...validRequest.body, latitude: 91 },
    });

    expect(result.status).toBe(400);
    expect(result.body.error).toContain('valid latitude and longitude');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects sources that do not cover the detected country', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          address: {
            city: 'Toronto',
            province: 'Ontario',
            'ISO3166-2-lvl4': 'CA-ON',
            country_code: 'ca',
          },
        }),
    });

    const result = await handleRentalsRequest(validRequest);

    expect(result.status).toBe(400);
    expect(result.body.error).toContain('does not cover this location');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('reports a missing ListingRail key without calling providers', async () => {
    delete process.env.LISTINGRAIL_API_KEY;
    const result = await handleRentalsRequest(validRequest);

    expect(result.status).toBe(503);
    expect(result.body.error).toContain('LISTINGRAIL_API_KEY');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('passes ListingRail credit exhaustion details to the page', async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(geocodeResponse),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 402,
        json: () =>
          Promise.resolve({
            detail: {
              message: 'No credits remain.',
              buy_url: 'https://listingrail.com/buy',
              upgrade_url: 'https://listingrail.com/plans',
            },
          }),
      });

    const result = await handleRentalsRequest(validRequest);

    expect(result.status).toBe(402);
    expect(result.body).toEqual({
      error: 'No credits remain.',
      buyUrl: 'https://listingrail.com/buy',
      upgradeUrl: 'https://listingrail.com/plans',
    });
  });
});
