const handleRestaurantRouteRequest = require('../netlify/functions/_shared/restaurantRouteHandler.cjs');

module.exports = async function restaurantRoute(req, res) {
  const result = await handleRestaurantRouteRequest({
    method: req.method,
    body: req.body,
  });

  return res.status(result.status).json(result.body);
};
