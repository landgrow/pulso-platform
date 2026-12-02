-- =============================================================================
-- Migration 0059 — Fluxos de trabalho
-- =============================================================================
-- Um fluxo liga um acionador a etapas (IA, aprovação, ação na tarefa,
-- condição, mesclagem). Cada rodada fica em fluxo_execucoes, com o estado
-- completo (para pausar numa aprovação e continuar depois).
-- Escrita só pelo servidor (service_role), como as demais tabelas de boards.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.fluxos_trabalho (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id    uuid NOT NULL REFERENCES public.boards(id) ON DELETE CASCADE,
  nome        text NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 120),
  ativo       boolean NOT NULL DEFAULT false,
  definicao   jsonb NOT NULL DEFAULT '{"nos": []}'::jsonb,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.fluxos_trabalho IS
  'Fluxos de trabalho do quadro: acionador e etapas ligadas.';

CREATE INDEX IF NOT EXISTS idx_fluxos_board ON public.fluxos_trabalho (board_id);

CREATE TABLE IF NOT EXISTS public.fluxo_execucoes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fluxo_id       uuid NOT NULL REFERENCES public.fluxos_trabalho(id) ON DELETE CASCADE,
  board_card_id  uuid REFERENCES public.board_cards(id) ON DELETE SET NULL,
  status         text NOT NULL CHECK (status IN ('concluida', 'aguardando_aprovacao', 'erro')),
  estado         jsonb NOT NULL,
  aprovador_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  iniciada_por   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  iniciada_em    timestamptz NOT NULL DEFAULT now(),
  atualizada_em  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.fluxo_execucoes IS
  'Cada rodada de um fluxo, com o estado para pausar e continuar na aprovação.';

CREATE INDEX IF NOT EXISTS idx_fluxo_execucoes_fluxo
  ON public.fluxo_execucoes (fluxo_id, iniciada_em DESC);

CREATE INDEX IF NOT EXISTS idx_fluxo_execucoes_aprovador
  ON public.fluxo_execucoes (aprovador_id)
  WHERE status = 'aguardando_aprovacao';

ALTER TABLE public.fluxos_trabalho ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fluxos_trabalho FORCE ROW LEVEL SECURITY;
ALTER TABLE public.fluxo_execucoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fluxo_execucoes FORCE ROW LEVEL SECURITY;

-- Sem políticas de cliente: o acesso passa pelas ações do servidor.
