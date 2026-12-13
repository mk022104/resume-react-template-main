import { getStore } from '@netlify/blobs';

const SUBSCRIPTION_KEY = 'admin';
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

const getOneSignalConfig = () => {
  const appId = process.env.ONESIGNAL_APP_ID;
  const apiKey = process.env.ONESIGNAL_API_KEY || process.env.ONESIGNAL_REST_API_KEY;
  if (!appId || !apiKey) throw new Error('OneSignal is not configured.');
  return { appId, apiKey };
};

const readBody = async (request) => {
  try { return await request.json(); } catch (error) { return null; }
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

export default async (request) => {
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
  try {
    const { appId } = getOneSignalConfig();
    if (request.method === 'GET') return json({ appId });
    const body = await readBody(request);
    if (!body || typeof body !== 'object') return json({ error: 'Request body must be valid JSON.' }, 400);

    if (body.action === 'subscribe') {
      if (!process.env.PUSH_SETUP_TOKEN || body.token !== process.env.PUSH_SETUP_TOKEN) {
        return json({ error: 'Invalid push setup token.' }, 403);
      }
      if (typeof body.subscriptionId !== 'string' || !body.subscriptionId.trim()) {
        return json({ error: 'A valid OneSignal subscription ID is required.' }, 400);
      }
      await getStore('portfolio-push-subscriptions').set(SUBSCRIPTION_KEY, body.subscriptionId.trim());
      return json({ subscribed: true });
    }

    if (body.action === 'notify') {
      const store = getStore('portfolio-push-subscriptions');
      const subscriptionId = await store.get(SUBSCRIPTION_KEY);
      if (!subscriptionId) return json({ delivered: false, reason: 'not_subscribed' });
      const notification = body.event === 'error'
        ? { title: 'Contact form error', body: 'A visitor tried to submit the contact form, but delivery failed.', url: '/contact' }
        : { title: 'New contact form submission', body: 'A visitor submitted the contact form successfully.', url: '/contact' };
      try {
        await sendOneSignalNotification(subscriptionId, notification);
        return json({ delivered: true });
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await store.delete(SUBSCRIPTION_KEY);
          return json({ delivered: false, reason: 'subscription_expired' });
        }
        throw error;
      }
    }
    return json({ error: 'Unknown push action.' }, 400);
  } catch (error) {
    console.error('OneSignal push notification error:', error);
    return json({
      error: error.message === 'OneSignal is not configured.'
        ? 'OneSignal is not configured. Add ONESIGNAL_APP_ID and ONESIGNAL_API_KEY on the server.'
        : 'Push notification service is unavailable.',
    }, 503);
  }
};
