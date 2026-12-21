import { GoogleGenAI } from '@google/genai';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const voiceClipCache = new Map<string, string>();

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ available: false, error: 'Method not allowed.' });
    return;
  }

  let body: { text?: unknown } = {};
  if (typeof req.body === 'string') {
    try {
      body = JSON.parse(req.body) as { text?: unknown };
    } catch {
      res.status(400).json({ available: false, error: 'Invalid JSON body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    body = req.body as { text?: unknown };
  }

  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  if (!rawText || rawText.length > 260) {
    res.status(400).json({ available: false, error: 'Invalid voice phrase.' });
    return;
  }
  if (!audioAi) {
    res.status(200).json({ available: false });
    return;
  }

  const cacheKey = `male:${rawText.toLowerCase()}`;
  const cached = voiceClipCache.get(cacheKey);
  if (cached) {
    res.status(200).json({ available: true, mimeType: 'audio/wav', audioBase64: cached });
    return;
  }

  try {
    const ttsPromise = audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: rawText,
          annotations: [
            {
              type: 'speech_metadata',
              style:
                'Deep, rich, warm, authoritative senior male technical trading analyst — smooth confident baritone voice, calm commanding studio broadcast clarity, relaxed precision, never high-pitched or robotic',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: 'Charon',
          },
        ],
      },
      store: false,
    });
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500));
    const interaction = await Promise.race([ttsPromise, timeoutPromise]);
    const data = interaction?.output_audio?.data;
    if (data) {
      if (voiceClipCache.size >= 40) {
        const oldest = voiceClipCache.keys().next().value;
        if (oldest) voiceClipCache.delete(oldest);
      }
      voiceClipCache.set(cacheKey, data);
      res.status(200).json({ available: true, mimeType: 'audio/wav', audioBase64: data });
      return;
    }
    res.status(200).json({ available: false });
  } catch {
    res.status(200).json({ available: false });
  }
}
