const handlePlacesRequest = require('../netlify/functions/_shared/placesHandler.cjs');

module.exports = async (req, res) => {
  const result = await handlePlacesRequest({
    method: req.method,
    body: req.body,
  });

  return res.status(result.status).json(result.body);
};
