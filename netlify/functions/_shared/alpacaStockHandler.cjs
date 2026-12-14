const ALPACA_DATA_URL = 'https://data.alpaca.markets/v2/stocks';
const ALPACA_SCREENER_URL = 'https://data.alpaca.markets/v1beta1/screener/stocks';
const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,11}$/;

const jsonError = (status, error) => ({ status, body: { error } });

const normalizeSymbol = (value) =>
  typeof value === 'string' ? value.trim().toUpperCase() : '';

const numberOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const normalizeBar = (bar) => (bar
  ? {
      timestamp: bar.t || null,
      open: numberOrNull(bar.o),
      high: numberOrNull(bar.h),
      low: numberOrNull(bar.l),
      close: numberOrNull(bar.c),
      volume: numberOrNull(bar.v),
      vwap: numberOrNull(bar.vw),
    }
  : null);

const normalizeSnapshot = (symbol, data) => {
  const latestTrade = data?.latestTrade || {};
  const latestQuote = data?.latestQuote || {};
  const dailyBar = normalizeBar(data?.dailyBar);
  const previousDailyBar = normalizeBar(data?.prevDailyBar);
  const latestPrice = numberOrNull(latestTrade.p ?? dailyBar?.close);
  const previousClose = numberOrNull(previousDailyBar?.close);
  const change = latestPrice !== null && previousClose !== null
    ? latestPrice - previousClose
    : null;
  const changePercent = change !== null && previousClose
    ? (change / previousClose) * 100
    : null;

  return {
    symbol,
    price: latestPrice,
    change,
    changePercent,
    latestTrade: {
      price: numberOrNull(latestTrade.p),
      size: numberOrNull(latestTrade.s),
      timestamp: latestTrade.t || null,
    },
    latestQuote: {
      bidPrice: numberOrNull(latestQuote.bp),
      bidSize: numberOrNull(latestQuote.bs),
      askPrice: numberOrNull(latestQuote.ap),
      askSize: numberOrNull(latestQuote.as),
      timestamp: latestQuote.t || null,
    },
    dailyBar,
    previousDailyBar,
    feed: process.env.ALPACA_DATA_FEED || 'iex',
    fetchedAt: new Date().toISOString(),
  };
};

const RANGE_CONFIG = {
  '1M': 35,
  '3M': 100,
  '1Y': 370,
};

const getHistoricalBars = async (symbol, range, apiKey, secretKey) => {
  const days = RANGE_CONFIG[range] || RANGE_CONFIG['1M'];
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - days);
  const url = new URL(`${ALPACA_DATA_URL}/${encodeURIComponent(symbol)}/bars`);
  url.searchParams.set('timeframe', '1Day');
  url.searchParams.set('start', start.toISOString());
  url.searchParams.set('limit', '500');
  url.searchParams.set('feed', process.env.ALPACA_DATA_FEED || 'iex');
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'APCA-API-KEY-ID': apiKey,
      'APCA-API-SECRET-KEY': secretKey,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(response.status === 429
      ? 'Alpaca rate limit reached. Please try again shortly.'
      : 'Alpaca historical stock data could not be loaded.');
    error.status = response.status;
    throw error;
  }
  return {
    symbol,
    range,
    bars: Array.isArray(data?.bars)
      ? data.bars.map((bar) => normalizeBar(bar)).filter((bar) => bar?.close !== null)
      : [],
    feed: process.env.ALPACA_DATA_FEED || 'iex',
  };
};

const getMarketMovers = async (apiKey, secretKey) => {
  const headers = {
    Accept: 'application/json',
    'APCA-API-KEY-ID': apiKey,
    'APCA-API-SECRET-KEY': secretKey,
  };
  const [moversResponse, activeResponse] = await Promise.all([
    fetch(`${ALPACA_SCREENER_URL}/movers?top=10`, { headers }),
    fetch(`${ALPACA_SCREENER_URL}/most-actives?by=volume&top=10`, { headers }),
  ]);
  const [movers, active] = await Promise.all([
    moversResponse.json().catch(() => null),
    activeResponse.json().catch(() => null),
  ]);
  if (!moversResponse.ok || !activeResponse.ok) {
    const status = [moversResponse.status, activeResponse.status].includes(429) ? 429 : 502;
    throw Object.assign(new Error(
      status === 429
        ? 'Alpaca rate limit reached. Please try again shortly.'
        : 'Alpaca market movers could not be loaded.'
    ), { status });
  }
  return {
    gainers: Array.isArray(movers?.gainers) ? movers.gainers : [],
    losers: Array.isArray(movers?.losers) ? movers.losers : [],
    mostActives: Array.isArray(active?.most_actives) ? active.most_actives : [],
    lastUpdated: movers?.last_updated || active?.last_updated || null,
  };
};

const handleAlpacaStockRequest = async ({ method, query, body }) => {
  if (method !== 'GET' && method !== 'POST') return jsonError(405, 'Method not allowed.');

  const apiKey = process.env.ALPACA_API_KEY;
  const secretKey = process.env.ALPACA_SECRET_KEY;
  if (!apiKey || !secretKey) {
    return jsonError(503, 'Stock data is not configured on the server.');
  }

  const requestedSymbol = method === 'GET'
    ? query?.symbol
    : typeof body === 'string'
      ? (() => {
          try { return JSON.parse(body)?.symbol; } catch (error) { return ''; }
        })()
      : body?.symbol;
  const view = method === 'GET' ? query?.view : body?.view;
  if (view === 'movers') {
    try {
      return { status: 200, body: await getMarketMovers(apiKey, secretKey) };
    } catch (error) {
      return jsonError(error.status === 429 ? 429 : 502, error.message);
    }
  }
  const symbol = normalizeSymbol(requestedSymbol);
  if (!SYMBOL_PATTERN.test(symbol)) {
    return jsonError(400, 'Enter a valid stock symbol, such as AAPL or TSLA.');
  }

  if (view === 'bars') {
    const range = RANGE_CONFIG[query?.range] ? query.range : '1M';
    try {
      return { status: 200, body: await getHistoricalBars(symbol, range, apiKey, secretKey) };
    } catch (error) {
      return jsonError(error.status === 429 ? 429 : 502, error.message);
    }
  }

  const url = new URL(`${ALPACA_DATA_URL}/${encodeURIComponent(symbol)}/snapshot`);
  url.searchParams.set('feed', process.env.ALPACA_DATA_FEED || 'iex');
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'APCA-API-KEY-ID': apiKey,
        'APCA-API-SECRET-KEY': secretKey,
      },
    });
  } catch (error) {
    return jsonError(502, 'Alpaca stock data could not be reached.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      return jsonError(502, 'Alpaca rejected the server credentials or data-feed access.');
    }
    if (response.status === 404) return jsonError(404, `No stock data was found for ${symbol}.`);
    if (response.status === 429) return jsonError(429, 'Alpaca rate limit reached. Please try again shortly.');
    return jsonError(502, data?.message || `Alpaca returned an error (${response.status}).`);
  }

  return {
    status: 200,
    body: normalizeSnapshot(symbol, data),
  };
};

module.exports = handleAlpacaStockRequest;
