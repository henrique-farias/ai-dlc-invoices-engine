/**
 * Chave do cliente (CU-01): sem espaços nas pontas, espaços internos repetidos reduzidos a um,
 * Unicode NFC e minúsculas. Dois nomes com a mesma chave são o mesmo cliente (Follow-up 2 = B).
 */
export function normalizeNameKey(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}
