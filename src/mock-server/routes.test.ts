// Executable documentation of the backend contract (see docs/api.md).
import { describe, expect, inject, it, vi } from 'vitest';
import { todayIso } from './db';
import { createFormDefinitionHandler } from './form-definition';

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
    return createFormDefinitionHandler(read)(new URLSearchParams({ clientId, screenId }));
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
    expect(response.headers?.['X-Form-Config-Status']).toBe('active');
    expect(body).toStrictEqual({
      schemaVersion: 1, clientId, screenId, title: expect.any(String),
      fields: body.fields, ...(fixedValues === undefined ? {} : { fixedValues }),
    });
    expect(body.fields.map(({ label }) => label)).toEqual(labels);
  });

  it('uses the updated external configuration on the next request', async () => {
    let json = formConfiguration;
    const handler = createFormDefinitionHandler(async () => json);
    const query = new URLSearchParams({ clientId: 'cliente-b', screenId: 'production-order' });

    const first = await handler(query);
    expect(first.body).toMatchObject({ fields: [{ label: 'Product' }, { label: 'Production date' }] });

    json = json.replaceAll('"label": "Production date"', '"label": "Planned date"');
    const second = await handler(query);
    expect(second.body).toMatchObject({ fields: [{ label: 'Product' }, { label: 'Planned date' }] });
  });

  it.each([
    ['clientId=cliente-a', 400],
    ['clientId=cliente-a&clientId=cliente-b&screenId=production-order', 400],
    ['clientId=unknown&screenId=production-order', 404],
    ['clientId=cliente-a&screenId=unknown', 404],
  ])('rejects invalid selection %s', async (query, expectedStatus) => {
    const handler = createFormDefinitionHandler(async () => formConfiguration);
    const response = await handler(new URLSearchParams(query));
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

  it('rejects the entire candidate if one variant is invalid, then activates a corrected candidate', async () => {
    const clientA = new URLSearchParams({ clientId: 'cliente-a', screenId: 'production-order' });
    const clientB = new URLSearchParams({ clientId: 'cliente-b', screenId: 'production-order' });
    let contents = formConfiguration;
    const onRejected = vi.fn();
    const handler = createFormDefinitionHandler(async () => contents, onRejected);
    const before = await handler(clientA);

    const candidate = JSON.parse(formConfiguration);
    candidate.base['production-order'].title = 'Planned Production Order';
    delete candidate.clients['cliente-b']['production-order'].fixedValues;
    contents = JSON.stringify(candidate);

    const [fallbackA, fallbackB] = await Promise.all([handler(clientA), handler(clientB)]);
    expect(fallbackA).toMatchObject({ status: 200, body: before.body, headers: { 'X-Form-Config-Status': 'fallback' } });
    expect(fallbackB).toMatchObject({
      status: 200,
      body: { clientId: 'cliente-b', fixedValues: { quantity: 100 } },
      headers: { 'X-Form-Config-Status': 'fallback' },
    });
    await handler(clientA);
    expect(onRejected).toHaveBeenCalledTimes(1);
    expect(onRejected).toHaveBeenCalledWith('Invalid form definition at clients.cliente-b.production-order.');

    candidate.clients['cliente-b']['production-order'].fixedValues = { quantity: 150 };
    contents = JSON.stringify(candidate);
    expect(await handler(clientA)).toMatchObject({
      status: 200, body: { title: 'Planned Production Order' }, headers: { 'X-Form-Config-Status': 'active' },
    });
    expect(await handler(clientB)).toMatchObject({ status: 200, body: { fixedValues: { quantity: 150 } } });
  });

  it('keeps the active configuration when the file is temporarily missing or incomplete', async () => {
    const query = new URLSearchParams({ clientId: 'cliente-b', screenId: 'quality-inspection' });
    let contents: string | undefined = formConfiguration;
    const handler = createFormDefinitionHandler(async () => {
      if (contents === undefined) throw new Error('File not found');
      return contents;
    });
    const before = await handler(query);

    for (const invalid of [undefined, '{']) {
      contents = invalid;
      expect(await handler(query)).toMatchObject({
        status: 200, body: before.body, headers: { 'X-Form-Config-Status': 'fallback' },
      });
    }
  });

  it('reports invalid configuration on startup if there is no previous version to serve', async () => {
    const candidate = JSON.parse(formConfiguration);
    delete candidate.base['quality-inspection'];

    const response = await getDefinition('cliente-a', 'production-order', async () => JSON.stringify(candidate));
    expect(response).toMatchObject({ status: 500, body: { message: 'Invalid form configuration.' } });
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
