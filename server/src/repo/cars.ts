import type { Car, LeaseOption } from '@carz/shared';
import { query, type RowDataPacket } from '../db/pool.js';

interface CarRow extends RowDataPacket {
  id: string;
  make: string;
  model: string;
  year: number;
  trim: string | null;
  body_type: string;
  price_sar: number;
  image_url: string | null;
}

interface LeaseRow extends RowDataPacket {
  id: string;
  car_id: string;
  term_months: number;
  annual_km: number;
  down_payment_sar: number;
  monthly_payment_sar: number;
}

function toLeaseOption(row: LeaseRow): LeaseOption {
  return {
    id: row.id,
    carId: row.car_id,
    termMonths: row.term_months,
    annualKm: row.annual_km,
    downPaymentSar: Number(row.down_payment_sar),
    monthlyPaymentSar: Number(row.monthly_payment_sar),
  };
}

function toCar(row: CarRow, leases: LeaseRow[]): Car {
  return {
    id: row.id,
    make: row.make,
    model: row.model,
    year: row.year,
    trim: row.trim,
    bodyType: row.body_type,
    priceSar: Number(row.price_sar),
    imageUrl: row.image_url,
    leaseOptions: leases.filter((l) => l.car_id === row.id).map(toLeaseOption),
  };
}

export async function listCars(): Promise<Car[]> {
  const cars = await query<CarRow[]>(
    'SELECT * FROM cars ORDER BY price_sar ASC',
  );
  if (cars.length === 0) return [];

  const leases = await query<LeaseRow[]>(
    'SELECT * FROM lease_options ORDER BY term_months ASC',
  );

  return cars.map((car) => toCar(car, leases));
}

export async function findCarById(carId: string): Promise<Car | null> {
  const cars = await query<CarRow[]>('SELECT * FROM cars WHERE id = ? LIMIT 1', [carId]);
  const car = cars[0];
  if (!car) return null;

  const leases = await query<LeaseRow[]>(
    'SELECT * FROM lease_options WHERE car_id = ? ORDER BY term_months ASC',
    [carId],
  );
  return toCar(car, leases);
}

export async function findLeaseOption(
  leaseOptionId: string,
): Promise<LeaseOption | null> {
  const rows = await query<LeaseRow[]>(
    'SELECT * FROM lease_options WHERE id = ? LIMIT 1',
    [leaseOptionId],
  );
  const row = rows[0];
  return row ? toLeaseOption(row) : null;
}
