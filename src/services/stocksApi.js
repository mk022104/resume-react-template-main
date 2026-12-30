export const getStockSnapshot = async (symbol, { signal } = {}) => {
  const params = new URLSearchParams({
    view: 'overview',
    symbol: symbol.trim().toUpperCase(),
  });
  const response = await fetch(`/api/stocks?${params.toString()}`, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'Stock data could not be loaded.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Stock data returned an invalid response.');
  }
  return data;
};

export const getStockBars = async (symbol, range = '1M', { signal } = {}) => {
  const params = new URLSearchParams({
    symbol: symbol.trim().toUpperCase(),
    view: 'charts',
    range,
  });
  const response = await fetch(`/api/stocks?${params.toString()}`, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Stock chart data could not be loaded.');
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Stock chart data returned an invalid response.');
  }
  return data;
};

export const getMarketMovers = async ({ signal } = {}) => {
  const response = await fetch('/api/stocks?view=movers', { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Market movers could not be loaded.');
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Market movers returned an invalid response.');
  }
  return data;
};
