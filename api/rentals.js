const handleRentalsRequest = require('../netlify/functions/_shared/rentalsHandler.cjs');

module.exports = async function rentals(req, res) {
  const result = await handleRentalsRequest({
    method: req.method,
    body: req.body,
  });

  return res.status(result.status).json(result.body);
};
