import { Router, type Request, type Response } from 'express';
import { publicKeyResponse } from '../services/keyring.js';

export const cryptoRouter: Router = Router();

cryptoRouter.get('/crypto/public-key', (_req: Request, res: Response) => {
  const body = publicKeyResponse();
  res.set('cache-control', `public, max-age=${body.maxAgeSeconds}`);
  res.json(body);
});
