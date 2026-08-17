import { Router, type Request, type Response } from 'express';
import { listCars } from '../repo/cars.js';

export const carsRouter: Router = Router();

carsRouter.get('/cars', async (_req: Request, res: Response) => {
  const cars = await listCars();
  res.set('cache-control', 'public, max-age=60');
  res.json({ cars });
});
