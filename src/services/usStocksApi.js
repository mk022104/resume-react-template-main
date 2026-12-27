export const getUsStocks = async ({ search = '', exchange = 'ALL', page = 1, limit = 50, sort = 'symbol', direction = 'asc', signal } = {}) => {
  const params = new URLSearchParams({ search, exchange, page: String(page), limit: String(limit), sort, direction });
  const response = await fetch(`/api/stocks?view=all-us-stocks&${params.toString()}`, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'All US stocks could not be loaded.');
  if (!data || !Array.isArray(data.stocks)) throw new Error('All US stocks returned an invalid response.');
  return data;
};
