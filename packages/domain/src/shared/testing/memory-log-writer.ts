/** Destino de log em memória, para inspecionar as linhas nos testes (P14). */
export interface MemoryLogWriter {
  write: (line: string) => void;
  lines(): string[];
  /** Linhas interpretadas como JSON. */
  entries(): Record<string, unknown>[];
}

export function createMemoryLogWriter(): MemoryLogWriter {
  const lines: string[] = [];
  return {
    write: (line) => {
      lines.push(line);
    },
    lines: () => [...lines],
    entries: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}
