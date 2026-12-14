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
  if (!bars.length) return <p className="stocks-message">No historical bars are available for this range.</p>;
  const width = 760;
  const height = 260;
  const padding = 24;
  const prices = bars.map((bar) => bar.close);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const spread = max - min || 1;
  const points = bars.map((bar, index) => {
    const x = padding + (index / Math.max(1, bars.length - 1)) * (width - padding * 2);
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
        <span>{bars[0].timestamp?.slice(0, 10) || 'Start'}</span>
        <strong>${formatNumber(prices[prices.length - 1])}</strong>
        <span>{bars[bars.length - 1].timestamp?.slice(0, 10) || 'Latest'}</span>
      </div>
    </div>
  );
};

const MoverList = ({ title, items, valueKey = 'percent_change', volume = false }) => (
  <section className="stock-mover-list">
    <h3>{title}</h3>
    {items.length ? (
      <ol>
        {items.map((item) => (
          <li key={item.symbol}>
            <strong>{item.symbol}</strong>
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
  }, [requestedSymbol]);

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
          setBars(data.bars || []);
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
        <p>Look up a US stock symbol and view the latest Alpaca market snapshot.</p>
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
              <p className="stocks-eyebrow">Latest snapshot</p>
              <h2>{stock.symbol}</h2>
            </div>
            <div className="stock-price-block">
              <strong>{formatCurrency(stock.price)}</strong>
              <span className={changeClass}>
                {stock.change > 0 ? '+' : ''}{formatCurrency(stock.change)} ({stock.changePercent > 0 ? '+' : ''}{formatNumber(stock.changePercent)}%)
              </span>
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
                <div><dt>Bid</dt><dd>{formatCurrency(stock.latestQuote?.bidPrice)}</dd></div>
                <div><dt>Ask</dt><dd>{formatCurrency(stock.latestQuote?.askPrice)}</dd></div>
                <div><dt>Day open</dt><dd>{formatCurrency(stock.dailyBar?.open)}</dd></div>
                <div><dt>Day high</dt><dd>{formatCurrency(stock.dailyBar?.high)}</dd></div>
                <div><dt>Day low</dt><dd>{formatCurrency(stock.dailyBar?.low)}</dd></div>
                <div><dt>Volume</dt><dd>{formatNumber(stock.dailyBar?.volume, 0)}</dd></div>
              </dl>
              <p className="stock-updated">Updated {formatTimestamp(stock.fetchedAt)} · Alpaca {stock.feed} feed</p>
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
                    <MoverList title="Top gainers" items={movers.gainers} />
                    <MoverList title="Top losers" items={movers.losers} />
                    <MoverList title="Most active" items={movers.mostActives} volume />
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
