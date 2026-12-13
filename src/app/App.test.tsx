import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { createFormDefinitionHandler } from '../mock-server/form-definition';
import { App } from './App';

const formConfiguration = inject('formConfiguration');

function renderApp({
  readConfiguration = async () => formConfiguration,
  intercept = (_url, forward) => forward(),
}: {
  readConfiguration?: () => Promise<string>;
  intercept?: (url: string, forward: () => Promise<Response>) => Promise<Response>;
} = {}) {
  const mockFetch = globalThis.fetch;
  const getFormDefinition = createFormDefinitionHandler(readConfiguration);
  const transport = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (typeof input !== 'string') return mockFetch(input, init);

    return intercept(input, async () => {
      if (!input.startsWith('/api/form-definition?')) return mockFetch(input, init);

      const query = new URL(input, window.location.origin).searchParams;
      const result = await getFormDefinition(query);
      return Response.json(result.body, { status: result.status, headers: result.headers });
    });
  });
  render(<StrictMode><App /></StrictMode>);
  return transport;
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('configured forms', () => {
  it('saves a production order and renders validation and conflict responses', async () => {
    const user = userEvent.setup();
    renderApp();

    const quantity = await screen.findByRole('spinbutton', { name: 'Quantity' });
    expect(quantity).toHaveValue(100);
    await user.clear(quantity);
    await user.type(quantity, '5001');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Quantity exceeds the plant capacity (5000).')).toBeInTheDocument();
    expect(quantity).toHaveAccessibleDescription('Quantity exceeds the plant capacity (5000).');
    expect(quantity).toHaveValue(5001);

    await user.clear(quantity);
    await user.type(quantity, '100');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists for this product/);
  });

  it('loads the selected client, sends its fixed quantity and renders its inspection fields in order', async () => {
    const user = userEvent.setup();
    const transport = renderApp();
    const quantity = await screen.findByRole('spinbutton', { name: 'Quantity' });
    await user.clear(quantity);
    await user.type(quantity, '111');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Client' }), 'cliente-b');

    expect(new URLSearchParams(window.location.search).get('client')).toBe('cliente-b');
    expect(await screen.findByLabelText('Production date')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: 'Quantity' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    const orderRequest = transport.mock.calls.find(([url]) => url === '/api/production-orders')?.[1];
    expect(JSON.parse(String(orderRequest?.body))).toMatchObject({ productCode: 'PRD-A', quantity: 100 });

    await user.click(screen.getByRole('button', { name: 'Quality Inspection' }));
    const inspection = await screen.findByRole('form', { name: 'Quality Inspection' });
    const inspectionFields = within(inspection).getAllByText(/^(Check date|Product|Decision)$/, { selector: 'label, legend' });
    expect(inspectionFields.map((label) => label.textContent)).toEqual(['Check date', 'Product', 'Decision']);
    const decision = within(inspection).getByRole('group', { name: 'Decision' });
    expect(within(decision).getAllByRole('radio').map((option) => option.getAttribute('value'))).toEqual(['REJECTED', 'APPROVED']);
    expect(within(decision).getByRole('radio', { name: 'Approved' })).toBeChecked();
    expect(within(inspection).getByRole('combobox', { name: 'Product' })).toHaveValue('PRD-B');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Client' }), 'cliente-a');
    expect(await screen.findByLabelText('Inspection date')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Result' })).toHaveValue('APPROVED');
  });

  it.each(['select', 'radio'] as const)('submits the same inspection result with a configured %s', async (type) => {
    window.history.replaceState(null, '', '/?client=cliente-b');
    const user = userEvent.setup();
    const config = JSON.parse(formConfiguration);
    const result = config.clients['cliente-b']['quality-inspection'].fields.find((field: { id: string }) => field.id === 'result');
    result.type = type;
    const transport = renderApp({ readConfiguration: async () => JSON.stringify(config) });

    await user.click(screen.getByRole('button', { name: 'Quality Inspection' }));
    const inspection = await screen.findByRole('form', { name: 'Quality Inspection' });
    const form = within(inspection);

    if (type === 'select') {
      const decision = form.getByRole('combobox', { name: 'Decision' });
      await user.selectOptions(decision, 'REJECTED');
    } else {
      const approved = form.getByRole('radio', { name: 'Approved' });
      approved.focus();
      await user.keyboard('{ArrowLeft}');
      expect(form.getByRole('radio', { name: 'Rejected' })).toBeChecked();
    }

    const inspectionDate = form.getByLabelText<HTMLInputElement>('Check date').value;
    await user.click(form.getByRole('button', { name: 'Save' }));
    expect(await form.findByText('Saved')).toBeInTheDocument();
    const request = transport.mock.calls.find(([url]) => url === '/api/quality-inspections')?.[1];
    expect(JSON.parse(String(request?.body))).toEqual({ productCode: 'PRD-B', result: 'REJECTED', inspectionDate });
  });

  it('opens a client directly from the URL and attaches inspection errors to its renamed field', async () => {
    window.history.replaceState(null, '', '/?client=cliente-b');
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: 'Quality Inspection' }));
    const date = await screen.findByLabelText('Check date');

    expect(screen.getByRole('combobox', { name: 'Client' })).toHaveValue('cliente-b');
    fireEvent.change(date, { target: { value: '2999-01-01' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Inspection date cannot be in the future.');
    expect(date).toHaveAccessibleDescription('Inspection date cannot be in the future.');
  });

  it('allows retrying a failed configuration request', async () => {
    const user = userEvent.setup();
    let available = false;
    renderApp({
      readConfiguration: async () => {
        if (!available) throw new Error('File not found');
        return formConfiguration;
      },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the form.');
    available = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('spinbutton', { name: 'Quantity' })).toHaveValue(100);
  });

  it('only requests each form once when opening or switching client and screen in StrictMode', async () => {
    const user = userEvent.setup();
    const transport = renderApp();
    await screen.findByRole('spinbutton', { name: 'Quantity' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Client' }), 'cliente-b');
    await screen.findByLabelText('Production date');

    await user.click(screen.getByRole('button', { name: 'Quality Inspection' }));
    await screen.findByLabelText('Check date');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Client' }), 'cliente-a');
    await screen.findByLabelText('Inspection date');

    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      '/api/form-definition?clientId=cliente-a&screenId=production-order', '/api/products',
      '/api/form-definition?clientId=cliente-b&screenId=production-order', '/api/products',
      '/api/form-definition?clientId=cliente-b&screenId=quality-inspection', '/api/products',
      '/api/form-definition?clientId=cliente-a&screenId=quality-inspection', '/api/products',
    ]);
  });

  it('ignores a delayed response for the previous client after the current form is ready', async () => {
    const user = userEvent.setup();
    const previousUrl = '/api/form-definition?clientId=cliente-a&screenId=production-order';
    let releaseResponse!: () => void;
    const delay = new Promise<void>((resolve) => { releaseResponse = resolve; });
    let previousResponse: Promise<Response> | undefined;
    const transport = renderApp({
      intercept(url, forward) {
        if (url !== previousUrl) return forward();
        previousResponse = delay.then(forward);
        return previousResponse;
      },
    });

    await waitFor(() => expect(transport).toHaveBeenCalledWith(previousUrl, { signal: expect.any(AbortSignal) }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Client' }), 'cliente-b');
    const product = await screen.findByRole('combobox', { name: 'Product' });
    await user.selectOptions(product, 'PRD-C');

    await act(async () => {
      releaseResponse();
      const response = await previousResponse;
      expect(response?.status).toBe(200);
    });

    expect(screen.getByRole('combobox', { name: 'Client' })).toHaveValue('cliente-b');
    expect(screen.queryByRole('spinbutton', { name: 'Quantity' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('PRD-C');
    expect(transport.mock.calls.filter(([url]) => url === '/api/products')).toHaveLength(1);
  });

  it.each([
    { scenario: 'the first request never reached the server', savedFirst: false },
    { scenario: 'the server saved the order but the response was lost', savedFirst: true },
  ])('preserves the form and handles a retry when $scenario', async ({ savedFirst }) => {
    const user = userEvent.setup();
    let firstSubmission = true;
    let firstStatus: number | undefined;
    const transport = renderApp({
      async intercept(url, forward) {
        if (url !== '/api/production-orders' || !firstSubmission) return forward();
        firstSubmission = false;
        if (savedFirst) firstStatus = (await forward()).status;
        throw new TypeError('Network request failed');
      },
    });

    const quantity = await screen.findByRole('spinbutton', { name: 'Quantity' });
    const product = screen.getByRole('combobox', { name: 'Product' });
    const date = screen.getByLabelText('Production date');
    const save = screen.getByRole('button', { name: 'Save' });
    await user.selectOptions(product, 'PRD-C');
    await user.clear(quantity);
    await user.type(quantity, '240');
    fireEvent.change(date, { target: { value: '2999-01-01' } });
    await user.click(save);

    expect(await screen.findByRole('alert')).toHaveTextContent('Error saving production order');
    expect(firstStatus).toBe(savedFirst ? 201 : undefined);
    expect(save).toBeEnabled();
    expect(product).toHaveValue('PRD-C');
    expect(quantity).toHaveValue(240);
    expect(date).toHaveValue('2999-01-01');
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();

    await user.click(save);
    if (savedFirst) {
      expect(await screen.findByText(/already exists for this product/)).toHaveAttribute('role', 'alert');
      expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    } else {
      expect(await screen.findByText('Saved')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }

    const payloads = transport.mock.calls.filter(([url]) => url === '/api/production-orders')
      .map(([, request]) => JSON.parse(String(request?.body)));
    const enteredValues = { productCode: 'PRD-C', quantity: 240, productionDate: '2999-01-01' };
    expect(payloads).toEqual([enteredValues, enteredValues]);
  });
});
