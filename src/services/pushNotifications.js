const PUSH_ENDPOINT = '/api/push';
const ONESIGNAL_SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
let oneSignalInitialization;

const readJsonResponse = async (response) => {
  const responseText = await response.text();
  try {
    return JSON.parse(responseText);
  } catch (error) {
    throw new Error(responseText.trim().toLowerCase().startsWith('<!doctype')
      ? 'The /api/push function was not reached. Verify the serverless API deployment.'
      : 'The push notification server returned an invalid response.');
  }
};

const loadOneSignal = () => new Promise((resolve, reject) => {
  if (window.OneSignal) return resolve(window.OneSignal);
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push((OneSignal) => resolve(OneSignal));
  if (document.querySelector(`script[src="${ONESIGNAL_SDK_URL}"]`)) return;
  const script = document.createElement('script');
  script.src = ONESIGNAL_SDK_URL;
  script.defer = true;
  script.onerror = () => reject(new Error('Could not load the OneSignal browser SDK.'));
  document.head.appendChild(script);
});

export const enableAdminPush = async (token) => {
  if (!token) throw new Error('Enter the push setup token.');
  if (!('Notification' in window)) throw new Error('This browser does not support notifications.');

  const configResponse = await fetch(PUSH_ENDPOINT);
  const config = await readJsonResponse(configResponse);
  if (!configResponse.ok) throw new Error(config.error || 'Push configuration request failed.');

  const OneSignal = await loadOneSignal();
  if (!oneSignalInitialization) {
    oneSignalInitialization = OneSignal.init({ appId: config.appId });
  }
  await oneSignalInitialization;
  await OneSignal.Notifications.requestPermission();
  if (!OneSignal.User.PushSubscription.optedIn) throw new Error('Notification permission was not granted.');
  const subscriptionId = OneSignal.User.PushSubscription.id;
  if (!subscriptionId) throw new Error('OneSignal did not create a browser subscription.');

  const response = await fetch(PUSH_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'subscribe', token, subscriptionId }),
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
