import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { getFormDefinition } from '../mock-server/form-definition';
import { App } from './App';

const formConfiguration = inject('formConfiguration');

function renderApp(readConfiguration = async () => formConfiguration) {
  const mockFetch = globalThis.fetch;
  const transport = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (typeof input !== 'string' || !input.startsWith('/api/form-definition?')) return mockFetch(input, init);

    const query = new URL(input, window.location.origin).searchParams;
    const result = await getFormDefinition(query, readConfiguration);
    return Response.json(result.body, { status: result.status, headers: result.headers });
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
    const inspectionFields = within(inspection).getAllByText(/^(Check date|Product|Decision)$/, { selector: 'label' });
    expect(inspectionFields.map((label) => label.textContent)).toEqual(['Check date', 'Product', 'Decision']);
    const decision = within(inspection).getByRole('combobox', { name: 'Decision' });
    expect(within(decision).getAllByRole('option').map((option) => option.textContent)).toEqual(['Rejected', 'Approved']);
    expect(within(inspection).getByRole('combobox', { name: 'Product' })).toHaveValue('PRD-B');
    await user.selectOptions(decision, 'REJECTED');
    await user.click(within(inspection).getByRole('button', { name: 'Save' }));
    expect(await within(inspection).findByText('Saved')).toBeInTheDocument();
    const inspectionRequest = transport.mock.calls.find(([url]) => url === '/api/quality-inspections')?.[1];
    expect(JSON.parse(String(inspectionRequest?.body))).toMatchObject({ result: 'REJECTED', productCode: 'PRD-B' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Client' }), 'cliente-a');
    expect(await screen.findByLabelText('Inspection date')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Result' })).toHaveValue('APPROVED');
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
    renderApp(async () => {
      if (!available) throw new Error('File not found');
      return formConfiguration;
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
});
