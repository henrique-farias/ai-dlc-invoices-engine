/*
 * Erros de domínio (LC-20). O `name` é igual ao nome da classe, para o log gravar só `errorName`.
 * As mensagens são fixas e nunca trazem valores de entrada (SH-12).
 */

/** Cursor malformado, de outra lista ou com posição inválida (SH-05). A API responde 400. */
export class InvalidCursorError extends Error {
  override readonly name = 'InvalidCursorError';

  constructor() {
    super('Cursor de paginação inválido');
  }
}

export type CustomerConflictReason =
  'card-owned-by-other-customer' | 'due-day-change-with-invoices';

const CONFLICT_MESSAGES: Record<CustomerConflictReason, string> = {
  'card-owned-by-other-customer': 'Um dos cartões já pertence a outro cliente',
  'due-day-change-with-invoices': 'O vencimento não pode mudar porque o cliente já tem fatura',
};

/** Cadastro recusado por conflito com o estado gravado (CU-07, CU-08). */
export class CustomerConflictError extends Error {
  override readonly name = 'CustomerConflictError';
  readonly reason: CustomerConflictReason;

  constructor(reason: CustomerConflictReason) {
    super(CONFLICT_MESSAGES[reason]);
    this.reason = reason;
  }
}

/** Evento de cartão sem cliente cadastrado (RF-06). Lançado pela U3. */
export class UnknownCardError extends Error {
  override readonly name = 'UnknownCardError';

  constructor() {
    super('Cartão sem cliente cadastrado');
  }
}

/** Estorno maior que o valor restante da compra (RF-36). Lançado pela U3. */
export class InvalidReversalError extends Error {
  override readonly name = 'InvalidReversalError';

  constructor() {
    super('Estorno maior que o valor restante da compra');
  }
}

/** Evento do emissor fora do esquema. Lançado pela U3 (`parseStarkEvent`). */
export class InvalidEventError extends Error {
  override readonly name = 'InvalidEventError';

  constructor() {
    super('Evento do emissor inválido');
  }
}
