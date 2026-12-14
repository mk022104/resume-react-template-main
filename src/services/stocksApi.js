export const getStockSnapshot = async (symbol, { signal } = {}) => {
  const params = new URLSearchParams({ symbol: symbol.trim().toUpperCase() });
  const response = await fetch(`/api/stocks?${params.toString()}`, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'Stock data could not be loaded.');
  }
  return data;
};

export const getStockBars = async (symbol, range = '1M', { signal } = {}) => {
  const params = new URLSearchParams({
    symbol: symbol.trim().toUpperCase(),
    view: 'bars',
    range,
  });
  const response = await fetch(`/api/stocks?${params.toString()}`, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Stock chart data could not be loaded.');
  return data;
};

export const getMarketMovers = async ({ signal } = {}) => {
  const response = await fetch('/api/stocks?view=movers', { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Market movers could not be loaded.');
  return data;
};
