const SERPAPI_URL = 'https://serpapi.com/search.json';
const SERPAPI_MARKETS_URL = 'https://serpapi.com/search.json';
const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,11}$/;
const WINDOWS = new Set(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'MAX']);
const NASDAQ_SYMBOLS = new Set([
  'AAPL',
  'AMZN',
  'AVGO',
  'COST',
  'DIS',
  'GOOGL',
  'META',
  'MSFT',
  'NFLX',
  'NVDA',
  'ORCL',
  'TSLA',
  'WMT',
]);
const NYSE_SYMBOLS = new Set(['BAC', 'JPM', 'V']);

const jsonError = (status, error, extra = {}) => ({
  status,
  body: { error, ...extra },
});

const normalizeSymbol = (value) =>
  typeof value === 'string' ? value.trim().toUpperCase() : '';

const getFinanceQuery = (symbol) => {
  if (symbol.includes(':')) return symbol;
  if (NASDAQ_SYMBOLS.has(symbol)) return `${symbol}:NASDAQ`;
  if (NYSE_SYMBOLS.has(symbol)) return `${symbol}:NYSE`;
  return `${symbol}:NASDAQ`;
};

const numberOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const numericText = (value) => {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return null;
  const number = Number(value.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(number) ? number : null;
};

const getStatValue = (stats, labels) => {
  const match = stats.find((stat) => labels.some((label) =>
    String(stat.label || '').toLowerCase().replace(/[^a-z0-9]/g, '') === label
  ));
  return match?.value || null;
};

const splitRange = (value) => {
  const values = typeof value === 'string' ? value.split(/\s[-–—]\s/) : [];
  return { low: values[0] || null, high: values[1] || null };
};

const normalizeGraph = (graph) => (Array.isArray(graph) ? graph : [])
  .filter((point) => point && typeof point === 'object')
  .map((point) => ({
    timestamp: point.date || null,
    close: numberOrNull(point.price ?? point.extracted_price),
    volume: numberOrNull(point.volume),
    currency: point.currency || null,
  }))
  .filter((point) => point.close !== null);

const normalizeFinanceResponse = (data, symbol, window) => {
  const summary = data?.summary || {};
  const movement = summary.price_movement || {};
  const graph = normalizeGraph(data?.graph);
  const latestGraph = graph[graph.length - 1];
  const previousGraph = graph[graph.length - 2];
  const marketItems = Object.values(data?.markets || {}).flat().filter(Boolean);
  const toMover = (item) => ({
    symbol: item.stock || item.name || '',
    price: numberOrNull(item.price ?? item.extracted_price),
    percent_change: numberOrNull(item.price_movement?.percentage),
    volume: numberOrNull(item.volume),
  });
  const price = numberOrNull(summary.extracted_price ?? latestGraph?.close);
  const change = numberOrNull(movement.value);
  const changePercent = numberOrNull(movement.percentage);
  const fetchedAt = new Date().toISOString();
  const stats = Array.isArray(data?.knowledge_graph?.key_stats?.stats)
    ? data.knowledge_graph.key_stats.stats
    : [];
  const dayRange = splitRange(getStatValue(stats, ['dayrange']));
  const yearRange = splitRange(getStatValue(stats, ['yearrange', '52weekrange']));
  const previousClose = numericText(getStatValue(stats, ['previousclose'])) ?? previousGraph?.close ?? null;
  const todayOpen = numericText(getStatValue(stats, ['open']));

  return {
    symbol: summary.stock || symbol,
    title: summary.title || symbol,
    exchange: summary.exchange || '',
    price,
    currency: summary.currency || latestGraph?.currency || 'USD',
    change,
    changePercent,
    movement: movement.movement || '',
    updatedAt: summary.date || data?.search_metadata?.processed_at || null,
    market: summary.market || null,
    graph,
    bars: graph,
    knowledgeGraph: data?.knowledge_graph || null,
    financials: Array.isArray(data?.financials) ? data.financials : [],
    newsResults: Array.isArray(data?.news_results) ? data.news_results : [],
    keyEvents: Array.isArray(data?.key_events) ? data.key_events : [],
    markets: data?.markets || {},
    discoverMore: Array.isArray(data?.discover_more) ? data.discover_more : [],
    gainers: marketItems
      .filter((item) => numberOrNull(item.price_movement?.percentage) > 0)
      .sort((a, b) => numberOrNull(b.price_movement?.percentage) - numberOrNull(a.price_movement?.percentage))
      .map(toMover),
    losers: marketItems
      .filter((item) => numberOrNull(item.price_movement?.percentage) < 0)
      .sort((a, b) => numberOrNull(a.price_movement?.percentage) - numberOrNull(b.price_movement?.percentage))
      .map(toMover),
    mostActives: marketItems.map(toMover),
    summary,
    window,
    fetchedAt,
    lastUpdated: fetchedAt,
    source: 'serpapi-google-finance',
    previousClose,
    details: {
      companyName: summary.title || symbol,
      stockSymbol: summary.stock || symbol,
      currentPrice: price,
      previousClose,
      todayOpen,
      dayHigh: numericText(dayRange.high),
      dayLow: numericText(dayRange.low),
      week52High: numericText(yearRange.high),
      week52Low: numericText(yearRange.low),
      marketCap: getStatValue(stats, ['mktcap', 'marketcap']),
      volume: getStatValue(stats, ['volume']),
      averageVolume: getStatValue(stats, ['avgvolume', 'averagevolume']),
      priceChange: change,
      priceChangePercent: changePercent,
    },
  };
};

const callFinance = async (query, window, apiKey) => {
  const url = new URL(SERPAPI_URL);
  url.searchParams.set('engine', 'google_finance');
  url.searchParams.set('q', query);
  url.searchParams.set('hl', 'en');
  url.searchParams.set('window', window);
  url.searchParams.set('api_key', apiKey);

  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw Object.assign(
      new Error('SerpApi Google Finance could not be reached.'),
      { status: 502 },
    );
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) {
    const status =
      response.status === 401 || response.status === 403
        ? 502
        : response.status >= 400
          ? response.status
          : 404;
    throw Object.assign(
      new Error(
        data?.error || `SerpApi returned an error (${response.status}).`,
      ),
      { status, data },
    );
  }
  return data;
};

const callFinanceMarkets = async (apiKey) => {
  const url = new URL(SERPAPI_MARKETS_URL);
  url.searchParams.set('engine', 'google_finance_markets');
  url.searchParams.set('trend', 'indexes');
  url.searchParams.set('hl', 'en');
  url.searchParams.set('gl', 'us');
  url.searchParams.set('api_key', apiKey);

  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw Object.assign(new Error('SerpApi Google Finance Markets could not be reached.'), { status: 502 });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) {
    throw Object.assign(
      new Error(data?.error || `SerpApi returned an error (${response.status}).`),
      { status: response.status >= 400 ? response.status : 502, data },
    );
  }
  return data;
};

const handleSerpApiFinanceRequest = async ({ method, query, body }) => {
  if (method !== 'GET' && method !== 'POST') return jsonError(405, 'Method not allowed.');

  const apiKey = process.env.SERPAPI_FINANCE_API_KEY;
  if (!apiKey) {
    return jsonError(503, 'Stock data is not configured. Set SERPAPI_FINANCE_API_KEY in the server environment.');
  }

  const request = method === 'GET' ? query || {} : body || {};
  if (request.view === 'movers') {
    try {
      const data = await callFinanceMarkets(apiKey);
      const summary = {
        stock: 'MARKETS',
        title: 'Market indexes',
        exchange: 'US markets',
        currency: 'USD',
        date: data?.search_metadata?.processed_at || null,
      };
      return {
        status: 200,
        body: normalizeFinanceResponse({ ...data, summary }, 'MARKETS', '1D'),
      };
    } catch (error) {
      return jsonError(error.status || 502, error.message);
    }
  }
  const symbol = normalizeSymbol(request.symbol || request.q || (request.view === 'movers' ? 'SPY' : ''));
  if (!SYMBOL_PATTERN.test(symbol)) {
    return jsonError(400, 'Enter a valid stock symbol, such as AAPL or TSLA.');
  }
  const requestedWindow = request.window || request.range;
  const window = WINDOWS.has(requestedWindow) ? requestedWindow : '1M';

  try {
    let data;
    try {
      data = await callFinance(getFinanceQuery(symbol), window, apiKey);
    } catch (error) {
      // Some international symbols are resolved better without a forced exchange.
      if (!symbol.includes(':') && error.status === 404) {
        data = await callFinance(symbol, window, apiKey);
      } else {
        throw error;
      }
    }
    if (Array.isArray(data?.suggestions) && !data.summary) {
      return jsonError(404, `No stock data was found for ${symbol}.`, { suggestions: data.suggestions });
    }
    return { status: 200, body: normalizeFinanceResponse(data, symbol, window) };
  } catch (error) {
    if (error.data?.suggestions) return jsonError(error.status || 404, error.message, { suggestions: error.data.suggestions });
    return jsonError(error.status || 502, error.message);
  }
};

module.exports = handleSerpApiFinanceRequest;
