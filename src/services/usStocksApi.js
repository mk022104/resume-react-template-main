export const getUsStocks = async ({ search = '', priceFilter = 'all', page = 1, limit = 15, signal } = {}) => {
  const params = new URLSearchParams({ search, priceFilter, page: String(page), limit: String(limit) });
  const response = await fetch(`/api/stocks?view=all-us-stocks&${params.toString()}`, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'All US stocks could not be loaded.');
  if (!data || !Array.isArray(data.stocks)) throw new Error('All US stocks returned an invalid response.');
  return data;
};
