/** Pedido de página. O `limit` chega validado pela U6 (padrão e teto ficam lá). */
export interface PageRequest {
  cursor?: string;
  limit: number;
}

/** Página de resultados. `nextCursor` é `null` na última página. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Confere o pedido de página (SH-03). `RangeError` sem o valor recebido. */
export function assertPageRequest(page: PageRequest): PageRequest {
  if (!Number.isSafeInteger(page.limit) || page.limit < 1) {
    throw new RangeError('limit: deve ser um inteiro maior ou igual a 1');
  }
  if (page.cursor !== undefined && typeof page.cursor !== 'string') {
    throw new RangeError('cursor: deve ser texto');
  }
  return page;
}
