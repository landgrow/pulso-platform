# Arquitetura do PULSO

Visão em uma página. O modelo de dados está em `DATA-MODEL.md`.

## Peças

| Peça       | Papel                                         |
| ---------- | --------------------------------------------- |
| Vercel     | Publica e roda o site e o servidor (Next.js)  |
| Supabase   | Banco Postgres, login, arquivos               |
| Resend     | Envio de e-mail                               |
| IA         | Provedor configurado por variável de ambiente |
| Conta Azul | Conector de financeiro da empresa que integra |

## Caminho de um pedido

1. `src/proxy.ts` confere o login antes de qualquer tela.
2. A tela (Server Component) ou a ação (Server Action) confere quem pode o quê.
3. O banco confere de novo, com regras por linha (RLS).

## Onde fica cada coisa

- `src/app`: telas, ações e rotas de API.
- `src/components`: peças de tela.
- `src/lib`: regras e acesso a dados.
- `db/migrations`: mudanças de banco, aplicadas à mão no SQL Editor, em ordem.

## Conexão do Claude

`/api/mcp` é um servidor MCP só de leitura: empresas, atividades, objetivos,
reuniões e contagens. Sem financeiro. O login e a autorização passam por
`/oauth/consent`, e cada consulta fica no histórico.

## Ainda não feito

Limite de acessos compartilhado (Redis), fila de trabalhos em segundo plano e
mudança de hospedagem.
