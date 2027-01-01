import { getDualAiStatus } from '../../src/utils/dualAiEngine.ts';

interface VercelRequestLike {
  method?: string;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');

  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed. Use GET.' });
    return;
  }

  try {
    res.status(200).json(getDualAiStatus());
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to read Dual-AI status.',
    });
  }
}
