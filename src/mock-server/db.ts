// In-memory "database" for the simulated backend.
// Data is lost on page reload.

export interface Product {
  code: string;
  name: string;
}

export interface ProductionOrderRecord {
  id: string;
  productCode: string;
  quantity: number;
  productionDate: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
}

export type InspectionResult = 'APPROVED' | 'REJECTED';

export const MAX_PLANT_CAPACITY = 5000;

export interface QualityInspectionRecord {
  id: string;
  productCode: string;
  result: InspectionResult;
  inspectionDate: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
}

interface Db {
  products: Product[];
  productionOrders: ProductionOrderRecord[];
  qualityInspections: QualityInspectionRecord[];
}

function seed(): Db {
  return {
    products: [
      { code: 'PRD-A', name: 'Product A' },
      { code: 'PRD-B', name: 'Product B' },
      { code: 'PRD-C', name: 'Product C' },
    ],
    productionOrders: [],
    qualityInspections: [],
  };
}

export let db: Db = seed();

export function resetDb(): void {
  db = seed();
}

let sequence = 0;
export function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}-${String(sequence).padStart(5, '0')}`;
}

/** Today's date in the browser's local time zone, as YYYY-MM-DD. */
export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
