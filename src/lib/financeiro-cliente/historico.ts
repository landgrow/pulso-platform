import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Quem mexeu no financeiro da empresa, no audit_log que já existe. Guarda a ação
 * e a quantidade, nunca valores nem descrições.
 */
const RECURSO = "financeiro_cliente";

export const ACOES = {
  importou: "Importou arquivo",
  desfez_importacao: "Desfez uma importação",
  lancou: "Criou lançamento",
  quitou: "Marcou como pago ou recebido",
  excluiu: "Excluiu lançamento",
  exportou: "Baixou os dados",
  apagou_tudo: "Apagou todo o financeiro",
} as const;

export type Acao = keyof typeof ACOES;

export async function registrarNoHistorico(
  quem: { orgId: string; userId: string },
  acao: Acao,
  quantidade: number,
): Promise<boolean> {
  const admin = await createAdminClient();
  const { error } = await admin.from("audit_log").insert({
    org_id: quem.orgId,
    user_id: quem.userId,
    action: acao,
    resource_type: RECURSO,
    resource_id: quem.orgId,
    metadata: { quantidade },
  });
  if (error) console.error("[audit] financeiro:", error.message);
  return !error;
}

export interface EventoDoFinanceiro {
  id: string;
  quando: string;
  quem: string;
  acao: string;
  quantidade: number;
}

/** Chamar só depois de autorizar o proprietário da empresa. */
export async function historicoDoFinanceiro(
  orgId: string,
): Promise<EventoDoFinanceiro[]> {
  const admin = await createAdminClient();
  const { data } = await admin
    .from("audit_log")
    .select("id, created_at, user_id, action, metadata")
    .eq("org_id", orgId)
    .eq("resource_type", RECURSO)
    .order("created_at", { ascending: false })
    .limit(20);
  const linhas = data ?? [];
  const ids = [...new Set(linhas.map((l) => String(l.user_id)))];
  const { data: perfis } = ids.length
    ? await admin.from("profiles").select("id, full_name").in("id", ids)
    : { data: [] };
  const nomes = new Map(
    (perfis ?? []).map((p) => [String(p.id), String(p.full_name ?? "")]),
  );
  return linhas.map((l) => ({
    id: String(l.id),
    quando: String(l.created_at),
    quem: nomes.get(String(l.user_id)) || "Usuário sem nome",
    acao: ACOES[l.action as Acao] ?? String(l.action),
    quantidade:
      Number((l.metadata as { quantidade?: number } | null)?.quantidade) || 0,
  }));
}
