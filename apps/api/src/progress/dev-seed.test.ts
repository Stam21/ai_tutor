import { describe, expect, it } from 'vitest';
import { devProgressControllers } from './dev-seed.controller';

describe('dev progress seed', () => {
  it('is not registered in production', () => {
    expect(devProgressControllers('production')).toEqual([]);
    expect(devProgressControllers('development')).toHaveLength(1);
  });
});
