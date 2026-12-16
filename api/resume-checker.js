const handleResumeCheckerRequest = require('../netlify/functions/_shared/resumeCheckerHandler.cjs');

module.exports = async function resumeChecker(req, res) {
  try {
    const result = await handleResumeCheckerRequest({ method: req.method, body: req.body || {} });
    return res.status(result.status).json(result.body);
  } catch (error) {
    return res.status(500).json({ error: 'Resume checker failed unexpectedly.' });
  }
};
