-- =============================================================================
-- Migration 0063 — Financeiro do cliente: só a empresa, com centro de custo
-- =============================================================================
-- 1. A equipe Land Grow deixa de ler ou gravar, pela própria sessão, o livro de
--    empresa cliente. As políticas da equipe continuam valendo para o livro da
--    casa (organização interna). O app do cliente usa o service role depois de
--    autorizar a pessoa, então não muda.
-- 2. Coluna de centro de custo.
-- 3. O histórico do financeiro do cliente só é escrito pelo servidor.
-- Roda manualmente no SQL Editor do Supabase.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.org_e_interna(p_org uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations WHERE id = p_org AND is_internal
  );
$$;

-- RESTRICTIVE soma com E a qualquer política permissiva, inclusive as que forem
-- recriadas depois: a trava não depende de reescrever as outras.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'finance_accounts',
    'finance_categories',
    'finance_entries',
    'finance_invoices',
    'finance_taxes',
    'finance_deductions'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_so_casa', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL
         USING (public.org_e_interna(org_id))
         WITH CHECK (public.org_e_interna(org_id))',
      t || '_so_casa',
      t
    );
  END LOOP;
END $$;

ALTER TABLE public.finance_entries
  ADD COLUMN IF NOT EXISTS cost_center text;

COMMENT ON COLUMN public.finance_entries.cost_center IS
  'Centro de custo informado pela empresa no arquivo ou no lançamento.';

DROP POLICY IF EXISTS audit_financeiro_so_servidor ON public.audit_log;
CREATE POLICY audit_financeiro_so_servidor ON public.audit_log
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (resource_type <> 'financeiro_cliente');

-- Conferência: deve listar as 6 políticas "_so_casa".
-- SELECT tablename, policyname FROM pg_policies
--  WHERE policyname LIKE '%_so_casa' ORDER BY tablename;
