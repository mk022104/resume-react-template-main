const flightSearch = require('../../../../api/flight-search');

describe('Vercel flight-search function', () => {
  const originalApiKey = process.env.SERPAPI_API_KEY;

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.SERPAPI_API_KEY;
    } else {
      process.env.SERPAPI_API_KEY = originalApiKey;
    }
  });

  it('returns the shared handler result using Vercel response methods', async () => {
    const req = {
      method: 'POST',
      body: {
        origin: 'RDU',
        destination: 'JFK',
        departureDate: '2099-01-10',
        returnDate: '2099-01-15',
        passengers: 10,
        tripType: 'round-trip',
      },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await flightSearch(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Choose between 1 and 9 passengers.',
    });
  });

  it('rejects non-POST requests', async () => {
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await flightSearch({ method: 'GET', body: {} }, res);

    expect(res.status).toHaveBeenCalledWith(405);
    expect(res.json).toHaveBeenCalledWith({ error: 'Method not allowed.' });
  });
});
