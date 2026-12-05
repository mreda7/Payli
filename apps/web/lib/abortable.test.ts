import { describe, expect, it } from 'vitest';

import { abortable } from './abortable';

describe('abortable', () => {
  it('resolves with the value when not aborted', async () => {
    await expect(abortable(Promise.resolve(42), new AbortController().signal)).resolves.toBe(42);
  });

  it('rejects as soon as the signal aborts, ignoring a late result', async () => {
    const controller = new AbortController();
    let resolveLate: (value: string) => void = () => undefined;
    const late = new Promise<string>((resolve) => {
      resolveLate = resolve;
    });
    const pending = abortable(late, controller.signal);
    controller.abort(new Error('superseded'));
    resolveLate('stale results');
    await expect(pending).rejects.toThrow('superseded');
  });

  it('rejects at once when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort(new Error('gone'));
    await expect(abortable(Promise.resolve(1), controller.signal)).rejects.toThrow('gone');
  });

  it('passes the error of the promise through', async () => {
    const failing = Promise.reject(new Error('directory down'));
    await expect(abortable(failing, new AbortController().signal)).rejects.toThrow(
      'directory down',
    );
  });
});
