import "server-only";
import { authorizeOrg } from "@/lib/auth/org-access";

/**
 * Quem pode conectar, sincronizar e desconectar integrações de uma empresa:
 * a equipe Land Grow e o dono (client_owner) da própria empresa. Membros e
 * leitores comuns não mexem em credenciais.
 */
export async function autorizarGestaoDeIntegracoes(
  orgId: string,
): Promise<
  { ok: true; userId: string; equipe: boolean } | { ok: false; error: string }
> {
  const acesso = await authorizeOrg(orgId, { write: true });
  if (!acesso.ok) return acesso;
  const { platformRole, memberRole, user } = acesso.access;
  const equipe = platformRole !== null;
  if (!equipe && memberRole !== "client_owner") {
    return {
      ok: false,
      error:
        "Só o responsável da empresa ou a equipe Land Grow gerencia integrações.",
    };
  }
  return { ok: true, userId: user.id, equipe };
}
