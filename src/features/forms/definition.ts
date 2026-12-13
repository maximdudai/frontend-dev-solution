export interface FieldOption {
  value: string;
  label: string;
}

type Field = { id: string; label: string };

export type FormField = Field & (
  | { type: 'number'; defaultValue: number }
  | { type: 'date'; defaultValue: { kind: 'today' } }
  | { type: 'select'; defaultValue: string; optionsSource: 'products' }
  | { type: 'select' | 'radio'; defaultValue: string; options: FieldOption[] }
);

export type FormValues = Record<string, string | number>;
export type FieldTypes = Record<string, readonly FormField['type'][]>;

export interface FormDefinition {
  title: string;
  fields: FormField[];
  fixedValues?: FormValues;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isOption(value: unknown): value is FieldOption {
  return isRecord(value) && typeof value.value === 'string' && typeof value.label === 'string' && !!value.label.trim();
}

function isFormField(value: unknown, types: FieldTypes): value is FormField {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.label !== 'string' || !value.label.trim()
    || !Object.hasOwn(types, value.id) || !types[value.id].some((type) => type === value.type)) return false;

  const { defaultValue, optionsSource, options } = value;
  switch (value.type) {
    case 'number':
      return typeof defaultValue === 'number' && Number.isFinite(defaultValue);
    case 'date':
      return isRecord(defaultValue) && defaultValue.kind === 'today';
    case 'select':
    case 'radio':
      if (typeof defaultValue !== 'string') return false;
      if (optionsSource === 'products') return value.type === 'select' && options === undefined;
      return optionsSource === undefined && Array.isArray(options) && options.every(isOption)
        && new Set(options.map((option) => option.value)).size === options.length
        && options.some((option) => option.value === defaultValue);
    default:
      return false;
  }
}

function hasExpectedValues(fields: FormField[], fixedValues: unknown, types: FieldTypes): fixedValues is FormValues | undefined {
  const ids = new Set(fields.map((field) => field.id));
  if (ids.size !== fields.length) return false;

  if (fixedValues !== undefined) {
    if (!isRecord(fixedValues)) return false;
    for (const [id, value] of Object.entries(fixedValues)) {
      if (!Object.hasOwn(types, id) || ids.has(id)) return false;
      if (types[id].includes('number') ? typeof value !== 'number' || !Number.isFinite(value) : typeof value !== 'string') return false;
      ids.add(id);
    }
  }

  return ids.size === Object.keys(types).length;
}

export function parseDefinition(raw: unknown, clientId: string, screenId: string, types: FieldTypes): FormDefinition {
  if (!isRecord(raw) || raw.schemaVersion !== 1 || raw.clientId !== clientId || raw.screenId !== screenId
    || typeof raw.title !== 'string' || !raw.title.trim() || !Array.isArray(raw.fields)
    || !raw.fields.every((field) => isFormField(field, types)) || !hasExpectedValues(raw.fields, raw.fixedValues, types)) {
    throw new Error('Invalid form definition');
  }

  return { title: raw.title, fields: raw.fields, fixedValues: raw.fixedValues };
}
