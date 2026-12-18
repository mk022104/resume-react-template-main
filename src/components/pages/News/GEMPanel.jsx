import React, { useEffect, useMemo, useState } from 'react';
import { FaSyncAlt } from 'react-icons/fa';

const THIS_YEAR = new Date().getFullYear();
const DEFAULT_COUNTRIES = ['USA', 'IND'];
const GEM_CATEGORIES = [
  { id: 'exchange-rates', label: 'Exchange rates', terms: /exchange rate|local currency|usd|currency/i },
  { id: 'equity-markets', label: 'Equity markets', terms: /equity|stock market|share price|market index/i },
  { id: 'interest-rates', label: 'Interest rates', terms: /interest rate|lending rate|deposit rate/i },
  { id: 'consumer-prices', label: 'Consumer prices', terms: /consumer price|price index|inflation|cpi/i },
  { id: 'gdp', label: 'GDP', terms: /gross domestic product|\bgdp\b/i },
  { id: 'industrial-production', label: 'Industrial production', terms: /industrial|manufacturing|production index/i },
  { id: 'international-trade', label: 'International trade', terms: /merchandise|trade|imports|exports/i },
  { id: 'foreign-reserves', label: 'Foreign reserves', terms: /reserve|foreign assets/i },
  { id: 'unemployment', label: 'Unemployment', terms: /unemployment|employment|labor market/i },
  { id: 'bond-markets', label: 'Bond markets', terms: /bond|spread|emerging market/i },
];

const requestFinance = async (params) => {
  const response = await fetch(`/api/finance?${new URLSearchParams(params)}`);
  const responseText = await response.text();
  let payload;
  try {
    payload = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new Error(response.ok ? 'GEM service returned an invalid response.' : responseText.slice(0, 180));
  }
  if (!response.ok) throw new Error(payload.error || 'GEM data is temporarily unavailable.');
  return payload;
};

const GEMPanel = () => {
  const [catalog, setCatalog] = useState(null);
  const [category, setCategory] = useState('consumer-prices');
  const [indicator, setIndicator] = useState('CPTOTSAXNZGY');
  const [countries, setCountries] = useState(DEFAULT_COUNTRIES);
  const [startYear, setStartYear] = useState(2018);
  const [endYear, setEndYear] = useState(THIS_YEAR);
  const [series, setSeries] = useState(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(null);

  useEffect(() => {
    let active = true;
    requestFinance({ view: 'gem-catalog' })
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        setIndicator((currentIndicator) => (
          data.indicators?.some((item) => item.code === currentIndicator)
            ? currentIndicator
            : data.indicators?.[0]?.code || ''
        ));
        const availableCountries = new Set(data.countries?.map((item) => item.code));
        if (DEFAULT_COUNTRIES.some((code) => !availableCountries.has(code))) {
          setCountries(data.countries?.slice(0, 2).map((item) => item.code) || []);
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoadingCatalog(false); });
    return () => { active = false; };
  }, []); // Load the GEM catalog once for this panel.

  const availablePeriods = useMemo(() => {
    const periods = [...new Set((series?.countries || [])
      .flatMap((country) => country.values.map((point) => point.period)))];
    return periods.sort((first, second) => {
      const [firstYear, firstPeriod = ''] = first.split('M');
      const [secondYear, secondPeriod = ''] = second.split('M');
      return Number(secondYear) - Number(firstYear) || Number(secondPeriod) - Number(firstPeriod);
    }).slice(0, 12);
  }, [series]);

  useEffect(() => {
    if (!catalog || !indicator || !countries.length) return undefined;
    let active = true;
    setLoadingSeries(true);
    setError('');
    requestFinance({
      view: 'gem-series',
      indicator,
      countries: countries.join(';'),
      startYear,
      endYear,
      refresh: refreshKey,
    })
      .then((data) => {
        if (!active) return;
        setSeries(data);
        setUpdatedAt(new Date());
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoadingSeries(false); });
    return () => { active = false; };
  }, [catalog, indicator, countries, startYear, endYear, refreshKey]);

  const changeCountry = (index, code) => {
    setCountries((current) => current.map((country, currentIndex) => currentIndex === index ? code : country));
  };

  const formatValue = (value) => Number.isFinite(value)
    ? value.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : '—';
  const selectedIndicator = catalog?.indicators?.find((item) => item.code === indicator);
  const categoryIndicators = (catalog?.indicators || []).filter((item) => {
    const selectedCategory = GEM_CATEGORIES.find((item) => item.id === category);
    return selectedCategory?.terms.test(`${item.name} ${item.code} ${item.sourceNote}`);
  });

  useEffect(() => {
    if (categoryIndicators.length && !categoryIndicators.some((item) => item.code === indicator)) {
      setIndicator(categoryIndicators[0].code);
    }
  }, [category, catalog, categoryIndicators, indicator]);

  return (
    <section className="gem-panel" aria-label="World Bank Global Economic Monitor explorer">
      <div className="gem-intro">
        <div>
          <p className="gem-eyebrow">World Bank · GEM database</p>
          <h3>Track high-frequency global indicators</h3>
          <p>Compare prices, trade, production, reserves, exchange rates, and market activity across countries.</p>
        </div>
        <button className="imf-refresh" type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loadingCatalog || loadingSeries}>
          <FaSyncAlt className={loadingSeries ? 'news-spin' : ''} aria-hidden="true" /> Refresh data
        </button>
      </div>

      <div className="gem-controls">
        <label className="imf-select-field">Category
          <select value={category} onChange={(event) => setCategory(event.target.value)} disabled={loadingCatalog}>
            {GEM_CATEGORIES.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="imf-select-field gem-indicator-field">Indicator
          <select value={indicator} onChange={(event) => setIndicator(event.target.value)} disabled={loadingCatalog}>
            {categoryIndicators.map((item) => <option value={item.code} key={item.code}>{item.name}</option>)}
          </select>
        </label>
        {countries.map((code, index) => (
          <label className="imf-select-field" key={`gem-country-${index}`}>Country {index + 1}
            <select value={code} onChange={(event) => changeCountry(index, event.target.value)} disabled={loadingCatalog}>
              {(catalog?.countries || []).map((country) => <option value={country.code} key={country.code}>{country.name}</option>)}
            </select>
          </label>
        ))}
        <div className="gem-year-range" aria-label="Data year range">
          <label className="imf-select-field">From year
            <select value={startYear} onChange={(event) => setStartYear(Number(event.target.value))}>
              {Array.from({ length: Math.max(1, endYear - 1990 + 1) }, (_, index) => endYear - index).filter((year) => year <= endYear - 1).map((year) => <option value={year} key={year}>{year}</option>)}
            </select>
          </label>
          <label className="imf-select-field">To year
            <select value={endYear} onChange={(event) => setEndYear(Number(event.target.value))}>
              {Array.from({ length: THIS_YEAR - 1990 + 1 }, (_, index) => THIS_YEAR - index).filter((year) => year >= startYear).map((year) => <option value={year} key={year}>{year}</option>)}
            </select>
          </label>
        </div>
      </div>

      {loadingCatalog ? <p className="finance-status" role="status">Loading Global Economic Monitor indicators…</p> : null}
      {loadingSeries && series ? <p className="finance-status" role="status">Updating GEM series…</p> : null}
      {error ? <p className="finance-status" role="alert">{error}</p> : null}
      {!loadingCatalog && categoryIndicators.length === 0 ? <p className="finance-status" role="status">No matching {GEM_CATEGORIES.find((item) => item.id === category)?.label.toLowerCase()} indicators are currently listed in the World Bank GEM catalog.</p> : null}

      {series ? (
        <>
          <div className="gem-series-heading">
            <div><span>Indicator · {indicator}</span><h4>{selectedIndicator?.name || series.indicatorName}</h4></div>
            <span>{startYear}–{endYear} · latest {availablePeriods.length} observations</span>
          </div>
          <div className="imf-table-wrap">
            <table className="imf-table gem-table">
              <thead><tr><th scope="col">Country</th>{availablePeriods.map((period) => <th scope="col" key={period}>{period}</th>)}</tr></thead>
              <tbody>{series.countries.map((country) => (
                <tr key={country.code}>
                  <th scope="row"><span className="imf-country-code">{country.code}</span>{country.name}</th>
                  {availablePeriods.map((period) => <td key={period}>{formatValue(country.values.find((point) => point.period === period)?.value)}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="imf-footnote">Source: <a href="https://datacatalog.worldbank.org/search/dataset/0037798/global-economic-monitor" target="_blank" rel="noreferrer">World Bank Global Economic Monitor</a>{selectedIndicator?.unit ? ` · ${selectedIndicator.unit}` : ''}{updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}. The GEM database is refreshed by the World Bank; indicator frequency varies.</p>
        </>
      ) : null}
    </section>
  );
};

export default GEMPanel;
