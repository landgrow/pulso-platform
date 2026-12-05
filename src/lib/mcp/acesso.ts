import "server-only";
import { createClient } from "@supabase/supabase-js";
import {
  OAuthError,
  OAuthErrorCode,
  type AuthInfo,
} from "@modelcontextprotocol/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  autorizacaoVale,
  emailLiberado,
  RECURSO_CONECTOR,
  type Decisao,
} from "@/lib/mcp/regras";

export async function registrarDoConector(
  userId: string,
  acao: "autorizou" | "desconectou" | "consultou",
  clientId: string,
  metadata: Record<string, unknown> = {},
): Promise<boolean> {
  const admin = await createAdminClient();
  const { error } = await admin.from("audit_log").insert({
    user_id: userId,
    action: acao,
    resource_type: RECURSO_CONECTOR,
    resource_id: clientId,
    metadata,
  });
  if (error) console.error("[conector] histórico:", error.message);
  return !error;
}

/** Última vez que a pessoa autorizou ou desconectou este conector. */
export async function ultimaDecisao(
  userId: string,
  clientId: string,
): Promise<Decisao | null> {
  const admin = await createAdminClient();
  const { data, error } = await admin
    .from("audit_log")
    .select("action, created_at")
    .eq("resource_type", RECURSO_CONECTOR)
    .eq("user_id", userId)
    .eq("resource_id", clientId)
    .in("action", ["autorizou", "desconectou"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) console.error("[conector] decisão:", error.message);
  return (data as Decisao | null) ?? null;
}

function recusar(motivo: string): never {
  throw new OAuthError(OAuthErrorCode.InvalidToken, motivo);
}

/**
 * Aceita o token só se: o login ainda existe, veio de um conector, a pessoa é
 * administradora liberada, autorizou na tela do PULSO há menos de 7 dias e o
 * banco já recusa esse token na API de dados (migration 0064).
 */
export async function verificarToken(token: string): Promise<AuthInfo> {
  const comoUsuario = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    },
  );
  // getUser consulta o servidor de login: desconectar vale na hora.
  const { data: login, error } = await comoUsuario.auth.getUser(token);
  if (error || !login.user) recusar("Login inválido ou encerrado.");
  const { data: verificado } = await comoUsuario.auth.getClaims(token);
  const claims = verificado?.claims;
  const clientId = claims?.client_id;
  if (
    !claims ||
    typeof clientId !== "string" ||
    claims.sub !== login.user.id ||
    typeof claims.exp !== "number"
  ) {
    recusar("Este token não é de um conector.");
  }
  if (!emailLiberado(login.user.email)) recusar("Conta não liberada.");

  const admin = await createAdminClient();
  const { data: papel } = await admin
    .from("platform_roles")
    .select("role")
    .eq("user_id", login.user.id)
    .maybeSingle();
  if (papel?.role !== "platform_admin") recusar("Conta não liberada.");

  const trava = await comoUsuario.rpc("sessao_permitida");
  if (trava.error || trava.data !== false) {
    recusar("O banco ainda não está protegido para conectores.");
  }
  if (!autorizacaoVale(await ultimaDecisao(login.user.id, clientId))) {
    recusar("Autorização vencida ou desconectada.");
  }

  return {
    token,
    clientId,
    scopes: [],
    expiresAt: claims.exp,
    extra: { userId: login.user.id },
  };
}
