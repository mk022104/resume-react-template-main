const handleSerpApiFlightSearch = require('../netlify/functions/_shared/serpApiFlightSearchHandler.cjs');

module.exports = async function flightSearch(req, res) {
  const result = await handleSerpApiFlightSearch({
    method: req.method,
    body: req.body,
  });

  return res.status(result.status).json(result.body);
};
