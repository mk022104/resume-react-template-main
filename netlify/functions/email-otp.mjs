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
    return new Response(JSON.stringify({
      error: error.message === 'BREVO_API_KEY is not configured.'
        ? 'BREVO_API_KEY is not configured on the server.'
        : 'Email verification service is not configured or temporarily unavailable.',
    }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  }
}
