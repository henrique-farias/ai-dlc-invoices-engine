import type { DueDay } from './due-day';

/** Cliente portador (U2). `name` é dado pessoal e nunca vai para o log (NFR-DMB-10). */
export interface Customer {
  /** UUID v7 (CU-10). */
  readonly id: string;
  /** Nome da primeira entrada, sem espaços nas pontas (CU-02). */
  readonly name: string;
  readonly dueDay: DueDay;
}

/** Cartão e o seu único dono (CU-07). */
export interface CustomerCard {
  readonly cardId: string;
  readonly customerId: string;
}

/** Entrada do cadastro (seed). Validada por `parseRegisterCustomerInput`. */
export interface RegisterCustomerInput {
  name: string;
  dueDay: number;
  cardIds: readonly string[];
}

export type RegisterCustomerOutcome = 'created' | 'updated' | 'unchanged';

export interface RegisterCustomerResult {
  customer: Customer;
  outcome: RegisterCustomerOutcome;
}
