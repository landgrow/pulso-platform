-- =============================================================================
-- Migration 0064 — Conector não acessa o banco direto
-- =============================================================================
-- Token entregue a um conector (traz client_id) não lê nem grava nada pela API
-- do banco, seja de quem for: o conector fala só com o servidor do PULSO.
-- Quem entra pela plataforma não muda.
--
-- ORDEM: rode no SQL Editor do Supabase ANTES de ligar o OAuth Server. Pode
-- rodar de novo. Tabela nova criada depois precisa da mesma política: rode o
-- arquivo outra vez.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sessao_permitida()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT (auth.jwt() ->> 'client_id') IS NULL;
$$;

-- As funções da equipe passam a exigir o mesmo: cobre as consultas que rodam
-- com privilégio e por isso não passam pelas políticas das tabelas.
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  RETURN public.sessao_permitida() AND EXISTS (
    SELECT 1 FROM public.platform_roles
    WHERE user_id = auth.uid() AND role = 'platform_admin'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_consultant()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  RETURN public.sessao_permitida() AND EXISTS (
    SELECT 1 FROM public.platform_roles
    WHERE user_id = auth.uid() AND role = 'consultant'
  );
END;
$$;

-- RESTRICTIVE soma com E às políticas que já existem: nunca libera nada novo.
DO $$
DECLARE
  alvo record;
BEGIN
  FOR alvo IN
    SELECT schemaname, tablename FROM pg_tables
     WHERE schemaname = 'public'
        OR (schemaname = 'storage' AND tablename = 'objects')
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS conector_sem_banco ON %I.%I',
      alvo.schemaname, alvo.tablename
    );
    EXECUTE format(
      'CREATE POLICY conector_sem_banco ON %I.%I AS RESTRICTIVE FOR ALL
         TO authenticated
         USING ((SELECT public.sessao_permitida()))
         WITH CHECK ((SELECT public.sessao_permitida()))',
      alvo.schemaname, alvo.tablename
    );
  END LOOP;
END $$;

-- Só o servidor escreve o histórico do conector do Claude: é ele que diz se a
-- autorização vale, então ninguém pode inventar uma linha pela própria sessão.
DROP POLICY IF EXISTS audit_conector_so_servidor ON public.audit_log;
CREATE POLICY audit_conector_so_servidor ON public.audit_log
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (resource_type <> 'conector_claude');

-- Conferência: não deve listar nenhuma tabela.
-- SELECT t.tablename, t.rowsecurity FROM pg_tables t
--  WHERE t.schemaname = 'public' AND (
--    NOT t.rowsecurity OR NOT EXISTS (
--      SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public'
--        AND p.tablename = t.tablename AND p.policyname = 'conector_sem_banco'));

-- Para desfazer: primeiro rode de novo is_platform_admin e is_consultant da
-- 0002; depois DROP FUNCTION public.sessao_permitida() CASCADE;
