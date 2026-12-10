import { defineConfig } from 'drizzle-kit';

// Gera as migrations SQL versionadas com `pnpm --filter @engine/domain db:generate` (padrão P5).
// `drizzle-kit push` não é usado.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/shared/db/schema/index.ts',
  out: './drizzle',
});
