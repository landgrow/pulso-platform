-- =============================================================================
-- Migration 0056 — Notificações dentro do PULSO (sino)
-- =============================================================================
-- Quem é marcado (@) num comentário de atividade, numa mensagem da Sala, ou
-- recebe uma atividade, ganha uma notificação que aparece no sino. E-mail
-- continua existindo à parte (notification_prefs / notification_deliveries).
--
-- Escrita só pelo servidor (service_role). O usuário só lê as próprias.
-- A chave garante idempotência: a mesma menção não notifica duas vezes.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notificacoes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tipo          text NOT NULL CHECK (tipo IN ('mencao_card', 'mencao_sala', 'atribuicao_card', 'automacao')),
  titulo        text NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 200),
  corpo         text CHECK (corpo IS NULL OR char_length(corpo) <= 400),
  href          text,
  entidade_tipo text,
  entidade_id   text,
  autor_id      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  chave         text NOT NULL,
  lida_em       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, chave)
);

COMMENT ON TABLE public.notificacoes IS
  'Notificações do sino. Escrita só pelo servidor; o usuário lê as próprias.';

CREATE INDEX IF NOT EXISTS idx_notificacoes_user_recentes
  ON public.notificacoes (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notificacoes_user_nao_lidas
  ON public.notificacoes (user_id)
  WHERE lida_em IS NULL;

ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notificacoes_select_own ON public.notificacoes;
CREATE POLICY notificacoes_select_own ON public.notificacoes
  FOR SELECT USING (user_id = auth.uid());

-- Sem política de INSERT/UPDATE/DELETE: só service_role escreve.
