const crypto = require('crypto');

const OTP_TTL_SECONDS = 5 * 60;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const OTP_KEY_PREFIX = 'portfolio:contact:email-otp:';
const SENDER_EMAIL = 'Madhu.ganga2018@gmail.com';
const otpRecords = new Map();

const json = (body, status = 200) => ({ status, body });

const getOtpStore = () => {
  return {
    get: async (key) => otpRecords.get(key) || null,
    setJSON: async (key, value) => otpRecords.set(key, value),
    delete: async (key) => otpRecords.delete(key),
  };
};

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const emailKey = (email) => crypto.createHash('sha256').update(email).digest('hex');
const otpHash = (otp, salt) => {
  return crypto.createHash('sha256').update(`${otp}:${salt}`).digest('hex');
};

const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

const sendMailjetEmail = async (email, otp) => {
  const apiKey = process.env.MAILJET_API_KEY;
  const secretKey = process.env.MAILJET_SECRET_KEY;
  if (!apiKey || !secretKey) throw new Error('MAILJET_API_KEY or MAILJET_SECRET_KEY is not configured.');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  let response;
  try {
    response = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        authorization: `Basic ${Buffer.from(`${apiKey}:${secretKey}`).toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        Messages: [{
          From: { Email: SENDER_EMAIL, Name: 'Portfolio' },
          To: [{ Email: email }],
          Subject: 'Your email verification code',
          TextPart: `Your verification code is ${otp}. This code expires in 5 minutes.`,
          HTMLPart: `<p>Your verification code is <strong>${otp}</strong>.</p><p>This code expires in 5 minutes. If you did not request it, you can ignore this email.</p>`,
        }],
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
  if (!response.ok) {
    const providerError = await response.json().catch(() => null);
    if (response.status === 401 || response.status === 403) {
      throw new Error('Mailjet rejected the API Key or Secret Key. Check that both credentials are valid.');
    }
    if (response.status === 400) {
      throw new Error('Mailjet rejected the sender address. Verify Madhu.ganga2018@gmail.com in Mailjet.');
    }
    throw new Error(providerError?.ErrorMessage || providerError?.message || `Mailjet email request failed (${response.status}).`);
  }
};

module.exports = async function handleEmailOtp({ method, body }) {
  if (method === 'OPTIONS') return json({}, 204);
  if (method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const action = body?.action;
  const email = normalizeEmail(body?.email);
  if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'A valid email address is required.' }, 400);
  if (!['send', 'verify'].includes(action)) return json({ error: 'Unknown OTP action.' }, 400);

  const otpStore = getOtpStore();
  const key = `${OTP_KEY_PREFIX}${emailKey(email)}`;
  const now = Date.now();

  if (action === 'send') {
    const current = await otpStore.get(key, { type: 'json' });
    if (current?.resendAvailableAt > now) {
      return json({ error: 'Please wait before requesting another code.', retryAfter: Math.ceil((current.resendAvailableAt - now) / 1000) }, 429);
    }

    const otp = generateOtp();
    const salt = crypto.randomBytes(16).toString('hex');
    const record = {
      otpHash: otpHash(otp, salt),
      salt,
      attempts: 0,
      expiresAt: now + OTP_TTL_SECONDS * 1000,
      resendAvailableAt: now + RESEND_COOLDOWN_SECONDS * 1000,
    };
    await otpStore.setJSON(key, record);
    try {
      await sendMailjetEmail(email, otp);
    } catch (error) {
      await otpStore.delete(key);
      throw error;
    }
    return json({ sent: true, expiresIn: OTP_TTL_SECONDS, resendAfter: RESEND_COOLDOWN_SECONDS });
  }

  const otp = String(body?.otp || '').trim();
  if (!/^\d{6}$/.test(otp)) return json({ error: 'Enter the 6-digit verification code.' }, 400);
  const record = await otpStore.get(key, { type: 'json' });
  if (!record || record.expiresAt <= now) {
    await otpStore.delete(key);
    return json({ error: 'This code has expired. Request a new code.' }, 410);
  }

  const suppliedHash = Buffer.from(otpHash(otp, record.salt), 'utf8');
  const storedHash = Buffer.from(record.otpHash, 'utf8');
  const valid = suppliedHash.length === storedHash.length && crypto.timingSafeEqual(suppliedHash, storedHash);
  if (!valid) {
    const attempts = Number(record.attempts || 0) + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await otpStore.delete(key);
      return json({ error: 'Too many incorrect attempts. Request a new code.', attemptsRemaining: 0 }, 429);
    }
    await otpStore.setJSON(key, { ...record, attempts });
    return json({ error: 'Incorrect code.', attemptsRemaining: MAX_ATTEMPTS - attempts }, 401);
  }

  await otpStore.delete(key);
  return json({ verified: true });
};
