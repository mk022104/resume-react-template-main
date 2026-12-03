import { searchHotels } from './pilotHotelMcp';

const mockResponse = (body, status = 200, contentType = 'text/event-stream') => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => contentType },
  text: async () => body,
});

const eventResponse = (envelope) =>
  mockResponse(`event: message\ndata: ${JSON.stringify(envelope)}\n\n`);

describe('Pilot Hotels MCP client', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  afterEach(() => {
    delete global.fetch;
  });

  test('initializes the MCP session and sends a hotel search tool call', async () => {
    const payload = { hotels: [{ hotel_id: 'hotel-1', name: 'Example' }] };
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        eventResponse({
          jsonrpc: '2.0',
          id: 1,
          result: { protocolVersion: '2025-03-26' },
        })
      )
      .mockResolvedValueOnce(
        mockResponse('', 202, '')
      )
      .mockResolvedValueOnce(
        eventResponse({
          jsonrpc: '2.0',
          id: 123,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload) }],
          },
        })
      );

    await expect(
      searchHotels({
        location: 'Paris, France',
        check_in: '2026-12-10',
        check_out: '2026-12-12',
        guests: 2,
        rooms: 1,
        offset: 0,
      })
    ).resolves.toEqual(payload);

    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      'https://mcp.pilotplans.com/mcp',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
        },
      })
    );
    expect(JSON.parse(global.fetch.mock.calls[2][1].body)).toMatchObject({
      method: 'tools/call',
      params: {
        name: 'search_hotels',
        arguments: { location: 'Paris, France', offset: 0 },
      },
    });
  });
});
