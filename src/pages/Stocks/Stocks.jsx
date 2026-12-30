import React, { useEffect, useState } from 'react';
import { getUsStocks } from '../../services/usStocksApi';
import './Stocks.css';

const formatNumber = (value, digits = 2) => (
  Number.isFinite(value)
    ? value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '—'
);
const formatCurrency = (value) => (Number.isFinite(value) ? `$${formatNumber(value)}` : '—');
const formatPercent = (value) => (Number.isFinite(value) ? `${value > 0 ? '+' : ''}${formatNumber(value)}%` : '—');

const AllUsStocksReport = () => {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [priceFilter, setPriceFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    getUsStocks({ search, priceFilter, page, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) { setReport(data); setStatus('success'); }
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError' && !controller.signal.aborted) {
          setReport(null); setError(requestError.message); setStatus('error');
        }
      });
    return () => controller.abort();
  }, [search, priceFilter, page]);

  const submitSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };
  const changeClass = (value) => (value > 0 ? 'stock-value--positive' : value < 0 ? 'stock-value--negative' : '');

  return (
    <section className="stock-result all-us-stocks-report" aria-labelledby="all-us-stocks-title">
      <div className="stock-result-heading">
        <div>
          <p className="stocks-eyebrow">US market directory</p>
          <h2 id="all-us-stocks-title">All US stocks</h2>
          <p className="stock-updated">Browse US-listed companies by name, symbol, price, or market movement.</p>
        </div>
        {report && <strong className="stock-universe-count">{formatNumber(report.total, 0)} matches</strong>}
      </div>

      <form className="stock-universe-search" onSubmit={submitSearch}>
        <label htmlFor="all-stocks-search">Find a stock</label>
        <div className="stock-universe-search-row">
          <div className="stock-universe-search-input">
            <span aria-hidden="true">⌕</span>
            <input id="all-stocks-search" onChange={(event) => setSearchInput(event.target.value)} placeholder="Search by ticker or company name" type="search" value={searchInput} />
            {searchInput && <button aria-label="Clear stock search" onClick={() => { setSearchInput(''); setSearch(''); setPage(1); }} type="button">×</button>}
          </div>
          <button className="stock-filter-submit" type="submit">Search stocks</button>
        </div>
        <p>Try “Apple”, “NVDA”, or “semiconductor”.</p>
      </form>

      <div className="stock-universe-toolbar">
        <div><span className="stock-toolbar-label">Sort and filter</span><strong>{search ? `Results for “${search}”` : 'All available stocks'}</strong></div>
        <label htmlFor="all-stocks-price-filter">View
          <select id="all-stocks-price-filter" onChange={(event) => { setPriceFilter(event.target.value); setPage(1); }} value={priceFilter}>
            <option value="all">A–Z</option><option value="falling">Falling today</option><option value="low-to-high">Lowest price</option><option value="high-to-low">Highest price</option><option value="5y-low">Near 5-year low</option><option value="5y-high">Near 5-year high</option>
          </select>
        </label>
      </div>

      {status === 'loading' && <p className="stocks-message" role="status">Loading the US stock directory…</p>}
      {status === 'error' && <p className="stocks-message stocks-message--error" role="alert">{error}</p>}
      {status === 'success' && report && (
        <>
          <div className="stock-universe-table-wrap">
            <table className="stock-universe-table">
              <caption className="sr-only">US stocks matching the current search and filter</caption>
              <thead><tr><th scope="col">Company</th><th scope="col">Exchange</th><th scope="col">Price</th><th scope="col">Today</th><th scope="col">Volume</th></tr></thead>
              <tbody>{report.stocks.map((item) => (
                <tr key={`${item.exchange}-${item.symbol}`}>
                  <th scope="row"><div className="stock-company-cell"><span className="stock-company-mark">{item.symbol.slice(0, 1)}</span><span><strong>{item.name}</strong><small>{item.symbol}</small></span></div></th>
                  <td>{item.exchange}</td><td className="stock-price-cell">{formatCurrency(item.price)}</td>
                  <td className={changeClass(item.changePercent)}><strong>{formatPercent(item.changePercent)}</strong><small>{Number.isFinite(item.change) ? `${item.change > 0 ? '+' : ''}$${formatNumber(item.change)}` : 'Daily change'}</small></td>
                  <td>{Number.isFinite(item.volume) ? formatNumber(item.volume, 0) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {!report.stocks.length && <p className="stocks-message">No stocks match this search or filter.</p>}
          <div className="stock-pagination"><span>Page {report.page} of {report.totalPages}</span><button disabled={report.page <= 1} onClick={() => setPage((value) => value - 1)} type="button">Previous</button><button disabled={report.page >= report.totalPages} onClick={() => setPage((value) => value + 1)} type="button">Next</button></div>
          <p className="stock-updated">Source: {report.source}. Market prices are delayed or feed-dependent. This report is informational, not investment advice.</p>
        </>
      )}
    </section>
  );
};

const Stocks = () => (
  <main className="stocks-page">
    <header className="stocks-heading"><p className="stocks-eyebrow">Market data</p><h1>Explore the US stock market</h1><p>Search and filter thousands of US-listed stocks in one focused view.</p></header>
    <AllUsStocksReport />
  </main>
);

export default Stocks;
