import financeHandler from '../netlify/functions/finance.mjs';

export default async function handler(request, response) {
  try {
    const protocol = request.headers['x-forwarded-proto'] || 'https';
    const host = request.headers.host || 'localhost';
    const requestUrl = new URL(request.url || '/api/finance', `${protocol}://${host}`);
    const webRequest = new Request(requestUrl, {
      method: request.method || 'GET',
      headers: request.headers,
    });
    const webResponse = await financeHandler(webRequest);
    const body = await webResponse.text();

    webResponse.headers.forEach((value, key) => response.setHeader(key, value));
    return response.status(webResponse.status).send(body);
  } catch (error) {
    return response.status(502).json({ error: 'Finance data is temporarily unavailable. Please try again.' });
  }
}
