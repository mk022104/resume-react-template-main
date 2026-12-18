const handleSerpApiRequest = require('../netlify/functions/_shared/serpApiHotelsHandler.cjs');
const handleHotelLocationSuggestions = require('../netlify/functions/_shared/hotelLocationSuggestionsHandler.cjs');

module.exports = async function hotels(req, res) {
  if (req.method === 'GET' && req.query?.mode === 'location-suggestions') {
    const result = await handleHotelLocationSuggestions({
      method: req.method,
      query: req.query,
    });
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.status(result.status).json(result.body);
  }

  const result = await handleSerpApiRequest({
    method: req.method,
    body: req.body,
  });
  return res.status(result.status).json(result.body);
};
