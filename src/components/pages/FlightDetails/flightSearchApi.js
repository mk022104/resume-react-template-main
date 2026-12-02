export const searchFlightOffers = async (search, { signal } = {}) => {
  const response = await fetch('/api/flight-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(search),
    signal,
  });

  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error('The flight-search service returned an unreadable response.');
  }

  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Flight search is temporarily unavailable. Please try again.'
    );
  }

  return data;
};
