import { describe, expect, it } from 'vitest';

import { isTypingTarget } from './keyboard';

// The DOM cases run in the browser (e2e): here, outside a DOM, nothing is a field.
describe('isTypingTarget', () => {
  it('is false without a target', () => {
    expect(isTypingTarget(null)).toBe(false);
  });

  it('is false for a target that is not an element', () => {
    expect(isTypingTarget({} as EventTarget)).toBe(false);
  });
});
