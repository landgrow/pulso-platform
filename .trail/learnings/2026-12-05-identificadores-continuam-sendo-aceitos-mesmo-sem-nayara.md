---
title: Identificadores continuam sendo aceitos mesmo sem o formato estrito de UUID
author: Nayara
date: 2026-12-05
branch: main
cost: { minutes: 26, tokens: 447816 }
id: l-a83ba895
scope: repo
status: active
src: agent
touches:
  - "src/app/(dashboard)/clientes/[slug]/financeiro/page.tsx"
  - src/app/(dashboard)/layout.tsx
  - src/app/actions/auth.ts
  - src/app/actions/financeiro-cliente.ts
  - src/app/actions/integracoes.ts
  - src/app/api/integracoes/conta_azul/callback/route.ts
  - src/app/api/integracoes/conta_azul/start/route.ts
  - src/app/auth/callback/route.ts
  - src/components/auth/sessao-vigia.tsx
  - src/components/financeiro/conectar-sistema.tsx
---

## Decided

Na atualização da biblioteca de validação (zod 3 para 4), os campos de identificador usam a checagem de formato simples, e os erros passam a ser lidos pelo novo nome.

In the code: z.string().guid() em vez de .uuid(); error.issues em vez de error.errors.

## Tried and ruled out

- Manter .uuid(): no zod 4 ele é estrito pela RFC e recusa identificadores já existentes feitos à mão, como 00000000-0000-0000-0000-000000000001.

## Watch out

- Código novo escrito do jeito antigo não passa na checagem de tipos.
