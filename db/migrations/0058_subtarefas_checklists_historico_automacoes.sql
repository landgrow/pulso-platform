-- =============================================================================
-- Migration 0058 — Subtarefas como cartões, checklists, histórico e automações
-- =============================================================================
-- 1. Subtarefa passa a ser um cartão de verdade (board_cards.parent_card_id),
--    que abre, tem responsável, prazo, prioridade, comentários e dependências.
--    As subtarefas antigas (jsonb) são convertidas em cartões filhos uma vez só
--    e o original fica guardado em subtarefas_legado.
-- 2. Checklists nomeados dentro do cartão (jsonb).
-- 3. card_atividades: histórico ("você alterou o status de X para Y").
-- 4. board_regras: automações (gatilho -> ações) do quadro.
-- Escrita só pelo servidor (service_role), como as demais tabelas de boards.
-- =============================================================================

ALTER TABLE public.board_cards
  ADD COLUMN IF NOT EXISTS parent_card_id uuid REFERENCES public.board_cards(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS checklists jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS data_inicial date,
  ADD COLUMN IF NOT EXISTS concluida_em timestamptz,
  ADD COLUMN IF NOT EXISTS subtarefas_legado jsonb;

CREATE INDEX IF NOT EXISTS idx_board_cards_parent
  ON public.board_cards (parent_card_id)
  WHERE parent_card_id IS NOT NULL;

COMMENT ON COLUMN public.board_cards.parent_card_id IS
  'Quando preenchido, o cartão é subtarefa do cartão pai e não aparece nas colunas do kanban.';

-- ─── Converte as subtarefas jsonb existentes em cartões filhos (uma vez) ────
DO $$
DECLARE
  pai record;
  sub jsonb;
  ordem int;
  col_aberta uuid;
  col_feita uuid;
  feita boolean;
BEGIN
  FOR pai IN
    SELECT id, board_id, column_id, subtarefas, created_by
    FROM public.board_cards
    WHERE parent_card_id IS NULL
      AND jsonb_typeof(subtarefas) = 'array'
      AND jsonb_array_length(subtarefas) > 0
  LOOP
    SELECT id INTO col_aberta
      FROM public.board_columns WHERE board_id = pai.board_id
      ORDER BY position LIMIT 1;
    SELECT id INTO col_feita
      FROM public.board_columns WHERE board_id = pai.board_id AND label = 'Concluído'
      ORDER BY position LIMIT 1;

    ordem := 0;
    FOR sub IN SELECT value FROM jsonb_array_elements(pai.subtarefas)
    LOOP
      feita := COALESCE((sub->>'done')::boolean, false);
      INSERT INTO public.board_cards (
        board_id, column_id, titulo, prioridade, responsavel_id, prazo,
        position, created_by, parent_card_id, concluida_em
      ) VALUES (
        pai.board_id,
        CASE WHEN feita AND col_feita IS NOT NULL THEN col_feita
             ELSE COALESCE(col_aberta, pai.column_id) END,
        left(COALESCE(NULLIF(sub->>'texto', ''), 'Subtarefa'), 300),
        CASE WHEN sub->>'prioridade' IN ('alta', 'media', 'baixa')
             THEN sub->>'prioridade' ELSE 'media' END,
        CASE WHEN (sub->>'responsavel_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = sub->>'responsavel_id')
             THEN (sub->>'responsavel_id')::uuid END,
        CASE WHEN (sub->>'prazo') ~ '^\d{4}-\d{2}-\d{2}$'
             THEN (sub->>'prazo')::date END,
        ordem,
        pai.created_by,
        pai.id,
        CASE WHEN feita THEN now() END
      );
      ordem := ordem + 1;
    END LOOP;

    UPDATE public.board_cards
       SET subtarefas_legado = pai.subtarefas,
           subtarefas = '[]'::jsonb
     WHERE id = pai.id;
  END LOOP;
END $$;

-- ─── Histórico do cartão ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.card_atividades (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id    uuid NOT NULL REFERENCES public.board_cards(id) ON DELETE CASCADE,
  autor_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  tipo       text NOT NULL CHECK (tipo IN (
               'criada', 'status', 'responsavel', 'prazo', 'prioridade',
               'titulo', 'subtarefa', 'checklist', 'vinculo', 'anexo'
             )),
  de         text,
  para       text,
  detalhe    text,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.card_atividades IS
  'Histórico do cartão: quem mudou o quê e quando. Escrita só pelo servidor.';

CREATE INDEX IF NOT EXISTS idx_card_atividades_card
  ON public.card_atividades (card_id, created_at DESC);

ALTER TABLE public.card_atividades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_atividades FORCE ROW LEVEL SECURITY;

-- ─── Automações do quadro ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.board_regras (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id    uuid NOT NULL REFERENCES public.boards(id) ON DELETE CASCADE,
  nome        text NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 120),
  ativo       boolean NOT NULL DEFAULT true,
  gatilho     jsonb NOT NULL,
  acoes       jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.board_regras IS
  'Automações do quadro: quando acontece o gatilho, executa as ações.';

CREATE INDEX IF NOT EXISTS idx_board_regras_board
  ON public.board_regras (board_id) WHERE ativo;

ALTER TABLE public.board_regras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.board_regras FORCE ROW LEVEL SECURITY;

-- Sem políticas de cliente: o acesso passa pelas ações do servidor.
