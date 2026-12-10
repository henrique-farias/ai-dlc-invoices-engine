import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import {
  cardIdArb,
  createFixedClock,
  createInMemoryCustomerStore,
  createSequentialIdGenerator,
  customerNameArb,
  registerInputArb,
} from '../shared/testing';
import { createCustomerService } from './customer-service';
import { normalizeNameKey } from './name-key';

function setup(hasInvoices: (customerId: string) => boolean = () => false) {
  const store = createInMemoryCustomerStore({ hasInvoices });
  const service = createCustomerService({
    unitOfWork: store.unitOfWork,
    repository: store.repository,
    ids: createSequentialIdGenerator(),
    clock: createFixedClock(),
  });
  return { store, service };
}

async function attempt<T>(promise: Promise<T>): Promise<{ ok: T } | { error: unknown }> {
  try {
    return { ok: await promise };
  } catch (error) {
    return { error };
  }
}

// P-14 (idempotência): repetir a mesma chamada não muda o estado e devolve unchanged
test.prop([fc.array(registerInputArb(), { maxLength: 8 }), fc.boolean()])(
  'cada cadastro repetido em seguida deixa o mesmo estado',
  async (inputs, withInvoices) => {
    const { store, service } = setup(() => withInvoices);
    for (const input of inputs) {
      const first = await attempt(service.registerCustomer(input));
      const after = store.snapshot();
      const second = await attempt(service.registerCustomer(input));
      expect(store.snapshot()).toEqual(after);
      if ('ok' in first && 'ok' in second) expect(second.ok.outcome).toBe('unchanged');
      else expect('error' in first && 'error' in second).toBe(true);
    }
  },
);

// P-14 (idempotência): rodar a seed de novo, com um cadastro por cliente, não muda nada
test.prop([
  fc.uniqueArray(registerInputArb(), { maxLength: 6, selector: (i) => normalizeNameKey(i.name) }),
])('repetir a seed inteira devolve unchanged em tudo e o mesmo estado', async (inputs) => {
  const { store, service } = setup();
  for (const input of inputs) await attempt(service.registerCustomer(input));
  const after = store.snapshot();
  for (const input of inputs) {
    const result = await attempt(service.registerCustomer(input));
    if ('ok' in result) expect(result.ok.outcome).toBe('unchanged');
  }
  expect(store.snapshot()).toEqual(after);
});

const anyInputArb = fc.oneof(
  { weight: 4, arbitrary: registerInputArb() },
  {
    weight: 1,
    arbitrary: fc.record({
      name: customerNameArb(),
      dueDay: fc.constantFrom(0, 7, 30),
      cardIds: fc.uniqueArray(cardIdArb(), { maxLength: 2 }),
    }),
  },
);

// P-15 (invariante): um dono por cartão, nenhum cartão retirado, erro não muda o estado
test.prop([fc.array(fc.tuple(anyInputArb, fc.boolean()), { maxLength: 12 })])(
  'cartões nunca trocam de dono nem somem, e chamadas com erro não mudam o estado',
  async (steps) => {
    let withInvoices = false;
    const { store, service } = setup(() => withInvoices);
    const owners = new Map<string, string>();
    for (const [input, invoicesNow] of steps) {
      withInvoices = invoicesNow;
      const before = store.snapshot();
      const result = await attempt(service.registerCustomer(input));
      const after = store.snapshot();
      if ('error' in result) expect(after).toEqual(before);
      for (const card of before.cards) expect(after.cards).toContainEqual(card);
      for (const card of after.cards) {
        const owner = owners.get(card.cardId) ?? card.customerId;
        expect(card.customerId).toBe(owner);
        owners.set(card.cardId, owner);
      }
    }
  },
);

// P-16 (invariante): variações de maiúsculas e espaços levam ao mesmo cliente
test.prop([registerInputArb(), fc.constantFrom('upper', 'lower', 'spaces')])(
  'o nome variado leva ao mesmo cliente e o nome gravado é o da primeira entrada',
  async (input, variation) => {
    const { store, service } = setup();
    const first = await service.registerCustomer(input);
    const varied =
      variation === 'upper'
        ? input.name.toUpperCase()
        : variation === 'lower'
          ? input.name.toLowerCase()
          : `  ${input.name.split(' ').join('   ')} `;
    const second = await service.registerCustomer({ ...input, name: varied });
    expect(second.customer.id).toBe(first.customer.id);
    expect(second.customer.name).toBe(input.name.trim());
    expect(store.snapshot().customers).toHaveLength(1);
  },
);
