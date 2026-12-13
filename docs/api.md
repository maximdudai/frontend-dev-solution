# Contrato da API

O backend é simulado em `src/mock-server` e responde a pedidos `fetch` para caminhos que começam por `/api/`, com uma latência de ~400 ms. Os dados ficam em memória e perdem-se quando a página é recarregada.

Todas as datas usam o formato `YYYY-MM-DD`. "Hoje" é a data local do browser.

> **Nota:** os dois endpoints de negócio foram desenvolvidos por equipas diferentes em alturas diferentes, por isso **os formatos de erro não são iguais**. É uma inconsistência conhecida do backend e não está prevista a sua correção.

---

## `GET /api/products`

Lista de produtos.

**200**
```json
[
  { "code": "PRD-A", "name": "Product A" },
  { "code": "PRD-B", "name": "Product B" },
  { "code": "PRD-C", "name": "Product C" }
]
```

---

## `GET /api/form-definition`

Devolve a definição completa para um cliente e um ecrã. Indica uma vez cada parâmetro `clientId` e `screenId`.

**Pedido** `GET /api/form-definition?clientId=cliente-b&screenId=production-order`

**200 OK**

```json
{
  "schemaVersion": 1,
  "clientId": "cliente-b",
  "screenId": "production-order",
  "title": "Production Order",
  "fields": [
    { "id": "productCode", "type": "select", "label": "Product", "optionsSource": "products", "defaultValue": "PRD-A" },
    { "id": "productionDate", "type": "date", "label": "Production date", "defaultValue": { "kind": "today" } }
  ],
  "fixedValues": { "quantity": 100 }
}
```

- `fields` está na ordem de apresentação. Cada `id` é único e corresponde a um campo aceite pela operação.
- `select` usa `optionsSource: "products"` para consultar `GET /api/products` ou `options` com pares `value` e `label`. `number` tem um valor inicial numérico. `date` usa `{ "kind": "today" }` para indicar a data local.
- `fixedValues` é opcional. Fornece valores da submissão para campos sem controlo editável. Cada parâmetro obrigatório da operação aparece em `fields` ou em `fixedValues`.
- `cliente-a` usa as definições base. `cliente-b` tem uma variante completa para `production-order` e outra para `quality-inspection`. Um cliente conhecido sem variante para um ecrã recebe a respetiva definição base.

**Erros**

| Estado | Motivo |
| --- | --- |
| `400` | Parâmetro em falta, vazio ou repetido. |
| `404` | Cliente ou ecrã desconhecido. |
| `500` | JSON inválido, versão incompatível ou definição inválida para os parâmetros pedidos. |
| `503` | Ficheiro de configuração indisponível. |

Os erros devolvem `{ "message": "…" }`.

### Configuração em tempo de execução

O mock consulta `/runtime-config/forms.json` por HTTP em cada pedido, com `cache: 'no-store'`. O JSON tem uma secção `base` indexada por ecrã e uma secção `clients` com as variantes por cliente. O Vite serve a versão em `public/runtime-config/forms.json` no modo de desenvolvimento. No preview de produção, usa a cópia estática em `dist/runtime-config/forms.json`.

Depois de um único `npm run build`, serve `dist` com `npm run preview` e atualiza apenas o ficheiro JSON servido para alterar a definição sem reconstruir o JavaScript. Num alojamento separado, pode servir-se `/runtime-config/forms.json` a partir de outro diretório na mesma origem. Na aplicação, o seletor guarda o cliente no parâmetro `?client=`. Reabre o ecrã para carregar a definição atualizada.

---

## `POST /api/production-orders`

Cria uma ordem de produção.

**Pedido**
```json
{ "productCode": "PRD-A", "quantity": 100, "productionDate": "2026-12-11" }
```

**Regras**
- `productCode` tem de existir.
- `quantity` é um número inteiro positivo, no máximo 5000 (capacidade da fábrica).
- `productionDate` não pode ser anterior a hoje.
- Só pode existir uma ordem por produto e por data.

**201 Created**
```json
{ "id": "PO-00001", "productCode": "PRD-A", "quantity": 100, "productionDate": "2026-12-11", "createdAt": "2026-12-11T09:30:00.000Z" }
```

**422 Unprocessable Entity**: erros de validação
```json
{
  "errors": [
    { "field": "quantity", "code": "MAX_CAPACITY", "message": "Quantity exceeds the plant capacity (5000)." },
    { "field": "productionDate", "code": "DATE_IN_PAST", "message": "Production date cannot be in the past." }
  ]
}
```

**409 Conflict**: já existe uma ordem para o produto nessa data
```json
{
  "errors": [
    { "field": null, "code": "DUPLICATE_ORDER", "message": "Production order PO-00001 already exists for this product on 2026-12-11." }
  ]
}
```

Códigos de erro possíveis: `UNKNOWN_PRODUCT`, `INVALID_QUANTITY`, `MAX_CAPACITY`, `INVALID_DATE`, `DATE_IN_PAST`, `DUPLICATE_ORDER`.

---

## `POST /api/quality-inspections`

Regista uma inspeção de qualidade.

**Pedido**
```json
{ "productCode": "PRD-B", "result": "APPROVED", "inspectionDate": "2026-12-11" }
```

**Regras**
- `productCode` tem de existir.
- `result` é `APPROVED` ou `REJECTED`.
- `inspectionDate` não pode ser posterior a hoje.
- Só pode existir uma inspeção por produto e por data.

**201 Created**
```json
{ "id": "QI-00001", "productCode": "PRD-B", "result": "APPROVED", "inspectionDate": "2026-12-11", "createdAt": "2026-12-11T09:30:00.000Z" }
```

**400 Bad Request**: erros de validação
```json
{
  "message": "Validation failed",
  "fieldErrors": { "inspectionDate": "Inspection date cannot be in the future." }
}
```

**409 Conflict**: já existe uma inspeção para o produto nessa data
```json
{ "message": "Product PRD-B already has an inspection (APPROVED) registered on 2026-12-11." }
```

---

## Outras respostas

- **404** `{ "message": "No route for <METHOD> <path>" }` quando o endpoint não existe.
- **500** `{ "message": "Internal server error" }` quando um handler falha.
