-- =============================================================================
-- Migration 0060 — Fluxos: webhook, agendamento e etapa Aguardar
-- =============================================================================
-- Rode DEPOIS da 0059.
--  - webhook_token: segredo na URL que recebe o POST de outro sistema.
--  - ultimo_agendamento: garante no máximo uma rodada agendada por dia.
--  - retomar_em / status 'aguardando_tempo': execuções paradas na etapa
--    Aguardar, retomadas pelo cron do servidor.
-- =============================================================================

ALTER TABLE public.fluxos_trabalho
  ADD COLUMN IF NOT EXISTS webhook_token text,
  ADD COLUMN IF NOT EXISTS ultimo_agendamento timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_fluxos_webhook_token
  ON public.fluxos_trabalho (webhook_token)
  WHERE webhook_token IS NOT NULL;

ALTER TABLE public.fluxo_execucoes
  ADD COLUMN IF NOT EXISTS retomar_em timestamptz;

ALTER TABLE public.fluxo_execucoes
  DROP CONSTRAINT IF EXISTS fluxo_execucoes_status_check;

ALTER TABLE public.fluxo_execucoes
  ADD CONSTRAINT fluxo_execucoes_status_check
  CHECK (status IN ('concluida', 'aguardando_aprovacao', 'aguardando_tempo', 'erro'));

CREATE INDEX IF NOT EXISTS idx_fluxo_execucoes_retomar
  ON public.fluxo_execucoes (retomar_em)
  WHERE status = 'aguardando_tempo';
