// Executable documentation of the backend contract (see docs/api.md).
import { describe, expect, it } from 'vitest';
import { todayIso } from './db';

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

describe('POST /api/production-orders', () => {
  const valid = { productCode: 'PRD-A', quantity: 100, productionDate: todayIso() };

  it('creates an order', async () => {
    const res = await post('/api/production-orders', valid);
    expect(res.status).toBe(201);
    expect(res.body.id).toMatch(/^PO-/);
  });

  it('returns 422 with field errors', async () => {
    const res = await post('/api/production-orders', { ...valid, quantity: 9999, productionDate: '2000-01-01' });
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([
      expect.objectContaining({ field: 'quantity', code: 'MAX_CAPACITY' }),
      expect.objectContaining({ field: 'productionDate', code: 'DATE_IN_PAST' }),
    ]);
  });

  it('returns 409 for a duplicate order', async () => {
    await post('/api/production-orders', valid);
    const res = await post('/api/production-orders', valid);
    expect(res.status).toBe(409);
    expect(res.body.errors[0]).toEqual(expect.objectContaining({ field: null, code: 'DUPLICATE_ORDER' }));
  });
});

describe('POST /api/quality-inspections', () => {
  const valid = { productCode: 'PRD-B', result: 'APPROVED', inspectionDate: todayIso() };

  it('creates an inspection', async () => {
    const res = await post('/api/quality-inspections', valid);
    expect(res.status).toBe(201);
    expect(res.body.id).toMatch(/^QI-/);
  });

  it('returns 400 with field errors', async () => {
    const res = await post('/api/quality-inspections', { ...valid, inspectionDate: '2999-01-01' });
    expect(res.status).toBe(400);
    expect(res.body.fieldErrors).toEqual({ inspectionDate: 'Inspection date cannot be in the future.' });
  });

  it('returns 409 for a duplicate inspection', async () => {
    await post('/api/quality-inspections', valid);
    const res = await post('/api/quality-inspections', valid);
    expect(res.status).toBe(409);
    expect(typeof res.body.message).toBe('string');
  });
});
