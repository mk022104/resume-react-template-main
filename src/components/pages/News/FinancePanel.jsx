import React, { useEffect, useMemo, useRef, useState } from 'react';
import IMFPanel from './IMFPanel';
import GEMPanel from './GEMPanel';

const FALLBACK_CURRENCIES = {
  AUD: 'Australian Dollar', CAD: 'Canadian Dollar', CHF: 'Swiss Franc',
  CNY: 'Chinese Yuan', EUR: 'Euro', GBP: 'British Pound', INR: 'Indian Rupee',
  JPY: 'Japanese Yen', SGD: 'Singapore Dollar', USD: 'US Dollar',
};
const INDICATORS = [
  { id: 'inflation', label: 'Inflation rates' },
  { id: 'gdpGrowth', label: 'GDP growth' },
  { id: 'lendingRate', label: 'Lending interest rates' },
  { id: 'gdp', label: 'National economic indicators' },
];
const COUNTRIES = [
  ['USA', 'United States'], ['IND', 'India'], ['GBR', 'United Kingdom'],
  ['DEU', 'Germany'], ['JPN', 'Japan'], ['CAN', 'Canada'], ['AUS', 'Australia'],
];

const getJson = async (params) => {
  const response = await fetch(`/api/finance?${new URLSearchParams(params)}`);
  const responseText = await response.text();
  let data;
  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new Error(response.ok ? 'Finance service returned an invalid response.' : responseText.slice(0, 180));
  }
  if (!response.ok) throw new Error(data.error || 'Finance data is unavailable.');
  return data;
};

const formatValue = (value, unit) => {
  if (!Number.isFinite(value)) return '—';
  return unit === 'USD' ? `$${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : `${value.toFixed(2)}${unit}`;
};

const FinancePanel = () => {
  const [section, setSection] = useState('exchange');
  const [base, setBase] = useState('USD');
  const [currencies, setCurrencies] = useState(FALLBACK_CURRENCIES);
  const [rates, setRates] = useState(null);
  const [amount, setAmount] = useState('1');
  const [target, setTarget] = useState('EUR');
  const [converted, setConverted] = useState(null);
  const [history, setHistory] = useState(null);
  const [indicator, setIndicator] = useState('inflation');
  const [selectedCountries, setSelectedCountries] = useState(['USA', 'IND', 'GBR', 'DEU', 'JPN']);
  const [economic, setEconomic] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refreshInProgress = useRef(false);

  useEffect(() => {
    let isMounted = true;
    getJson({ view: 'currencies' })
      .then((payload) => {
        if (!isMounted) return;
        const availableCurrencies = Object.fromEntries(
          Object.entries(payload).filter(([code, name]) =>
            /^[A-Z]{3}$/.test(code) && typeof name === 'string'
          )
        );
        if (Object.keys(availableCurrencies).length) setCurrencies(availableCurrencies);
      })
      .catch(() => {
        // Keep the small built-in list available when the currency endpoint is offline.
      });
    return () => { isMounted = false; };
  }, []);

  const loadExchange = async () => {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    if (!rates) setLoading(true);
    setError('');
    try {
      const [latest, historical] = await Promise.all([
        getJson({ view: 'exchange-latest', base }),
        getJson({ view: 'exchange-history', base, date: '2020-01-01' }),
      ]);
      setRates(latest); setHistory(historical);
    } catch (requestError) { setError(requestError.message); } finally { refreshInProgress.current = false; setLoading(false); }
  };

  useEffect(() => {
    if (section !== 'exchange') return undefined;
    loadExchange();
    const interval = window.setInterval(() => {
      if (!document.hidden) loadExchange();
    }, 1000);
    return () => window.clearInterval(interval);
  }, [base, section]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadEconomic = async () => {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    if (!economic) setLoading(true);
    setError('');
    try { setEconomic(await getJson({ view: 'economic', indicator, countries: selectedCountries.join(';') })); }
    catch (requestError) { setError(requestError.message); } finally { refreshInProgress.current = false; setLoading(false); }
  };

  useEffect(() => {
    if (section !== 'economic') return undefined;
    loadEconomic();
    const interval = window.setInterval(() => {
      if (!document.hidden) loadEconomic();
    }, 1000);
    return () => window.clearInterval(interval);
  }, [section, indicator, selectedCountries.join(';')]); // eslint-disable-line react-hooks/exhaustive-deps

  const convert = async (event) => {
    event.preventDefault(); setError('');
    try { setConverted(await getJson({ view: 'convert', from: base, to: target, amount })); }
    catch (requestError) { setError(requestError.message); }
  };

  const currencyOptions = useMemo(() => Object.entries(currencies)
    .sort(([firstCode], [secondCode]) => firstCode.localeCompare(secondCode)), [currencies]);
  const latestRates = useMemo(() => Object.entries(rates?.rates || {})
    .sort(([firstCode], [secondCode]) => firstCode.localeCompare(secondCode)), [rates]);
  const toggleCountry = (code) => setSelectedCountries((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]);

  return (
    <section className="finance-panel" aria-labelledby="finance-title">
      <div className="finance-heading"><div><p className="news-section-label">Finance desk</p><h2 id="finance-title">Markets, currencies &amp; indicators</h2></div><span className="finance-provider"><span className="finance-live-dot" aria-hidden="true" /> Auto-refreshing every second</span></div>
      <div className="finance-tabs" role="tablist" aria-label="Finance categories">
        <button type="button" role="tab" aria-selected={section === 'exchange'} className={section === 'exchange' ? 'finance-tab finance-tab--active' : 'finance-tab'} onClick={() => setSection('exchange')}>Exchange Rates</button>
        <button type="button" role="tab" aria-selected={section === 'economic'} className={section === 'economic' ? 'finance-tab finance-tab--active' : 'finance-tab'} onClick={() => setSection('economic')}>Economic Indicators</button>
        <button type="button" role="tab" aria-selected={section === 'imf'} className={section === 'imf' ? 'finance-tab finance-tab--active' : 'finance-tab'} onClick={() => setSection('imf')}>IMF DataMapper</button>
        <button type="button" role="tab" aria-selected={section === 'gem'} className={section === 'gem' ? 'finance-tab finance-tab--active' : 'finance-tab'} onClick={() => setSection('gem')}>World Bank GEM</button>
      </div>
      {section === 'gem' ? <GEMPanel /> : section === 'imf' ? <IMFPanel /> : section === 'exchange' ? (
        <div className="finance-content">
          <div className="finance-controls"><label>Base currency<select value={base} onChange={(event) => { const nextBase = event.target.value; setBase(nextBase); if (target === nextBase) setTarget(currencyOptions.find(([code]) => code !== nextBase)?.[0] || 'EUR'); }}>{currencyOptions.map(([code, name]) => <option value={code} key={code}>{code} — {name}</option>)}</select></label><form onSubmit={convert} className="finance-converter"><label>Convert amount<input type="number" min="0" step="any" value={amount} onChange={(event) => setAmount(event.target.value)} /></label><label>To<select value={target} onChange={(event) => setTarget(event.target.value)}>{currencyOptions.filter(([code]) => code !== base).map(([code, name]) => <option value={code} key={code}>{code} — {name}</option>)}</select></label><button type="submit">Convert</button></form></div>
          {converted ? <div className="finance-conversion" role="status"><strong>{amount} {base} = {converted.rates?.[target]} {target}</strong><span>Live conversion</span></div> : null}
          <div className="finance-rate-grid">{latestRates.map(([code, value]) => <article className="finance-rate-card" key={code}><span>{code}</span><strong>{Number(value).toFixed(4)}</strong><small>1 {base}</small></article>)}</div>
          <div className="finance-subheading"><h3>Daily reference rates</h3><span>Latest · historical since 2020</span></div>
          <div className="finance-history">{Object.entries(history?.rates?.[Object.keys(history?.rates || {})[0]] || {}).slice(-5).map(([date, values]) => <span key={date}>{date}: {Object.values(values)[0]}</span>)}</div>
          <p className="finance-source">Powered by <a href="https://www.frankfurter.app/" target="_blank" rel="noreferrer">Frankfurter API</a> · ECB reference data</p>
        </div>
      ) : (
        <div className="finance-content"><div className="finance-controls"><label>Indicator<select value={indicator} onChange={(event) => setIndicator(event.target.value)}>{INDICATORS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><div className="finance-country-pills" aria-label="Countries for comparison">{COUNTRIES.map(([code, name]) => <button type="button" key={code} className={selectedCountries.includes(code) ? 'finance-country-pill finance-country-pill--active' : 'finance-country-pill'} onClick={() => toggleCountry(code)}>{name}</button>)}</div></div><div className="finance-indicator-grid">{selectedCountries.map((code) => { const row = economic?.values?.find((item) => item.code === code); return <article className="finance-indicator-card" key={code}><span>{COUNTRIES.find((item) => item[0] === code)?.[1] || code}</span><strong>{formatValue(row?.value, economic?.unit)}</strong><small>{row?.year ? `Latest: ${row.year}` : 'No recent data'}</small></article>; })}</div><div className="finance-subheading"><h3>Historical country comparisons</h3><span>{economic?.label || 'World Bank indicator'}</span></div><div className="finance-history finance-history--wide">{(economic?.values || []).slice(0, 10).map((row) => <span key={`${row.code}-${row.year}`}>{row.country} · {row.year}: {formatValue(row.value, economic?.unit)}</span>)}</div><p className="finance-source">Powered by <a href="https://data.worldbank.org/" target="_blank" rel="noreferrer">World Bank Indicators API</a></p></div>
      )}
      {loading ? <p className="finance-status" role="status">Updating finance data…</p> : null}{error ? <p className="finance-status" role="alert">{error}</p> : null}
    </section>
  );
};

export default FinancePanel;
