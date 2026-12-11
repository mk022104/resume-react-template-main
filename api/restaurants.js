const handleRestaurantsRequest = require('../netlify/functions/_shared/restaurantsHandler.cjs');

module.exports = async function restaurants(req, res) {
  const result = await handleRestaurantsRequest({
    method: req.method,
    body: req.body,
  });

  return res.status(result.status).json(result.body);
};
