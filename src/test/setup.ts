import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom does not provide crypto.subtle, which PIN hashing needs.
Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

afterEach(() => cleanup());
