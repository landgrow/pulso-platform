-- Acesso por recurso para a equipe do cliente.
--
-- `recursos` guarda quais áreas do portal a pessoa pode abrir (atividades, bin,
-- metricas, financeiro, crm...). NULL = sem restrição (comportamento de hoje).
-- Proprietário (client_owner) e equipe Land Grow nunca são limitados por esta
-- coluna. A lista de ids válidos vive no código (src/lib/acesso/recursos.ts).
--
-- Rodar manualmente no SQL Editor do Supabase ANTES do deploy.

ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS recursos text[];

COMMENT ON COLUMN public.memberships.recursos IS
  'Recursos do portal liberados a esta pessoa. NULL = todos. Ignorado para client_owner e equipe Land Grow.';
