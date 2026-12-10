/**
 * Configuração ausente ou inválida no arranque. A mensagem cita só os nomes das variáveis,
 * nunca os valores (NFR-FND-23).
 */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
  readonly missing: readonly string[];

  constructor(message: string, missing: readonly string[] = []) {
    super(message);
    this.missing = [...missing];
  }
}
