import { MAX_PLANT_CAPACITY, db } from './db';
import type { MockResponse } from './routes';

type FieldType = 'select' | 'radio' | 'number' | 'date';
type FieldTypes = Record<string, readonly FieldType[]>;

interface FormDefinition {
  title: string;
  fields: { id: string }[];
  fixedValues?: Record<string, unknown>;
}

interface FormConfiguration {
  base: Record<string, FormDefinition>;
  clients: Record<string, Record<string, FormDefinition>>;
}

type RefreshResult = { configuration: FormConfiguration; fallback: boolean } | { error: MockResponse };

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

function isDefinition(definition: unknown, requiredFields: FieldTypes): definition is FormDefinition {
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

function readDefinitions(source: unknown, location: string): Record<string, FormDefinition> {
  if (!isRecord(source)) throw new Error(`Expected form definitions at ${location}.`);

  return Object.fromEntries(Object.entries(source).map(([screenId, definition]) => {
    if (!Object.hasOwn(operationFields, screenId) || !isDefinition(definition, operationFields[screenId])) {
      throw new Error(`Invalid form definition at ${location}.${screenId}.`);
    }
    return [screenId, definition];
  }));
}

function parseConfiguration(contents: string): FormConfiguration {
  let config: unknown;
  try {
    config = JSON.parse(contents);
  } catch {
    throw new Error('The form configuration is not valid JSON.');
  }
  if (!isRecord(config) || config.schemaVersion !== 1 || !isRecord(config.clients) || !Object.keys(config.clients).length) {
    throw new Error('Expected schema version 1 and at least one client.');
  }

  const base = readDefinitions(config.base, 'base');
  for (const screenId of Object.keys(operationFields)) {
    if (!Object.hasOwn(base, screenId)) throw new Error(`Missing base definition at base.${screenId}.`);
  }

  const clients = Object.fromEntries(Object.entries(config.clients).map(([clientId, variants]) => {
    if (!clientId.trim()) throw new Error('Expected a non-empty client identifier.');
    return [clientId, readDefinitions(variants, `clients.${clientId}`)];
  }));

  return { base, clients };
}

function error(status: number, message: string): MockResponse {
  return { status, body: { message }, headers };
}

export function createFormDefinitionHandler(readConfiguration: () => Promise<string>, onRejected?: (reason: string) => void) {
  let active: FormConfiguration | undefined;
  let lastRead: { contents: string | undefined; result: RefreshResult } | undefined;
  let pending: Promise<RefreshResult> | undefined;

  function reject(status: number, message: string, reason = message): RefreshResult {
    onRejected?.(reason);
    return active ? { configuration: active, fallback: true } : { error: error(status, message) };
  }

  function evaluate(contents: string | undefined): RefreshResult {
    if (contents === undefined) return reject(503, 'Form configuration is unavailable.');
    try {
      active = parseConfiguration(contents);
      return { configuration: active, fallback: false };
    } catch (reason) {
      return reject(500, 'Invalid form configuration.', reason instanceof Error ? reason.message : undefined);
    }
  }

  async function refresh(): Promise<RefreshResult> {
    let contents: string | undefined;
    try {
      contents = await readConfiguration();
    } catch {
      // An unreadable file is handled like any other rejected candidate.
    }
    if (lastRead && lastRead.contents === contents) return lastRead.result;

    const result = evaluate(contents);
    lastRead = { contents, result };
    return result;
  }

  return async function getFormDefinition(query: URLSearchParams): Promise<MockResponse> {
    const clientIds = query.getAll('clientId');
    const screenIds = query.getAll('screenId');
    const [clientId] = clientIds;
    const [screenId] = screenIds;
    if (clientIds.length !== 1 || screenIds.length !== 1 || !clientId.trim() || !screenId.trim()) {
      return error(400, 'Provide one clientId and one screenId.');
    }
    if (!Object.hasOwn(operationFields, screenId)) return error(404, 'Unknown screen.');

    const result = await (pending ??= refresh().finally(() => { pending = undefined; }));
    if ('error' in result) return result.error;
    const { configuration, fallback } = result;
    if (!Object.hasOwn(configuration.clients, clientId)) return error(404, 'Unknown client.');

    const variants = configuration.clients[clientId];
    const { title, fields, fixedValues } = Object.hasOwn(variants, screenId) ? variants[screenId] : configuration.base[screenId];
    const body = { schemaVersion: 1, clientId, screenId, title, fields, ...(fixedValues === undefined ? {} : { fixedValues }) };
    return { status: 200, body, headers: { ...headers, 'X-Form-Config-Status': fallback ? 'fallback' : 'active' } };
  };
}
