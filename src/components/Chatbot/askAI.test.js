import { askChatGPTStyle } from './askAI';

const originalFetch = global.fetch;
const jsonResponse = (body, ok = true) => ({
  ok,
  status: ok ? 200 : 503,
  json: jest.fn().mockResolvedValue(body),
});

beforeEach(() => {
  global.fetch = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('returns the SerpApi Google chat reply from the server route', async () => {
  global.fetch.mockResolvedValue(jsonResponse({ reply: 'Google result' }));

  await expect(askChatGPTStyle('hello')).resolves.toBe('Google result');
  expect(global.fetch).toHaveBeenCalledWith(
    '/api/chat',
    expect.objectContaining({ method: 'POST' })
  );
});

test('returns null when the SerpApi chat route fails', async () => {
  global.fetch.mockResolvedValue(jsonResponse({}, false));

  await expect(askChatGPTStyle('hello')).resolves.toBeNull();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
