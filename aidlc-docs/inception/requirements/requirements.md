# Documento de Requisitos: Motor de faturas de cartão de crédito orientado a eventos

Fontes: `Visao_AI-DLC_Motor_de_faturas_de_cartao_de_credito_projeto_1.md`, `tech-env.md`, `requirement-verification-questions.md` e `requirements-clarification-questions.md`.

## 1. Análise de intenção

| Item | Resultado |
|---|---|
| Pedido do usuário | Construir, com AI-DLC, um motor de faturas de cartão de crédito que transforma webhooks do emissor (Stark Infra) em lançamentos e faturas consultáveis |
| Tipo de pedido | Novo projeto (greenfield) |
| Escopo estimado | Sistema completo: ingestão, ledger, ciclos e faturas, job de fechamento, API, tela web, infraestrutura, simulação |
| Complexidade estimada | Complexa (regras de ciclo, parcelas, estornos, idempotência e eventos fora de ordem) |
| Profundidade de requisitos | Abrangente, com rastreabilidade aos critérios de sucesso |
| Idioma | Documentos e interface em português (Brasil). Código e identificadores em inglês |

## 2. Resumo das decisões

| Tema | Decisão | Origem |
|---|---|---|
| Stack | TypeScript 5.x strict, Node.js 22, pnpm, Fastify + Zod, Drizzle ORM, React + Vite + TanStack Router | `tech-env.md` |
| Arquitetura | Monólito modular (`ledger`, `invoices`, `cycles`) com 3 Lambdas: API, consumidor SQS e job de fechamento | `tech-env.md` |
| Nuvem | AWS, us-east-1: API Gateway HTTP API, Lambda, SQS + DLQ, EventBridge Scheduler, Aurora Serverless v2 PostgreSQL (Data API), S3 + CloudFront, Cognito, SSM, Secrets Manager, KMS | `tech-env.md` |
| IaC e CI/CD | AWS CDK (TypeScript) e GitHub Actions | `tech-env.md` |
| Emissor | Stark Infra, subscription `issuing-purchase` | `tech-env.md` |
| Idempotência | `provider` + `log.id`, com constraint `UNIQUE` | Esclarecimento 1 = B |
| Eventos fora de ordem | Estorno antes da compra fica pendente até a compra chegar, sem prazo, listável pelo analista | Q8 = B, Esclarecimento 7 = A |
| Ciclo | A fatura de vencimento D cobre do dia seguinte ao fechamento anterior até o dia de fechamento atual, inclusive | Q10 = A |
| Data de captura | `purchase.created`, no fuso `America/Sao_Paulo` | Esclarecimento 5 = B |
| Parcelas | Webhook único de compra com `installmentCount`. O motor gera as parcelas. Centavos excedentes na primeira parcela | Q12 = A, `tech-env.md` |
| Créditos de estorno | Um crédito por parcela, na fatura da parcela abatida. Se fechada, vai para a fatura aberta atual com a data original | Esclarecimento 6 = A |
| Clientes | Cadastro por seed, sem tela de cadastro | Q13 = A |
| Tela web | Somente leitura, autenticada por Cognito | Q14 = A, Q15 = B |
| Fechamento | Agendado (EventBridge Scheduler) e invocável manualmente com data de referência. Só fecha e calcula o total | Q18 = A |
| Simulação | Script de linha de comando e endpoint de simulação (só fora de produção) | Esclarecimento 2 = B |
| Testes | Escopo completo do `tech-env.md`, com testes de propriedade | Esclarecimento 3 = B |
| Latência | Até 60 segundos entre o webhook e o lançamento visível | Q16 = C |
| Volume | Workshop: dezenas a centenas de eventos | Q17 = A |

## 3. Extensões

| Extensão | Habilitada | Tratamento |
|---|---|---|
| Security Baseline | Não | Os itens de "Security Basics" do `tech-env.md` são requisitos normais (RNF-SEG), sem verificação bloqueante por regras da extensão |
| Resiliency Baseline | Não | Sem verificação bloqueante. Os mecanismos do `tech-env.md` (SQS, DLQ, retentativas) continuam como requisitos funcionais |
| Property-Based Testing | Sim (completo) | Regras PBT-01 a PBT-10 são bloqueantes nos estágios aplicáveis (ver seção 8) |

## 4. Atores

- **Analista financeiro:** consulta clientes, faturas e lançamentos pela tela web. Perfil único, somente leitura.
- **Emissor (Stark Infra):** envia webhooks de compra.
- **Operador de engenharia:** executa o job de fechamento manualmente e usa a simulação.
- **Cliente portador:** usuário indireto, sem acesso ao sistema.

## 5. Requisitos funcionais

### 5.1 Ingestão de webhooks

- **RF-01.** `POST /v1/webhooks/stark` deve verificar o header `Digital-Signature` sobre o corpo bruto, usando a chave pública da Stark guardada no SSM Parameter Store.
- **RF-02.** Assinatura ausente ou inválida deve retornar `401` (`application/problem+json`), e o evento não deve entrar na fila.
- **RF-03.** Assinatura válida deve colocar o corpo bruto na SQS e retornar `200`. O endpoint não valida o schema do evento.
- **RF-04.** O consumidor da SQS valida o evento com Zod. Evento inválido deve falhar o item do lote (`ReportBatchItemFailures`) e acabar na DLQ após as retentativas.
- **RF-05.** O consumidor deve processar eventos do mesmo lote ordenados por `log.created`.
- **RF-06.** Eventos de cartão (`cardId`) sem cliente cadastrado devem ir para a DLQ.

### 5.2 Ledger e idempotência

- **RF-10.** Cada evento deve gerar no máximo um conjunto de efeitos no ledger. A chave de idempotência é `provider` + `log.id`, com constraint `UNIQUE` no banco. O valor de `provider` é `stark`.
- **RF-11.** A reentrega do mesmo evento (retentativas da Stark em 5, 30 e 120 minutos, ou reentrega da SQS) não pode duplicar lançamentos e deve ser tratada como sucesso.
- **RF-12.** `endToEndId` serve para ligar eventos da mesma compra e não é chave de idempotência.
- **RF-13.** Valores monetários são inteiros em centavos. Deve ser usado `issuerAmount` (BRL), nunca `merchantAmount`.
- **RF-14.** Cada lançamento deve guardar: evento de origem (`log.id`), compra (`purchase.id`, `endToEndId`), `cardId`, `cardEnding`, tipo (débito ou crédito), valor, número da parcela e total, data de captura, fatura, status e a regra de ciclo aplicada.
- **RF-15.** Dados pessoais (`holderName`, payload completo) não podem ser persistidos além do necessário nem registrados em log. São guardados só `cardId` e `cardEnding`.

### 5.3 Regras por tipo de evento (`log.type`)

- **RF-20.** `approved`: cria lançamento de débito. Se `installmentCount` > 1, cria uma parcela por mês (RF-30 a RF-33).
- **RF-21.** `reversed` e `voided`: criam lançamento de crédito, com as regras de parcelas e de fatura de RF-34 a RF-36.
- **RF-22.** `canceled`: só altera o status do lançamento `approved`. Sem crédito novo.
- **RF-23.** `confirmed`: só atualiza o status. Sem lançamento novo.
- **RF-24.** `denied` e `updated`: ignorados, mas devem ser registrados como processados (para idempotência).
- **RF-25.** Valores negativos de `amount` (crédito do lojista) devem ser aceitos sem erro.

### 5.4 Eventos fora de ordem

- **RF-26.** Estorno (`reversed` ou `voided`) recebido antes da compra `approved` correspondente deve ser guardado como pendente, sem prazo de expiração.
- **RF-27.** Quando a compra `approved` chegar, os pendentes dela devem ser aplicados automaticamente, sem duplicar lançamentos.
- **RF-28.** O analista deve conseguir listar estornos pendentes sem compra correspondente (API e tela).
- **RF-29.** Premissa: `canceled` e `confirmed` recebidos antes do `approved` seguem o mesmo mecanismo de pendência dos estornos. Ver item em aberto IA-04.

### 5.5 Ciclos, faturas e parcelas

- **RF-30.** Existe uma fatura por cliente e por ciclo. A fatura é criada no primeiro lançamento do ciclo. Ciclo sem lançamentos não gera fatura.
- **RF-31.** O vencimento é escolhido pelo cliente entre os dias 5, 10, 15, 20 ou 25. O fechamento ocorre 7 dias antes do vencimento (parâmetro global configurável), calculado com `date-fns`.
- **RF-32.** A fatura de vencimento D cobre as compras do dia seguinte ao fechamento anterior até o dia de fechamento atual, inclusive. A data de captura é `purchase.created` convertida para `America/Sao_Paulo`.
- **RF-33.** Compra parcelada: o motor divide `issuerAmount` por `installmentCount`, com a diferença de centavos na primeira parcela. A parcela 1 entra na fatura do ciclo da data de captura, e a parcela N entra na N-ésima fatura seguinte. Cada parcela guarda a data de captura original.
- **RF-34.** Estorno parcial parcelado é descontado da última parcela para a primeira.
- **RF-35.** Cada crédito de estorno vai para a fatura da parcela que ele abate. Se essa fatura já estiver fechada, o crédito vai para a fatura aberta atual, com a data original.
- **RF-36.** Estorno maior que o valor restante da compra deve ser rejeitado como evento inválido e seguir para a DLQ.
- **RF-37.** Cada fatura é independente. A seguinte não carrega saldo anterior.
- **RF-38.** Lançamento que chega depois do fechamento do seu ciclo vai para a fatura aberta seguinte, mantendo a data de captura original.
- **RF-39.** O total da fatura é a soma dos débitos menos os créditos dos seus lançamentos.

### 5.6 Job de fechamento

- **RF-40.** O job roda por agendamento diário (EventBridge Scheduler) e também pode ser invocado manualmente com uma data de referência.
- **RF-41.** O job fecha as faturas abertas cuja data de fechamento é menor ou igual à data de referência e calcula o total. O horário agendado deve ser posterior ao fim do dia de fechamento no fuso `America/Sao_Paulo`, para incluir as compras do próprio dia de fechamento.
- **RF-42.** O job é idempotente: executar duas vezes com a mesma data de referência produz o mesmo resultado, sem duplicar nada.
- **RF-43.** O job só fecha e calcula o total. Não emite notificação ao cliente.

### 5.7 API de consulta

- **RF-50.** A API deve ser REST em JSON, com prefixo `/v1`, URLs em kebab-case e plural, campos em camelCase, paginação por cursor e erros em `application/problem+json` (RFC 9457).
- **RF-51.** A API deve expor: clientes, faturas de um cliente (aberta e fechada), lançamentos de uma fatura e estornos pendentes. Consultas de lançamentos devem ser paginadas (limite de 1 MB da Data API).
- **RF-52.** A API de consulta deve exigir JWT do Cognito, validado por JWT authorizer no API Gateway.

### 5.8 Tela web

- **RF-60.** A tela é somente leitura, em React (SPA) hospedada em S3 + CloudFront, com interface em português (Brasil).
- **RF-61.** O analista deve navegar de cliente para fatura e para lançamentos em até 3 cliques.
- **RF-62.** A tela deve mostrar clientes, faturas (aberta ou fechada, com total) e lançamentos, com data de captura e a regra de ciclo aplicada a cada lançamento.
- **RF-63.** A tela deve listar os estornos pendentes (RF-28).
- **RF-64.** O login usa Cognito Hosted UI, com perfil único de analista somente leitura.

### 5.9 Cadastro e simulação

- **RF-70.** Clientes, cartões (`cardId` para cliente) e dias de vencimento são criados por script de seed. Não há tela de cadastro.
- **RF-71.** Deve existir um script de linha de comando que assina payloads de exemplo com uma chave de teste e os envia à URL do motor, cobrindo compra, compra parcelada, estorno, duplicidade e eventos fora de ordem.
- **RF-72.** Deve existir um endpoint de simulação separado, ativo só fora de produção, que assina o payload com uma chave de teste.
- **RF-73.** O ambiente de produção não pode expor o endpoint de simulação.

## 6. Requisitos não funcionais

### 6.1 Desempenho e capacidade

- **RNF-DES-01.** O lançamento deve ficar visível na fatura em até 60 segundos após a chegada do webhook.
- **RNF-DES-02.** Dimensionamento para volume de workshop (dezenas a centenas de eventos). Sem requisito de escala nem testes de carga.

### 6.2 Segurança (requisitos normais, sem extensão)

- **RNF-SEG-01.** Assinatura do webhook verificada conforme RF-01 e RF-02.
- **RNF-SEG-02.** Tela e API autenticadas por Cognito Hosted UI com JWT authorizer. Perfil único de analista somente leitura.
- **RNF-SEG-03.** Credenciais do Aurora no Secrets Manager e demais parâmetros no SSM Parameter Store. Nenhum segredo em código, variáveis de ambiente em texto puro ou logs.
- **RNF-SEG-04.** Validação com Zod em todas as fronteiras (consumidor do webhook e API).
- **RNF-SEG-05.** Criptografia em repouso com KMS (Aurora, SQS, S3) e TLS 1.2 ou superior em trânsito.
- **RNF-SEG-06.** Privilégio mínimo no IAM, com uma role por Lambda.
- **RNF-SEG-07.** Conformidade com OWASP Top 10 e LGPD. PCI-DSS não se aplica, pois o motor não armazena PAN.
- **RNF-SEG-08.** `pnpm audit` a cada PR.

### 6.3 Confiabilidade e operação

- **RNF-CON-01.** A SQS padrão tem DLQ. Mensagens inválidas ou que falham repetidamente vão para a DLQ sem bloquear o restante do lote.
- **RNF-CON-02.** O processamento tolera entrega duplicada e fora de ordem (RF-10, RF-11, RF-26).
- **RNF-CON-03.** Logs no CloudWatch e rastreamento no X-Ray, sem dados pessoais.
- **RNF-CON-04.** Migrations versionadas do Drizzle para o schema.

### 6.4 Manutenibilidade e qualidade de código

- **RNF-MNT-01.** TypeScript `strict`. JavaScript puro em produção e `any` sem justificativa são proibidos.
- **RNF-MNT-02.** Datas com `date-fns` e `date-fns-tz` no fuso `America/Sao_Paulo`. Dinheiro em inteiros em centavos.
- **RNF-MNT-03.** ESLint (com regras de segurança) e Prettier.
- **RNF-MNT-04.** Itens proibidos: `moment`, decimais para dinheiro, RDS Proxy, DynamoDB, EC2 e containers próprios, Prisma, `endToEndId` como chave de idempotência.
- **RNF-MNT-05.** Estrutura modular (`ledger`, `invoices`, `cycles`) com injeção de dependências por parâmetro (`deps`).

### 6.5 Testes e CI/CD

- **RNF-TST-01.** Vitest com cobertura mínima de 80% de linhas, e 100% nas regras de ciclo e parcelas.
- **RNF-TST-02.** Testes de integração com Testcontainers (PostgreSQL), usando o driver `pg` com o mesmo schema Drizzle (a Data API não roda localmente).
- **RNF-TST-03.** Playwright para E2E do frontend: login e navegação de cliente para fatura e lançamentos em até 3 cliques.
- **RNF-TST-04.** Testes de contrato: payloads de exemplo da Stark validados contra o schema Zod.
- **RNF-TST-05.** Testes de propriedade com `fast-check` integrado ao Vitest (seção 8).
- **RNF-TST-06.** Gates do CI a cada PR: `tsc --noEmit`, ESLint, `prettier --check`, Vitest com cobertura, `pnpm audit` e `cdk synth`. O Playwright roda antes do deploy.
- **RNF-TST-07.** Nomes de testes em português, `RangeError` para entradas inválidas, `Pick<>` nas interfaces do SDK.

### 6.6 Usabilidade e idioma

- **RNF-USA-01.** Interface e documentação em português (Brasil). Código e identificadores em inglês.

## 7. Cenários principais e de borda

1. Compra à vista antes do fechamento: entra na fatura do ciclo atual.
2. Compra no próprio dia de fechamento: entra na fatura que fecha naquele dia (inclusive).
3. Compra um dia depois do fechamento: entra na fatura do ciclo seguinte.
4. Compra parcelada em 3x de R$ 100,00: parcelas de R$ 33,34, R$ 33,33 e R$ 33,33, nas três faturas consecutivas.
5. Webhook duplicado (mesmo `provider` + `log.id`): um único lançamento.
6. Autorização incremental (mesmo `endToEndId`, `log.id` diferente): lançamentos separados.
7. Estorno parcial de compra parcelada: crédito da última parcela para a primeira.
8. Estorno de parcela em fatura já fechada: crédito na fatura aberta atual, com a data original.
9. Estorno antes da compra: pendente até a compra chegar, depois aplicado automaticamente.
10. Lançamento que chega depois do fechamento do seu ciclo: vai para a fatura aberta seguinte, com a data original.
11. Job de fechamento executado duas vezes na mesma data: mesmo resultado.
12. Vencimento no dia 5: fechamento 7 dias antes, entre os dias 26 e 29 do mês anterior (dia 26 se o mês anterior tem 28 dias, 27 se tem 29, 28 se tem 30 e 29 se tem 31).
13. Assinatura inválida: `401`, sem enfileirar.
14. Evento com schema inválido ou cartão desconhecido: DLQ.

## 8. Property-Based Testing (extensão habilitada, modo completo)

Propriedades candidatas, a detalhar no Functional Design (PBT-01):

| Componente | Categoria | Propriedade |
|---|---|---|
| `splitInstallments` | Invariante | A soma das parcelas é igual ao total, e todas as parcelas são inteiras e não negativas |
| `splitInstallments` | Invariante | Só a primeira parcela pode diferir das demais, e a diferença é menor que `count` |
| `allocateReversal` | Invariante | A soma dos créditos é igual ao estorno, e nenhum crédito excede sua parcela |
| `allocateReversal` | Oracle | Resultado igual ao de uma implementação ingênua, parcela a parcela |
| Cálculo de ciclo | Invariante | Toda data de captura pertence a exatamente um ciclo, e a fatura resultante cobre a data |
| Cálculo de fechamento | Invariante | Fechamento é sempre 7 dias antes do vencimento, para todo vencimento permitido e todo mês |
| Aplicação de evento | Idempotência | Aplicar o mesmo evento duas vezes resulta no mesmo estado do ledger |
| Ingestão fora de ordem | Comutatividade | Qualquer ordem de chegada de `approved` e estornos produz o mesmo ledger final |
| Job de fechamento | Idempotência | Executar duas vezes com a mesma data de referência resulta no mesmo estado |
| Ledger e faturas | Stateful (modelo) | Sequências aleatórias de eventos comparadas com um modelo simples em memória |
| Parse e serialização do evento Stark | Round-trip | Serializar e interpretar um evento gerado resulta no evento original |

Conformidade por regra nesta etapa:

| Regra | Situação | Observação |
|---|---|---|
| PBT-01 | A cumprir no Functional Design | Candidatas acima |
| PBT-09 | Atendida | `fast-check` com Vitest. A inclusão como dependência e a documentação em tech stack ocorrem no NFR Requirements |
| PBT-02 a PBT-08, PBT-10 | N/A nesta etapa | Aplicam-se a Code Generation e Build and Test |

## 9. Fora do escopo

Autorização de compras em tempo real, PDF da fatura, pagamento por Pix, encargos de atraso, conciliação com o emissor, app do cliente, notificação ao cliente, cadastro de clientes pela tela, ação manual de fechamento pela tela, testes de carga e requisitos de escala.

## 10. Itens em aberto

| ID | Item | Tratamento previsto |
|---|---|---|
| IA-01 | Formato real de `installmentCount` no payload da Stark (a documentação cita o campo, mas os exemplos não o mostram) | Definir no script de simulação e confirmar contra um payload real |
| IA-02 | Disponibilidade de SDK oficial da Stark para Node.js na verificação de assinatura | Confirmar. Caso contrário, implementar a verificação ECDSA manualmente |
| IA-03 | Origem do valor do estorno parcial: assume-se que vem de `issuerAmount` do `purchase` no evento `reversed` ou `voided` | Confirmar no Functional Design contra um payload real |
| IA-04 | Tratamento de `canceled` e `confirmed` que chegam antes do `approved` (RF-29, premissa) | Confirmar no Functional Design |
| IA-05 | Total negativo de fatura (créditos maiores que débitos) | Definir no Functional Design |
| IA-06 | Horário exato do agendamento diário do fechamento (RF-41) | Definir no Application Design ou no Infrastructure Design |

## 11. Rastreabilidade com os critérios de sucesso

| Critério de sucesso (documento de visão) | Requisitos |
|---|---|
| Recebimento de eventos: 100% dos webhooks simulados registrados, sem duplicar | RF-01 a RF-06, RF-10 a RF-12, RF-20 a RF-24, RF-71, RF-72 |
| Fatura correta: 100% dos lançamentos na fatura esperada | RF-30 a RF-39, RF-26 a RF-28 |
| Fechamento idempotente | RF-40 a RF-43 |
| Consulta em menos de 3 cliques | RF-50 a RF-52, RF-60 a RF-64, RNF-TST-03 |
| Desempenho (antes TBD) | RNF-DES-01 |
