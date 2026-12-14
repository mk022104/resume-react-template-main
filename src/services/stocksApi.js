export const getStockSnapshot = async (symbol, { signal } = {}) => {
  const params = new URLSearchParams({ symbol: symbol.trim().toUpperCase() });
  const response = await fetch(`/api/stocks?${params.toString()}`, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'Stock data could not be loaded.');
  }
  return data;
};
