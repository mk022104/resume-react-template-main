import React, { useEffect, useMemo, useState } from 'react';
import { FaSyncAlt } from 'react-icons/fa';

const FEATURED_INDICATORS = ['NGDP_RPCH', 'PCPIPCH', 'LUR', 'GGXWDG_NGDP', 'NGDPD'];

const requestFinance = async (params) => {
  const response = await fetch(`/api/finance?${new URLSearchParams(params)}`);
  const responseText = await response.text();
  let payload;
  try {
    payload = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new Error(response.ok ? 'IMF service returned an invalid response.' : responseText.slice(0, 180));
  }
  if (!response.ok) throw new Error(payload.error || 'IMF data is temporarily unavailable.');
  return payload;
};

const IMFPanel = () => {
  const [catalog, setCatalog] = useState(null);
  const [indicator, setIndicator] = useState('NGDP_RPCH');
  const [countries, setCountries] = useState(['USA', 'IND']);
  const [series, setSeries] = useState(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  useEffect(() => {
    let active = true;
    requestFinance({ view: 'imf-catalog' })
      .then((result) => { if (active) setCatalog(result); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoadingCatalog(false); });
    return () => { active = false; };
  }, []);

  const availableIndicators = useMemo(() => {
    const entries = Object.entries(catalog?.indicators || {});
    const preferred = FEATURED_INDICATORS
      .filter((code) => catalog?.indicators?.[code])
      .map((code) => [code, catalog.indicators[code]]);
    const preferredCodes = new Set(preferred.map(([code]) => code));
    return [...preferred, ...entries
      .filter(([code, info]) => !preferredCodes.has(code) && info?.label)
      .sort((first, second) => first[1].label.localeCompare(second[1].label))];
  }, [catalog]);

  const availableCountries = useMemo(() => Object.entries(catalog?.countries || {})
    .filter(([, country]) => country?.label)
    .sort((first, second) => first[1].label.localeCompare(second[1].label)), [catalog]);

  useEffect(() => {
    if (!catalog || !indicator || countries.length === 0) return undefined;
    let active = true;
    setLoadingSeries(true);
    setError('');
    requestFinance({ view: 'imf-series', indicator, countries: countries.join(';') })
      .then((result) => {
        if (!active) return;
        setSeries(result);
        setUpdatedAt(new Date());
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoadingSeries(false); });
    return () => { active = false; };
  }, [catalog, indicator, countries]);

  const setCountry = (index, code) => {
    setCountries((current) => current.map((country, currentIndex) => currentIndex === index ? code : country));
  };

  const yearSet = [...new Set((series?.countries || []).flatMap((country) => country.values.map((point) => point.year)))].sort((a, b) => b - a).slice(0, 8);
  const formatValue = (value) => Number.isFinite(value)
    ? `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${series?.indicator?.unit?.includes('percent') ? '%' : ''}`
    : '—';

  return (
    <section className="imf-panel" aria-label="IMF DataMapper explorer">
      <div className="imf-intro">
        <div>
          <p className="imf-eyebrow">IMF DataMapper</p>
          <h3>Explore global economic data</h3>
          <p>Select an indicator and compare historical values across countries.</p>
        </div>
        <button className="imf-refresh" type="button" onClick={() => {
          setCatalog(null);
          setLoadingCatalog(true);
          requestFinance({ view: 'imf-catalog' }).then(setCatalog).catch((requestError) => setError(requestError.message)).finally(() => setLoadingCatalog(false));
        }} disabled={loadingCatalog || loadingSeries} aria-label="Refresh IMF data">
          <FaSyncAlt className={loadingCatalog || loadingSeries ? 'news-spin' : ''} aria-hidden="true" />
          Refresh data
        </button>
      </div>

      <div className="imf-controls">
        <label className="imf-select-field">Indicator
          <select value={indicator} onChange={(event) => setIndicator(event.target.value)} disabled={loadingCatalog}>
            {availableIndicators.map(([code, info]) => <option key={code} value={code}>{info.label} · {code}</option>)}
          </select>
        </label>
        {countries.map((code, index) => (
          <label className="imf-select-field" key={`country-${index}`}>Country {index + 1}
            <select value={code} onChange={(event) => setCountry(index, event.target.value)} disabled={loadingCatalog}>
              {availableCountries.map(([countryCode, country]) => <option key={countryCode} value={countryCode}>{country.label}</option>)}
            </select>
          </label>
        ))}
      </div>

      {loadingCatalog ? <p className="finance-status" role="status">Loading IMF indicators and countries…</p> : null}
      {loadingSeries && series ? <p className="finance-status" role="status">Refreshing IMF series…</p> : null}
      {error ? <p className="finance-status" role="alert">{error}</p> : null}

      {series ? (
        <>
          <div className="imf-series-heading">
            <div><span>{series.indicator?.dataset || 'IMF dataset'}</span><h4>{series.indicator?.label}</h4></div>
            <span className="imf-unit">{series.indicator?.unit || 'Indicator value'}</span>
          </div>
          <div className="imf-table-wrap">
            <table className="imf-table">
              <thead><tr><th scope="col">Country</th>{yearSet.map((year) => <th scope="col" key={year}>{year}</th>)}</tr></thead>
              <tbody>{series.countries.map((country) => (
                <tr key={country.code}>
                  <th scope="row"><span className="imf-country-code">{country.code}</span>{country.name}</th>
                  {yearSet.map((year) => <td key={year}>{formatValue(country.values.find((point) => point.year === year)?.value)}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="imf-footnote">Source: <a href="https://www.imf.org/external/datamapper/" target="_blank" rel="noreferrer">IMF DataMapper API</a>{updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : ''}. Values may include IMF estimates and projections.</p>
        </>
      ) : null}
    </section>
  );
};

export default IMFPanel;
