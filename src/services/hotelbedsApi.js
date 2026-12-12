export const searchHotels = async (arguments_, signal) => {
  const response = await fetch('/api/hotels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(arguments_),
    signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || 'Hotelbeds hotel search failed.');
  }
  return data;
};
