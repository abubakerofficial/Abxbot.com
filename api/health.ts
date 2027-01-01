import { APP_UPDATE_SCOPE, APP_VERSION } from '../src/utils/appVersion.ts';

interface VercelRequestLike {
  method?: string;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (body: unknown) => void;
}

export default function handler(_req: VercelRequestLike, res: VercelResponseLike) {
  res.status(200).json({
    status: 'ok',
    app: 'AB Bot by Abubakar',
    version: APP_VERSION,
    updateScope: APP_UPDATE_SCOPE,
    platform: 'vercel',
  });
}
