const COUNTRY_CODES = new Set(['US', 'IN', 'GB', 'CA', 'AU', 'DE', 'JP', 'BR']);

const decodeXml = (value = '') => value
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
  .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>');

const getTag = (item, tag) => {
  const match = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return decodeXml(match?.[1]?.trim() || '');
};

const parseRss = (xml) => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((match) => {
  const item = match[1];
  return {
    title: getTag(item, 'title'),
    url: getTag(item, 'link'),
    publishedAt: getTag(item, 'pubDate'),
    source: getTag(item, 'source') || 'Google News',
  };
}).filter((story) => story.title && story.url);

export default async (request) => {
  const requestUrl = new URL(request.url);
  const country = (requestUrl.searchParams.get('country') || 'US').toUpperCase();
  const query = requestUrl.searchParams.get('query') || '';

  if (!COUNTRY_CODES.has(country)) {
    return Response.json({ error: 'Unsupported country.' }, { status: 400 });
  }

  const feedUrl = new URL('https://news.google.com/rss/search');
  feedUrl.searchParams.set('q', query || 'news');
  feedUrl.searchParams.set('hl', 'en-US');
  feedUrl.searchParams.set('gl', country);
  feedUrl.searchParams.set('ceid', `${country}:en`);

  try {
    const response = await fetch(feedUrl, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
    });
    if (!response.ok) throw new Error(`Google News returned ${response.status}`);
    const stories = parseRss(await response.text()).slice(0, 18);
    return Response.json({ stories, provider: 'Google News RSS' }, {
      headers: { 'Cache-Control': 'public, max-age=300' },
    });
  } catch (error) {
    return Response.json({ error: 'Google News is temporarily unavailable.' }, { status: 502 });
  }
};

export const config = {
  path: '/api/news',
  method: ['GET'],
};
