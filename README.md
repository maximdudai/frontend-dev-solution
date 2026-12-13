# Engineering Evolution Challenge — Frontend

> Este enunciado também está disponível numa versão formatada: abre [`ENUNCIADO.html`](ENUNCIADO.html) no browser.

Obrigado por participares nesta etapa. Este exercício não é um teste de "fazer funcionar": a aplicação já funciona. Interessa-nos perceber **como pensas a evolução de uma base de código** e **como defendes as decisões que tomas**.

## Contexto

Este repositório contém uma pequena aplicação React + TypeScript usada no chão de fábrica, com dois ecrãs de negócio:

| Ecrã                   | Campos                             |
| ---------------------- | ---------------------------------- |
| **Production Order**   | Product, Quantity, Production date |
| **Quality Inspection** | Product, Result, Inspection date   |

A implementação é **intencionalmente simples**: cada ecrã foi escrito de forma isolada, como é comum nas primeiras versões de um produto.

O backend é simulado dentro do browser, na pasta [`src/mock-server`](src/mock-server). O contrato da API está descrito em [`docs/api.md`](docs/api.md) e é validado pelos testes em [`src/mock-server/routes.test.ts`](src/mock-server/routes.test.ts).

## O desafio

O produto vai evoluir da seguinte forma:

1. O produto passará a ter **centenas de interfaces semelhantes**.
2. **Diferentes clientes** poderão necessitar de **diferentes campos**.
3. Algumas alterações deverão ser possíveis **sem um novo deployment do frontend**.
4. Deverá ser possível **acrescentar novos tipos de componentes**.
5. O backend poderá devolver **erros de validação ou conflitos** durante a submissão.

Evolui esta base de código para responder a estes requisitos.

**Decides tu até onde faz sentido abstrair.** Não existe uma única solução certa, e uma solução maior não é necessariamente melhor. Os dois ecrãs existentes devem continuar a funcionar no fim.

Não esperamos que resolvas tudo. **Preferimos uma solução parcial, coerente e bem justificada** a uma solução extensa que não consegues explicar. Na sessão depois da entrega vamos pedir-te que expliques as tuas decisões e o que ficou por fazer.

## Regras

- **Prazo:** fazes o exercício quando te der jeito, até à data de entrega que combinarmos contigo. Não há limite de horas de trabalho e mais trabalho não é necessariamente melhor.
- **IA:** podes usar qualquer ferramenta de IA, ou nenhuma. Usar IA não penaliza nem beneficia. O que conta é a qualidade do resultado e o domínio que mostras sobre aquilo que entregas.
- **Liberdade total sobre o código:** podes alterar, apagar ou reorganizar qualquer ficheiro.
- **Backend:** a pasta `src/mock-server` representa o backend. Se a tua solução precisar de algo do backend que ainda não existe, podes simulá-lo aí. Nesse caso, documenta o contrato em `docs/api.md`. O código do frontend deve falar com o backend apenas por HTTP (`fetch`), nunca importando diretamente do `mock-server`.
- **Dependências:** podes acrescentar bibliotecas. Prepara-te para explicar porquê.
- **Aspeto visual:** não é avaliado. Mantém-no simples. Se acrescentares UI, usa as variáveis CSS de [`src/styles.css`](src/styles.css), que seguem o design system da BRAINR.

## O que entregas

**O código**, num repositório git. Faz commits à medida que avanças: ajuda-nos a perceber o teu processo (não avaliamos a quantidade de commits).

## Como correr

Requisitos: Node.js 20 ou superior.

```bash
npm install
npm run dev        # aplicação em http://localhost:5173
npm test           # testes (Vitest + Testing Library)
npm run build      # verificação de tipos + build de produção
```

## Estrutura inicial

```
src/
  app/                  App e navegação
  features/
    production-order/   ecrã Production Order
    quality-inspection/ ecrã Quality Inspection
  mock-server/          backend simulado (rotas, dados em memória)
  test/                 configuração dos testes
  styles.css            estilos e variáveis CSS
public/                 logótipo
docs/api.md             contrato da API
README.md               este enunciado, em texto
ENUNCIADO.html          este enunciado, formatado (abre no browser)
```

Bom trabalho!
