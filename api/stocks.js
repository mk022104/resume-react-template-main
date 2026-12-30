const handleSerpApiFinanceRequest = require('../netlify/functions/_shared/serpApiFinanceHandler.cjs');
const handleUsStocksUniverseRequest = require('../netlify/functions/_shared/usStocksUniverseHandler.cjs');
const handleYahooBarsRequest = handleUsStocksUniverseRequest.handleYahooBarsRequest;

module.exports = async function stocks(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');

  try {
    if (['charts', 'yahoo-bars'].includes((req.query || {}).view)) {
      const result = await handleYahooBarsRequest({ query: req.query || {} });
      return res.status(result.status).json(result.body);
    }
    if ((req.query || {}).view === 'all-us-stocks' || req.body?.view === 'all-us-stocks') {
      const result = await handleUsStocksUniverseRequest({ query: req.query || req.body || {} });
      return res.status(result.status).json(result.body);
    }
    const result = await handleSerpApiFinanceRequest({
      method: req.method,
      query: req.query || {},
      body: req.body || {},
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    return res.status(500).json({ error: 'Stock data could not be loaded.' });
  }
};
