import React, { useEffect, useRef, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { getMarketMovers, getStockBars, getStockSnapshot } from '../../services/stocksApi';
import { getUsStocks } from '../../services/usStocksApi';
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

const StockDetailsGrid = ({ stock }) => {
  const details = stock.details || {};
  const price = (value) => (Number.isFinite(value) ? formatCurrency(value) : '—');
  const rows = [
    ['Company name', details.companyName],
    ['Stock symbol', details.stockSymbol],
    ['Current price', price(details.currentPrice)],
    ['Previous close', price(details.previousClose)],
    ["Today's open", price(details.todayOpen)],
    ['Day high', price(details.dayHigh)],
    ['Day low', price(details.dayLow)],
    ['52-week high', price(details.week52High)],
    ['52-week low', price(details.week52Low)],
    ['Market cap', details.marketCap],
    ['Volume', details.volume],
    ['Average volume', details.averageVolume],
    ['Price change', `${price(details.priceChange)} (${formatPercent(details.priceChangePercent)})`],
  ];

  return (
    <section className="stock-detail-section" aria-labelledby="stock-details-title">
      <div className="stock-section-heading"><p className="stocks-eyebrow">Trading details</p><h3 id="stock-details-title">Key stock information</h3></div>
      <dl className="stock-data-grid stock-data-grid--details">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{displayValue(value)}</dd></div>)}
      </dl>
    </section>
  );
};

const FinancialHealthCard = ({ stock }) => {
  const stats = Array.isArray(stock.knowledgeGraph?.key_stats?.stats)
    ? stock.knowledgeGraph.key_stats.stats
    : [];
  const findStat = (labels) => {
    const stat = stats.find((item) => labels.some((label) => {
      const normalized = String(item?.label || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return normalized === label || normalized.includes(label);
    }));
    return displayValue(stat?.value);
  };
  const metrics = [
    ['P/E ratio', findStat(['peratio', 'pe ratio'])],
    ['EPS', findStat(['eps', 'earningspershare'])],
    ['Revenue', findStat(['revenue'])],
    ['Net income', findStat(['netincome'])],
    ['Profit margin', findStat(['profitmargin', 'netmargin'])],
    ['Debt-to-equity', findStat(['debttoequity'])],
    ['ROE', findStat(['roe', 'returnonequity'])],
    ['Free cash flow', findStat(['freecashflow'])],
    ['PEG ratio', findStat(['pegratio', 'peg'])],
  ];

  return (
    <section className="stock-health-card" aria-labelledby="financial-health-title">
      <div className="stock-section-heading">
        <p className="stocks-eyebrow">Fundamentals</p>
        <h3 id="financial-health-title">Financial health of the company</h3>
      </div>
      <dl className="stock-health-grid">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

const CompanyNewsEventsCard = ({ stock }) => {
  const news = Array.isArray(stock.newsResults) ? stock.newsResults.filter(Boolean).slice(0, 6) : [];
  const events = Array.isArray(stock.keyEvents) ? stock.keyEvents.filter(Boolean).slice(0, 6) : [];
  const marketItems = Array.isArray(stock.mostActives) ? stock.mostActives.filter((item) => item.symbol).slice(0, 6) : [];
  const unavailable = [
    'SEC filings',
    'Insider buying and selling',
    'Institutional ownership changes',
    'Analyst upgrades and downgrades',
  ];
  const renderStory = (item, index, fallback) => {
    const title = displayValue(item.title || item.snippet, fallback);
    const meta = `${displayValue(item.source, 'Google Finance')} · ${displayValue(item.date || item.source_date, '')}`;
    const key = item.link || `${title}-${index}`;
    const content = <><strong>{title}</strong><span>{meta}</span></>;
    return typeof item.link === 'string' && item.link
      ? <a className="stock-event-card" href={item.link} key={key} rel="noreferrer" target="_blank">{content}</a>
      : <div className="stock-event-card" key={key}>{content}</div>;
  };

  return (
    <section className="stock-news-events-card" aria-labelledby="company-news-events-title">
      <div className="stock-section-heading">
        <p className="stocks-eyebrow">News &amp; events</p>
        <h3 id="company-news-events-title">Company news and market events</h3>
      </div>
      <div className="stock-news-events-grid">
        <div>
          <h4>Latest company news</h4>
          {news.length ? <div className="stock-event-list">{news.map((item, index) => renderStory(item, index, 'Company news'))}</div> : <p className="stock-empty-detail">No company news returned.</p>}
        </div>
        <div>
          <h4>Earnings and key events</h4>
          {events.length ? <div className="stock-event-list">{events.map((item, index) => renderStory(item, index, 'Key company event'))}</div> : <p className="stock-empty-detail">No earnings events returned.</p>}
        </div>
        <div>
          <h4>Market and industry trends</h4>
          {marketItems.length ? <div className="stock-event-list">{marketItems.map((item, index) => <div className="stock-event-card" key={`${item.symbol}-${index}`}><strong>{displayValue(item.symbol)}</strong><span>{formatCurrency(item.price)} · {formatPercent(item.percent_change)}</span></div>)}</div> : <p className="stock-empty-detail">No related market trends returned.</p>}
        </div>
      </div>
      <div className="stock-availability-list">
        <strong>Additional research sources</strong>
        {unavailable.map((item) => <span key={item}>{item}: not provided by the current Google Finance response</span>)}
      </div>
    </section>
  );
};

const RiskAssessmentCard = ({ stock }) => {
  const stats = Array.isArray(stock.knowledgeGraph?.key_stats?.stats)
    ? stock.knowledgeGraph.key_stats.stats
    : [];
  const findStat = (labels) => {
    const stat = stats.find((item) => labels.some((label) => {
      const normalized = String(item?.label || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      return normalized === label || normalized.includes(label);
    }));
    return displayValue(stat?.value);
  };
  const details = stock.details || {};
  const riskRows = [
    ['Volatility', 'Measures price fluctuations', findStat(['volatility'])],
    ['Beta', 'Compares volatility with the overall market', findStat(['beta'])],
    ['Earnings risk', 'Potential impact of disappointing earnings', stock.keyEvents?.length ? 'Review upcoming earnings events above' : 'No earnings event returned'],
    ['Liquidity', 'How easily shares can be bought or sold', details.volume || details.averageVolume ? `Volume ${details.volume || '—'} · Avg ${details.averageVolume || '—'}` : 'Volume data unavailable'],
    ['Stop-loss price', 'Planned exit price if the stock falls', 'Not set'],
    ['Risk/reward ratio', 'Potential gain compared with potential loss', 'Set entry, stop-loss, and target prices'],
  ];

  return (
    <section className="stock-risk-card" aria-labelledby="risk-assessment-title">
      <div className="stock-section-heading">
        <p className="stocks-eyebrow">Before placing an order</p>
        <h3 id="risk-assessment-title">Risk assessment</h3>
      </div>
      <dl className="stock-risk-grid">
        {riskRows.map(([label, meaning, value]) => (
          <div key={label}>
            <dt>{label}<small>{meaning}</small></dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

const StockBuyingCard = ({ stock }) => {
  const [shares, setShares] = useState('1');
  const shareCount = Number(shares);
  const estimatedCost = Number.isFinite(shareCount) && shareCount > 0 && Number.isFinite(stock.price)
    ? stock.price * shareCount
    : null;

  return (
    <section className="stock-buying-card" aria-labelledby="stock-buying-title">
      <div className="stock-section-heading">
        <p className="stocks-eyebrow">Trade information</p>
        <h3 id="stock-buying-title">Actual stock buying information</h3>
      </div>
      <div className="stock-buying-grid">
        <dl className="stock-buying-facts">
          <div><dt>Current price</dt><dd>{formatCurrency(stock.price)} per share</dd></div>
          <div><dt>Price change</dt><dd className={stock.change > 0 ? 'stock-value--positive' : stock.change < 0 ? 'stock-value--negative' : ''}>{formatCurrency(stock.change)} ({formatPercent(stock.changePercent)})</dd></div>
          <div><dt>Exchange</dt><dd>{displayValue(stock.exchange)}</dd></div>
          <div><dt>Currency</dt><dd>{displayValue(stock.currency, 'USD')}</dd></div>
          <div><dt>Market</dt><dd>{displayValue(stock.market)}</dd></div>
          <div><dt>Quote status</dt><dd>Delayed market data</dd></div>
          <div><dt>Last updated</dt><dd>{formatTimestamp(stock.updatedAt || stock.fetchedAt)}</dd></div>
        </dl>
        <div className="stock-buying-estimate">
          <label htmlFor="stock-share-count">Shares to buy</label>
          <input id="stock-share-count" min="0.0001" onChange={(event) => setShares(event.target.value)} step="any" type="number" value={shares} />
          <p>Estimated order value</p>
          <strong>{estimatedCost === null ? '—' : formatCurrency(estimatedCost)}</strong>
          <small>Excludes broker fees, taxes, spread, and fractional-share rules.</small>
        </div>
      </div>
      <p className="stock-buying-disclaimer">This is real market data returned by Google Finance through SerpApi. It is informational only and does not place an order or connect to a brokerage account.</p>
    </section>
  );
};

const RecommendedStockDashboard = ({ stock }) => {
  const details = stock.details || {};
  const financialStats = Array.isArray(stock.knowledgeGraph?.key_stats?.stats)
    ? stock.knowledgeGraph.key_stats.stats.length
    : 0;
  const hasRiskData = Number.isFinite(details.currentPrice) || Number.isFinite(stock.changePercent);
  const signal = stock.changePercent > 0 ? 'Positive movement' : stock.changePercent < 0 ? 'Negative movement' : 'Neutral movement';

  return (
    <section className="stock-recommended-card" aria-labelledby="recommended-stock-title">
      <div className="stock-recommended-heading">
        <div>
          <p className="stocks-eyebrow">Dashboard view</p>
          <h3 id="recommended-stock-title">Recommended stock dashboard</h3>
          <p>Research summary for the stock currently selected above.</p>
        </div>
        <strong className="stock-recommended-symbol">{displayValue(stock.symbol, '—')}</strong>
      </div>
      <div className="stock-recommended-grid">
        <div><span>Current price</span><strong>{formatCurrency(stock.price)}</strong><small>{displayValue(stock.currency, 'USD')}</small></div>
        <div><span>Market signal</span><strong className={stock.change > 0 ? 'stock-value--positive' : stock.change < 0 ? 'stock-value--negative' : ''}>{signal}</strong><small>{formatPercent(stock.changePercent)}</small></div>
        <div><span>Financial data</span><strong>{financialStats ? 'Available' : 'Limited'}</strong><small>{financialStats} key metrics returned</small></div>
        <div><span>Risk review</span><strong>{hasRiskData ? 'Review required' : 'Data unavailable'}</strong><small>Check volatility and earnings risk</small></div>
      </div>
      <p className="stock-recommended-disclaimer">This dashboard highlights research signals only. It is not personalized investment advice or a recommendation to buy or sell.</p>
    </section>
  );
};

const AllUsStocksReport = () => {
  const [priceFilter, setPriceFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedStock, setSelectedStock] = useState(null);
  const [historicalRange, setHistoricalRange] = useState('1Y');
  const [historicalBars, setHistoricalBars] = useState([]);
  const [historicalStatus, setHistoricalStatus] = useState('idle');
  const [historicalError, setHistoricalError] = useState('');
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    getUsStocks({ priceFilter, page, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) { setReport(data); setStatus('success'); }
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError' && !controller.signal.aborted) {
          setReport(null); setError(requestError.message); setStatus('error');
        }
      });
    return () => controller.abort();
  }, [priceFilter, page]);

  useEffect(() => {
    if (!selectedStock) return undefined;
    const controller = new AbortController();
    setHistoricalStatus('loading');
    setHistoricalError('');
    getStockBars(selectedStock.symbol, historicalRange, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setHistoricalBars(Array.isArray(data?.bars) ? data.bars : []);
          setHistoricalStatus('success');
        }
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError' && !controller.signal.aborted) {
          setHistoricalBars([]);
          setHistoricalError(requestError.message);
          setHistoricalStatus('error');
        }
      });
    return () => controller.abort();
  }, [historicalRange, selectedStock]);
  const changeClass = (value) => (value > 0 ? 'stock-value--positive' : value < 0 ? 'stock-value--negative' : '');

  return (
    <section className="stock-result all-us-stocks-report" aria-labelledby="all-us-stocks-title">
      <div className="stock-result-heading">
        <div>
          <p className="stocks-eyebrow">US market filter</p>
          <h2 id="all-us-stocks-title">All US stocks</h2>
          <p className="stock-updated">US stock quotes from Yahoo Finance, with SerpApi used as a fallback and for historical data.</p>
        </div>
        {report && <strong className="stock-universe-count">{formatNumber(report.total, 0)} stocks · {formatNumber(report.limit, 0)} per page</strong>}
      </div>
      <div className="stock-universe-controls">
        <label htmlFor="all-stocks-price-filter">Price filter</label>
        <select id="all-stocks-price-filter" onChange={(event) => { setPriceFilter(event.target.value); setPage(1); }} value={priceFilter}>
          <option value="all">All available stocks</option><option value="5y-low">5-year lows</option><option value="falling">Falling stocks</option><option value="5y-high">5-year highs</option><option value="low-to-high">Price: low to high</option><option value="high-to-low">Price: high to low</option>
        </select>
      </div>
      {status === 'loading' && <p className="stocks-message" role="status">Loading the US stock directory…</p>}
      {status === 'error' && <p className="stocks-message stocks-message--error" role="alert">{error}</p>}
      {status === 'success' && report && (
        <>
          <div className="stock-universe-table-wrap">
            <table className="stock-universe-table">
              <caption className="sr-only">Detailed report of US stocks</caption>
              <thead><tr><th scope="col">Symbol</th><th scope="col">Company</th><th scope="col">Exchange</th><th scope="col">Price</th><th scope="col">Daily change</th><th scope="col">5-year low</th><th scope="col">5-year high</th><th scope="col">Volume</th><th scope="col">Market category</th></tr></thead>
              <tbody>{report.stocks.map((item) => (
                <tr key={`${item.exchange}-${item.symbol}`}>
                  <th scope="row"><button className="stock-symbol-button" onClick={() => { setSelectedStock(item); setHistoricalRange('5Y'); }} type="button">{item.symbol}</button></th><td>{item.name}</td><td>{item.exchange}</td><td>{formatCurrency(item.price)}</td><td className={changeClass(item.changePercent)}>{formatPercent(item.changePercent)}</td><td>{formatCurrency(item.fiveYearLow)}</td><td>{formatCurrency(item.fiveYearHigh)}</td><td>{Number.isFinite(item.volume) ? formatNumber(item.volume, 0) : '—'}</td><td><span className="stock-access-badges">{item.access || 'Market quote'} · {item.trend || 'market'}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {!report.stocks.length && <p className="stocks-message">No stocks match this price filter.</p>}
          <div className="stock-pagination"><span>Page {report.page} of {report.totalPages}</span><button disabled={report.page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Previous</button><button disabled={report.page >= report.totalPages} onClick={() => setPage((value) => value + 1)} type="button">Next</button></div>
          <p className="stock-updated">Source: {report.source}. Market prices are delayed or feed-dependent. This report is informational, not investment advice.</p>
        </>
      )}
      {selectedStock && (
        <div className="stock-history-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setSelectedStock(null); }}>
          <section aria-labelledby="stock-history-title" aria-modal="true" className="stock-history-modal" role="dialog">
            <div className="stock-history-modal-heading">
              <div><p className="stocks-eyebrow">Historical prices</p><h3 id="stock-history-title">{selectedStock.symbol} · {selectedStock.name}</h3></div>
              <button aria-label="Close historical prices" className="stock-history-close" onClick={() => setSelectedStock(null)} type="button">×</button>
            </div>
            <div className="stock-history-toolbar">
              <span>Daily closing prices</span>
              {['1M', '3M', '1Y', '5Y', 'MAX'].map((range) => <button className={historicalRange === range ? 'stock-history-range stock-history-range--active' : 'stock-history-range'} key={range} onClick={() => setHistoricalRange(range)} type="button">{range}</button>)}
            </div>
            {historicalStatus === 'loading' && <p className="stocks-message" role="status">Loading historical prices…</p>}
            {historicalStatus === 'error' && <p className="stocks-message stocks-message--error" role="alert">{historicalError}</p>}
            {historicalStatus === 'success' && <StockChart bars={historicalBars} />}
          </section>
        </div>
      )}
    </section>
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
    ['charts', 'movers', 'all-us-stocks'].includes(queryView) ? queryView : 'overview'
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
    if (activeTab === 'all-us-stocks') return undefined;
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
  }, [activeTab, refreshKey, requestedSymbol]);

  useEffect(() => {
    setActiveTab(['charts', 'movers', 'all-us-stocks'].includes(queryView) ? queryView : 'overview');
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

      <div className="stock-tabs stock-category-tabs" role="tablist" aria-label="Stock categories">
        <button aria-selected={activeTab === 'overview'} onClick={() => selectTab('overview')} role="tab" type="button">Stock overview</button>
        <button aria-selected={activeTab === 'charts'} onClick={() => selectTab('charts')} role="tab" type="button">Charts</button>
        <button aria-selected={activeTab === 'movers'} onClick={() => selectTab('movers')} role="tab" type="button">Market movers</button>
        <button aria-selected={activeTab === 'all-us-stocks'} onClick={() => selectTab('all-us-stocks')} role="tab" type="button">All US stocks</button>
      </div>

      {activeTab !== 'all-us-stocks' && status === 'loading' && <p className="stocks-message" role="status">Loading stock data…</p>}
      {activeTab !== 'all-us-stocks' && status === 'error' && <p className="stocks-message stocks-message--error" role="alert">{error}</p>}
      {activeTab !== 'all-us-stocks' && status === 'idle' && <p className="stocks-message" role="status">Enter a stock symbol to view its latest details.</p>}

      {activeTab === 'all-us-stocks' && <AllUsStocksReport />}

      {activeTab !== 'all-us-stocks' && status === 'success' && stock && (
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
              <StockDetailsGrid stock={stock} />
              <FinancialHealthCard stock={stock} />
              <CompanyNewsEventsCard stock={stock} />
              <RiskAssessmentCard stock={stock} />
              <StockBuyingCard stock={stock} />
              <RecommendedStockDashboard stock={stock} />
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
