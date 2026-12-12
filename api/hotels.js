const handleHotelbedsRequest = require('../netlify/functions/_shared/hotelbedsHandler.cjs');

module.exports = async function hotels(req, res) {
  const result = await handleHotelbedsRequest({
    method: req.method,
    body: req.body,
  });
  return res.status(result.status).json(result.body);
};
