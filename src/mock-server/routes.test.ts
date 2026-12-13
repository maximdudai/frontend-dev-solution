// Executable documentation of the backend contract (see docs/api.md).
import { describe, expect, inject, it } from 'vitest';
import { todayIso } from './db';
import { getFormDefinition } from './form-definition';

const formConfiguration = inject('formConfiguration');

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

describe('GET /api/form-definition', () => {
  function getDefinition(clientId: string, screenId: string, read = async () => formConfiguration) {
    return getFormDefinition(new URLSearchParams({ clientId, screenId }), read);
  }

  it.each([
    ['cliente-a', 'production-order', ['Product', 'Quantity', 'Production date'], undefined],
    ['cliente-b', 'production-order', ['Product', 'Production date'], { quantity: 100 }],
    ['cliente-a', 'quality-inspection', ['Product', 'Result', 'Inspection date'], undefined],
    ['cliente-b', 'quality-inspection', ['Check date', 'Product', 'Decision'], undefined],
  ])('resolves %s / %s', async (clientId, screenId, labels, fixedValues) => {
    const response = await getDefinition(clientId, screenId);
    const body = response.body as { fields: { label: string }[]; fixedValues?: unknown };

    expect(response.status).toBe(200);
    expect(response.headers?.['Cache-Control']).toBe('no-store');
    expect(body).toStrictEqual({
      schemaVersion: 1, clientId, screenId, title: expect.any(String),
      fields: body.fields, ...(fixedValues === undefined ? {} : { fixedValues }),
    });
    expect(body.fields.map(({ label }) => label)).toEqual(labels);
  });

  it('uses the updated external configuration on the next request', async () => {
    let json = formConfiguration;
    const read = async () => json;

    const first = await getDefinition('cliente-b', 'production-order', read);
    expect(first.body).toMatchObject({ fields: [{ label: 'Product' }, { label: 'Production date' }] });

    json = json.replaceAll('"label": "Production date"', '"label": "Planned date"');
    const second = await getDefinition('cliente-b', 'production-order', read);
    expect(second.body).toMatchObject({ fields: [{ label: 'Product' }, { label: 'Planned date' }] });
  });

  it.each([
    ['clientId=cliente-a', 400],
    ['clientId=cliente-a&clientId=cliente-b&screenId=production-order', 400],
    ['clientId=unknown&screenId=production-order', 404],
    ['clientId=cliente-a&screenId=unknown', 404],
  ])('rejects invalid selection %s', async (query, expectedStatus) => {
    const response = await getFormDefinition(new URLSearchParams(query), async () => formConfiguration);
    expect(response.status).toBe(expectedStatus);
  });

  it('rejects a fixed quantity outside the allowed range', async () => {
    const config = formConfiguration.replace('"quantity": 100', '"quantity": 5001');
    expect((await getDefinition('cliente-b', 'production-order', async () => config)).status).toBe(500);
  });

  it('rejects repeated values in a radio group', async () => {
    const config = JSON.parse(formConfiguration);
    const radio = config.clients['cliente-b']['quality-inspection'].fields.find((field: { type: string }) => field.type === 'radio');
    radio.options.push(radio.options[0]);

    const response = await getDefinition('cliente-b', 'quality-inspection', async () => JSON.stringify(config));
    expect(response.status).toBe(500);
  });

  it('reports an unavailable configuration file', async () => {
    const missing = () => Promise.reject(new Error('File not found'));
    expect((await getDefinition('cliente-a', 'production-order', missing)).status).toBe(503);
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
