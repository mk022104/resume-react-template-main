const MODEL = '@cf/black-forest-labs/flux-1-schnell';
const DEFAULT_COUNT = 6;
const MAX_COUNT = 8;

const json = (body, status = 200, headers = {}) => Response.json(body, {
  status,
  headers: {
    'Cache-Control': 'no-store',
    ...headers,
  },
});

const parseRequest = async (request) => {
  if (request.method === 'GET') return {};
  try {
    return await request.json();
  } catch {
    return {};
  }
};

const makePrompt = (theme, prompt) => {
  const base = typeof prompt === 'string' && prompt.trim()
    ? prompt.trim().slice(0, 500)
    : 'a polished, modern portfolio website cover image with an abstract creative technology atmosphere';
  const mood = theme === 'dark'
    ? 'Use a dark cinematic palette with deep charcoal, blue, and subtle green highlights.'
    : 'Use a bright natural palette with warm sunlight, soft green, and calm neutral tones.';
  return `${base}. ${mood} No text, logos, faces, or watermarks. Wide website banner composition.`;
};

const generateImage = async ({ accountId, token, prompt, seed }) => {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        width: 1024,
        height: 512,
        num_steps: 4,
        seed,
      }),
    },
  );

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Cloudflare Workers AI returned ${response.status}: ${detail.slice(0, 300)}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return `data:image/png;base64,${Buffer.from(binary, 'binary').toString('base64')}`;
};

export default async (request) => {
  if (request.method !== 'POST' && request.method !== 'GET') {
    return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' });
  }

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) {
    return json({ error: 'Cloudflare Workers AI is not configured.' }, 503);
  }

  const body = await parseRequest(request);
  const count = Math.min(Math.max(Number(body.count) || DEFAULT_COUNT, 1), MAX_COUNT);
  const theme = body.theme === 'dark' ? 'dark' : 'light';
  const prompt = makePrompt(theme, body.prompt);

  try {
    const images = await Promise.all(
      Array.from({ length: count }, (_, index) => generateImage({
        accountId,
        token,
        prompt,
        seed: Date.now() + index,
      })),
    );
    return json({ images, model: MODEL }, 200, { 'Cache-Control': 'private, no-store' });
  } catch (error) {
    console.error('Cover image generation failed:', error);
    return json({ error: 'Unable to generate cover images right now.' }, 502);
  }
};

export const config = {
  path: '/api/cover-images',
  method: ['GET', 'POST'],
};
