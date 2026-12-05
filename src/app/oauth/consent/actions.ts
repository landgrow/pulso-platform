"use server";

import { redirect } from "next/navigation";
import { registrarDoConector } from "@/lib/mcp/acesso";
import { emailLiberado, enderecoDoClaude } from "@/lib/mcp/regras";
import { isPlatformAdmin } from "@/lib/supabase/platform-role-server";
import { getRequestUser } from "@/lib/supabase/request-user";
import { createClient } from "@/lib/supabase/server";

const TELA = "/oauth/consent";

/** Administradora liberada, com o código do celular já confirmado. */
async function exigirDona() {
  const supabase = await createClient();
  const user = await getRequestUser();
  if (
    !user ||
    !(await isPlatformAdmin(supabase)) ||
    !emailLiberado(user.email)
  ) {
    throw new Error("Esta conta não pode conectar o Claude.");
  }
  return { supabase, userId: user.id };
}

export async function decidirConexao(form: FormData): Promise<void> {
  const { supabase, userId } = await exigirDona();
  const id = String(form.get("authorization_id") ?? "");
  const { oauth } = supabase.auth;
  const pedido = await oauth.getAuthorizationDetails(id);
  const dados = pedido.data;
  if (pedido.error || !dados || !("authorization_id" in dados)) {
    redirect(`${TELA}?aviso=expirou`);
  }

  if (form.get("decisao") !== "autorizar") {
    const recusa = await oauth.denyAuthorization(id, {
      skipBrowserRedirect: true,
    });
    redirect(recusa.data?.redirect_url ?? TELA);
  }

  if (!enderecoDoClaude(dados.redirect_uri)) redirect(`${TELA}?aviso=destino`);
  const anotado = await registrarDoConector(
    userId,
    "autorizou",
    dados.client.id,
    { nome: dados.client.name },
  );
  if (!anotado) redirect(`${TELA}?aviso=falhou`);
  const aceite = await oauth.approveAuthorization(id, {
    skipBrowserRedirect: true,
  });
  if (aceite.error || !aceite.data) redirect(`${TELA}?aviso=falhou`);
  redirect(aceite.data.redirect_url);
}

export async function desconectar(form: FormData): Promise<void> {
  const { supabase, userId } = await exigirDona();
  const clientId = String(form.get("client_id") ?? "");
  // Anotar primeiro: o servidor do Claude passa a recusar na mesma hora.
  const anotado = await registrarDoConector(userId, "desconectou", clientId);
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
  redirect(`${TELA}?aviso=${anotado && !error ? "desconectado" : "falhou"}`);
}
