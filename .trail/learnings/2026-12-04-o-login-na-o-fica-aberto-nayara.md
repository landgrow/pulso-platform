---
title: "O login não fica aberto: pede senha de novo ao fechar o navegador ou após 30 minutos parado"
author: Nayara
date: 2026-12-04
branch: main
cost: { minutes: 55, tokens: 634314 }
id: l-3bff11ef
scope: repo
status: active
src: agent
touches:
  - src/app/actions/admin.ts
  - src/components/integracoes/modulos-escolha.tsx
  - src/lib/integracoes/catalogo.ts
  - src/lib/integracoes/modulos.ts
  - tests/lib/integracoes/modulos.test.ts
  - db/migrations/0063_financeiro_cliente_seguranca.sql
  - "src/app/(dashboard)/clientes/[slug]/financeiro/page.tsx"
  - src/app/actions/financeiro-cliente.ts
  - src/app/actions/integracoes.ts
  - src/app/actions/me.ts
---

## Decided

A dona do produto decidiu que abrir o link da plataforma não pode entrar direto, principalmente por causa do financeiro. A pessoa entra de novo depois de fechar o navegador ou ficar 30 minutos sem usar. Empresa integrada não envia arquivo nem lança à mão: o responsável conecta o próprio sistema.

In the code: src/lib/auth/sessao.ts (dois cookies), src/proxy.ts, src/components/auth/sessao-vigia.tsx.

## Tried and ruled out

Contar o tempo parado pelas requisições: sino, Sala e prazos consultam o servidor sozinhos e a sessão nunca venceria. Guardar horário em cookie: dependeria do relógio do computador bater com o do servidor.

## Watch out

Qualquer novo jeito de entrar (link, provedor externo) precisa gravar os dois cookies, senão a pessoa é derrubada logo em seguida. Só uso real da tela renova o prazo.
