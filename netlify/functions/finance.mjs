const FRANKFURTER_URL = 'https://api.frankfurter.app';
const WORLD_BANK_URL = 'https://api.worldbank.org/v2';
const INDICATORS = {
  inflation: { code: 'FP.CPI.TOTL.ZG', label: 'Inflation rate', unit: '%' },
  gdpGrowth: { code: 'NY.GDP.MKTP.KD.ZG', label: 'GDP growth', unit: '%' },
  lendingRate: { code: 'FR.INR.LEND', label: 'Lending interest rate', unit: '%' },
  gdp: { code: 'NY.GDP.MKTP.CD', label: 'GDP', unit: 'USD' },
};
const COUNTRIES = /^[A-Z]{2,3}(;[A-Z]{2,3})*$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1, s-maxage=1' },
});

const fetchJson = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Upstream request returned ${response.status}.`);
  return response.json();
};

const getExchangeData = async (url) => {
  const data = await fetchJson(url);
  return { provider: 'Frankfurter API', ...data };
};

const getWorldBankData = async (indicator, countries) => {
  const config = INDICATORS[indicator];
  if (!config) throw new Error('Unsupported economic indicator.');
  // The World Bank gateway can reject semicolon-separated country paths with
  // a 502, so fetch each country independently and merge the responses.
  const countryCodes = countries.split(';');
  const payloads = await Promise.all(countryCodes.map((country) => {
    const url = new URL(`${WORLD_BANK_URL}/country/${country}/indicator/${config.code}`);
    url.searchParams.set('format', 'json');
    url.searchParams.set('per_page', '100');
    return fetchJson(url);
  }));
  const rows = payloads.flatMap((payload) => Array.isArray(payload?.[1]) ? payload[1] : []);
  return {
    provider: 'World Bank Indicators API',
    indicator,
    label: config.label,
    unit: config.unit,
    values: rows
      .filter((row) => row.value !== null && row.value !== undefined)
      .map((row) => ({ country: row.country?.value || row.countryiso3code, code: row.countryiso3code, year: row.date, value: Number(row.value) }))
      .sort((first, second) => Number(second.year) - Number(first.year)),
  };
};

export default async (request) => {
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const url = new URL(request.url);
  const view = url.searchParams.get('view') || 'exchange-latest';
  try {
    if (view === 'currencies') return json(await getExchangeData(`${FRANKFURTER_URL}/currencies`));
    if (view === 'exchange-latest') {
      const base = (url.searchParams.get('base') || 'USD').toUpperCase();
      return json(await getExchangeData(`${FRANKFURTER_URL}/latest?base=${encodeURIComponent(base)}`));
    }
    if (view === 'exchange-history') {
      const base = (url.searchParams.get('base') || 'USD').toUpperCase();
      const date = url.searchParams.get('date') || '2020-01-01';
      return json(await getExchangeData(`${FRANKFURTER_URL}/${encodeURIComponent(date)}..?base=${encodeURIComponent(base)}`));
    }
    if (view === 'convert') {
      const from = (url.searchParams.get('from') || 'USD').toUpperCase();
      const to = (url.searchParams.get('to') || 'EUR').toUpperCase();
      const amount = Number(url.searchParams.get('amount') || 1);
      if (!Number.isFinite(amount) || amount < 0) return json({ error: 'A valid amount is required.' }, 400);
      return json(await getExchangeData(`${FRANKFURTER_URL}/latest?amount=${amount}&from=${from}&to=${to}`));
    }
    if (view === 'economic') {
      const indicator = url.searchParams.get('indicator') || 'inflation';
      const countries = (url.searchParams.get('countries') || 'USA;IND;GBR;DEU;JPN').toUpperCase();
      if (!COUNTRIES.test(countries)) return json({ error: 'Invalid country selection.' }, 400);
      return json(await getWorldBankData(indicator, countries));
    }
    return json({ error: 'Unsupported finance view.' }, 400);
  } catch (error) {
    return json({ error: 'Finance data is temporarily unavailable. Please try again.' }, 502);
  }
};

export const config = { path: '/api/finance', method: ['GET'] };
