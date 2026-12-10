import { assertIsoDate, isIsoDate, toSaoPauloDate, type IsoDate } from '../shared/values';

/**
 * Formato aceito de `purchase.created` (CY-05): data, hora e minuto, segundos e fração opcionais
 * (qualquer número de dígitos) e fuso `Z` ou `±hh:mm` opcional.
 */
const INSTANT_PATTERN =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:\d{2})?$/;

const ERROR_MESSAGE = 'createdAt: deve ser um instante ISO 8601 válido';

/** O texto vem do emissor. O limite mantém a expressão regular sobre entradas curtas. */
const MAX_INSTANT_LENGTH = 64;

function offsetMinutes(zone: string | undefined): number {
  if (zone === undefined || zone === 'Z') return 0; // Sem fuso, o instante é UTC (Q3 = B)
  const sign = zone.startsWith('-') ? -1 : 1;
  const hours = Number(zone.slice(1, 3));
  const minutes = Number(zone.slice(4, 6));
  if (hours > 23 || minutes > 59) throw new RangeError(ERROR_MESSAGE);
  return sign * (hours * 60 + minutes);
}

/**
 * Data de captura: data civil de `purchase.created` em America/Sao_Paulo (CY-04, RF-32).
 * A fração de segundo é usada até o milissegundo. Texto fora do formato, data ou hora
 * inexistentes lançam `RangeError` sem o valor recebido.
 */
export function toCaptureDate(createdAt: string): IsoDate {
  const match =
    typeof createdAt === 'string' && createdAt.length <= MAX_INSTANT_LENGTH
      ? INSTANT_PATTERN.exec(createdAt)
      : null;
  if (match === null) throw new RangeError(ERROR_MESSAGE);
  const [, date = '', hourText = '', minuteText = '', secondText, fraction, zone] = match;
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = secondText === undefined ? 0 : Number(secondText);
  if (!isIsoDate(date) || hour > 23 || minute > 59 || second > 59) {
    throw new RangeError(ERROR_MESSAGE);
  }
  const millis = fraction === undefined ? 0 : Number(fraction.slice(0, 3).padEnd(3, '0'));
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const utc =
    Date.UTC(year, month - 1, day, hour, minute, second, millis) - offsetMinutes(zone) * 60_000;
  return assertIsoDate(toSaoPauloDate(new Date(utc)), 'createdAt');
}
