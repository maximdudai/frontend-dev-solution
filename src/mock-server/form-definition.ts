import { MAX_PLANT_CAPACITY, db } from './db';
import type { MockResponse } from './routes';

type FieldType = 'select' | 'radio' | 'number' | 'date';
type FieldTypes = Record<string, readonly FieldType[]>;

const operationFields: Record<string, FieldTypes> = {
  'production-order': { productCode: ['select'], quantity: ['number'], productionDate: ['date'] },
  'quality-inspection': { productCode: ['select'], result: ['select', 'radio'], inspectionDate: ['date'] },
};

const headers = { 'Cache-Control': 'no-store' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isOperationValue(id: string, value: unknown): boolean {
  switch (id) {
    case 'productCode':
      return db.products.some(({ code }) => code === value);
    case 'result':
      return value === 'APPROVED' || value === 'REJECTED';
    case 'quantity':
      return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_PLANT_CAPACITY;
    default:
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }
}

function isField(field: unknown, requiredFields: FieldTypes): field is { id: string } {
  if (!isRecord(field) || typeof field.id !== 'string' || typeof field.label !== 'string' || !field.label.trim()) {
    return false;
  }

  if (!Object.hasOwn(requiredFields, field.id) || !requiredFields[field.id].some((type) => type === field.type)) return false;

  const { id, defaultValue, options, optionsSource } = field;
  switch (field.type) {
    case 'date':
      return isRecord(defaultValue) && defaultValue.kind === 'today';
    case 'number':
      return isOperationValue(id, defaultValue);
    case 'select':
    case 'radio':
      if (!isOperationValue(id, defaultValue)) return false;
      if (optionsSource === 'products') return field.type === 'select' && id === 'productCode' && options === undefined;
      if (optionsSource !== undefined || !Array.isArray(options)) return false;
      return options.every((option) => isRecord(option) && typeof option.label === 'string' && !!option.label.trim()
        && isOperationValue(id, option.value))
        && new Set(options.map((option) => option.value)).size === options.length
        && options.some((option) => option.value === defaultValue);
    default:
      return false;
  }
}

function isDefinition(definition: unknown, requiredFields: FieldTypes): definition is Record<string, unknown> {
  if (!isRecord(definition) || typeof definition.title !== 'string' || !definition.title.trim()
    || !Array.isArray(definition.fields)) return false;

  const provided = new Set<string>();
  for (const field of definition.fields) {
    if (!isField(field, requiredFields) || provided.has(field.id)) return false;
    provided.add(field.id);
  }

  const { fixedValues } = definition;
  if (fixedValues !== undefined) {
    if (!isRecord(fixedValues)) return false;
    for (const [id, value] of Object.entries(fixedValues)) {
      if (!Object.hasOwn(requiredFields, id) || provided.has(id) || !isOperationValue(id, value)) return false;
      provided.add(id);
    }
  }

  return provided.size === Object.keys(requiredFields).length;
}

function error(status: number, message: string): MockResponse {
  return { status, body: { message }, headers };
}

export async function getFormDefinition(query: URLSearchParams, readConfiguration: () => Promise<string>): Promise<MockResponse> {
  const clientIds = query.getAll('clientId');
  const screenIds = query.getAll('screenId');
  const [clientId] = clientIds;
  const [screenId] = screenIds;
  if (clientIds.length !== 1 || screenIds.length !== 1 || !clientId.trim() || !screenId.trim()) {
    return error(400, 'Provide one clientId and one screenId.');
  }
  if (!Object.hasOwn(operationFields, screenId)) return error(404, 'Unknown screen.');

  const contents = await readConfiguration().catch(() => undefined);
  if (contents === undefined) return error(503, 'Form configuration is unavailable.');

  let config: unknown;
  try {
    config = JSON.parse(contents);
  } catch {
    return error(500, 'Invalid form configuration.');
  }
  if (!isRecord(config) || config.schemaVersion !== 1 || !isRecord(config.base) || !isRecord(config.clients)) {
    return error(500, 'Invalid form configuration.');
  }
  if (!Object.hasOwn(config.clients, clientId)) return error(404, 'Unknown client.');

  const variants = config.clients[clientId];
  if (!isRecord(variants)) return error(500, 'Invalid form configuration.');
  const definition = Object.hasOwn(variants, screenId) ? variants[screenId] : config.base[screenId];
  if (!isDefinition(definition, operationFields[screenId])) return error(500, 'Invalid form configuration.');

  const { title, fields, fixedValues } = definition;
  const body = { schemaVersion: 1, clientId, screenId, title, fields, ...(fixedValues === undefined ? {} : { fixedValues }) };
  return { status: 200, body, headers };
}
