# Plano do Infrastructure Design: U2 `domain-base`

Base: `construction/domain-base/functional-design/`, `nfr-requirements/` e `nfr-design/` (aprovados em 2026-12-10), `construction/shared-infrastructure.md` e `construction/foundation/infrastructure-design/infrastructure-design.md`.

## 1. Avaliação das categorias

A U2 é código de domínio. Ela não cria Lambda, fila nem rota. Os únicos itens de infraestrutura são as tabelas (no Aurora da U1) e o parâmetro `closing-offset-days` (NFR-DMB-12).

| Categoria | Aplica-se? | Situação |
|---|---|---|
| Ambiente de implantação | Sim, sem pergunta | `dev` implantado e `prod` só desenhado, conta e região da U1 (`us-east-1`) |
| Computação | Não | Nenhuma Lambda na U2. As Lambdas da U4, U5 e U6 usam o código da U2 |
| Armazenamento | Sim, sem pergunta | Tabelas `customers` e `cards` no cluster da U1, criadas pela migration da U2 com `pnpm db:migrate --stage dev` (P5 da U1). A aplicação no `dev` depende do `DataStack` implantado e das credenciais da conta, ainda não configuradas, e fica para o Build and Test |
| Mensageria | Não | Sem fila nem evento na U2 |
| Rede | Não | Sem rota nem VPC nova. O Aurora segue na VPC padrão da U1 |
| Monitoramento | Não | Uma `ConfigError` na inicialização aparece na métrica `Errors` da Lambda que falhou. Os alarmes ficam com as unidades donas das Lambdas |
| Infraestrutura compartilhada | Sim | Quem cria o parâmetro `closing-offset-days`. Pergunta 1 |

Decisões que este plano já adota:

1. Nome do parâmetro: `/card-invoice-engine/<stage>/closing-offset-days` (convenção do SSM em `shared-infrastructure.md`), tipo `String`, valor inicial `7`, com `AllowedPattern` `^([1-9]|1[0-9]|20)$` para o SSM recusar valores fora de 1 a 20.
2. Leitura: cada stack que tem Lambda com ciclo (U4, U5, U6) usa `ssm.StringParameter.valueForStringParameter` com o nome do parâmetro. O CloudFormation resolve o valor a cada implantação. O valor vai para `CLOSING_OFFSET_DAYS` (P11).
3. As Lambdas não recebem permissão de leitura no SSM para este parâmetro, porque o valor chega pela variável de ambiente.
4. A U1 deixou "parâmetros do SSM (deslocamento de fechamento) para U4 e U5". O NFR Requirements da U2 (NFR-DMB-12) trouxe a definição do parâmetro para a U2. A criação do recurso depende da Pergunta 1.

## 2. Checklist

- [x] Passo 1: analisar os artefatos de desenho da U2
- [x] Passo 2: criar este plano com as perguntas
- [x] Passo 3: coletar as respostas e verificar ambiguidades (Q1 = C, sem ambiguidades)
- [x] Passo 4: gerar `infrastructure-design.md` (mapeamento dos componentes, parâmetro do SSM, tabelas e migration)
- [x] Passo 5: gerar `deployment-architecture.md` (ordem de implantação com a U2)
- [x] Passo 6: atualizar `shared-infrastructure.md` (parâmetro compartilhado e, se houver, stack novo)
- [x] Passo 7: apresentar para aprovação

## 3. Perguntas

Preencha a letra depois de cada `[Answer]:`. Se nenhuma opção servir, use a última e descreva.

## Question 1
Quem cria o parâmetro `/card-invoice-engine/<stage>/closing-offset-days`? A regra da U1 é "um stack por unidade" e "nenhuma unidade altera o `DataStack`". A U4 é implantada antes da U5 e também precisa do valor.

A) Um stack pequeno da U2, `CardInvoiceEngine-Config-<stage>`, criado no mesmo app do CDK e implantado logo depois do `DataStack`. Ele cria o parâmetro com o valor inicial 7 e expõe o nome por propriedade aos stacks da U4, U5 e U6. Trocar o valor no SSM não é desfeito por implantações seguintes, porque o CloudFormation só reescreve o parâmetro se o template mudar

B) Fora do CDK, por um comando documentado no `README.md` (`aws ssm put-parameter ...`), executado uma vez por ambiente antes de implantar a U4. Os stacks só leem. A implantação falha se o parâmetro não existir

C) O primeiro stack que precisa dele, o `IngestionStack` da U4, cria o parâmetro, e os stacks da U5 e U6 recebem o nome por propriedade

D) Other (please describe after [Answer]: tag below)

[Answer]: C (resposta no chat, 2026-12-10)
