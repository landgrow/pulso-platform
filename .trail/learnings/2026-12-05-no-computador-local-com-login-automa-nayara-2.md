---
title: "No computador local com login automático o vigia de sessão não pode rodar, senão a tela recarrega sem parar"
author: Nayara
date: 2026-12-05
branch: main
cost: { minutes: 1, tokens: 4082 }
id: l-46dc0645
scope: repo
status: active
replaces: l-9042d2bd
src: agent
touches:
  - src/lib/auth/sessao.ts
  - src/components/auth/sessao-vigia.tsx
---

## Decided

Quando o login automático de desenvolvimento está ligado, o vigia de sessão da tela fica desligado, porque o proxy já não encerra sessão nesse modo: o vigia mandava para o login, o proxy devolvia para o painel e o ciclo repetia a cada segundo. Produção não muda porque lá o login automático é sempre desligado.
In the code: src/app/(dashboard)/layout.tsx usa autoLoginDeDesenvolvimento() de src/lib/auth/sessao.ts; vigia em src/components/auth/sessao-vigia.tsx.

## Tried and ruled out

Reiniciar o servidor local não resolve, porque o ciclo vem dos cookies de sessão que somem quando o navegador é fechado.

## Watch out

Regra de sessão que o proxy pula em desenvolvimento precisa ser pulada também na tela, senão os dois se contradizem e a página entra em ciclo.
