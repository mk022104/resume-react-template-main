import React, { useEffect, useRef, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { getMarketMovers, getStockBars, getStockSnapshot } from '../../services/stocksApi';
import './Stocks.css';

const formatNumber = (value, digits = 2) => (
  Number.isFinite(value)
    ? value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—'
);

const formatCurrency = (value) => (
  Number.isFinite(value)
    ? `$${formatNumber(value)}`
    : 'Price unavailable'
);

const formatPercent = (value) => (
  Number.isFinite(value) ? `${value > 0 ? '+' : ''}${formatNumber(value)}%` : '—'
);

const displayValue = (value, fallback = '—') => {
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (value && typeof value === 'object') {
    return value.value || value.name || value.title || fallback;
  }
  return fallback;
};

const formatTimestamp = (value) => {
  if (!value) return 'Unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleString();
};

const STOCK_SUGGESTIONS = [
  ['AAPL', 'Apple'],
  ['AMZN', 'Amazon'],
  ['AVGO', 'Broadcom'],
  ['BAC', 'Bank of America'],
  ['COST', 'Costco'],
  ['DIS', 'Walt Disney'],
  ['GOOGL', 'Alphabet'],
  ['JPM', 'JPMorgan Chase'],
  ['META', 'Meta Platforms'],
  ['MSFT', 'Microsoft'],
  ['NFLX', 'Netflix'],
  ['NVDA', 'NVIDIA'],
  ['ORCL', 'Oracle'],
  ['TSLA', 'Tesla'],
  ['V', 'Visa'],
  ['WMT', 'Walmart'],
].map(([symbol, name]) => ({ symbol, name }));
const DEFAULT_STOCK_SYMBOL = 'AAPL';

const StockChart = ({ bars }) => {
  const safeBars = Array.isArray(bars)
    ? bars.filter((bar) => bar && Number.isFinite(bar.close))
    : [];
  if (!safeBars.length) return <p className="stocks-message">No historical bars are available for this range.</p>;
  const width = 760;
  const height = 260;
  const padding = 24;
  const prices = safeBars.map((bar) => bar.close);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const spread = max - min || 1;
  const points = safeBars.map((bar, index) => {
    const x = padding + (index / Math.max(1, safeBars.length - 1)) * (width - padding * 2);
    const y = height - padding - ((bar.close - min) / spread) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <div className="stock-chart-wrap">
      <svg
        aria-label="Stock closing price chart"
        className="stock-chart"
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        <polyline fill="none" points={points} stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="stock-chart-labels">
        <span>{safeBars[0].timestamp?.slice(0, 10) || 'Start'}</span>
        <strong>${formatNumber(prices[prices.length - 1])}</strong>
        <span>{safeBars[safeBars.length - 1].timestamp?.slice(0, 10) || 'Latest'}</span>
      </div>
    </div>
  );
};

const MoverList = ({ title, items = [], valueKey = 'percent_change', volume = false }) => (
  <section className="stock-mover-list">
    <h3>{title}</h3>
    {items.length ? (
      <ol>
        {items.map((item) => (
          <li key={displayValue(item.symbol, 'symbol')}>
            <strong>{displayValue(item.symbol, '—')}</strong>
            {volume ? (
              <span>{formatNumber(item.volume, 0)} volume</span>
            ) : (
              <span>
                {formatCurrency(item.price)} · {item[valueKey] > 0 ? '+' : ''}{formatNumber(item[valueKey])}%
              </span>
            )}
          </li>
        ))}
      </ol>
    ) : <p>No market data available.</p>}
  </section>
);

const FinanceDetails = ({ stock }) => {
  const stats = Array.isArray(stock.knowledgeGraph?.key_stats?.stats)
    ? stock.knowledgeGraph.key_stats.stats.filter((stat) => stat && typeof stat === 'object')
    : [];
  const about = Array.isArray(stock.knowledgeGraph?.about)
    ? stock.knowledgeGraph.about.filter((section) => section && typeof section === 'object')
    : [];
  const financials = Array.isArray(stock.financials)
    ? stock.financials.filter((statement) => statement && typeof statement === 'object')
    : [];
  const news = Array.isArray(stock.newsResults)
    ? stock.newsResults.filter((item) => item && typeof item === 'object')
    : [];

  return (
    <div className="stock-finance-details">
      {stats.length > 0 && (
        <section className="stock-detail-section">
          <div className="stock-section-heading"><p className="stocks-eyebrow">Key metrics</p><h3>Market statistics</h3></div>
          <dl className="stock-data-grid stock-data-grid--details">
            {stats.map((stat, index) => <div key={displayValue(stat.label, `stat-${index}`)}><dt>{displayValue(stat.label, 'Metric')}</dt><dd>{displayValue(stat.value)}</dd></div>)}
          </dl>
        </section>
      )}
      {about.map((section) => (
        <section className="stock-detail-section" key={displayValue(section.title, 'company-profile')}>
          <div className="stock-section-heading"><p className="stocks-eyebrow">Company profile</p><h3>{displayValue(section.title, 'Company')}</h3></div>
          {section.description?.snippet && <p className="stock-about">{displayValue(section.description.snippet)}</p>}
          {Array.isArray(section.info) && section.info.filter(Boolean).length > 0 && (
            <dl className="stock-data-grid stock-data-grid--details">
              {section.info.filter((item) => item && typeof item === 'object').map((item, index) => <div key={displayValue(item.label, `info-${index}`)}><dt>{displayValue(item.label, 'Info')}</dt><dd>{displayValue(item.value)}</dd></div>)}
            </dl>
          )}
        </section>
      ))}
      {financials.map((statement, statementIndex) => (
        <section className="stock-detail-section" key={displayValue(statement.title, `financials-${statementIndex}`)}>
          <div className="stock-section-heading"><p className="stocks-eyebrow">Financials</p><h3>{displayValue(statement.title, 'Financial statement')}</h3></div>
          <div className="stock-financials">
            {(Array.isArray(statement.results) ? statement.results : []).filter(Boolean).map((period, periodIndex) => (
              <div className="stock-financial-period" key={`${displayValue(period.date, periodIndex)}-${displayValue(period.period_type, 'period')}`}>
                <strong>{displayValue(period.date)} · {displayValue(period.period_type, 'period')}</strong>
                {(Array.isArray(period.table) ? period.table : []).filter((row) => row && typeof row === 'object').map((row, rowIndex) => <div className="stock-financial-row" key={displayValue(row.title, `row-${rowIndex}`)}><span>{displayValue(row.title, 'Metric')}</span><span>{displayValue(row.value)} {row.change ? `(${displayValue(row.change)})` : ''}</span></div>)}
              </div>
            ))}
          </div>
        </section>
      ))}
      {news.length > 0 && (
        <section className="stock-detail-section">
          <div className="stock-section-heading"><p className="stocks-eyebrow">Latest coverage</p><h3>News</h3></div>
          <div className="stock-news-grid">
            {news.map((item, index) => {
              const content = (
                <>
                  <strong>{displayValue(item.title || item.snippet, 'Market news')}</strong>
                  <span>{displayValue(item.source, 'Source')} · {displayValue(item.date, '')}</span>
                </>
              );
              const key = item.link || displayValue(item.title, `news-${index}`);
              return typeof item.link === 'string' && item.link ? (
                <a className="stock-news-card" href={item.link} key={key} rel="noreferrer" target="_blank">
                  {content}
                </a>
              ) : (
                <div className="stock-news-card" key={key}>
                  {content}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

const Stocks = () => {
  const history = useHistory();
  const location = useLocation();
  const querySymbol = new URLSearchParams(location.search).get('symbol') || '';
  const queryView = new URLSearchParams(location.search).get('view');
  const requestedSymbol = querySymbol || DEFAULT_STOCK_SYMBOL;
  const [input, setInput] = useState(requestedSymbol.toUpperCase());
  const [stock, setStock] = useState(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState(
    ['charts', 'movers'].includes(queryView) ? queryView : 'overview'
  );
  const [chartRange, setChartRange] = useState('1M');
  const [bars, setBars] = useState([]);
  const [chartStatus, setChartStatus] = useState('idle');
  const [chartError, setChartError] = useState('');
  const [movers, setMovers] = useState(null);
  const [moversStatus, setMoversStatus] = useState('idle');
  const [moversError, setMoversError] = useState('');
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [highlightedSuggestion, setHighlightedSuggestion] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const requestController = useRef(null);

  const suggestions = input.trim()
    ? STOCK_SUGGESTIONS.filter(({ symbol, name }) =>
        `${symbol} ${name}`.toLowerCase().includes(input.trim().toLowerCase())
      ).slice(0, 8)
    : STOCK_SUGGESTIONS.slice(0, 8);

  useEffect(() => {
    setInput(requestedSymbol.toUpperCase());

    const controller = new AbortController();
    requestController.current?.abort();
    requestController.current = controller;
    setStatus('loading');
    setError('');
    getStockSnapshot(requestedSymbol, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setStock(data);
          setStatus('success');
        }
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError' && !controller.signal.aborted) {
          setStock(null);
          setError(requestError.message);
          setStatus('error');
        }
      });

    return () => controller.abort();
  }, [refreshKey, requestedSymbol]);

  useEffect(() => {
    setActiveTab(['charts', 'movers'].includes(queryView) ? queryView : 'overview');
  }, [queryView]);

  useEffect(() => {
    if (activeTab !== 'charts') return undefined;
    const controller = new AbortController();
    setChartStatus('loading');
    setChartError('');
    getStockBars(requestedSymbol, chartRange, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setBars(Array.isArray(data?.bars) ? data.bars : []);
          setChartStatus('success');
        }
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError' && !controller.signal.aborted) {
          setBars([]);
          setChartError(requestError.message);
          setChartStatus('error');
        }
      });
    return () => controller.abort();
  }, [activeTab, chartRange, requestedSymbol]);

  useEffect(() => {
    if (activeTab !== 'movers') return undefined;
    const controller = new AbortController();
    setMoversStatus('loading');
    setMoversError('');
    getMarketMovers({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setMovers(data);
          setMoversStatus('success');
        }
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError' && !controller.signal.aborted) {
          setMovers(null);
          setMoversError(requestError.message);
          setMoversStatus('error');
        }
      });
    return () => controller.abort();
  }, [activeTab]);

  const handleSubmit = (event) => {
    event.preventDefault();
    const symbol = input.trim().toUpperCase();
    setIsSuggestionsOpen(false);
    if (symbol) history.push(`/stocks?symbol=${encodeURIComponent(symbol)}`);
    else history.push('/stocks');
  };

  const selectSuggestion = (suggestion) => {
    setInput(suggestion.symbol);
    setIsSuggestionsOpen(false);
    history.push(`/stocks?symbol=${encodeURIComponent(suggestion.symbol)}`);
  };

  const selectTab = (tab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(location.search);
    params.set('view', tab);
    history.replace(`/stocks?${params.toString()}`);
  };

  const handleInputKeyDown = (event) => {
    if (event.key === 'Escape') {
      setIsSuggestionsOpen(false);
      return;
    }
    if (!isSuggestionsOpen || !suggestions.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedSuggestion((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedSuggestion((index) => (index - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === 'Enter' && suggestions[highlightedSuggestion]) {
      event.preventDefault();
      selectSuggestion(suggestions[highlightedSuggestion]);
    }
  };

  const changeClass = stock?.change > 0 ? 'stock-value--positive' : stock?.change < 0 ? 'stock-value--negative' : '';

  return (
    <main className="stocks-page">
      <header className="stocks-heading">
        <p className="stocks-eyebrow">Market data</p>
        <h1>Stock details</h1>
        <p>Search a stock, index, fund, currency, or futures contract with detailed Google Finance data.</p>
      </header>

      <form className="stocks-search" onSubmit={handleSubmit}>
        <label htmlFor="stock-symbol">Stock symbol</label>
        <div className="stocks-search-row">
          <div className="stock-input-wrap">
            <input
              aria-activedescendant={isSuggestionsOpen && suggestions[highlightedSuggestion]
                ? `stock-option-${suggestions[highlightedSuggestion].symbol}`
                : undefined}
              aria-autocomplete="list"
              aria-controls="stock-suggestions"
              aria-expanded={isSuggestionsOpen}
              aria-haspopup="listbox"
              id="stock-symbol"
              maxLength="12"
              onChange={(event) => {
                setInput(event.target.value.toUpperCase());
                setHighlightedSuggestion(0);
                setIsSuggestionsOpen(true);
              }}
              onFocus={() => setIsSuggestionsOpen(true)}
              onKeyDown={handleInputKeyDown}
              placeholder="AAPL"
              role="combobox"
              value={input}
            />
            {isSuggestionsOpen && suggestions.length > 0 && (
              <div className="stock-suggestions" id="stock-suggestions" role="listbox">
                {suggestions.map((suggestion, index) => (
                  <button
                    aria-selected={index === highlightedSuggestion}
                    className={index === highlightedSuggestion ? 'stock-suggestion stock-suggestion--active' : 'stock-suggestion'}
                    id={`stock-option-${suggestion.symbol}`}
                    key={suggestion.symbol}
                    onClick={() => selectSuggestion(suggestion)}
                    role="option"
                    type="button"
                  >
                    <strong>{suggestion.symbol}</strong>
                    <span>{suggestion.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="submit">View stock</button>
        </div>
        <p>Example: AAPL, TSLA, MSFT, or NVDA. The symbol is kept in the Stocks page query only.</p>
      </form>

      {status === 'loading' && <p className="stocks-message" role="status">Loading stock data…</p>}
      {status === 'error' && <p className="stocks-message stocks-message--error" role="alert">{error}</p>}
      {status === 'idle' && <p className="stocks-message" role="status">Enter a stock symbol to view its latest details.</p>}

      {status === 'success' && stock && (
        <section className="stock-result" aria-live="polite">
          <div className="stock-result-heading">
            <div>
            <p className="stocks-eyebrow">Google Finance · {displayValue(stock.exchange, 'Market data')}</p>
              <h2>{displayValue(stock.title || stock.symbol, 'Stock')}</h2>
            </div>
            <div className="stock-price-actions">
              <div className="stock-price-block">
                <strong>{formatCurrency(stock.price)}</strong>
                <span className={changeClass}>
                  {stock.change > 0 ? '+' : ''}{formatCurrency(stock.change)} ({stock.changePercent > 0 ? '+' : ''}{formatNumber(stock.changePercent)}%)
                </span>
              </div>
              <button
                aria-label="Refresh stock data"
                className="stock-refresh-button"
                disabled={status === 'loading'}
                onClick={() => setRefreshKey((value) => value + 1)}
                type="button"
              >
                ↻ Refresh
              </button>
            </div>
          </div>
          <div className="stock-tabs" role="tablist" aria-label="Stock sections">
            <button aria-selected={activeTab === 'overview'} onClick={() => selectTab('overview')} role="tab" type="button">Overview</button>
            <button aria-selected={activeTab === 'charts'} onClick={() => selectTab('charts')} role="tab" type="button">Charts</button>
            <button aria-selected={activeTab === 'movers'} onClick={() => selectTab('movers')} role="tab" type="button">Market movers</button>
          </div>
          {activeTab === 'overview' ? (
            <>
              <dl className="stock-data-grid">
                <div><dt>Previous close</dt><dd>{formatCurrency(stock.previousClose)}</dd></div>
                <div><dt>Change</dt><dd className={changeClass}>{formatCurrency(stock.change)} ({formatPercent(stock.changePercent)})</dd></div>
                <div><dt>Currency</dt><dd>{displayValue(stock.currency, 'USD')}</dd></div>
                <div><dt>Exchange</dt><dd>{displayValue(stock.exchange)}</dd></div>
                <div><dt>Market</dt><dd>{displayValue(stock.market)}</dd></div>
                <div><dt>Data source</dt><dd>Google Finance</dd></div>
              </dl>
              <p className="stock-updated">Updated {formatTimestamp(stock.updatedAt || stock.fetchedAt)} · Delayed market data</p>
              <FinanceDetails stock={stock} />
            </>
          ) : activeTab === 'charts' ? (
            <div className="stock-chart-panel" role="tabpanel">
              <div className="stock-chart-toolbar">
                <span>Daily closing prices</span>
                <label htmlFor="stock-chart-range">Range</label>
                <select id="stock-chart-range" onChange={(event) => setChartRange(event.target.value)} value={chartRange}>
                  <option value="1M">1 month</option>
                  <option value="3M">3 months</option>
                  <option value="1Y">1 year</option>
                </select>
              </div>
              {chartStatus === 'loading' && <p className="stocks-message" role="status">Loading chart data…</p>}
              {chartStatus === 'error' && <p className="stocks-message stocks-message--error" role="alert">{chartError}</p>}
              {chartStatus === 'success' && <StockChart bars={bars} />}
            </div>
          ) : (
            <div className="stock-movers-panel" role="tabpanel">
              {moversStatus === 'loading' && <p className="stocks-message" role="status">Loading market movers…</p>}
              {moversStatus === 'error' && <p className="stocks-message stocks-message--error" role="alert">{moversError}</p>}
              {moversStatus === 'success' && movers && (
                <>
                  <div className="stock-mover-grid">
                    <MoverList title="Top gainers" items={Array.isArray(movers.gainers) ? movers.gainers : []} />
                    <MoverList title="Top losers" items={Array.isArray(movers.losers) ? movers.losers : []} />
                    <MoverList title="Most active" items={Array.isArray(movers.mostActives) ? movers.mostActives : []} volume />
                  </div>
                  <p className="stock-updated">Market data updated {formatTimestamp(movers.lastUpdated)}.</p>
                </>
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
};

export default Stocks;
