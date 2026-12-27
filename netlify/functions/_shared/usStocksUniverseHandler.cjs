const SERPAPI_URL = 'https://serpapi.com/search.json';
const TRENDS = ['most-active', 'gainers', 'losers'];

const jsonError = (status, error) => ({ status, body: { error } });
const numberOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const callMarketTrend = async (trend, apiKey) => {
  const url = new URL(SERPAPI_URL);
  url.searchParams.set('engine', 'google_finance_markets');
  url.searchParams.set('trend', trend);
  url.searchParams.set('hl', 'en');
  url.searchParams.set('gl', 'us');
  url.searchParams.set('api_key', apiKey);
  const response = await fetch(url);
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) throw new Error(data?.error || `SerpApi returned an error (${response.status}).`);
  return data;
};

const flattenResults = (data, trend) => {
  const source = [
    ...(Array.isArray(data?.stocks) ? data.stocks : []),
    ...Object.values(data?.markets || {}).flat(),
    ...(Array.isArray(data?.market_trends) ? data.market_trends : []),
  ];
  return source.filter((item) => item && (item.stock || item.symbol || item.name)).map((item) => {
    const rawSymbol = String(item.stock || item.symbol || '').trim();
    const [symbol, exchange = 'US'] = rawSymbol.includes(':') ? rawSymbol.split(':') : [rawSymbol, 'US'];
    const movement = item.price_movement || {};
    return {
      symbol,
      name: item.name || item.title || symbol,
      exchange,
      price: numberOrNull(item.price ?? item.extracted_price),
      change: numberOrNull(movement.value),
      changePercent: numberOrNull(movement.percentage),
      volume: numberOrNull(item.volume),
      trend,
      access: 'Market quote',
      updatedAt: data?.search_metadata?.processed_at || null,
    };
  });
};

const handleUsStocksUniverseRequest = async ({ query = {} }) => {
  const apiKey = process.env.SERPAPI_FINANCE_API_KEY;
  if (!apiKey) return jsonError(503, 'All US stocks requires SERPAPI_FINANCE_API_KEY in the server environment.');
  const priceFilter = String(query.priceFilter || 'all');
  if (!['all', 'falling', 'low-to-high', 'high-to-low'].includes(priceFilter)) return jsonError(400, 'Unsupported price filter.');
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(10, Number.parseInt(query.limit, 10) || 50));

  try {
    const responses = await Promise.all(TRENDS.map((trend) => callMarketTrend(trend, apiKey).catch(() => null)));
    const unique = new Map();
    responses.forEach((data, index) => flattenResults(data, TRENDS[index]).forEach((item) => {
      const key = `${item.symbol}:${item.exchange}`;
      if (!unique.has(key)) unique.set(key, item);
    }));
    const rows = [...unique.values()].filter((item) => priceFilter !== 'falling' || (item.changePercent !== null && item.changePercent < 0));
    const direction = priceFilter === 'low-to-high' ? 1 : -1;
    rows.sort((left, right) => {
      if (priceFilter === 'all' || priceFilter === 'falling') return String(left.symbol).localeCompare(String(right.symbol));
      return ((left.price ?? Infinity) - (right.price ?? Infinity)) * direction;
    });
    const total = rows.length;
    const start = (page - 1) * limit;
    return { status: 200, body: {
      stocks: rows.slice(start, start + limit), total, page, limit,
      totalPages: Math.max(1, Math.ceil(total / limit)), priceFilter, fetchedAt: new Date().toISOString(),
      source: 'SerpApi Google Finance market trends', limitedCoverage: true,
    } };
  } catch (error) {
    return jsonError(502, error.message || 'All US stocks could not be loaded.');
  }
};

module.exports = handleUsStocksUniverseRequest;
