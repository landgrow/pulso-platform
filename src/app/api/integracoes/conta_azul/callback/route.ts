import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { autorizarGestaoDeIntegracoes } from "@/lib/integracoes/acesso";
import { lerEstadoOAuth } from "@/lib/integracoes/seguranca";
import { erroSeguro } from "@/lib/integracoes/minimizacao";
import {
  buscarIdEmpresa,
  trocarCodigoContaAzul,
} from "@/lib/integracoes/conectores/conta-azul";
import {
  guardarTokensContaAzul,
  sincronizarContaAzul,
} from "@/lib/integracoes/sync";
import { verificadoEmDuasEtapas } from "@/lib/financeiro-cliente/acesso";

export const runtime = "nodejs";
export const maxDuration = 60;

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

/**
 * Volta do Conta Azul com `code` e `state`. O state é assinado e preso à
 * empresa e ao usuário que começaram o fluxo; quem chega aqui precisa ser esse
 * mesmo usuário, com permissão na empresa.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const estado = state ? lerEstadoOAuth(state) : null;

  const admin = await createAdminClient();
  const { data: org } = estado
    ? await admin
        .from("organizations")
        .select("id, slug")
        .eq("id", estado.orgId)
        .maybeSingle()
    : { data: null };
  const gate = estado ? await autorizarGestaoDeIntegracoes(estado.orgId) : null;

  // A equipe volta para a ficha da empresa; a própria empresa, para o Financeiro.
  const voltar = (resultado: string): NextResponse => {
    const slug = (org?.slug as string | undefined) ?? null;
    if (!slug) return NextResponse.redirect(`${appUrl()}/dashboard`);
    return NextResponse.redirect(
      gate?.ok && gate.equipe
        ? `${appUrl()}/admin/clientes/${slug}?tab=integracoes&conta_azul=${resultado}`
        : `${appUrl()}/clientes/${slug}/financeiro?conta_azul=${resultado}`,
    );
  };

  if (url.searchParams.get("error") || !code || !state) {
    return voltar("cancelado");
  }
  if (!estado || estado.provedor !== "conta_azul" || !estado.consentimento) {
    return voltar("estado");
  }
  if (!org || !gate?.ok || gate.userId !== estado.userId) {
    return voltar("estado");
  }
  if (!gate.equipe && !(await verificadoEmDuasEtapas())) {
    return voltar("estado");
  }

  try {
    const tokens = await trocarCodigoContaAzul(code);
    const idEmpresa = await buscarIdEmpresa(tokens.access_token);

    const { data: conexao, error } = await admin
      .from("integracoes_conexoes")
      .upsert(
        {
          org_id: estado.orgId,
          provedor: "conta_azul",
          categoria: "financeiro",
          status: "ativa",
          rotulo_conta: "Conta Azul",
          consentimento_em: new Date().toISOString(),
          consentimento_por: estado.userId,
          ultimo_erro: null,
          // Nova conexão começa do zero: lê a janela inteira na primeira vez.
          cursor: {},
          criada_por: estado.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "org_id,provedor" },
      )
      .select("id")
      .single();
    if (error || !conexao)
      throw new Error("Não foi possível salvar a conexão.");

    await guardarTokensContaAzul(conexao.id as string, tokens, idEmpresa);
    // Primeira leitura já agora; se falhar, a tela mostra o motivo e o cron tenta de novo.
    await sincronizarContaAzul(conexao.id as string);
    return voltar("ok");
  } catch (erro) {
    console.error("[integracoes] conta_azul callback:", erroSeguro(erro));
    return voltar("erro");
  }
}
