import { afterEach, describe, expect, it } from 'vitest';
import {
  assertLegacyHttpAllowed,
  DesktopHttpBlockedError,
  getProducts,
  isTauriRuntime,
} from './api';

describe('desktop API boundary', () => {
  afterEach(() => {
    delete (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it('blocks legacy HTTP requests in Tauri with the route in the error', async () => {
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      configurable: true,
      value: {},
    });

    expect(isTauriRuntime()).toBe(true);
    await expect(getProducts()).rejects.toMatchObject({
      name: DesktopHttpBlockedError.name,
      message: expect.stringContaining('GET /products'),
    });
    expect(() => assertLegacyHttpAllowed('POST', '/api/hardware/print')).toThrow(
      DesktopHttpBlockedError,
    );
  });

  it('allows the legacy HTTP boundary outside Tauri', () => {
    expect(isTauriRuntime()).toBe(false);
    expect(() => assertLegacyHttpAllowed('GET', '/customers')).not.toThrow();
  });
});
