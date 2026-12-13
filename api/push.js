const SUBSCRIPTION_KEY = 'portfolio:push:admin';

const json = (res, body, status = 200) => res.status(status).json(body);

const getRedis = () => {
  const { Redis } = require('@upstash/redis');
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Redis is not configured.');
  return new Redis({ url, token });
};

const getOneSignalConfig = () => {
  const appId = process.env.ONESIGNAL_APP_ID;
  const apiKey = process.env.ONESIGNAL_API_KEY || process.env.ONESIGNAL_REST_API_KEY;
  if (!appId || !apiKey) throw new Error('OneSignal is not configured.');
  return { appId, apiKey };
};

const sendOneSignalNotification = async (subscriptionId, notification) => {
  const { appId, apiKey } = getOneSignalConfig();
  const response = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_id: appId,
      include_subscription_ids: [subscriptionId],
      headings: { en: notification.title },
      contents: { en: notification.body },
      web_url: notification.url,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.errors?.join(', ') || 'OneSignal rejected the notification.');
    error.statusCode = response.status;
    throw error;
  }
  return data;
};

module.exports = async function push(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!['GET', 'POST'].includes(req.method)) return json(res, { error: 'Method not allowed.' }, 405);

  try {
    const { appId } = getOneSignalConfig();
    if (req.method === 'GET') return json(res, { appId });

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body || typeof body !== 'object') return json(res, { error: 'Request body must be valid JSON.' }, 400);

    if (body.action === 'subscribe') {
      if (!process.env.PUSH_SETUP_TOKEN || body.token !== process.env.PUSH_SETUP_TOKEN) {
        return json(res, { error: 'Invalid push setup token.' }, 403);
      }
      if (typeof body.subscriptionId !== 'string' || !body.subscriptionId.trim()) {
        return json(res, { error: 'A valid OneSignal subscription ID is required.' }, 400);
      }
      await getRedis().set(SUBSCRIPTION_KEY, body.subscriptionId.trim());
      return json(res, { subscribed: true });
    }

    if (body.action === 'notify') {
      const subscriptionId = await getRedis().get(SUBSCRIPTION_KEY);
      if (!subscriptionId) return json(res, { delivered: false, reason: 'not_subscribed' });
      const eventType = body.event === 'error' ? 'error' : 'success';
      const notification = eventType === 'error'
        ? { title: 'Contact form error', body: 'A visitor tried to submit the contact form, but delivery failed.', url: '/contact' }
        : { title: 'New contact form submission', body: 'A visitor submitted the contact form successfully.', url: '/contact' };
      try {
        await sendOneSignalNotification(subscriptionId, notification);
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
    console.error('OneSignal push notification error:', error);
    const errorMessage = error.message === 'Redis is not configured.'
      ? 'Redis is not configured. Add KV_REST_API_URL and KV_REST_API_TOKEN.'
      : error.message === 'OneSignal is not configured.'
        ? 'OneSignal is not configured. Add ONESIGNAL_APP_ID and ONESIGNAL_API_KEY on the server.'
        : error.statusCode
          ? `OneSignal rejected the notification (${error.statusCode}).`
          : 'Push notification service is unavailable.';
    return json(res, { error: errorMessage }, 503);
  }
};
