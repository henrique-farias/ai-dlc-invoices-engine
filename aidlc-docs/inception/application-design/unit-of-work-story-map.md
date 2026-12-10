# Mapa de histórias por unidade

Base: `stories.md`, `application-design.md` (seção 5) e `unit-of-work.md`.

Convenções:
- **Primária:** a unidade que entrega o comportamento da história e responde pelo seu critério de aceite.
- **Apoio:** unidades que fornecem código que a história usa, mas que já foram entregues em outra história ou unidade.
- **Complemento (web):** nas histórias de consulta, a API fica na U6 e a tela na U7. A história só está concluída quando as duas partes estão prontas. Isso vale para US-3.4, US-6.1, US-6.2, US-6.3, US-6.4 e US-6.6.

Unidades: U1 `foundation`, U2 `domain-base`, U3 `ledger-core`, U4 `ingestion`, U5 `closing`, U6 `query-api`, U7 `web`, U8 `simulation-seed`.

## 1. Histórias por unidade

### E1. Ingestão segura de eventos do emissor

| História | Título | Primária | Apoio |
|---|---|---|---|
| US-1.1 | Receber webhook assinado | U4 | U1 (CDK base) |
| US-1.2 | Validar o evento no consumidor e encaminhar inválidos para a DLQ | U4 | U3 (`starkEventSchema`, `UnknownCardError`) |
| US-1.3 | Processar o lote em ordem de criação | U4 | n/a |

### E2. Registro no ledger

| História | Título | Primária | Apoio |
|---|---|---|---|
| US-2.1 | Registrar compra à vista como débito | U3 | U2 (`customers`, `cycles`) |
| US-2.2 | Tratar reentrega sem duplicar | U3 | n/a |
| US-2.3 | Aceitar autorizações incrementais | U3 | n/a |
| US-2.4 | Registrar estorno como crédito | U3 | n/a |
| US-2.5 | Atualizar status por `canceled` e `confirmed` | U3 | n/a |
| US-2.6 | Ignorar `denied` e `updated` registrando o processamento | U3 | n/a |
| US-2.7 | Aceitar valores negativos do lojista | U3 | n/a |

### E3. Eventos fora de ordem

| História | Título | Primária | Apoio |
|---|---|---|---|
| US-3.1 | Guardar estorno que chegou antes da compra | U3 | n/a |
| US-3.2 | Aplicar pendentes quando a compra chega | U3 | n/a |
| US-3.3 | Tratar `canceled` e `confirmed` antes do `approved` | U3 | n/a |
| US-3.4 | Listar estornos pendentes | U6 (rota) | U3 (`PendingEventQueryService`), U7 (tela, complemento) |

### E4. Ciclos, faturas e parcelas

| História | Título | Primária | Apoio |
|---|---|---|---|
| US-4.1 | Alocar a compra na fatura do ciclo correto | U3 | U2 (`toCaptureDate`, `resolveCycle`) |
| US-4.2 | Calcular fechamento e vencimento | U2 | n/a |
| US-4.3 | Parcelar a compra | U3 | U2 (`advanceCycle`) |
| US-4.4 | Descontar estorno parcial da última parcela para a primeira | U3 | n/a |
| US-4.5 | Creditar na fatura aberta quando a fatura da parcela já fechou | U3 | n/a |
| US-4.6 | Tratar lançamento que chega depois do fechamento | U3 | U2 (`resolveCycle`) |
| US-4.7 | Calcular o total da fatura de forma independente | U3 | n/a |

### E5. Fechamento de faturas

| História | Título | Primária | Apoio |
|---|---|---|---|
| US-5.1 | Fechar faturas por agendamento diário | U5 | U3 (`InvoiceRepository`, `InvoiceTotalsPort`) |
| US-5.2 | Fechar manualmente com data de referência | U5 | n/a |
| US-5.3 | Garantir fechamento idempotente | U5 | U3 (`InvoiceRepository`) |

### E6. Consulta pelo analista

| História | Título | Primária | Apoio |
|---|---|---|---|
| US-6.1 | Entrar com Cognito | U6 (Cognito, authorizer) | U7 (`AuthProvider`, `AuthCallback`, complemento) |
| US-6.2 | Listar clientes | U6 (rota) | U2 (`CustomerQueryService`), U7 (tela, complemento) |
| US-6.3 | Ver as faturas de um cliente | U6 (rota) | U3 (`InvoiceQueryService`), U7 (tela, complemento) |
| US-6.4 | Ver os lançamentos de uma fatura | U6 (rota) | U3 (`LedgerQueryService`), U7 (tela, complemento) |
| US-6.5 | Navegar até os lançamentos em até 3 cliques | U7 | U6 (rotas) |
| US-6.6 | Receber erros e paginação padronizados | U6 | U2 (`Page`, cursor), U7 (tratamento de `problem+json`, complemento) |

## 2. Requisitos sem história

| Requisito | Unidade | Componente |
|---|---|---|
| RF-40 (invocação manual do fechamento) | U5 | `apps/closing-job` com `referenceDate` |
| RF-70 (seed) | U8 | `apps/cli seed`, `CustomerService.registerCustomer` (U2) |
| RF-71 (simulação por script) | U8 | `apps/cli simulate`, `packages/simulation` |
| RF-72 (endpoint de simulação) | U8 | `apps/simulator` |
| RF-73 (sem simulação em produção) | U8 | `SimulatorStack` não criado em produção |

## 3. Resumo por unidade

| Unidade | Histórias primárias | Quantidade |
|---|---|---|
| U1 `foundation` | nenhuma | 0 |
| U2 `domain-base` | US-4.2 | 1 |
| U3 `ledger-core` | US-2.1 a 2.7, US-3.1 a 3.3, US-4.1, US-4.3 a 4.7 | 16 |
| U4 `ingestion` | US-1.1 a 1.3 | 3 |
| U5 `closing` | US-5.1 a 5.3 | 3 |
| U6 `query-api` | US-3.4, US-6.1 a 6.4, US-6.6 | 6 |
| U7 `web` | US-6.5 | 1 |
| U8 `simulation-seed` | nenhuma (RF-70 a RF-73) | 0 |
| **Total** | | **30** |

## 4. Verificações

| Verificação | Resultado |
|---|---|
| Cada uma das 30 histórias tem exatamente uma unidade primária | Sim |
| Soma das histórias primárias é 30 | Sim (1 + 16 + 3 + 3 + 6 + 1) |
| Histórias de E6 e US-3.4 com complemento na U7 | Sim, marcadas |
| RF-40 e RF-70 a RF-73 atribuídos | Sim |
| Coerência com `application-design.md` seção 5 (história para componente e método) | Sim. Os componentes seguem os mesmos módulos e apps, agora com unidade dona |
