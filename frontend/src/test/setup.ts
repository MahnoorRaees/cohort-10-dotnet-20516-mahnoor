import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { createFakeConnection, fakeHubs } from './fakeHub';

// No test opens a real live-update connection; tests that need one drive the fake.
vi.mock('../realtime/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../realtime/connection')>()),
  createTaskConnection: createFakeConnection,
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  fakeHubs.length = 0;
});
