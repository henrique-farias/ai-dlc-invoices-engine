# Requisitos não funcionais: U2 `domain-base`

Fontes: `construction/plans/domain-base-nfr-requirements-plan.md` (Q1 a Q6, todas A), `construction/domain-base/functional-design/`, `construction/foundation/nfr-requirements/nfr-requirements.md` (NFR-FND-01 a NFR-FND-25, que continuam valendo) e `requirements.md`, seção 6.

Cada requisito tem um critério de verificação. A coluna "Verificado em" indica a etapa que prova o requisito.

## 1. Escala, desempenho e disponibilidade

| ID | Requisito | Origem | Critério de verificação | Verificado em |
|---|---|---|---|---|
| NFR-DMB-01 | As funções de `cycles` não fazem I/O, não leem relógio e não guardam estado. `resolveCycle` examina no máximo 3 meses | CY-10, `business-logic-model.md` 1.4 | Regra do ESLint que proíbe, em `src/cycles/**`, importar `shared/db`, `shared/aws`, `shared/observability` e o `Clock`. P-03 compara com a busca ingênua | Code Generation |
| NFR-DMB-02 | Sem requisito de escala nem de latência próprio. A lista de clientes lê `limit + 1` linhas pela chave primária, e o cadastro roda só na seed | RNF-DES-02 | Consulta da lista usa só a chave primária (revisão do SQL gerado pelo Drizzle) | Code Generation |
| NFR-DMB-03 | Disponibilidade herdada da Lambda e do Aurora (U1). A U2 não cria recurso de infraestrutura além das tabelas e do parâmetro de NFR-DMB-10 | U1 | n/a | n/a |

## 2. Confiabilidade e integridade dos dados

| ID | Requisito | Origem | Critério de verificação | Verificado em |
|---|---|---|---|---|
| NFR-DMB-04 | O banco repete as regras do cadastro como restrições: `UNIQUE (name_key)`, chave primária em `cards.card_id`, `CHECK` do vencimento, chave estrangeira de `cards` para `customers` | CU-01, CU-03, CU-07 | Migration gerada contém as quatro restrições. Teste de integração (Testcontainers) tenta violar cada uma | Code Generation (migration), Build and Test (integração) |
| NFR-DMB-05 | O `registerCustomer` roda em uma transação do Drizzle (Data API no ambiente, `pg` nos testes de integração). Um erro no meio desfaz tudo | CU-12 | P-15 no repositório em memória. Teste de integração com falha forçada depois da troca do vencimento | Code Generation, Build and Test |
| NFR-DMB-06 | O `Logger` nunca lança erro, nem com entrada que não serializa | `business-logic-model.md` 3.2 | Teste de exemplo com referência circular e com `BigInt` | Code Generation |
| NFR-DMB-07 | O `Logger` grava de forma síncrona na saída padrão, para não perder linhas quando a Lambda congela depois da resposta | Q1 = A | Configuração do destino do `pino` com escrita síncrona, conferida em teste | Code Generation |

## 3. Segurança e dados pessoais

| ID | Requisito | Origem | Critério de verificação | Verificado em |
|---|---|---|---|---|
| NFR-DMB-08 | Duas barreiras contra dados pessoais no log. A primeira é a lista de permissão do `Logger` (SH-07, SH-08). A segunda é o `redact` do `pino`, configurado para `holderName`, `name`, `cardId`, `cardEnding`, `payload`, `body` e `rawBody` em qualquer nível que o `pino` alcance | Q1 = A, RF-15, RNF-CON-03 | P-12 com a sentinela `TITULAR-SENTINELA-LGPD`. Teste que desliga a lista de permissão e confere que o `redact` ainda cobre as chaves | Code Generation |
| NFR-DMB-09 | Mensagens de erro (`RangeError`, `InvalidCursorError`, `CustomerConflictError`, `ConfigError`) não trazem valores de entrada, só o nome do campo e a regra. Vale também para o erro do Zod convertido (Q6 = A) | SH-12, Q6 = A | Teste de propriedade: para toda entrada inválida com a sentinela no campo, a mensagem não contém a sentinela | Code Generation |
| NFR-DMB-10 | `customers.name` é dado pessoal (fictício na seed). Ele sai do banco só pelo `CustomerQueryService`, para a API autenticada (U6), e nunca vai para o log | RF-15, RNF-SEG-07 | NFR-DMB-08. Revisão: nenhuma chamada de `Logger` recebe `Customer` inteiro | Code Generation |
| NFR-DMB-11 | O cursor não é assinado (SH-06). Um cursor adulterado só muda o ponto de partida da leitura e nunca causa erro diferente de `InvalidCursorError` (a API responde 400, não 500) | Q9 = A do Functional Design | P-10 | Code Generation |

## 4. Configuração

| ID | Requisito | Origem | Critério de verificação | Verificado em |
|---|---|---|---|---|
| NFR-DMB-12 | `closingOffsetDays` fica no parâmetro do SSM `/card-invoice-engine/<stage>/closing-offset-days`. O CDK resolve o parâmetro na implantação e entrega o valor às Lambdas que usam ciclos (consumidor, fechamento, API) como `CLOSING_OFFSET_DAYS`. Trocar o valor exige atualizar o SSM e reimplantar. Todas as Lambdas passam a usar o novo valor na mesma implantação | Q3 = A, US-4.2 #5 | `cdk synth` mostra a mesma referência ao parâmetro nas três Lambdas. Quem cria o parâmetro e o valor inicial 7 fica no Infrastructure Design da U2 | Infrastructure Design (U2), Code Generation (U4, U5, U6) |
| NFR-DMB-13 | `loadCycleConfig(env)` lê `CLOSING_OFFSET_DAYS` uma vez, na inicialização. Ausente, vazio, não inteiro ou fora de 1 a 20: `ConfigError` com o nome da variável, sem o valor, e a Lambda não sobe | CY-01, padrão P1 da U1 | Testes de exemplo e de propriedade, no mesmo formato de `load-db-config` | Code Generation |
| NFR-DMB-14 | O fuso é sempre o nome IANA `America/Sao_Paulo`, com os dados de fuso do ICU completo do Node 22 (padrão do `nodejs22.x`). Nenhum deslocamento fixo no código de produção | CY-04, RNF-MNT-02 | Busca no código por `-03:00` e `-3` fora dos testes. P-07 usa o deslocamento fixo só como oráculo | Code Generation |

## 5. Manutenibilidade e testes

| ID | Requisito | Origem | Critério de verificação | Verificado em |
|---|---|---|---|---|
| NFR-DMB-15 | Cobertura de 100% de linhas e de ramos em `src/cycles/**`. O restante do `packages/domain` segue 80% de linhas (NFR-FND-10). Cumpre NFR-FND-11 para `cycles` | Q5 = A, RNF-TST-01 | Limites por pasta no `vitest.config.ts` do pacote. `pnpm test:coverage` falha abaixo deles | Code Generation |
| NFR-DMB-16 | As propriedades P-01 a P-18 de `business-logic-model.md` são implementadas, cada uma em `*.property.test.ts` ao lado de um `*.test.ts` com exemplos (NFR-FND-14). Os geradores novos ficam em `shared/testing/generators.ts` | PBT-01 a PBT-07, PBT-10 | Tabela de rastreabilidade propriedade para arquivo no resumo da Code Generation | Code Generation |
| NFR-DMB-17 | Os exemplos dos critérios US-4.2 #1 a #5 e das tabelas de `business-logic-model.md` (seções 1.2 a 1.5) viram testes de exemplo com nomes em português | RNF-TST-07, S32 | Lista de testes no resumo da Code Generation | Code Generation |
| NFR-DMB-18 | Regras de dependência entre módulos: `customers` não importa `invoices` (usa `CustomerInvoicesPort`), `cycles` importa só tipos de `customers` (`DueDay`), e `shared` não importa nenhum módulo | `components.md`, `domain-entities.md` | Regra do ESLint `no-restricted-imports` por pasta, com `allowTypeImports` para `cycles` | Code Generation |
| NFR-DMB-19 | A entrada do `registerCustomer` é validada por um esquema Zod exportado por `customers`, reaproveitado pela seed da U8. O erro do Zod vira `RangeError` com o caminho do campo e a regra | Q6 = A, RNF-SEG-04 | Testes de exemplo das regras CU-02 a CU-04. NFR-DMB-09 | Code Generation |
| NFR-DMB-20 | O repositório do Drizzle (`customers`) tem testes de integração com Testcontainers, escritos na Code Generation da U2 e executados em Build and Test. Os testes unitários usam o repositório em memória | RNF-TST-02, Q8 = B das unidades | Arquivos `*.integration.test.ts` fora do `pnpm test` padrão | Code Generation (escrita), Build and Test (execução) |

## 6. Itens que não se aplicam

| Categoria | Motivo |
|---|---|
| Escalabilidade | Volume de workshop (RNF-DES-02). A U2 não tem componente que escale por conta própria |
| Usabilidade | A U2 não tem tela. Os rótulos de `CycleRule` (CY-09) são usados pela U7 |
| Disponibilidade e recuperação | Herdadas do Aurora e da Lambda (U1) |

## 7. Conformidade com as extensões

| Regra | Situação |
|---|---|
| Security Baseline, Resiliency Baseline | Desabilitadas, não verificadas. NFR-DMB-08 a NFR-DMB-11 seguem como requisitos normais (RNF-SEG) |
| PBT-09 | Atendida pela U1 (`fast-check` com `@fast-check/vitest`). A U2 não acrescenta framework |
| PBT-01 | Atendida no Functional Design. NFR-DMB-16 leva as propriedades para a Code Generation |
| PBT-02 a PBT-08, PBT-10 | N/A nesta etapa. Valem na Code Generation (NFR-DMB-16) |
