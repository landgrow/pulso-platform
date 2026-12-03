---
title: "Integrações do PULSO só leem dados dos sistemas do cliente, com o mínimo de dados pessoais, e cada cliente escolhe por módulo se usa o PULSO ou integra"
author: Nayara
date: 2026-12-03
branch: main
cost: { minutes: 1, tokens: 2489 }
id: l-02924fd9
scope: repo
status: active
src: agent
touches:
  - src/lib/acesso/recursos.ts
  - src/lib/auth/org-access.ts
  - db/migrations/0061_integracoes_conexoes.sql
---

## Decided

- APIs e integrações existem só para puxar dados dos sistemas que o cliente já usa (financeiro, CRM, tarefas) e alimentar painéis e o chat da IA, porque o PULSO é B.I. e não vende nem cobra. Por isso o webhook de entrada saiu da lista de acionadores de fluxo; fluxos que já usam continuam, senão quebrariam.
- Privacidade primeiro, porque dados pessoais guardados sem necessidade podem prejudicar a Land Grow depois (LGPD): credenciais ficam criptografadas em tabela separada que o navegador nunca lê; nome, CPF/CNPJ, e-mail, telefone e descrição livre não são gravados, só um código irreversível por contraparte; o cliente consente antes de conectar e pode apagar os dados ao desconectar.
- Cada cliente escolhe por módulo (financeiro, CRM, suporte, tarefas) entre usar o do PULSO, integrar ou desligar, porque quem já tem sistema próprio não deve preencher o nosso. A escolha é feita ao cadastrar o cliente e pode mudar na aba Integrações.
- Cada pessoa da equipe do cliente tem uma lista de áreas que pode abrir, porque sócio, financeiro e comercial não devem ver as mesmas coisas. Quem entra começa sem Financeiro e sem CRM; proprietário e equipe Land Grow veem tudo; Painel e Ajustes ficam sempre abertos.

## Watch out

- O bloqueio por área vale no menu e na abertura das páginas; ações de servidor (chat, Atividades) ainda não conferem a área, então um acesso direto a elas não é barrado.
- Financeiro e CRM ainda não têm tela no portal do cliente; a permissão fica gravada para quando existirem.
- O Conta Azul só aceita uma URL de retorno por app, então usar a de produção. O conector nunca rodou contra conta real: formato do filtro de data e tamanho de página não foram confirmados.
- Rodar as migrations 0061 e 0062 no Supabase antes do deploy; sem a 0062 o acesso por pessoa não é gravado (o código não derruba o login por causa disso).

In the code:

- src/lib/integracoes/ (catálogo, criptografia, minimização, conector, sincronização) e src/app/api/integracoes/conta_azul/
- src/lib/acesso/recursos.ts e authorizeClientSlug(slug, { recurso }) em src/lib/auth/org-access.ts
- db/migrations/0061_integracoes_conexoes.sql e 0062_membership_recursos.sql
