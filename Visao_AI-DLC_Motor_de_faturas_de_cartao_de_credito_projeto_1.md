# Luby - AI-DLC Workshop Vision: Motor de faturas de cartão de crédito  (Projeto 1)

Dec 8, 2026 · @Paulo Henrique Cardoso de Oliveira

## Selected Use Case

- **Use Case Name:** Motor de faturas de cartão de crédito orientado a eventos
- **Context:** Uma fintech lança um cartão de crédito usando um emissor de cartões (BaaS) que emite os cartões, conecta com a bandeira e envia cada compra por webhook. O emissor não fecha fatura nem controla o limite do cliente final: o faturamento fica todo com a fintech, em um backend próprio na AWS. Projeto greenfield, com escopo real já levantado em um discovery da Luby.
- **Why this use case was selected:** Tem regras de negócio de verdade (ciclos, fechamento, parcelas, lançamentos tardios), é todo backend na AWS e pode ser validado em dois dias, simulando a chegada dos webhooks em uma URL e conferindo as faturas criadas na base.

## Discarded Use Cases

- **Autorização de compras em tempo real** - depende do contrato de resposta em até 2 segundos e de contingência do emissor, difícil de simular de forma fiel no workshop.
- **Pagamento por Pix e encargos de atraso** - dependem do motor de faturas pronto; ficam como extensão se sobrar tempo.

## Problem Statement

Hoje, uma fintech que emite cartão de crédito por um BaaS recebe do emissor apenas eventos soltos de compra, estorno e ajuste. Cabe a ela transformar esse fluxo em faturas corretas para cada cliente: decidir em que ciclo cada compra entra, lançar cada parcela no mês certo, tratar compras que chegam depois do fechamento e fechar as faturas no dia certo. Sem um motor confiável, o time financeiro não consegue responder com segurança "quanto este cliente deve e por quê", e cada erro vira reclamação ou perda.

## Core Problem

O emissor entrega eventos, não faturas. Falta uma camada que registre cada evento uma única vez (mesmo com webhooks repetidos ou fora de ordem), aplique as regras de ciclo e fechamento e deixe as faturas consultáveis.

## Target Users

- **Analistas do time financeiro da fintech**, que consultam as faturas dos clientes, conferem lançamentos e respondem dúvidas.
- **Clientes portadores do cartão**, que recebem a fatura fechada (usuários indiretos neste workshop).
- **Time de engenharia da fintech**, que precisa de um motor auditável e fácil de evoluir.

## Desired Outcome

- Cada webhook de compra recebido vira um lançamento no ledger, sem duplicar quando o mesmo evento chega duas vezes.
- A fatura de cada cliente é criada sob demanda no primeiro lançamento do ciclo, e as compras parceladas lançam cada parcela na fatura do mês correspondente.
- Um job diário fecha as faturas 7 dias antes do vencimento e calcula o total; lançamento que chega depois do fechamento vai para a fatura aberta seguinte, com a data original.
- Uma tela web permite navegar pelos clientes, suas faturas (aberta, fechada) e os lançamentos de cada uma.

## Success Vision

O emissor envia as compras do dia e, em segundos, cada uma aparece na fatura certa do cliente certo. No dia de fechamento, o job fecha as faturas sozinho, e pode ser rodado de novo sem duplicar nada. Quando um cliente pergunta por que uma compra está na fatura de março e não na de fevereiro, o analista abre a tela, vê a data de captura e a regra que foi aplicada, e responde na hora.

## Unique Value

- Torna o faturamento independente do emissor: as regras de ciclo e fechamento ficam com a fintech.
- Registra cada evento uma única vez e permite reprocessar com segurança (idempotência), reduzindo o risco de cobrança em dobro.
- Deixa um histórico auditável de cada lançamento, da chegada do webhook até a fatura.
- Serve de base reutilizável para outros projetos de cartão da Luby.

## Success Criteria

- **Recebimento de eventos:** 100% dos webhooks simulados (compra, estorno e compra parcelada) registrados no ledger, inclusive os enviados em duplicidade, sem lançamento repetido.
- **Fatura correta:** em um roteiro de teste com datas de captura antes e depois do fechamento, 100% dos lançamentos na fatura esperada.
- **Fechamento:** job de fechamento executado duas vezes no mesmo dia com o mesmo resultado (idempotente).
- **Consulta:** analista encontra a fatura de um cliente e os lançamentos dela na tela em menos de 3 cliques.
- **Desempenho:** TBD - tempo máximo entre a chegada do webhook e o lançamento visível na fatura, a definir pelo time.

## Technical Context

- **Projeto:** greenfield.
- **Nuvem:** AWS.
- **Regras de negócio de referência:**
  - uma fatura por cliente e por ciclo, criada no primeiro lançamento; ciclo sem lançamentos não gera fatura;
  - vencimento escolhido pelo cliente (dias 5, 10, 15, 20 ou 25) e fechamento 7 dias antes (parâmetro global);
  - a compra entra na fatura pela data e pelo valor da captura, no fuso de São Paulo;
  - compra parcelada lança cada parcela na fatura do respectivo mês;
  - estorno e cancelamento geram lançamento de crédito;
  - cada fatura é independente: a seguinte não carrega saldo anterior.
- **Simulação:** um script ou endpoint de teste envia payloads no formato dos webhooks do emissor para a URL do motor.
- **Fora do escopo do workshop:** autorização em tempo real, PDF da fatura, pagamento por Pix, encargos de atraso, conciliação com o emissor e app do cliente.
- **Stack, padrões e exemplos de código:** ver tech-env.md.
