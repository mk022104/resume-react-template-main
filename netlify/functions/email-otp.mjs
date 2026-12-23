import handleEmailOtp from './_shared/emailOtpHandler.cjs';

export default async function emailOtp(request) {
  let body = {};
  try { body = await request.json(); } catch (_) { /* empty body */ }
  try {
    const result = await handleEmailOtp({ method: request.method, body });
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'content-type': 'application/json' },
    });
  } catch (error) {
    console.error('Email OTP function error:', error);
    const knownError = error.message?.startsWith('BREVO_') || error.message?.startsWith('Brevo ')
      ? error.message
      : error.name === 'AbortError'
        ? 'Brevo did not respond within 10 seconds. Check the network or Brevo service status.'
        : 'Email verification service is not configured or temporarily unavailable.';
    return new Response(JSON.stringify({
      error: knownError,
    }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  }
}
