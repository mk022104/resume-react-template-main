const handleEmailOtp = require('../netlify/functions/_shared/emailOtpHandler.cjs');

module.exports = async function emailOtp(req, res) {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const result = await handleEmailOtp({ method: req.method, body: body || {} });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Email OTP error:', error);
    return res.status(503).json({ error: 'Email verification is temporarily unavailable.' });
  }
};
