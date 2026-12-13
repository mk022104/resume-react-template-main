const webpush = require('web-push');

const { publicKey, privateKey } = webpush.generateVAPIDKeys();

console.log('PUSH_VAPID_PUBLIC_KEY=' + publicKey);
console.log('PUSH_VAPID_PRIVATE_KEY=' + privateKey);
console.log('PUSH_VAPID_SUBJECT=mailto:your-email@example.com');
console.log('PUSH_SETUP_TOKEN=replace-with-a-long-random-secret');
