# Plano de Execução

Contexto: projeto greenfield. Requisitos e User Stories aprovados (30 histórias em 6 épicos, ver `user-stories/stories.md`).

## Resumo da análise

### Avaliação de impacto
- **Mudanças para o usuário**: Sim. Tela web somente leitura e API de consulta para o analista (E6).
- **Mudanças estruturais**: Sim. Monólito modular (`ledger`, `invoices`, `cycles`) com 3 Lambdas, fila SQS com DLQ, Aurora Serverless v2, S3 + CloudFront e Cognito.
- **Mudanças no modelo de dados**: Sim. Ledger, faturas, clientes e cartões, eventos processados, estornos pendentes. O esquema usa Drizzle com migrations versionadas.
- **Mudanças de API**: Sim. `POST /v1/webhooks/stark` e a API de consulta em `/v1` (clientes, faturas, lançamentos, pendentes).
- **Impacto em requisitos não funcionais**: Sim. Latência de até 60 segundos, privacidade (sem dados pessoais em log), idempotência, DLQ, JWT, KMS, cobertura de testes e testes de propriedade.

### Avaliação de risco
- **Nível de risco**: Médio. Regras de ciclo, parcelas e estornos são complexas, mas o volume é de workshop, o ambiente é novo e o rollback é simples (greenfield).
- **Complexidade de rollback**: Fácil.
- **Complexidade de teste**: Complexa. Há testes de propriedade, integração com Testcontainers, contrato e E2E com Playwright.

## Visualização do workflow

```mermaid
flowchart TD
    Start(["Pedido do usuario"])

    subgraph INCEPTION["INCEPTION"]
        WD["Workspace Detection<br/><b>COMPLETED</b>"]
        RE["Reverse Engineering<br/><b>SKIP</b>"]
        RA["Requirements Analysis<br/><b>COMPLETED</b>"]
        US["User Stories<br/><b>COMPLETED</b>"]
        WP["Workflow Planning<br/><b>IN PROGRESS</b>"]
        AD["Application Design<br/><b>EXECUTE</b>"]
        UG["Units Generation<br/><b>EXECUTE</b>"]
    end

    subgraph CONSTRUCTION["CONSTRUCTION - por unidade"]
        FD["Functional Design<br/><b>EXECUTE</b>"]
        NFRA["NFR Requirements<br/><b>EXECUTE</b>"]
        NFRD["NFR Design<br/><b>EXECUTE</b>"]
        ID["Infrastructure Design<br/><b>EXECUTE</b>"]
        CG["Code Generation<br/><b>EXECUTE</b>"]
        BT["Build and Test<br/><b>EXECUTE</b>"]
    end

    subgraph OPERATIONS["OPERATIONS"]
        OPS["Operations<br/><b>PLACEHOLDER</b>"]
    end

    Start --> WD
    WD --> RE
    RE --> RA
    RA --> US
    US --> WP
    WP --> AD
    AD --> UG
    UG --> FD
    FD --> NFRA
    NFRA --> NFRD
    NFRD --> ID
    ID --> CG
    CG --> BT
    BT --> OPS
    OPS --> End(["Concluido"])

    style WD fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RA fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style US fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style WP fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style CG fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style BT fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RE fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style AD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style UG fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style FD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style NFRA fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style NFRD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style ID fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style OPS fill:#FFF59D,stroke:#F57F17,stroke-width:2px,color:#000
    style Start fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000
    style End fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000

    linkStyle default stroke:#333,stroke-width:2px
```

### Alternativa em texto

```
Fase INCEPTION
- Workspace Detection ........ COMPLETED
- Reverse Engineering ........ SKIP (greenfield)
- Requirements Analysis ...... COMPLETED
- User Stories ............... COMPLETED
- Workflow Planning .......... IN PROGRESS
- Application Design ......... EXECUTE
- Units Generation ........... EXECUTE

Fase CONSTRUCTION (repetida para cada unidade; depois, Build and Test uma vez)
- Functional Design .......... EXECUTE
- NFR Requirements ........... EXECUTE
- NFR Design ................. EXECUTE
- Infrastructure Design ...... EXECUTE
- Code Generation ............ EXECUTE
- Build and Test ............. EXECUTE

Fase OPERATIONS
- Operations ................. PLACEHOLDER
```

## Fases a executar

### 🔵 INCEPTION
- [x] Workspace Detection (COMPLETED)
- [x] Reverse Engineering (SKIPPED, greenfield)
- [x] Requirements Analysis (COMPLETED)
- [x] User Stories (COMPLETED)
- [x] Workflow Planning (IN PROGRESS)
- [ ] Application Design - EXECUTE
  - **Justificativa**: há componentes novos (módulos `ledger`, `invoices`, `cycles`, as 3 Lambdas, o repositório de dados e o serviço de ciclo). Os métodos, as regras de negócio e as dependências entre módulos precisam ser definidos antes de dividir em unidades.
- [ ] Units Generation - EXECUTE
  - **Justificativa**: o sistema tem partes que se entregam e se testam separadamente (fundação e dados, ingestão, domínio, fechamento, API, tela web). Precisa de decomposição e de ordem de entrega, já que as histórias saíram sem prioridade.

### 🟢 CONSTRUCTION
- [ ] Functional Design - EXECUTE (por unidade com lógica de negócio)
  - **Justificativa**: há modelo de dados novo e regras complexas (ciclo, parcelas, estornos, pendências, idempotência). A PBT-01 (propriedades testáveis) é cumprida aqui. Resolve também os itens em aberto IA-01, IA-03, IA-04, IA-05 e IA-07. Unidades sem regra de negócio, como a tela web, ficam com profundidade mínima.
- [ ] NFR Requirements - EXECUTE
  - **Justificativa**: há requisitos de desempenho (60 segundos), segurança, privacidade e confiabilidade. Cumpre a PBT-09 (documentar `fast-check` com Vitest no tech stack). A stack já está definida, então a seleção de tecnologia é curta.
- [ ] NFR Design - EXECUTE
  - **Justificativa**: os padrões de idempotência, DLQ com `ReportBatchItemFailures`, paginação por cursor (limite de 1 MB da Data API) e controle de dados pessoais em log precisam entrar no desenho.
- [ ] Infrastructure Design - EXECUTE
  - **Justificativa**: o CDK precisa de mapeamento de serviços AWS (API Gateway, 3 Lambdas, SQS e DLQ, EventBridge Scheduler, Aurora, Cognito, S3 e CloudFront, KMS, SSM, Secrets Manager). Define também o horário do agendamento (IA-06) e a infraestrutura de seed e simulação (RF-70 a RF-73), que ficaram fora das histórias.
- [ ] Code Generation - EXECUTE (ALWAYS)
  - **Justificativa**: implementação e testes de cada unidade, incluindo testes de propriedade (PBT-02 a PBT-08, PBT-10).
- [ ] Build and Test - EXECUTE (ALWAYS)
  - **Justificativa**: instruções de build, testes unitários, de integração (Testcontainers), de contrato, de propriedade e E2E (Playwright).

### 🟡 OPERATIONS
- [ ] Operations - PLACEHOLDER
  - **Justificativa**: etapa reservada para o futuro.

## Itens carregados para as próximas etapas

| Item | Onde resolver |
|---|---|
| IA-01 formato de `installmentCount` | Functional Design |
| IA-02 SDK da Stark e verificação ECDSA | NFR Requirements |
| IA-03 valor do estorno parcial, estorno de valor 0 e valores negativos | Functional Design |
| IA-04 `canceled` e `confirmed` antes do `approved` | Functional Design |
| IA-05 total negativo de fatura | Functional Design |
| IA-06 horário do agendamento do fechamento | Infrastructure Design |
| IA-07 `denied` e `updated` com `cardId` desconhecido ou compra ainda não recebida, e onde registrar o `log.id` de eventos sem lançamento (US-2.6, critério 2) | Functional Design |
| RF-70 a RF-73 seed e simulação (sem histórias, Q7 = B) | Infrastructure Design e Code Generation |

## Conformidade com extensões

| Extensão | Situação | Observação |
|---|---|---|
| Security Baseline | Desabilitada | Não verificada. Os itens de segurança do `tech-env.md` seguem como requisitos normais |
| Resiliency Baseline | Desabilitada | Não verificada |
| Property-Based Testing | Habilitada (completo) | PBT-01 no Functional Design. PBT-09 no NFR Requirements. PBT-02 a PBT-08 e PBT-10 em Code Generation e Build and Test. Nesta etapa, todas N/A |

## Sequência de pacotes (brownfield)
Não se aplica (greenfield).

## Estimativa
- **Etapas restantes na Inception**: 2 (Application Design e Units Generation).
- **Etapas por unidade na Construction**: 5 (Functional Design, NFR Requirements, NFR Design, Infrastructure Design, Code Generation), mais Build and Test no final.
- **Duração**: depende do número de unidades, definido no Units Generation. Sem estimativa de tempo nesta etapa.

## Critérios de sucesso
- **Objetivo principal**: motor que transforma webhooks da Stark em lançamentos e faturas consultáveis, atendendo aos critérios de sucesso do documento de visão.
- **Entregas principais**: API de ingestão e consumidor, ledger com idempotência, ciclos, faturas e parcelas, job de fechamento, API de consulta, tela web, infraestrutura em CDK e CI/CD.
- **Gates de qualidade**: `tsc --noEmit`, ESLint, `prettier --check`, Vitest com cobertura (80% de linhas, 100% em ciclo e parcelas), `pnpm audit`, `cdk synth` e Playwright antes do deploy.
