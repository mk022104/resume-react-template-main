const SUBSCRIPTION_KEY = 'portfolio:push:admin';
const handleEmailOtp = require('../netlify/functions/_shared/emailOtpHandler.cjs');

const json = (res, body, status = 200) =>
  res.status(status).json(body);

const getRedis = () => {
  const { Redis } = require('@upstash/redis');
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error('Vercel Redis is not configured.');
  }
  return new Redis({ url, token });
};

const getVapidPublicKey = () => {
  const publicKey = process.env.PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.PUSH_VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    throw new Error('Web Push VAPID keys are not configured.');
  }
  return { publicKey, privateKey };
};

const configureWebPush = () => {
  const { publicKey, privateKey } = getVapidPublicKey();
  const webpush = require('web-push');
  webpush.setVapidDetails(
    process.env.PUSH_VAPID_SUBJECT || 'mailto:admin@example.com',
    publicKey,
    privateKey
  );
  return webpush;
};

module.exports = async function push(req, res) {
  if (req.query?.mode === 'email-otp') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const result = await handleEmailOtp({ method: req.method, body: body || {} });
      return json(res, result.body, result.status);
    } catch (error) {
      console.error('Email OTP error:', error);
      const knownError = error.message?.startsWith('SENDPULSE_') || error.message?.startsWith('SendPulse ')
        ? error.message
        : error.name === 'AbortError'
          ? 'SendPulse did not respond within 10 seconds. Check the network or SendPulse service status.'
          : 'Email verification service is not configured or temporarily unavailable.';
      return json(
        res,
        {
          error: knownError,
        },
        503
      );
    }
  }

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!['GET', 'POST'].includes(req.method)) return json(res, { error: 'Method not allowed.' }, 405);

  try {
    if (req.method === 'GET') {
      const { publicKey } = getVapidPublicKey();
      return json(res, { publicKey });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body || typeof body !== 'object') return json(res, { error: 'Request body must be valid JSON.' }, 400);

    if (body.action === 'subscribe') {
      if (!process.env.PUSH_SETUP_TOKEN || body.token !== process.env.PUSH_SETUP_TOKEN) {
        return json(res, { error: 'Invalid push setup token.' }, 403);
      }
      if (!body.subscription?.endpoint || !body.subscription?.keys) {
        return json(res, { error: 'A valid browser push subscription is required.' }, 400);
      }
      await getRedis().set(SUBSCRIPTION_KEY, body.subscription);
      return json(res, { subscribed: true });
    }

    if (body.action === 'notify') {
      const subscription = await getRedis().get(SUBSCRIPTION_KEY);
      if (!subscription) return json(res, { delivered: false, reason: 'not_subscribed' });

      const eventType = body.event === 'error' ? 'error' : 'success';
      const notification = eventType === 'error'
        ? {
            title: 'Contact form error',
            body: 'A visitor tried to submit the contact form, but delivery failed.',
            tag: 'contact-form-error',
          }
        : {
            title: 'New contact form submission',
            body: 'A visitor submitted the contact form successfully.',
            tag: 'contact-form-submission',
          };

      try {
        const webpush = configureWebPush();
        await webpush.sendNotification(subscription, JSON.stringify(notification));
        return json(res, { delivered: true });
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await getRedis().del(SUBSCRIPTION_KEY);
          return json(res, { delivered: false, reason: 'subscription_expired' });
        }
        throw error;
      }
    }

    return json(res, { error: 'Unknown push action.' }, 400);
  } catch (error) {
    console.error('Vercel push notification error:', error);
    const errorMessage =
      error.message === 'Vercel Redis is not configured.'
        ? 'Vercel Redis is not configured. Add KV_REST_API_URL and KV_REST_API_TOKEN.'
        : error.message === 'Web Push VAPID keys are not configured.'
          ? 'Vercel is missing PUSH_VAPID_PUBLIC_KEY or PUSH_VAPID_PRIVATE_KEY.'
          : error.statusCode
            ? `Web Push provider rejected the notification (${error.statusCode}).`
            : 'Push notification service is unavailable.';
    return json(res, { error: errorMessage }, 503);
  }
};
