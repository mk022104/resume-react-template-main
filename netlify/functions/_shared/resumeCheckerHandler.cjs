const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

const jsonError = (status, error) => ({ status, body: { error } });

const fetchWithTimeout = async (url, options, timeoutMs) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
};

const extractJson = (text) => {
  const cleaned = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try { return JSON.parse(cleaned); } catch (error) { return null; }
};

const handleResumeCheckerRequest = async ({ method, body }) => {
  if (method !== 'POST') return jsonError(405, 'Method not allowed.');
  const apiKey = process.env.RESUME_REVIEW_GEMINI_API_KEY;
  if (!apiKey) return jsonError(503, 'Resume checker is not configured. Set RESUME_REVIEW_GEMINI_API_KEY.');

  const resumeText = typeof body?.resumeText === 'string' ? body.resumeText.trim() : '';
  const jobDescription = typeof body?.jobDescription === 'string' ? body.jobDescription.trim() : '';
  const fileData = body?.fileData;
  const fileMimeType = typeof body?.fileMimeType === 'string' ? body.fileMimeType : '';
  if ((!resumeText && !fileData) || !jobDescription) {
    return jsonError(400, 'Resume content and job description are required.');
  }
  if (resumeText.length > 120000 || jobDescription.length > 60000 || String(fileData || '').length > 14000000) {
    return jsonError(413, 'Resume or job description is too large.');
  }

  const prompt = `Evaluate this resume against the job description. Return ONLY valid JSON with this shape:
{"overallScore":0,"skillsScore":0,"experienceScore":0,"atsScore":0,"matchedSkills":[],"missingSkills":[],"technologyGaps":[],"strengths":[],"recommendations":[],"roleSuggestions":[],"responsibilitySuggestions":[],"summary":""}
Use integer scores from 0 to 100. Do not invent experience. Keep arrays concise. For technologyGaps, list specific technologies, tools, frameworks, platforms, or certifications in the job description that are missing or not clearly demonstrated in the resume. For roleSuggestions, suggest realistic target roles based on the resume and job description. For responsibilitySuggestions, suggest specific responsibilities the candidate could add only when supported by their actual experience; label suggestions as additions to consider, not facts.

JOB DESCRIPTION:\n${jobDescription}\n\n${resumeText ? `RESUME TEXT:\n${resumeText}` : 'The resume is attached as a document.'}`;
  const parts = [{ text: prompt }];
  if (fileData) parts.push({ inline_data: { mime_type: fileMimeType || 'application/pdf', data: fileData } });

  let response;
  try {
    response = await fetchWithTimeout(`${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json' } }),
    }, 20000);
  } catch (error) {
    return jsonError(504, 'Resume analysis timed out. Please try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.error) return jsonError(response.status === 429 ? 429 : 502, data?.error?.message || 'Gemini resume analysis failed.');
  const text = data?.candidates?.[0]?.content?.parts?.map((part) => part.text).filter(Boolean).join('\n');
  const result = extractJson(text);
  if (!result) return jsonError(502, 'Gemini returned an invalid resume analysis.');
  return { status: 200, body: result };
};

module.exports = handleResumeCheckerRequest;
