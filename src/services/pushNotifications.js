const PUSH_ENDPOINT = '/api/push';

const readJsonResponse = async (response) => {
  const responseText = await response.text();
  try {
    return JSON.parse(responseText);
  } catch (error) {
    throw new Error(
      responseText.trim().toLowerCase().startsWith('<!doctype')
        ? 'The /api/push function was not reached. Verify the serverless API deployment.'
        : 'The push notification server returned an invalid response.'
    );
  }
};

const base64ToUint8Array = (value) => {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from(rawData, (character) => character.charCodeAt(0));
};

export const enableAdminPush = async (token) => {
  if (!token) throw new Error('Enter the push setup token.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('This browser does not support Web Push notifications.');
  }
  if (!('Notification' in window)) {
    throw new Error('This browser does not support notifications.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notification permission was not granted.');

  const keyResponse = await fetch(PUSH_ENDPOINT);
  const keyData = await readJsonResponse(keyResponse);
  if (!keyResponse.ok) {
    throw new Error(keyData.error || `Push configuration request failed (${keyResponse.status}).`);
  }
  if (!keyData.publicKey) {
    throw new Error('Netlify did not return PUSH_VAPID_PUBLIC_KEY. Add the VAPID variables and redeploy.');
  }

  const registration = await navigator.serviceWorker.register('/push-sw.js');
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64ToUint8Array(keyData.publicKey),
    }));

  const response = await fetch(PUSH_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'subscribe', token, subscription }),
  });
  const data = await readJsonResponse(response);
  if (!response.ok) throw new Error(data.error || 'Could not save push subscription.');
  return data;
};

export const notifyAdminPush = (event) => {
  if (typeof fetch !== 'function') return Promise.resolve();
  return fetch(PUSH_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'notify', event }),
    keepalive: true,
  }).catch(() => undefined);
};
