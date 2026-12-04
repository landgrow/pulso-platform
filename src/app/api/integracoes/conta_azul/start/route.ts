import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { autorizarGestaoDeIntegracoes } from "@/lib/integracoes/acesso";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import { verificadoEmDuasEtapas } from "@/lib/financeiro-cliente/acesso";
import {
  chaveDeIntegracaoConfigurada,
  assinarEstadoOAuth,
} from "@/lib/integracoes/seguranca";
import {
  contaAzulConfigurado,
  urlAutorizacaoContaAzul,
} from "@/lib/integracoes/conectores/conta-azul";

export const runtime = "nodejs";

/**
 * Início da conexão com o Conta Azul para uma empresa.
 * GET ?slug=<slug da empresa>&consentimento=1
 * O consentimento vem da tela, depois de mostrar o que o PULSO lê e o que não guarda.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug") ?? "";
  const consentimento = url.searchParams.get("consentimento") === "1";

  if (!consentimento) {
    return NextResponse.json(
      { error: "Confirme o aviso de dados antes de conectar." },
      { status: 400 },
    );
  }
  if (!chaveDeIntegracaoConfigurada() || !contaAzulConfigurado()) {
    return NextResponse.json(
      { error: "Integração ainda não configurada neste ambiente." },
      { status: 503 },
    );
  }

  const admin = await createAdminClient();
  const { data: org } = await admin
    .from("organizations")
    .select("id, slug, is_internal, deleted_at")
    .eq("slug", slug)
    .maybeSingle();
  if (!org || org.deleted_at || org.is_internal) {
    return NextResponse.json(
      { error: "Empresa não encontrada." },
      { status: 404 },
    );
  }

  const gate = await autorizarGestaoDeIntegracoes(org.id as string);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: 403 });
  }
  // Pela empresa: só se a Land Grow liberou a integração e com o código confirmado.
  if (!gate.equipe) {
    const modos = await modosDaEmpresa(org.id as string);
    if (modos.financeiro !== "integrado" || !(await verificadoEmDuasEtapas())) {
      return NextResponse.json(
        { error: "Abra o Financeiro, confirme o código e tente de novo." },
        { status: 403 },
      );
    }
  }

  const state = assinarEstadoOAuth({
    orgId: org.id as string,
    userId: gate.userId,
    provedor: "conta_azul",
    consentimento: true,
  });
  return NextResponse.redirect(urlAutorizacaoContaAzul(state), {
    headers: { "Cache-Control": "no-store" },
  });
}
