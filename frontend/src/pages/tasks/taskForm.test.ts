import { describe, expect, it } from 'vitest';
import { parseTaskId } from './taskForm';

describe('parseTaskId', () => {
  it('accepts every positive 32-bit id the API can return', () => {
    expect(parseTaskId('1')).toBe(1);
    expect(parseTaskId('2147483647')).toBe(2147483647);
  });

  it('rejects anything else before it reaches the API', () => {
    for (const bad of [undefined, '', '0', '007', '-1', '1abc', '2147483648', '99999999999']) {
      expect(parseTaskId(bad)).toBeNull();
    }
  });
});
