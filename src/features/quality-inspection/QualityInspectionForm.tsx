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

export function QualityInspectionForm() {
  const [product, setProduct] = useState('PRD-B');
  const [result, setResult] = useState('APPROVED');
  const [inspectionDate, setInspectionDate] = useState(today());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/quality-inspections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productCode: product,
          result,
          inspectionDate,
        }),
      });

      if (response.ok) {
        setMessage('Saved');
      } else {
        setMessage('Error saving inspection');
      }
    } catch {
      setMessage('Error saving inspection');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={handleSubmit}>
      <h2>Quality Inspection</h2>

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
        Result
        <select value={result} onChange={(e) => setResult(e.target.value)}>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </label>

      <label>
        Inspection date
        <input type="date" value={inspectionDate} onChange={(e) => setInspectionDate(e.target.value)} />
      </label>

      <button type="submit" disabled={saving}>
        {saving ? 'Saving…' : 'Save'}
      </button>

      {message && <p className="message">{message}</p>}
    </form>
  );
}
