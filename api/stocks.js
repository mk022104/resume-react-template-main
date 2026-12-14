const handleAlpacaStockRequest = require('../netlify/functions/_shared/alpacaStockHandler.cjs');

module.exports = async function stocks(req, res) {
  const result = await handleAlpacaStockRequest({
    method: req.method,
    query: req.query,
    body: req.body,
  });
  res.setHeader('Cache-Control', 'private, max-age=15');
  return res.status(result.status).json(result.body);
};
