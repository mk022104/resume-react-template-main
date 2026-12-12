import netlifyNewsHandler from '../netlify/functions/news.mjs';

export default async function handler(request, response) {
  const protocol = request.headers['x-forwarded-proto'] || 'https';
  const host = request.headers.host || 'localhost';
  const requestUrl = new URL(request.url || '/api/news', `${protocol}://${host}`);
  const webRequest = new Request(requestUrl, { method: request.method || 'GET' });
  const webResponse = await netlifyNewsHandler(webRequest);
  const body = await webResponse.text();

  webResponse.headers.forEach((value, key) => response.setHeader(key, value));
  response.status(webResponse.status).send(body);
}
