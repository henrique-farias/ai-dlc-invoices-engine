# Plano de Application Design

Base: `requirements.md`, `stories.md`, `execution-plan.md` e `tech-env.md`.

Escopo desta etapa: componentes, responsabilidades, assinaturas de métodos, serviços e dependências. As regras de negócio detalhadas ficam no Functional Design.

**Premissas já fixadas pelo `tech-env.md` (não são perguntas):**
- Monólito modular com os módulos `ledger`, `invoices` e `cycles`.
- Três Lambdas que compartilham o código de domínio: API (Fastify), consumidor da SQS e job de fechamento.
- Injeção de dependências por parâmetro (`deps`), com funções fábrica `createX(deps)`, como nos exemplos do `tech-env.md`.
- Drizzle ORM sobre a Data API. Dinheiro em centavos. Datas com `date-fns-tz` em `America/Sao_Paulo`.
- Validação com Zod nas fronteiras. A verificação de assinatura é injetada (`verifySignature`).

Preencha a letra após cada `[Answer]:`. Se nenhuma opção servir, escolha "Other" e descreva.

## Perguntas

## Question 1
Quem é dono do cadastro de clientes e cartões (RF-70, seed) e da busca de cliente por `cardId` (RF-06)? O `tech-env.md` lista só três módulos, e clientes e cartões não pertencem claramente a nenhum deles.

Recomendação: A, porque o cadastro tem ciclo de vida próprio e é lido pelos três módulos. Isolá-lo evita dependência circular.

A) Novo módulo `customers` (clientes, cartões, dia de vencimento), usado pelos demais módulos

B) Dentro do módulo `invoices`

C) Dentro do módulo `ledger`

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 2
Onde ficam os eventos processados (registro de `provider` + `log.id`, inclusive de `denied` e `updated`, ver IA-07) e os estornos pendentes (RF-26 a RF-29)?

Recomendação: A, porque os dois mecanismos são sobre a entrega do evento e não sobre o lançamento. O `ledger` fica só com os lançamentos.

A) No módulo `ledger`, em um subcomponente de "caixa de entrada" (`event-inbox`) que guarda eventos processados e pendências

B) Um novo módulo `events` separado do `ledger`

C) Espalhados: eventos processados no `ledger` e pendências em `invoices`

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3
Quem orquestra a aplicação de um evento (verificar duplicidade, achar o cliente, gerar lançamentos e parcelas, alocar na fatura, resolver pendências)?

Recomendação: A, porque mantém a regra de ciclo e de fatura em módulos com uma responsabilidade cada e deixa um só ponto de transação.

A) Um serviço de aplicação `ApplyEventService` no `ledger`, que chama `customers`, `cycles` e `invoices` por interfaces injetadas e executa tudo em uma transação por evento

B) O consumidor da SQS orquestra diretamente, chamando cada módulo em sequência

C) Cada módulo reage a eventos internos (publicar e assinar), sem orquestrador central

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 4
Quem é dono do job de fechamento (RF-40 a RF-43)?

Recomendação: A, porque o fechamento muda o estado da fatura, que é responsabilidade de `invoices`. O `cycles` fica puro, só com cálculo de datas.

A) `invoices` executa o fechamento (`closeDueInvoices`). `cycles` só fornece cálculos de data e ciclo, sem acesso ao banco

B) `cycles` executa o fechamento e chama `invoices` para gravar

C) Serviço separado `ClosingService`, fora dos três módulos

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 5
Como tratar o total da fatura (RF-39, RF-41)?

Recomendação: A, porque o requisito diz que o job "calcula o total" e o total só precisa ser estável depois do fechamento.

A) Fatura aberta: total calculado na leitura (soma dos lançamentos). No fechamento: total calculado e gravado, e a fatura fechada passa a exibir o valor gravado

B) Total mantido incrementalmente a cada lançamento, em coluna da fatura

C) Sempre calculado na leitura, sem gravar nada no fechamento

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 6
Como organizar o lado de leitura (API de consulta: clientes, faturas, lançamentos, pendentes)?

Recomendação: A, porque as consultas paginadas por cursor têm formato próprio, diferente das operações de escrita do domínio.

A) Serviços de consulta dedicados (`*QueryService`) em cada módulo, separados dos repositórios de escrita

B) Reutilizar os mesmos repositórios do domínio para leitura e escrita

C) Other (please describe after [Answer]: tag below)

[Answer]: A 

## Question 7
Como organizar o código no repositório?

Recomendação: A, porque o frontend e o CDK têm dependências e ciclos de build próprios, e o domínio é compartilhado pelas três Lambdas.

A) Monorepo com pnpm workspaces: `packages/domain` (módulos), `apps/api`, `apps/consumer`, `apps/closing-job`, `apps/web` e `infra` (CDK)

B) Pacote único de backend com `src/modules/...` (como nos exemplos do `tech-env.md`), mais `web/` e `infra/` na raiz

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 8
Onde fica o endpoint de simulação (RF-72, RF-73)?

Recomendação: A, porque a rota não existe no artefato de produção, o que é mais forte do que uma flag em runtime.

A) Em uma Lambda e rota separadas, implantadas só fora de produção (o CDK não as cria em produção)

B) Na mesma Lambda da API, com a rota registrada só quando o ambiente não é produção

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Plano de execução (geração)

Executar depois da aprovação deste plano.

- [x] Passo 1: Ler `requirements.md`, `stories.md` e as respostas deste plano
- [x] Passo 2: Gerar `aidlc-docs/inception/application-design/components.md` (componentes, responsabilidades e interfaces)
  - [x] Módulos de domínio e seus subcomponentes
  - [x] Componentes de borda: rota do webhook, consumidor, job de fechamento, API de consulta, endpoint de simulação e tela web
- [x] Passo 3: Gerar `component-methods.md` (assinaturas, entradas e saídas, sem regras detalhadas)
- [x] Passo 4: Gerar `services.md` (serviços de aplicação, orquestração e fronteiras de transação)
- [x] Passo 5: Gerar `component-dependency.md` (matriz de dependências, padrões de comunicação e fluxo de dados, com diagrama Mermaid validado e alternativa em texto)
- [x] Passo 6: Gerar `application-design.md` consolidando os quatro documentos
- [x] Passo 7: Validar completude e consistência, mapeando cada história (US-1.1 a US-6.6) a um componente e método
- [x] Passo 8: Verificar conformidade com as regras PBT aplicáveis (PBT-01 permanece no Functional Design)
- [x] Passo 9: Atualizar `aidlc-state.md` e registrar no `audit.md`
