import { GoogleGenAI } from '@google/genai';
import { PORTFOLIO_SYSTEM_PROMPT } from './_shared/portfolioContext.mjs';

const getCorsHeaders = (request) => {
  const origin = request.headers.get('origin');
  const allowedOrigins = new Set([
    'https://madhuresume.netlify.app',
    'http://localhost:3000',
    'http://localhost:8888',
  ]);
  return {
    'Access-Control-Allow-Origin': allowedOrigins.has(origin) ? origin : 'https://madhuresume.netlify.app',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
};

const withCors = (request, init = {}) => ({
  ...init,
  headers: { ...getCorsHeaders(request), ...(init.headers || {}) },
});

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('', withCors(req, { status: 204 }));
  }

  if (req.method !== 'POST') {
    return Response.json(
      { error: 'Method not allowed' },
      withCors(req, { status: 405 })
    );
  }

  try {
    const body = await req.json();
    const message = (body?.message || '').trim();

    if (!message) {
      return Response.json(
        { error: 'Message is required' },
        withCors(req, { status: 400 })
      );
    }

    if (message.length > 1000) {
      return Response.json(
        { error: 'Message is too long' },
        withCors(req, { status: 400 })
      );
    }

    // Netlify AI Gateway injects GEMINI_API_KEY + GOOGLE_GEMINI_BASE_URL — do not set your own keys.
    const ai = new GoogleGenAI({});

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: message,
      config: {
        systemInstruction: PORTFOLIO_SYSTEM_PROMPT,
        tools: [{ googleSearch: {} }],
      },
    });

    const reply =
      response.text ||
      'I could not generate a reply. Please try again.';

    return Response.json({ reply }, withCors(req));
  } catch (err) {
    console.error('chat function error:', err);
    return Response.json(
      {
        error:
          'Chat service unavailable. Enable AI on your Netlify site and deploy once, or ask again later.',
      },
      withCors(req, { status: 502 })
    );
  }
};

export const config = {
  path: '/api/chat',
  method: ['POST', 'OPTIONS'],
};
