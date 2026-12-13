import { isRecord, type FieldTypes, type FormValues } from './definition';

export interface SubmissionError {
  field: string | null;
  message: string;
}

interface Operation {
  endpoint: string;
  fields: FieldTypes;
  fallback: string;
  readErrors: (body: unknown, status: number) => SubmissionError[];
}

function readProductionErrors(body: unknown, status: number): SubmissionError[] {
  if ((status !== 409 && status !== 422) || !isRecord(body) || !Array.isArray(body.errors)) return [];

  return body.errors.flatMap((error: unknown) => {
    if (!isRecord(error) || typeof error.message !== 'string') return [];
    return [{ field: status === 422 && typeof error.field === 'string' ? error.field : null, message: error.message }];
  });
}

function readInspectionErrors(body: unknown, status: number): SubmissionError[] {
  if (!isRecord(body)) return [];
  if (status === 400 && isRecord(body.fieldErrors)) {
    return Object.entries(body.fieldErrors).flatMap(([field, message]) =>
      typeof message === 'string' ? [{ field, message }] : [],
    );
  }
  return status === 409 && typeof body.message === 'string' ? [{ field: null, message: body.message }] : [];
}

export const operations = {
  'production-order': {
    endpoint: '/api/production-orders',
    fields: { productCode: ['select'], quantity: ['number'], productionDate: ['date'] },
    fallback: 'Error saving production order',
    readErrors: readProductionErrors,
  },
  'quality-inspection': {
    endpoint: '/api/quality-inspections',
    fields: { productCode: ['select'], result: ['select', 'radio'], inspectionDate: ['date'] },
    fallback: 'Error saving inspection',
    readErrors: readInspectionErrors,
  },
} satisfies Record<string, Operation>;

export type Screen = keyof typeof operations;

export async function submitOperation(screen: Screen, values: FormValues): Promise<SubmissionError[]> {
  const { endpoint, fallback, readErrors } = operations[screen];
  const failure = [{ field: null, message: fallback }];
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });

    if (response.ok) return [];
    const errors = readErrors(await response.json(), response.status);
    return errors.length ? errors : failure;
  } catch {
    return failure;
  }
}
