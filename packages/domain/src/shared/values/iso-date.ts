import { formatInTimeZone } from 'date-fns-tz';

/** Data civil `YYYY-MM-DD` em America/Sao_Paulo (SH-02, RNF-MNT-02). */
export type IsoDate = string;

/** Fuso de todas as datas de negócio. Sempre pelo nome IANA (NFR-DMB-14). */
export const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 1970;
const MAX_YEAR = 9999;

function daysInMonth(year: number, month: number): number {
  // Dia 0 do mês seguinte é o último dia do mês pedido. Date.UTC não depende do fuso do processo.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_PATTERN.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_YEAR || year > MAX_YEAR) return false;
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(year, month);
}

/** Confere que o valor é `IsoDate`. A mensagem não traz o valor recebido (SH-12). */
export function assertIsoDate(value: unknown, field: string): IsoDate {
  if (!isIsoDate(value)) {
    throw new RangeError(`${field}: deve ser uma data válida no formato AAAA-MM-DD`);
  }
  return value;
}

/** Data civil de um instante em America/Sao_Paulo, com o fuso histórico da IANA (CY-04, SH-10). */
export function toSaoPauloDate(instant: Date): IsoDate {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError('instant: deve ser um instante válido');
  }
  return formatInTimeZone(instant, BUSINESS_TIME_ZONE, 'yyyy-MM-dd');
}
