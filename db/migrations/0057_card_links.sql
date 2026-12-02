-- =============================================================================
-- Migration 0057 — Dependências e itens relacionados entre atividades
-- =============================================================================
-- Um vínculo liga duas atividades da mesma organização:
--   'bloqueia'    de_card_id bloqueia para_card_id (para depende de de)
--   'relacionado' ligação simples, sem ordem (guardada uma vez só)
-- Ciclos de bloqueio (A bloqueia B, B bloqueia A) são recusados pelo servidor.
-- Escrita só pelo servidor (service_role), como as demais tabelas de boards.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.card_links (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  de_card_id   uuid NOT NULL REFERENCES public.board_cards(id) ON DELETE CASCADE,
  para_card_id uuid NOT NULL REFERENCES public.board_cards(id) ON DELETE CASCADE,
  tipo         text NOT NULL CHECK (tipo IN ('bloqueia', 'relacionado')),
  created_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (de_card_id <> para_card_id),
  UNIQUE (de_card_id, para_card_id, tipo)
);

COMMENT ON TABLE public.card_links IS
  'Dependências (bloqueia) e itens relacionados entre atividades da mesma org.';

CREATE INDEX IF NOT EXISTS idx_card_links_de   ON public.card_links (de_card_id);
CREATE INDEX IF NOT EXISTS idx_card_links_para ON public.card_links (para_card_id);

ALTER TABLE public.card_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_links FORCE ROW LEVEL SECURITY;

-- Sem políticas de cliente: o acesso passa pelas ações do servidor, que
-- autorizam pelo board do card.
