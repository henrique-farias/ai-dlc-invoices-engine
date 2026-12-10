import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSystemClock } from './clock';

describe('createSystemClock', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('now() devolve o relógio do sistema e today() a data de São Paulo', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-04T02:30:00Z'));
    const clock = createSystemClock();
    expect(clock.now().toISOString()).toBe('2027-01-04T02:30:00.000Z');
    expect(clock.today()).toBe('2027-01-03');
  });
});
