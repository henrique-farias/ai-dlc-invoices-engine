# Migrations

Arquivos SQL gerados pelo `drizzle-kit generate` a partir de `src/shared/db/schema`. Não edite à mão
um arquivo já aplicado. As migrations só avançam: um erro se corrige com uma nova migration.

- Gerar: `pnpm --filter @engine/domain db:generate`
- Aplicar no ambiente: `pnpm db:migrate --stage dev` (depois do `cdk deploy` do `DataStack`)

Cada unidade acrescenta as migrations das suas tabelas: U2 (`customers`, `cards`) e U3 (`invoices`,
`ledger_entries`, `processed_events`, `pending_events`).

| Migration                      | Unidade | Conteúdo                                                                                                                                                                        |
| ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0000_customers_and_cards.sql` | U2      | `customers` (`UNIQUE (name_key)`, `CHECK` do vencimento e do tamanho do nome) e `cards` (chave primária `card_id`, chave estrangeira para `customers`, índice em `customer_id`) |
