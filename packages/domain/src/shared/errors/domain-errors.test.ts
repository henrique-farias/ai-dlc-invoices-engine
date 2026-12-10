import { describe, expect, it } from 'vitest';
import {
  CustomerConflictError,
  InvalidCursorError,
  InvalidEventError,
  InvalidReversalError,
  UnknownCardError,
} from './domain-errors';

describe('erros de domínio', () => {
  it.each([
    ['InvalidCursorError', new InvalidCursorError()],
    ['UnknownCardError', new UnknownCardError()],
    ['InvalidReversalError', new InvalidReversalError()],
    ['InvalidEventError', new InvalidEventError()],
    ['CustomerConflictError', new CustomerConflictError('card-owned-by-other-customer')],
  ])('%s tem name igual ao nome da classe e é um Error', (name, error) => {
    expect(error.name).toBe(name);
    expect(error).toBeInstanceOf(Error);
    expect(error.message.length).toBeGreaterThan(0);
  });

  it('CustomerConflictError guarda o motivo e usa uma mensagem fixa por motivo', () => {
    const card = new CustomerConflictError('card-owned-by-other-customer');
    const dueDay = new CustomerConflictError('due-day-change-with-invoices');
    expect(card.reason).toBe('card-owned-by-other-customer');
    expect(dueDay.reason).toBe('due-day-change-with-invoices');
    expect(card.message).not.toBe(dueDay.message);
  });
});
