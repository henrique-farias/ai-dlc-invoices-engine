# Plano do NFR Design: U2 `domain-base`

Base: `construction/domain-base/nfr-requirements/` (NFR-DMB-01 a NFR-DMB-20, aprovado em 2026-12-10), `construction/domain-base/functional-design/` e os padrões P1 a P7 da U1 em `construction/foundation/nfr-design/nfr-design-patterns.md`.

## 1. Avaliação das categorias

| Categoria | Aplica-se? | Situação |
|---|---|---|
| Resiliência | Parcial | A falha transitória do banco segue o P1 da U1 (repetição `standard` do SDK, 3 tentativas, o restante sobe como erro). No `registerCustomer`, qualquer erro desfaz a transação, e rodar a seed de novo é seguro (CU-09). Sem pergunta |
| Escalabilidade | Não | Volume de workshop (RNF-DES-02). Nenhum componente da U2 escala por conta própria |
| Desempenho | Não | `cycles` é puro e de custo constante (NFR-DMB-01). A lista de clientes usa a chave primária (NFR-DMB-02) |
| Segurança | Sim | Lista de permissão mais `redact` (NFR-DMB-08), mensagens sem valores (NFR-DMB-09), SQL só pelo Drizzle com parâmetros. Pergunta 1 trata do contexto automático nas linhas de log |
| Componentes lógicos | Sim | `Logger`, `IdGenerator`, `Clock`, `loadCycleConfig`, repositório do Drizzle e unidade de trabalho do cadastro, implementações em memória. Perguntas 2 e 3 |

Decisões que este plano já adota:

1. A unidade de trabalho do cadastro usa `db.transaction` do Drizzle, que funciona com a Data API e com o `pg`. A trava de `findByNameKey(lock = true)` é `SELECT ... FOR UPDATE`.
2. `loadCycleConfig(env)` segue o mesmo padrão de `loadDbConfig` (P1 da U1): lê na inicialização, falha com `ConfigError` sem valores.
3. O `timestamp` da linha de log é o do `pino` em ISO 8601 (`stdTimeFunctions.isoTime`), e não o `Clock` do domínio.
4. Uma instância do `Logger` por Lambda, criada no escopo do módulo, como o cliente do banco.

## 2. Checklist

- [x] Passo 1: analisar os NFR Requirements da U2
- [x] Passo 2: criar este plano com as perguntas
- [x] Passo 3: coletar as respostas e verificar ambiguidades (Q1 a Q3 = A, sem ambiguidades)
- [x] Passo 4: gerar `nfr-design-patterns.md` (padrões da U2, ligados aos NFR-DMB)
- [x] Passo 5: gerar `logical-components.md` (componentes, arquivos previstos e dependências)
- [x] Passo 6: apresentar para aprovação

## 3. Perguntas

Preencha a letra depois de cada `[Answer]:`. Se nenhuma opção servir, use a última e descreva.

## Question 1
As linhas de log devem levar automaticamente o identificador da invocação da Lambda e o do rastro do X-Ray, para ligar o log ao rastro?

A) Sim. Cada handler cria um `Logger` filho por invocação com `requestId` (`awsRequestId` do contexto) e `traceId` (variável `_X_AMZN_TRACE_ID`). As duas chaves entram na lista de permissão

B) Só `requestId`. O CloudWatch já mostra o rastro pelo `requestId`

C) Não. Cada chamada do `Logger` informa o que precisa

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 2
Os testes de integração do repositório (Testcontainers com PostgreSQL, NFR-DMB-20) rodam onde?

A) Comando separado `pnpm test:integration`, fora do `pnpm test` e do workflow de pull request. O Build and Test decide quando entram no CI

B) Comando separado e também no workflow de pull request desde já (os executores Ubuntu do GitHub têm Docker). O pull request fica alguns minutos mais lento

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3
Onde ficam as implementações em memória das portas e do repositório da U2 (`CustomerRepository`, `CustomerRegistrationUnitOfWork`, `CustomerInvoicesPort`, `Clock` fixo, `IdGenerator` previsível)?

A) No pacote, exportadas por `@engine/domain/testing`, junto com os geradores. A U3 e a U8 reaproveitam nos testes delas

B) Ao lado dos testes de cada módulo, sem exportar. Cada unidade escreve as suas

C) Other (please describe after [Answer]: tag below)

[Answer]: A
