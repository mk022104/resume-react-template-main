const handleSerpApiRequest = require('../netlify/functions/_shared/serpApiHotelsHandler.cjs');

module.exports = async function hotels(req, res) {
  const result = await handleSerpApiRequest({
    method: req.method,
    body: req.body,
  });
  return res.status(result.status).json(result.body);
};
