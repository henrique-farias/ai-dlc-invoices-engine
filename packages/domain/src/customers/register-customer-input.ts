import { z } from 'zod';
import { DUE_DAYS, isDueDay, type DueDay } from './due-day';

export const MAX_NAME_LENGTH = 120;
export const MAX_CARD_ID_LENGTH = 64;

/** Cartão: 1 a 64 caracteres, sem espaço nem caractere de controle (CU-04). */
const CARD_ID_PATTERN = /^[^\s\p{Cc}]+$/u;

const RULES = {
  input: 'deve ser um objeto com name, dueDay e cardIds',
  name: `deve ter de 1 a ${String(MAX_NAME_LENGTH)} caracteres sem contar os espaços das pontas`,
  dueDay: `deve ser ${DUE_DAYS.slice(0, -1).join(', ')} ou ${String(DUE_DAYS.at(-1))}`,
  cardIds: 'deve ter pelo menos um cartão, sem repetição',
  cardId: `cada cartão deve ter de 1 a ${String(MAX_CARD_ID_LENGTH)} caracteres, sem espaço nem caractere de controle`,
} as const;

/**
 * Esquema do cadastro (CU-02 a CU-04, NFR-DMB-19). Reaproveitado pela seed da U8 para ler o
 * arquivo de clientes.
 */
export const registerCustomerInputSchema = z.object({
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
  dueDay: z.number().refine(isDueDay),
  cardIds: z
    .array(z.string().min(1).max(MAX_CARD_ID_LENGTH).regex(CARD_ID_PATTERN))
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length),
});

export interface ParsedRegisterCustomerInput {
  name: string;
  dueDay: DueDay;
  cardIds: string[];
}

function ruleFor(path: readonly PropertyKey[]): string {
  const [first, second] = path;
  if (first === 'name') return `name: ${RULES.name}`;
  if (first === 'dueDay') return `dueDay: ${RULES.dueDay}`;
  if (first === 'cardIds' && typeof second === 'number') return `cardIds: ${RULES.cardId}`;
  if (first === 'cardIds') return `cardIds: ${RULES.cardIds}`;
  return `input: ${RULES.input}`;
}

/**
 * Valida a entrada do cadastro. O erro do Zod vira `RangeError` com o campo e um texto fixo da
 * regra. A mensagem original do Zod não é usada, porque pode citar o valor recebido (P16).
 */
export function parseRegisterCustomerInput(input: unknown): ParsedRegisterCustomerInput {
  const result = registerCustomerInputSchema.safeParse(input);
  if (!result.success) {
    throw new RangeError(ruleFor(result.error.issues[0]?.path ?? []));
  }
  return {
    name: result.data.name,
    dueDay: result.data.dueDay,
    cardIds: result.data.cardIds,
  };
}
