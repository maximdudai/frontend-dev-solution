import { useEffect, useState } from 'react';
import { ConfiguredForm } from './ConfiguredForm';
import { isRecord, parseDefinition, type FieldOption, type FormDefinition } from './definition';
import { operations, type Screen } from './operations';

type LoadedForm = { definition: FormDefinition; products: FieldOption[] };
type LoadState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; form: LoadedForm };

async function loadForm(clientId: string, screen: Screen, signal: AbortSignal): Promise<LoadedForm> {
  const query = new URLSearchParams({ clientId, screenId: screen });
  const response = await fetch(`/api/form-definition?${query}`, { signal });
  if (!response.ok) throw new Error('Form definition unavailable');

  const definition = parseDefinition(await response.json(), clientId, screen, operations[screen].fields);
  signal.throwIfAborted();
  const productFields = definition.fields.filter((field) => field.type === 'select' && 'optionsSource' in field);
  if (!productFields.length) return { definition, products: [] };

  const productResponse = await fetch('/api/products', { signal });
  if (!productResponse.ok) throw new Error('Products unavailable');

  const body: unknown = await productResponse.json();
  if (!Array.isArray(body) || !body.every((product: unknown): product is { code: string; name: string } =>
    isRecord(product) && typeof product.code === 'string' && typeof product.name === 'string',
  )) throw new Error('Invalid product list');

  if (new Set(body.map(({ code }) => code)).size !== body.length
    || !productFields.every(({ defaultValue }) => body.some(({ code }) => code === defaultValue))) {
    throw new Error('Invalid product options');
  }

  return { definition, products: body.map(({ code, name }) => ({ value: code, label: name })) };
}

export function FormPage({ clientId, screen }: { clientId: string; screen: Screen }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const request = new AbortController();
    // Let a replayed effect clean up before it starts a network request.
    Promise.resolve().then(() => {
      request.signal.throwIfAborted();
      return loadForm(clientId, screen, request.signal);
    }).then(
      (form) => {
        if (!request.signal.aborted) setState({ status: 'ready', form });
      },
      () => {
        if (!request.signal.aborted) setState({ status: 'error' });
      },
    );

    return () => request.abort();
  }, [attempt, clientId, screen]);

  if (state.status === 'ready') {
    return <ConfiguredForm {...state.form} screen={screen} />;
  }

  return (
    <div className="card">
      {state.status === 'loading' ? <p className="message" role="status">Loading form…</p> : (
        <>
          <p className="message" role="alert">Could not load the form.</p>
          <button type="button" className="retry" onClick={() => {
            setState({ status: 'loading' });
            setAttempt(attempt + 1);
          }}>Try again</button>
        </>
      )}
    </div>
  );
}
