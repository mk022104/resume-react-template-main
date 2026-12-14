const handleHotelLocationSuggestions = require('../netlify/functions/_shared/hotelLocationSuggestionsHandler.cjs');

module.exports = async function hotelLocationSuggestions(req, res) {
  const result = await handleHotelLocationSuggestions({
    method: req.method,
    query: req.query,
  });
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(result.status).json(result.body);
};
