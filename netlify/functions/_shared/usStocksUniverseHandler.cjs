const SERPAPI_URL = 'https://serpapi.com/search.json';
const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart';
const YAHOO_SCREENER_URL = 'https://query2.finance.yahoo.com/v1/finance/screener/predefined/saved';
const YAHOO_CUSTOM_SCREENER_URL = 'https://query2.finance.yahoo.com/v1/finance/screener';
const YAHOO_RANGE_DAYS = { '1M': 35, '3M': 100, '1Y': 370, '5Y': 1830, MAX: 3650 };
const TRENDS = ['most-active', 'gainers', 'losers'];
const FALLBACK_TICKERS = [
  ['AAPL', 'Apple', 'NASDAQ'], ['AMZN', 'Amazon', 'NASDAQ'], ['AVGO', 'Broadcom', 'NASDAQ'],
  ['BAC', 'Bank of America', 'NYSE'], ['COST', 'Costco', 'NASDAQ'], ['DIS', 'Walt Disney', 'NYSE'],
  ['GOOGL', 'Alphabet', 'NASDAQ'], ['JPM', 'JPMorgan Chase', 'NYSE'], ['META', 'Meta Platforms', 'NASDAQ'],
  ['MSFT', 'Microsoft', 'NASDAQ'], ['NFLX', 'Netflix', 'NASDAQ'], ['NVDA', 'NVIDIA', 'NASDAQ'],
  ['ORCL', 'Oracle', 'NYSE'], ['TSLA', 'Tesla', 'NASDAQ'], ['V', 'Visa', 'NYSE'], ['WMT', 'Walmart', 'NYSE'],
];
let quoteCache = null;
let quoteCacheTime = 0;
let fiveYearQuoteCache = null;
let fiveYearQuoteCacheTime = 0;
let yahooUniverseCache = null;
let yahooUniverseCacheTime = 0;
let yahooSessionCache = null;

const jsonError = (status, error) => ({ status, body: { error } });
const numberOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const normalizeMovement = (movement = {}) => {
  const rawPercent = numberOrNull(movement.percentage);
  const rawValue = numberOrNull(movement.value);
  const direction = String(movement.movement || '').toLowerCase();
  const sign = direction.includes('down') || direction.includes('fall') || direction.includes('loss') ? -1 : 1;
  return {
    change: rawValue === null ? null : (rawValue < 0 ? rawValue : rawValue * sign),
    changePercent: rawPercent === null ? null : (rawPercent < 0 ? rawPercent : rawPercent * sign),
  };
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

const callTickerQuote = async ([symbol, name, exchange], apiKey, window = '1D') => {
  const url = new URL(SERPAPI_URL);
  url.searchParams.set('engine', 'google_finance');
  url.searchParams.set('q', `${symbol}:${exchange}`);
  url.searchParams.set('hl', 'en');
  url.searchParams.set('window', window);
  url.searchParams.set('api_key', apiKey);
  const response = await fetch(url);
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) return null;
  const summary = data?.summary || {};
  const movement = summary.price_movement || {};
  const normalizedMovement = normalizeMovement(movement);
  const graph = Array.isArray(data?.graph)
    ? data.graph.map((point) => numberOrNull(point?.price ?? point?.extracted_price)).filter((price) => price !== null)
    : [];
  const fiveYearLow = graph.length ? Math.min(...graph) : null;
  const fiveYearHigh = graph.length ? Math.max(...graph) : null;
  const price = numberOrNull(summary.extracted_price ?? summary.price);
  return {
    symbol,
    name: summary.title || name,
    exchange,
    price,
    change: normalizedMovement.change,
    changePercent: normalizedMovement.changePercent,
    volume: numberOrNull(summary.volume),
    trend: 'quote',
    access: 'Market quote',
    updatedAt: summary.date || data?.search_metadata?.processed_at || null,
    fiveYearLow,
    fiveYearHigh,
    fiveYearChangePercent: graph.length > 1 && price !== null && graph[0]
      ? ((price - graph[0]) / graph[0]) * 100
      : null,
  };
};

const getFallbackQuotes = async (apiKey) => {
  if (quoteCache && Date.now() - quoteCacheTime < 5 * 60 * 1000) return quoteCache;
  const quotes = (await Promise.all(FALLBACK_TICKERS.map((ticker) => callTickerQuote(ticker, apiKey)))).filter(Boolean);
  quoteCache = quotes;
  quoteCacheTime = Date.now();
  return quotes;
};

const getFiveYearQuotes = async (rows, apiKey) => {
  const cacheKey = rows.map((item) => `${item.symbol}:${item.exchange}`).sort().join('|');
  if (fiveYearQuoteCache && fiveYearQuoteCacheTime > Date.now() - 5 * 60 * 1000 && fiveYearQuoteCache.key === cacheKey) {
    return fiveYearQuoteCache.quotes;
  }
  const quotes = await Promise.all(rows.map((item) => callTickerQuote(
    [item.symbol, item.name, item.exchange],
    apiKey,
    '5Y',
  )));
  fiveYearQuoteCache = { key: cacheKey, quotes: quotes.filter(Boolean) };
  fiveYearQuoteCacheTime = Date.now();
  return fiveYearQuoteCache.quotes;
};

const callYahooQuote = async (item) => {
  try {
    const url = new URL(`${YAHOO_CHART_URL}/${encodeURIComponent(item.symbol)}`);
    url.searchParams.set('range', '1d');
    url.searchParams.set('interval', '1d');
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.chart?.error) return null;
    const meta = data?.chart?.result?.[0]?.meta || {};
    const price = numberOrNull(meta.regularMarketPrice ?? meta.previousClose);
    const previousClose = numberOrNull(meta.previousClose ?? meta.chartPreviousClose);
    const change = price !== null && previousClose !== null ? price - previousClose : null;
    return {
      price,
      change,
      changePercent: change !== null && previousClose ? (change / previousClose) * 100 : null,
      volume: numberOrNull(meta.regularMarketVolume),
      currency: meta.currency || null,
      yahooExchange: meta.exchangeName || null,
      quoteSource: 'Yahoo Finance',
    };
  } catch (error) {
    return null;
  }
};

const normalizeYahooUniverseQuote = (quote) => {
  const price = numberOrNull(quote?.regularMarketPrice);
  const change = numberOrNull(quote?.regularMarketChange);
  const changePercent = numberOrNull(quote?.regularMarketChangePercent);
  if (!quote?.symbol || price === null) return null;
  return {
    symbol: quote.symbol,
    name: quote.longName || quote.shortName || quote.symbol,
    exchange: quote.fullExchangeName || quote.exchange || 'US',
    price,
    change,
    changePercent,
    volume: numberOrNull(quote.regularMarketVolume),
    averageVolume: numberOrNull(quote.averageDailyVolume3Month),
    marketCap: numberOrNull(quote.marketCap),
    week52Low: numberOrNull(quote.fiftyTwoWeekLow),
    week52High: numberOrNull(quote.fiftyTwoWeekHigh),
    currency: quote.currency || 'USD',
    trend: 'yahoo-finance',
    access: 'Yahoo Finance quote',
    updatedAt: quote.regularMarketTime ? new Date(quote.regularMarketTime * 1000).toISOString() : null,
  };
};

const getYahooUniverse = async () => {
  if (yahooUniverseCache && Date.now() - yahooUniverseCacheTime < 60 * 1000) return yahooUniverseCache;
  const getYahooSession = async () => {
    if (yahooSessionCache && yahooSessionCache.expiresAt > Date.now()) return yahooSessionCache;
    const cookieResponse = await fetch('https://fc.yahoo.com', { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const setCookie = typeof cookieResponse.headers.getSetCookie === 'function'
      ? cookieResponse.headers.getSetCookie()
      : [cookieResponse.headers.get('set-cookie') || ''];
    const cookie = setCookie.map((value) => value.split(';')[0]).filter(Boolean).join('; ');
    const crumbResponse = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
      headers: { Cookie: cookie, 'User-Agent': 'Mozilla/5.0' },
    });
    const crumb = (await crumbResponse.text()).trim();
    if (!crumb || crumb.includes('<')) throw new Error('Yahoo Finance authentication could not be established.');
    yahooSessionCache = { cookie, crumb, expiresAt: Date.now() + 10 * 60 * 1000 };
    return yahooSessionCache;
  };
  const fetchPage = async (offset) => {
    const session = await getYahooSession();
    const url = new URL(YAHOO_CUSTOM_SCREENER_URL);
    url.searchParams.set('crumb', session.crumb);
    url.searchParams.set('formatted', 'false');
    url.searchParams.set('lang', 'en-US');
    url.searchParams.set('region', 'US');
    url.searchParams.set('corsDomain', 'finance.yahoo.com');
    const response = await fetch(url, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Cookie: session.cookie, 'User-Agent': 'Mozilla/5.0' },
      body: JSON.stringify({
        offset,
        size: 250,
        sortField: 'ticker',
        sortType: 'ASC',
        quoteType: 'EQUITY',
        query: { operator: 'AND', operands: [{ operator: 'EQ', operands: ['region', 'us'] }] },
      }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.finance?.error) {
      throw new Error(data?.finance?.error?.description || `Yahoo Finance stock universe request failed (${response.status}).`);
    }
    return Array.isArray(data?.finance?.result?.[0]?.quotes) ? data.finance.result[0].quotes : [];
  };
  const pages = await Promise.all([fetchPage(0), fetchPage(250)]);
  const quotes = pages.flat().map(normalizeYahooUniverseQuote).filter(Boolean);
  if (quotes.length < 5) throw new Error('Yahoo Finance returned too few US stocks.');
  yahooUniverseCache = quotes;
  yahooUniverseCacheTime = Date.now();
  return quotes;
};

const getYahooHistoricalBars = async (symbol, range = '1M') => {
  const days = YAHOO_RANGE_DAYS[range] || YAHOO_RANGE_DAYS['1M'];
  const url = new URL(`${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}`);
  url.searchParams.set('period1', String(Math.floor((Date.now() - days * 24 * 60 * 60 * 1000) / 1000)));
  url.searchParams.set('period2', String(Math.floor(Date.now() / 1000)));
  url.searchParams.set('interval', '1d');
  url.searchParams.set('events', 'history');
  const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' } });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.chart?.error) {
    throw new Error(data?.chart?.error?.description || `Yahoo Finance could not load ${symbol} history.`);
  }
  const result = data?.chart?.result?.[0];
  const timestamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const quote = result?.indicators?.quote?.[0] || {};
  return {
    symbol,
    range,
    bars: timestamps.map((timestamp, index) => ({
      timestamp: new Date(timestamp * 1000).toISOString(),
      open: numberOrNull(quote.open?.[index]),
      high: numberOrNull(quote.high?.[index]),
      low: numberOrNull(quote.low?.[index]),
      close: numberOrNull(quote.close?.[index]),
      volume: numberOrNull(quote.volume?.[index]),
    })).filter((bar) => bar.close !== null),
    feed: 'Yahoo Finance',
  };
};

const handleYahooBarsRequest = async ({ query = {} }) => {
  const symbol = String(query.symbol || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,11}$/.test(symbol)) return jsonError(400, 'Enter a valid stock symbol.');
  try {
    return { status: 200, body: await getYahooHistoricalBars(symbol, query.range) };
  } catch (error) {
    return jsonError(502, error.message || 'Yahoo Finance historical data could not be loaded.');
  }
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
    const normalizedMovement = normalizeMovement(movement);
    return {
      symbol,
      name: item.name || item.title || symbol,
      exchange,
      price: numberOrNull(item.price ?? item.extracted_price),
      change: normalizedMovement.change,
      changePercent: normalizedMovement.changePercent,
      volume: numberOrNull(item.volume),
      trend,
      access: 'Market quote',
      updatedAt: data?.search_metadata?.processed_at || null,
    };
  });
};

const handleUsStocksUniverseRequest = async ({ query = {} }) => {
  const apiKey = process.env.SERPAPI_FINANCE_API_KEY;
  const search = String(query.search || '').trim().toLowerCase();
  const priceFilter = String(query.priceFilter || 'all');
  if (!['all', 'falling', 'low-to-high', 'high-to-low', '5y-low', '5y-high'].includes(priceFilter)) return jsonError(400, 'Unsupported price filter.');
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 15));

  try {
    let rows = await getYahooUniverse();
    if (search) {
      rows = rows.filter((item) => `${item.symbol} ${item.name} ${item.exchange}`.toLowerCase().includes(search));
    }
    if (priceFilter === '5y-low' || priceFilter === '5y-high') {
      if (!apiKey) return jsonError(503, '5-year filters require SERPAPI_FINANCE_API_KEY for historical chart data.');
      const fiveYearQuotes = await getFiveYearQuotes(rows, apiKey);
      const historicalBySymbol = new Map(fiveYearQuotes.map((item) => [`${item.symbol}:${item.exchange}`, item]));
      rows = rows.map((item) => ({ ...item, ...(historicalBySymbol.get(`${item.symbol}:${item.exchange}`) || {}) }));
    }
    rows = rows.filter((item) => priceFilter !== 'falling' || (item.changePercent !== null && item.changePercent < 0));
    const direction = priceFilter === 'low-to-high' || priceFilter === '5y-low' ? 1 : -1;
    rows.sort((left, right) => {
      if (priceFilter === 'all' || priceFilter === 'falling') return String(left.symbol).localeCompare(String(right.symbol));
      if (priceFilter === '5y-low' || priceFilter === '5y-high') {
        const leftDistance = left.price !== null && left.fiveYearLow !== null && left.fiveYearHigh !== null
          ? (left.price - left.fiveYearLow) / Math.max(0.01, left.fiveYearHigh - left.fiveYearLow)
          : null;
        const rightDistance = right.price !== null && right.fiveYearLow !== null && right.fiveYearHigh !== null
          ? (right.price - right.fiveYearLow) / Math.max(0.01, right.fiveYearHigh - right.fiveYearLow)
          : null;
        return ((leftDistance ?? (priceFilter === '5y-low' ? Infinity : -Infinity)) - (rightDistance ?? (priceFilter === '5y-low' ? Infinity : -Infinity))) * direction;
      }
      return ((left.price ?? Infinity) - (right.price ?? Infinity)) * direction;
    });
    const total = rows.length;
    const start = (page - 1) * limit;
    return { status: 200, body: {
      stocks: rows.slice(start, start + limit), total, page, limit, search,
      totalPages: Math.max(1, Math.ceil(total / limit)), priceFilter, fetchedAt: new Date().toISOString(),
      source: 'Yahoo Finance',
      limitedCoverage: true,
    } };
  } catch (error) {
    return jsonError(502, error.message || 'All US stocks could not be loaded.');
  }
};

module.exports = handleUsStocksUniverseRequest;
module.exports.handleYahooBarsRequest = handleYahooBarsRequest;
