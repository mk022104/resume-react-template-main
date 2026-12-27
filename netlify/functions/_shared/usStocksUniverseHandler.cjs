const ASSETS_URL = 'https://api.alpaca.markets/v2/assets';
const SNAPSHOTS_URL = 'https://data.alpaca.markets/v2/stocks/snapshots';
const EXCHANGES = new Set(['ALL', 'AMEX', 'ARCA', 'BATS', 'NASDAQ', 'NYSE', 'NYSEARCA', 'OTC', 'TXSE']);
const MAX_PAGE_SIZE = 100;
const CACHE_TTL = 10 * 60 * 1000;

let assetCache = null;
let assetCacheTime = 0;

const jsonError = (status, error) => ({ status, body: { error } });
const numberOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const getAssets = async (apiKey, secretKey, exchange) => {
  if (!exchange && assetCache && Date.now() - assetCacheTime < CACHE_TTL) return assetCache;
  const url = new URL(ASSETS_URL);
  url.searchParams.set('status', 'active');
  url.searchParams.set('asset_class', 'us_equity');
  if (exchange) url.searchParams.set('exchange', exchange);
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'APCA-API-KEY-ID': apiKey,
      'APCA-API-SECRET-KEY': secretKey,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data)) {
    throw Object.assign(new Error('Alpaca US stock directory could not be loaded.'), { status: response.status || 502 });
  }
  if (!exchange) {
    assetCache = data;
    assetCacheTime = Date.now();
  }
  return data;
};

const getSnapshots = async (symbols, apiKey, secretKey) => {
  if (!symbols.length) return {};
  const url = new URL(SNAPSHOTS_URL);
  url.searchParams.set('symbols', symbols.join(','));
  url.searchParams.set('feed', process.env.ALPACA_DATA_FEED || 'iex');
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'APCA-API-KEY-ID': apiKey,
      'APCA-API-SECRET-KEY': secretKey,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== 'object') {
    throw Object.assign(new Error('Alpaca US stock market snapshots could not be loaded.'), { status: response.status || 502 });
  }
  return data;
};

const toReportRow = (asset, snapshot) => {
  const daily = snapshot?.dailyBar || {};
  const previous = snapshot?.prevDailyBar || {};
  const price = numberOrNull(snapshot?.latestTrade?.p ?? daily.c);
  const previousClose = numberOrNull(previous.c);
  const change = price !== null && previousClose !== null ? price - previousClose : null;
  const changePercent = change !== null && previousClose ? (change / previousClose) * 100 : null;
  return {
    symbol: asset.symbol,
    name: asset.name,
    exchange: asset.exchange,
    status: asset.status,
    tradable: Boolean(asset.tradable),
    marginable: Boolean(asset.marginable),
    shortable: Boolean(asset.shortable),
    easyToBorrow: Boolean(asset.easy_to_borrow),
    fractionable: Boolean(asset.fractionable),
    price,
    previousClose,
    change,
    changePercent,
    volume: numberOrNull(snapshot?.dailyBar?.v),
    updatedAt: snapshot?.latestTrade?.t || snapshot?.dailyBar?.t || null,
  };
};

const handleUsStocksUniverseRequest = async ({ query = {} }) => {
  const apiKey = process.env.ALPACA_API_KEY;
  const secretKey = process.env.ALPACA_SECRET_KEY;
  if (!apiKey || !secretKey) {
    return jsonError(503, 'All US stocks requires ALPACA_API_KEY and ALPACA_SECRET_KEY in the server environment.');
  }

  const search = String(query.search || '').trim().toLowerCase();
  const exchangeValue = String(query.exchange || 'ALL').toUpperCase();
  const exchange = exchangeValue === 'ALL' ? '' : exchangeValue;
  if (!EXCHANGES.has(exchangeValue)) return jsonError(400, 'Unsupported stock exchange filter.');
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(10, Number.parseInt(query.limit, 10) || 50));
  const sort = ['symbol', 'name', 'price', 'changePercent', 'volume'].includes(query.sort) ? query.sort : 'symbol';
  const direction = query.direction === 'desc' ? -1 : 1;

  try {
    const assets = await getAssets(apiKey, secretKey, exchange);
    const filtered = assets.filter((asset) => {
      if (!search) return true;
      return `${asset.symbol} ${asset.name}`.toLowerCase().includes(search);
    });
    const needsSnapshots = ['price', 'changePercent', 'volume'].includes(sort);
    let rows = filtered;
    let snapshots = {};
    if (needsSnapshots) {
      snapshots = await getSnapshots(filtered.slice(0, 1000).map((asset) => asset.symbol), apiKey, secretKey);
      rows = filtered.map((asset) => toReportRow(asset, snapshots[asset.symbol]));
    }
    rows.sort((left, right) => {
      const leftValue = sort === 'name' ? left.name : sort === 'symbol' ? left.symbol : left[sort];
      const rightValue = sort === 'name' ? right.name : sort === 'symbol' ? right.symbol : right[sort];
      if (typeof leftValue === 'string' || typeof rightValue === 'string') return String(leftValue || '').localeCompare(String(rightValue || '')) * direction;
      return ((rightValue ?? -Infinity) - (leftValue ?? -Infinity)) * direction;
    });
    const total = rows.length;
    const start = (page - 1) * limit;
    const pageAssets = rows.slice(start, start + limit);
    const pageRows = needsSnapshots
      ? pageAssets
      : pageAssets.map((asset) => toReportRow(asset, {}));
    return {
      status: 200,
      body: {
        stocks: pageRows,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        exchange: exchangeValue,
        search,
        sort,
        direction: direction === -1 ? 'desc' : 'asc',
        fetchedAt: new Date().toISOString(),
        source: 'Alpaca assets and stock snapshots',
      },
    };
  } catch (error) {
    return jsonError(error.status || 502, error.message || 'All US stocks could not be loaded.');
  }
};

module.exports = handleUsStocksUniverseRequest;
