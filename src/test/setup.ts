import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { installMockServer } from '../mock-server/install';
import { resetDb } from '../mock-server/db';

installMockServer({ latencyMs: 0 });

beforeEach(() => {
  resetDb();
});

afterEach(() => {
  cleanup();
});
