import { useState, type FormEvent } from 'react';

const PRODUCTS = [
  { code: 'PRD-A', name: 'Product A' },
  { code: 'PRD-B', name: 'Product B' },
  { code: 'PRD-C', name: 'Product C' },
];

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function ProductionOrderForm() {
  const [product, setProduct] = useState('PRD-A');
  const [quantity, setQuantity] = useState('100');
  const [productionDate, setProductionDate] = useState(today());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (quantity === '') {
      setMessage('Quantity is required');
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/production-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productCode: product,
          quantity: Number(quantity),
          productionDate,
        }),
      });

      if (response.ok) {
        setMessage('Saved');
      } else {
        setMessage('Error saving production order');
      }
    } catch {
      setMessage('Error saving production order');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={handleSubmit}>
      <h2>Production Order</h2>

      <label>
        Product
        <select value={product} onChange={(e) => setProduct(e.target.value)}>
          {PRODUCTS.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label>
        Quantity
        <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </label>

      <label>
        Production date
        <input type="date" value={productionDate} onChange={(e) => setProductionDate(e.target.value)} />
      </label>

      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </button>

      {message && <p className="message">{message}</p>}
    </form>
  );
}
