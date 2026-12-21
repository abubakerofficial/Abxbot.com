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
const MALE_TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
const modelCooldownUntil = new Map<string, number>();

async function synthesizeMaleVoice(rawText: string): Promise<{ data: string; model: string } | null> {
  if (!audioAi) return null;
  for (const model of MALE_TTS_MODELS) {
    if (Date.now() < (modelCooldownUntil.get(model) ?? 0)) continue;
    try {
      const ttsPromise = audioAi.interactions.create({
        model,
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
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));
      const interaction = await Promise.race([ttsPromise, timeoutPromise]);
      const data = interaction?.output_audio?.data;
      if (data) {
        return { data, model };
      }
      modelCooldownUntil.set(model, Date.now() + 10_000);
    } catch (err) {
      const msg = String((err as { message?: unknown })?.message ?? '');
      const status = (err as { status?: number })?.status;
      if (status === 429 || /rate limit|quota/i.test(msg)) {
        modelCooldownUntil.set(model, Date.now() + 120_000);
      } else {
        modelCooldownUntil.set(model, Date.now() + 15_000);
      }
    }
  }
  return null;
}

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
    res.status(200).json({ available: false, reason: 'missing_key' });
    return;
  }

  const cacheKey = `male:${rawText.toLowerCase()}`;
  const cached = voiceClipCache.get(cacheKey);
  if (cached) {
    res.status(200).json({ available: true, mimeType: 'audio/wav', voice: 'Charon', audioBase64: cached });
    return;
  }

  const result = await synthesizeMaleVoice(rawText);
  if (result) {
    if (voiceClipCache.size >= 40) {
      const oldest = voiceClipCache.keys().next().value;
      if (oldest) voiceClipCache.delete(oldest);
    }
    voiceClipCache.set(cacheKey, result.data);
    res.status(200).json({
      available: true,
      mimeType: 'audio/wav',
      voice: 'Charon',
      model: result.model,
      audioBase64: result.data,
    });
    return;
  }

  res.status(200).json({ available: false });
}
