const FRANKFURTER_URL = 'https://api.frankfurter.app';
const WORLD_BANK_URL = 'https://api.worldbank.org/v2';
const WORLD_BANK_GEM_SOURCE_ID = '15';
const IMF_DATAMAPPER_URL = 'https://www.imf.org/external/datamapper/api/v2';
const INDICATORS = {
  inflation: { code: 'FP.CPI.TOTL.ZG', label: 'Inflation rate', unit: '%' },
  gdpGrowth: { code: 'NY.GDP.MKTP.KD.ZG', label: 'GDP growth', unit: '%' },
  lendingRate: { code: 'FR.INR.LEND', label: 'Lending interest rate', unit: '%' },
  gdp: { code: 'NY.GDP.MKTP.CD', label: 'GDP', unit: 'USD' },
};
const COUNTRIES = /^[A-Z]{2,3}(;[A-Z]{2,3})*$/;
const IMF_INDICATOR = /^[A-Za-z][A-Za-z0-9_]{0,49}$/;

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

const getGemCatalog = async () => {
  const [indicatorPayload, countryPayload] = await Promise.all([
    fetchJson(`${WORLD_BANK_URL}/source/${WORLD_BANK_GEM_SOURCE_ID}/indicator?format=json&per_page=500`),
    fetchJson(`${WORLD_BANK_URL}/country?format=json&per_page=400`),
  ]);
  const indicators = (Array.isArray(indicatorPayload?.[1]) ? indicatorPayload[1] : [])
    .map((item) => ({
      code: item.id,
      name: String(item.name || item.id).replace(/[,\s]+$/g, '').trim(),
      unit: item.unit || '',
      sourceNote: item.sourceNote || '',
    }));
  const countries = (Array.isArray(countryPayload?.[1]) ? countryPayload[1] : [])
    .filter((item) => /^[A-Z]{3}$/.test(item.id || '') && item.region?.id !== 'NA')
    .map((item) => ({ code: item.id, name: item.name }))
    .sort((first, second) => first.name.localeCompare(second.name));
  return { provider: 'World Bank Global Economic Monitor', indicators, countries };
};

const getGemSeries = async (indicator, countryCodes, startYear, endYear) => {
  const indicatorPayload = await fetchJson(`${WORLD_BANK_URL}/source/${WORLD_BANK_GEM_SOURCE_ID}/indicator?format=json&per_page=500`);
  const indicatorMetadata = (Array.isArray(indicatorPayload?.[1]) ? indicatorPayload[1] : [])
    .find((item) => item.id === indicator);
  if (!indicatorMetadata) throw new Error('Unsupported GEM indicator.');
  const results = await Promise.all(countryCodes.map(async (countryCode) => {
    const url = new URL(`${WORLD_BANK_URL}/country/${countryCode}/indicator/${indicator}`);
    url.searchParams.set('source', WORLD_BANK_GEM_SOURCE_ID);
    url.searchParams.set('format', 'json');
    url.searchParams.set('date', `${startYear}:${endYear}`);
    url.searchParams.set('per_page', '500');
    const payload = await fetchJson(url);
    const rows = Array.isArray(payload?.[1]) ? payload[1] : [];
    const indicatorInfo = rows.find((row) => row.indicator)?.indicator;
    const countryInfo = rows.find((row) => row.country)?.country;
    return {
      code: countryCode,
      name: countryInfo?.value || countryCode,
      indicatorName: indicatorInfo?.value || indicator,
      values: rows
        .filter((row) => row.value !== null && row.value !== undefined)
        .map((row) => ({ period: String(row.date), value: Number(row.value), unit: row.unit || '' }))
        .filter((point) => Number.isFinite(point.value))
        .sort((first, second) => first.period.localeCompare(second.period)),
    };
  }));
  return {
    provider: 'World Bank Global Economic Monitor',
    indicator,
    indicatorName: results.find((item) => item.indicatorName)?.indicatorName || indicatorMetadata.name || indicator,
    unit: indicatorMetadata.unit || '',
    startYear,
    endYear,
    countries: results,
  };
};

const getImfCatalog = async () => {
  const [indicatorData, countryData] = await Promise.all([
    fetchJson(`${IMF_DATAMAPPER_URL}/indicators`),
    fetchJson(`${IMF_DATAMAPPER_URL}/countries`),
  ]);
  return {
    provider: 'IMF DataMapper API',
    indicators: indicatorData.indicators || {},
    countries: countryData.countries || {},
  };
};

const getImfSeries = async (indicator, countryCodes) => {
  const currentYear = new Date().getUTCFullYear();
  const periods = Array.from({ length: 12 }, (_, index) => currentYear - 11 + index).join(',');
  const path = [indicator, ...countryCodes].map(encodeURIComponent).join('/');
  const url = new URL(`${IMF_DATAMAPPER_URL}/${path}`);
  url.searchParams.set('periods', periods);
  const [indicatorCatalog, series, countryCatalog] = await Promise.all([
    fetchJson(`${IMF_DATAMAPPER_URL}/indicators`),
    fetchJson(url),
    fetchJson(`${IMF_DATAMAPPER_URL}/countries`),
  ]);
  const metadata = indicatorCatalog.indicators?.[indicator];
  if (!metadata) throw new Error('Unsupported IMF indicator.');
  const valuesByCountry = series.values?.[indicator] || {};
  const countryNames = countryCatalog.countries || {};

  return {
    provider: 'IMF DataMapper API',
    indicator: { id: indicator, ...metadata },
    countries: countryCodes.map((code) => ({
      code,
      name: countryNames[code]?.label || code,
      values: Object.entries(valuesByCountry[code] || {})
        .map(([year, value]) => ({ year: Number(year), value: Number(value) }))
        .filter((point) => Number.isFinite(point.year) && Number.isFinite(point.value))
        .sort((first, second) => first.year - second.year),
    })),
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
    if (view === 'imf-catalog') return json(await getImfCatalog());
    if (view === 'imf-series') {
      const indicator = url.searchParams.get('indicator') || 'NGDP_RPCH';
      const countries = (url.searchParams.get('countries') || 'USA;IND').toUpperCase();
      if (!IMF_INDICATOR.test(indicator) || !COUNTRIES.test(countries)) {
        return json({ error: 'A valid IMF indicator and country selection are required.' }, 400);
      }
      return json(await getImfSeries(indicator, [...new Set(countries.split(';'))]));
    }
    if (view === 'gem-catalog') return json(await getGemCatalog());
    if (view === 'gem-series') {
      const indicator = url.searchParams.get('indicator') || '';
      const countries = (url.searchParams.get('countries') || 'USA;IND').toUpperCase();
      const startYear = Number(url.searchParams.get('startYear') || new Date().getUTCFullYear() - 8);
      const endYear = Number(url.searchParams.get('endYear') || new Date().getUTCFullYear());
      const countryCodes = [...new Set(countries.split(';'))];
      if (
        !/^[A-Za-z0-9_]{1,50}$/.test(indicator) ||
        !COUNTRIES.test(countries) ||
        !Number.isInteger(startYear) || !Number.isInteger(endYear) ||
        startYear < 1900 || endYear > new Date().getUTCFullYear() + 1 ||
        startYear > endYear || endYear - startYear > 30 || countryCodes.length > 3
      ) {
        return json({ error: 'Choose a valid GEM indicator, up to three-letter country codes, and a year range no longer than 30 years.' }, 400);
      }
      return json(await getGemSeries(indicator, countryCodes, startYear, endYear));
    }
    return json({ error: 'Unsupported finance view.' }, 400);
  } catch (error) {
    return json({ error: 'Finance data is temporarily unavailable. Please try again.' }, 502);
  }
};

export const config = { path: '/api/finance', method: ['GET'] };
