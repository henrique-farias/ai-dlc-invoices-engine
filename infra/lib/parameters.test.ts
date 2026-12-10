import {
  CLOSING_OFFSET_ENV_VAR as DOMAIN_ENV_VAR,
  DEFAULT_CLOSING_OFFSET_DAYS,
  loadCycleConfig,
} from '@engine/domain';
import { describe, expect, it } from 'vitest';
import {
  CLOSING_OFFSET_ALLOWED_PATTERN,
  CLOSING_OFFSET_DEFAULT,
  CLOSING_OFFSET_ENV_VAR,
  closingOffsetParameterName,
} from './parameters';

describe('parâmetro closing-offset-days (LC-30)', () => {
  it('segue a convenção de nomes do SSM nos dois stages', () => {
    expect(closingOffsetParameterName('dev')).toBe('/card-invoice-engine/dev/closing-offset-days');
    expect(closingOffsetParameterName('prod')).toBe(
      '/card-invoice-engine/prod/closing-offset-days',
    );
  });

  it('o valor inicial cumpre o padrão e é aceito pelo domínio', () => {
    expect(new RegExp(CLOSING_OFFSET_ALLOWED_PATTERN).test(CLOSING_OFFSET_DEFAULT)).toBe(true);
    expect(Number(CLOSING_OFFSET_DEFAULT)).toBe(DEFAULT_CLOSING_OFFSET_DAYS);
    expect(loadCycleConfig({ [CLOSING_OFFSET_ENV_VAR]: CLOSING_OFFSET_DEFAULT })).toEqual({
      closingOffsetDays: 7,
    });
  });

  it('usa a mesma variável de ambiente do domínio', () => {
    expect(CLOSING_OFFSET_ENV_VAR).toBe(DOMAIN_ENV_VAR);
  });

  it.each(['0', '21', '07', '-1', '1.5', ' 7', '', 'sete'])('o padrão recusa %j', (value) => {
    expect(new RegExp(CLOSING_OFFSET_ALLOWED_PATTERN).test(value)).toBe(false);
  });
});
