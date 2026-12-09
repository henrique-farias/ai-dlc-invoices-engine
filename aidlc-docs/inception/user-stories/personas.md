# Personas

Fontes: `requirements.md` (seção 4, Atores) e `Visao_AI-DLC_Motor_de_faturas_de_cartao_de_credito_projeto_1.md`.

## P1. Marina, analista financeira

| Item | Descrição |
|---|---|
| Tipo | Usuária humana direta. Perfil único, somente leitura |
| Papel | Confere se as compras dos clientes estão nas faturas certas e se os totais fecham |
| Contexto de uso | Acessa a tela web (React) autenticada por Cognito. Também depende da API de consulta, que a tela usa |
| Objetivos | Achar um cliente, abrir a fatura (aberta ou fechada) e ver cada lançamento com data de captura e regra de ciclo. Localizar estornos que ainda não têm compra |
| Dores | Não saber por que uma compra caiu em determinada fatura. Duplicidade de lançamentos. Estornos "sumidos" quando chegam antes da compra |
| Critério de sucesso | Chegar de um cliente aos lançamentos de uma fatura em até 3 cliques |
| Não faz | Cadastrar clientes, fechar faturas ou alterar lançamentos |

## P2. Rafael, operador de engenharia

| Item | Descrição |
|---|---|
| Tipo | Usuário humano técnico |
| Papel | Mantém o motor em operação e dispara o fechamento manual quando necessário |
| Contexto de uso | Invoca o job de fechamento com uma data de referência e inspeciona a DLQ. Usa a infraestrutura e os scripts do projeto |
| Objetivos | Reexecutar o fechamento sem medo de duplicar nada. Entender por que um evento foi para a DLQ sem expor dados pessoais |
| Dores | Reexecuções que duplicam resultado. Logs com dados pessoais. Eventos inválidos que travam o lote |
| Critério de sucesso | O fechamento rodado duas vezes na mesma data produz o mesmo resultado |

## P3. Emissor (Stark Infra), ator de sistema

| Item | Descrição |
|---|---|
| Tipo | Sistema externo. Não é usuário humano |
| Papel | Envia webhooks da subscription `issuing-purchase` com eventos de compra |
| Contexto de uso | `POST /v1/webhooks/stark` com o header `Digital-Signature`. Reenvia o evento até 3 vezes (após 5, 30 e 120 minutos) se a resposta não for `200` |
| Objetivos | Receber `200` rapidamente para um evento autêntico, e `401` para um evento não autenticado |
| Comportamentos relevantes | Pode entregar duplicado, fora de ordem e com valores negativos. Repete `endToEndId` em autorizações incrementais |
| Critério de sucesso | Reentregas não geram lançamentos duplicados |

## Mapa de personas e jornadas

| Persona | Épicos principais |
|---|---|
| P1 Marina (analista) | E3 (listar pendentes), E6 (consulta) |
| P2 Rafael (operador) | E1 (DLQ), E5 (fechamento) |
| P3 Emissor | E1 (ingestão), E2 (eventos), E3 (fora de ordem) |
