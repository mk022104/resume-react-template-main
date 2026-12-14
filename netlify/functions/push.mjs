import { createRequire } from 'node:module';
import { getStore } from '@netlify/blobs';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const SUBSCRIPTION_KEY = 'admin';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const getPushConfig = () => {
  const publicKey = process.env.PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.PUSH_VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    throw new Error('Push notifications are not configured.');
  }
  webpush.setVapidDetails(
    process.env.PUSH_VAPID_SUBJECT || 'mailto:admin@example.com',
    publicKey,
    privateKey
  );
  return publicKey;
};

const getSubscriptionStore = () => getStore('portfolio-push-subscriptions');

const readBody = async (request) => {
  try {
    return await request.json();
  } catch (error) {
    return null;
  }
};

const sendAdminNotification = async (payload) => {
  const subscription = await getSubscriptionStore().get(SUBSCRIPTION_KEY, {
    type: 'json',
  });
  if (!subscription) return { delivered: false, reason: 'not_subscribed' };

  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload));
    return { delivered: true };
  } catch (error) {
    if (error.statusCode === 404 || error.statusCode === 410) {
      await getSubscriptionStore().delete(SUBSCRIPTION_KEY);
      return { delivered: false, reason: 'subscription_expired' };
    }
    throw error;
  }
};

export default async (request) => {
  if (!['GET', 'POST'].includes(request.method)) {
    return json({ error: 'Method not allowed.' }, 405);
  }

  try {
    const publicKey = getPushConfig();
    if (request.method === 'GET') return json({ publicKey });

    const body = await readBody(request);
    if (!body || typeof body !== 'object') {
      return json({ error: 'Request body must be valid JSON.' }, 400);
    }

    if (body.action === 'subscribe') {
      if (!process.env.PUSH_SETUP_TOKEN || body.token !== process.env.PUSH_SETUP_TOKEN) {
        return json({ error: 'Invalid push setup token.' }, 403);
      }
      if (!body.subscription?.endpoint || !body.subscription?.keys) {
        return json({ error: 'A valid browser push subscription is required.' }, 400);
      }
      await getSubscriptionStore().setJSON(SUBSCRIPTION_KEY, body.subscription);
      return json({ subscribed: true });
    }

    if (body.action === 'notify') {
      const eventType = body.event === 'error' ? 'error' : 'success';
      const notification =
        eventType === 'error'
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
      return json(await sendAdminNotification(notification));
    }

    return json({ error: 'Unknown push action.' }, 400);
  } catch (error) {
    console.error('Push notification error:', error);
    return json(
      {
        error:
          error.message === 'Push notifications are not configured.'
            ? 'Netlify is missing PUSH_VAPID_PUBLIC_KEY or PUSH_VAPID_PRIVATE_KEY.'
            : 'Push notification service is unavailable.',
      },
      503
    );
  }
};
