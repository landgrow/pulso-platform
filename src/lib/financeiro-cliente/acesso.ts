import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * A sessão passou pela verificação em duas etapas (aal2)? Chamar depois de
 * autorizar a pessoa, que já validou o token no servidor. Erro conta como não.
 */
export async function verificadoEmDuasEtapas(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !error && data?.currentLevel === "aal2";
}
