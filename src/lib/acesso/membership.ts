import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { type RecursoId } from "@/lib/acesso/recursos";

type Admin = Awaited<ReturnType<typeof createAdminClient>>;

/**
 * Cria o vínculo da pessoa com a empresa já com a lista de áreas liberadas.
 * Se a coluna `recursos` ainda não existe (migration 0062 pendente), grava o
 * vínculo sem a lista e avisa por `recursosGravados: false`.
 */
export async function inserirMembership(
  admin: Admin,
  linha: {
    user_id: string;
    org_id: string;
    role: string;
    recursos?: RecursoId[] | null;
  },
): Promise<{ error: string | null; recursosGravados: boolean }> {
  const { recursos, ...base } = linha;
  if (recursos === undefined) {
    const { error } = await admin.from("memberships").insert(base);
    return { error: error?.message ?? null, recursosGravados: true };
  }
  const { error } = await admin
    .from("memberships")
    .insert({ ...base, recursos });
  if (!error) return { error: null, recursosGravados: true };
  if (!error.message.toLowerCase().includes("recursos")) {
    return { error: error.message, recursosGravados: false };
  }
  const semLista = await admin.from("memberships").insert(base);
  return { error: semLista.error?.message ?? null, recursosGravados: false };
}
