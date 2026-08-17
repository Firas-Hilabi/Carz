import { getPool } from './pool.js';
import { logger } from '../lib/logger.js';

interface SeedLease {
  id: string;
  termMonths: number;
  annualKm: number;
  downPaymentPct: number;
}

interface SeedCar {
  id: string;
  make: string;
  model: string;
  year: number;
  trim: string | null;
  bodyType: string;
  priceSar: number;
  leases: SeedLease[];
}

function monthlyPayment(priceSar: number, downPct: number, termMonths: number): number {
  const annualProfitRate = 0.055;
  const residualRate = termMonths <= 24 ? 0.6 : termMonths <= 36 ? 0.5 : 0.4;

  const down = priceSar * downPct;
  const financed = priceSar - down;
  const residual = priceSar * residualRate;
  const profit = financed * annualProfitRate * (termMonths / 12);
  const monthly = (financed - residual + profit) / termMonths;

  return Math.round((monthly * 1.15) / 5) * 5;
}

const CARS: SeedCar[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    make: 'Toyota',
    model: 'Camry',
    year: 2025,
    trim: 'GLE',
    bodyType: 'Sedan',
    priceSar: 122_000,
    leases: [
      { id: '11111111-1111-4111-8111-1111111111a1', termMonths: 24, annualKm: 20_000, downPaymentPct: 0.1 },
      { id: '11111111-1111-4111-8111-1111111111a2', termMonths: 36, annualKm: 20_000, downPaymentPct: 0.1 },
      { id: '11111111-1111-4111-8111-1111111111a3', termMonths: 48, annualKm: 30_000, downPaymentPct: 0.2 },
    ],
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    make: 'Hyundai',
    model: 'Sonata',
    year: 2025,
    trim: 'Smart',
    bodyType: 'Sedan',
    priceSar: 108_000,
    leases: [
      { id: '22222222-2222-4222-8222-2222222222a1', termMonths: 24, annualKm: 20_000, downPaymentPct: 0.1 },
      { id: '22222222-2222-4222-8222-2222222222a2', termMonths: 36, annualKm: 25_000, downPaymentPct: 0.15 },
      { id: '22222222-2222-4222-8222-2222222222a3', termMonths: 48, annualKm: 30_000, downPaymentPct: 0.2 },
    ],
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    make: 'Nissan',
    model: 'Patrol',
    year: 2025,
    trim: 'SE Platinum',
    bodyType: 'SUV',
    priceSar: 268_000,
    leases: [
      { id: '33333333-3333-4333-8333-3333333333a1', termMonths: 36, annualKm: 20_000, downPaymentPct: 0.15 },
      { id: '33333333-3333-4333-8333-3333333333a2', termMonths: 48, annualKm: 25_000, downPaymentPct: 0.2 },
      { id: '33333333-3333-4333-8333-3333333333a3', termMonths: 60, annualKm: 30_000, downPaymentPct: 0.25 },
    ],
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    make: 'Kia',
    model: 'Sportage',
    year: 2025,
    trim: 'LX',
    bodyType: 'Crossover',
    priceSar: 116_000,
    leases: [
      { id: '44444444-4444-4444-8444-4444444444a1', termMonths: 24, annualKm: 15_000, downPaymentPct: 0.05 },
      { id: '44444444-4444-4444-8444-4444444444a2', termMonths: 36, annualKm: 20_000, downPaymentPct: 0.1 },
      { id: '44444444-4444-4444-8444-4444444444a3', termMonths: 48, annualKm: 25_000, downPaymentPct: 0.15 },
    ],
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    make: 'Chevrolet',
    model: 'Tahoe',
    year: 2024,
    trim: 'LT',
    bodyType: 'SUV',
    priceSar: 245_000,
    leases: [
      { id: '55555555-5555-4555-8555-5555555555a1', termMonths: 36, annualKm: 20_000, downPaymentPct: 0.15 },
      { id: '55555555-5555-4555-8555-5555555555a2', termMonths: 48, annualKm: 25_000, downPaymentPct: 0.2 },
    ],
  },
  {
    id: '66666666-6666-4666-8666-666666666666',
    make: 'MG',
    model: 'MG5',
    year: 2025,
    trim: 'STD',
    bodyType: 'Sedan',
    priceSar: 64_000,
    leases: [
      { id: '66666666-6666-4666-8666-6666666666a1', termMonths: 24, annualKm: 15_000, downPaymentPct: 0.05 },
      { id: '66666666-6666-4666-8666-6666666666a2', termMonths: 36, annualKm: 20_000, downPaymentPct: 0.1 },
      { id: '66666666-6666-4666-8666-6666666666a3', termMonths: 48, annualKm: 20_000, downPaymentPct: 0.1 },
    ],
  },
];

export async function seed(): Promise<void> {
  const pool = getPool();

  const [existing] = await pool.query<import('mysql2/promise').RowDataPacket[]>(
    'SELECT COUNT(*) AS count FROM cars',
  );
  if (Number(existing[0]?.count ?? 0) > 0) {
    logger.debug('Catalogue already seeded, skipping');
    return;
  }

  for (const car of CARS) {
    await pool.execute(
      `INSERT INTO cars (id, make, model, year, trim, body_type, price_sar, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      [car.id, car.make, car.model, car.year, car.trim, car.bodyType, car.priceSar],
    );

    for (const lease of car.leases) {
      await pool.execute(
        `INSERT INTO lease_options
           (id, car_id, term_months, annual_km, down_payment_sar, monthly_payment_sar)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          lease.id,
          car.id,
          lease.termMonths,
          lease.annualKm,
          Math.round(car.priceSar * lease.downPaymentPct),
          monthlyPayment(car.priceSar, lease.downPaymentPct, lease.termMonths),
        ],
      );
    }
  }

  logger.info('Seeded car catalogue', { cars: CARS.length });
}
