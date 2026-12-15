const handleSerpApiFinanceRequest = require('../netlify/functions/_shared/serpApiFinanceHandler.cjs');

module.exports = async function stocks(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');

  try {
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
