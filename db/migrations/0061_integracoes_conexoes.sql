-- =============================================================================
-- Migration 0061 — Integrações com sistemas do cliente (ERP, CRM, suporte...)
-- =============================================================================
-- Três pedaços:
--   1. org_modulos: por cliente, cada módulo é "nativo" (usa o do PULSO),
--      "integrado" (vem de um sistema externo) ou "desligado".
--   2. integracoes_conexoes: uma conexão por (org, provedor). Sem segredo aqui.
--   3. integracoes_segredos: tokens e chaves CRIPTOGRAFADOS (AES-256-GCM feito
--      pelo app). Tabela sem policy nenhuma: só o service role lê. O navegador
--      nunca recebe esta tabela.
-- Dados importados do financeiro entram em finance_entries (source='integracao'),
-- sem CPF/CNPJ, e-mail, telefone nem nome de pessoa: só uma referência
-- pseudonimizada da contraparte (counterparty_ref).
-- Roda manualmente no SQL Editor do Supabase.
-- =============================================================================

-- ─── 1. Modo de cada módulo por cliente ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.org_modulos (
  org_id      uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  modulo      text NOT NULL CHECK (modulo IN ('financeiro', 'crm', 'suporte', 'tarefas')),
  modo        text NOT NULL DEFAULT 'nativo'
                CHECK (modo IN ('nativo', 'integrado', 'desligado')),
  updated_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, modulo)
);

COMMENT ON TABLE public.org_modulos IS
  'Por cliente: o módulo usa o PULSO (nativo), vem de integração ou está desligado. Sem linha = nativo.';

ALTER TABLE public.org_modulos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_modulos FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_modulos_select ON public.org_modulos;
CREATE POLICY org_modulos_select ON public.org_modulos
  FOR SELECT USING (public.can_access_org(org_id));
-- Escrita só pelo app (service role), depois de checar a equipe Land Grow.

-- ─── 2. Conexões (sem segredo) ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.integracoes_conexoes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provedor          text NOT NULL
                      CHECK (provedor IN (
                        'conta_azul', 'omie', 'asaas',
                        'rd_station_crm', 'pipedrive', 'kommo', 'hubspot', 'salesforce',
                        'zendesk', 'atlassian', 'zapier'
                      )),
  categoria         text NOT NULL CHECK (categoria IN ('financeiro', 'crm', 'suporte', 'tarefas', 'hub')),
  status            text NOT NULL DEFAULT 'pendente'
                      CHECK (status IN ('pendente', 'ativa', 'erro', 'revogada')),
  rotulo_conta      text,
  consentimento_em  timestamptz,
  consentimento_por uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  expira_em         timestamptz,
  ultimo_sync_em    timestamptz,
  ultimo_erro       text,
  cursor            jsonb NOT NULL DEFAULT '{}'::jsonb,
  criada_por        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, provedor)
);

CREATE INDEX IF NOT EXISTS idx_integracoes_conexoes_org
  ON public.integracoes_conexoes (org_id);
CREATE INDEX IF NOT EXISTS idx_integracoes_conexoes_ativas
  ON public.integracoes_conexoes (status) WHERE status = 'ativa';

COMMENT ON TABLE public.integracoes_conexoes IS
  'Conexão de uma empresa cliente com um sistema externo. Não guarda segredo.';

ALTER TABLE public.integracoes_conexoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integracoes_conexoes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS integracoes_conexoes_select ON public.integracoes_conexoes;
CREATE POLICY integracoes_conexoes_select ON public.integracoes_conexoes
  FOR SELECT USING (public.can_access_org(org_id));

-- ─── 3. Segredos (só service role) ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.integracoes_segredos (
  conexao_id    uuid PRIMARY KEY REFERENCES public.integracoes_conexoes(id) ON DELETE CASCADE,
  segredo_enc   text NOT NULL,
  chave_versao  smallint NOT NULL DEFAULT 1,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.integracoes_segredos IS
  'Tokens e chaves de API criptografados (AES-256-GCM no app). Sem policy: só service role.';

ALTER TABLE public.integracoes_segredos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integracoes_segredos FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.integracoes_segredos FROM anon, authenticated;

-- ─── 4. Histórico de sincronização (sem conteúdo, só contagens) ──────────────

CREATE TABLE IF NOT EXISTS public.integracoes_sync_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conexao_id      uuid NOT NULL REFERENCES public.integracoes_conexoes(id) ON DELETE CASCADE,
  org_id          uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  iniciado_em     timestamptz NOT NULL DEFAULT now(),
  concluido_em    timestamptz,
  status          text NOT NULL DEFAULT 'rodando' CHECK (status IN ('rodando', 'ok', 'parcial', 'erro')),
  itens_lidos     integer NOT NULL DEFAULT 0,
  itens_gravados  integer NOT NULL DEFAULT 0,
  erro            text
);

CREATE INDEX IF NOT EXISTS idx_integracoes_sync_log_conexao
  ON public.integracoes_sync_log (conexao_id, iniciado_em DESC);

-- No máximo uma sincronização rodando por conexão. Importa porque o Conta Azul
-- troca o refresh token a cada renovação: duas renovações ao mesmo tempo
-- invalidariam a conexão.
CREATE UNIQUE INDEX IF NOT EXISTS idx_integracoes_sync_log_uma_rodando
  ON public.integracoes_sync_log (conexao_id) WHERE status = 'rodando';

ALTER TABLE public.integracoes_sync_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integracoes_sync_log FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS integracoes_sync_log_select ON public.integracoes_sync_log;
CREATE POLICY integracoes_sync_log_select ON public.integracoes_sync_log
  FOR SELECT USING (public.can_access_org(org_id));

-- ─── 5. Lançamentos importados entram no livro financeiro existente ──────────

ALTER TABLE public.finance_entries
  ADD COLUMN IF NOT EXISTS external_provider text,
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS counterparty_ref text;

COMMENT ON COLUMN public.finance_entries.counterparty_ref IS
  'Referência pseudonimizada (HMAC) de quem pagou/recebeu. Nunca o nome, CPF ou CNPJ.';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'finance_entries_source_check'
      AND conrelid = 'public.finance_entries'::regclass
  ) THEN
    ALTER TABLE public.finance_entries DROP CONSTRAINT finance_entries_source_check;
  END IF;
  ALTER TABLE public.finance_entries
    ADD CONSTRAINT finance_entries_source_check
    CHECK (source IN ('manual', 'contrato', 'nota', 'imposto', 'deducao', 'integracao'));
END $$;

-- Sem WHERE de propósito: o upsert do app (onConflict) precisa de índice único
-- completo. Linhas manuais têm external_id nulo e nulos não colidem no Postgres.
CREATE UNIQUE INDEX IF NOT EXISTS idx_finance_entries_externo
  ON public.finance_entries (org_id, external_provider, external_id);
