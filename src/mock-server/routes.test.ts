// Executable documentation of the backend contract (see docs/api.md).
import { afterEach, describe, expect, it, vi } from 'vitest';
import formConfiguration from '../../public/runtime-config/forms.json?raw';
import { todayIso } from './db';

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

describe('GET /api/form-definition', () => {
  function serveConfiguration(read: () => Response) {
    const mockFetch = globalThis.fetch;
    return vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      input === '/runtime-config/forms.json' ? Promise.resolve(read()) : mockFetch(input, init),
    );
  }

  function getDefinition(clientId: string, screenId: string) {
    const query = new URLSearchParams({ clientId, screenId });
    return fetch(`/api/form-definition?${query}`);
  }

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['cliente-a', 'production-order', ['Product', 'Quantity', 'Production date'], undefined],
    ['cliente-b', 'production-order', ['Product', 'Production date'], { quantity: 100 }],
    ['cliente-a', 'quality-inspection', ['Product', 'Result', 'Inspection date'], undefined],
    ['cliente-b', 'quality-inspection', ['Check date', 'Product', 'Decision'], undefined],
  ])('resolves %s / %s', async (clientId, screenId, labels, fixedValues) => {
    const upstream = serveConfiguration(() => new Response(formConfiguration));

    const response = await getDefinition(clientId, screenId);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(body).toMatchObject({ schemaVersion: 1, clientId, screenId });
    expect(body.fields.map((field: { label: string }) => field.label)).toEqual(labels);
    expect(body.fixedValues).toEqual(fixedValues);
    expect(upstream).toHaveBeenCalledWith('/runtime-config/forms.json', { cache: 'no-store' });
  });

  it('uses the updated external configuration on the next request', async () => {
    let json = formConfiguration;
    serveConfiguration(() => new Response(json));

    const first = await getDefinition('cliente-b', 'production-order');
    expect((await first.json()).fields[1].label).toBe('Production date');

    json = json.replaceAll('"label": "Production date"', '"label": "Planned date"');
    const second = await getDefinition('cliente-b', 'production-order');
    expect((await second.json()).fields[1].label).toBe('Planned date');
  });

  it.each([
    ['clientId=cliente-a', 400],
    ['clientId=cliente-a&clientId=cliente-b&screenId=production-order', 400],
    ['clientId=unknown&screenId=production-order', 404],
    ['clientId=cliente-a&screenId=unknown', 404],
  ])('rejects invalid selection %s', async (query, expectedStatus) => {
    serveConfiguration(() => new Response(formConfiguration));
    const response = await fetch(`/api/form-definition?${query}`);
    expect(response.status).toBe(expectedStatus);
  });

  it('rejects a fixed quantity outside the allowed range', async () => {
    const config = formConfiguration.replace('"quantity": 100', '"quantity": 5001');
    serveConfiguration(() => new Response(config));
    expect((await getDefinition('cliente-b', 'production-order')).status).toBe(500);
  });

  it('reports an unavailable configuration file', async () => {
    serveConfiguration(() => new Response(null, { status: 404 }));
    expect((await getDefinition('cliente-a', 'production-order')).status).toBe(503);
  });
});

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
