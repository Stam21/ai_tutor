import { describe, expect, it } from 'vitest';
import { practiceFixtureControllers } from './practice-fixture.controller';

describe('practice fixtures', () => {
  it('is not registered in production', () => {
    expect(practiceFixtureControllers('production')).toEqual([]);
  });
});
