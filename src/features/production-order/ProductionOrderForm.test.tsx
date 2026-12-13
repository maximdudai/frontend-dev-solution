import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ProductionOrderForm } from './ProductionOrderForm';

describe('ProductionOrderForm', () => {
  it('saves a production order', async () => {
    render(<ProductionOrderForm />);

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });
});
