import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { provedorInfo } from "@/lib/integracoes/catalogo";
import { modosDaEmpresa } from "@/lib/integracoes/modulos";
import {
  calcularIndicadores,
  resumoFinanceiroParaIA,
  type Indicadores,
  type LancamentoFin,
} from "@/lib/financeiro-cliente/indicadores";

export interface FinanceiroDoCliente {
  indicadores: Indicadores | null;
  fonte: string | null;
  ultimaLeituraEm: string | null;
}

/** Hoje no horário de Brasília, como AAAA-MM-DD. */
export function hojeEmBrasilia(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(agora);
}

/** Lê só o que veio da integração (nunca o livro interno da Land Grow). */
export async function carregarFinanceiroDoCliente(
  orgId: string,
): Promise<FinanceiroDoCliente> {
  const admin = await createAdminClient();
  const [{ data, error }, { data: conexao }] = await Promise.all([
    admin
      .from("finance_entries")
      .select(
        "kind, status, amount, competence_date, due_date, paid_at, description, counterparty_ref",
      )
      .eq("org_id", orgId)
      .eq("source", "integracao")
      .limit(20000),
    admin
      .from("integracoes_conexoes")
      .select("provedor, ultimo_sync_em")
      .eq("org_id", orgId)
      .eq("status", "ativa")
      .order("ultimo_sync_em", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const info = conexao ? provedorInfo(conexao.provedor as string) : null;
  const fonte = info?.nome ?? null;
  const ultimaLeituraEm = (conexao?.ultimo_sync_em as string | null) ?? null;
  if (error || !data || data.length === 0) {
    return { indicadores: null, fonte, ultimaLeituraEm };
  }
  const lancamentos = data.map((l) => ({
    kind: l.kind as LancamentoFin["kind"],
    status: l.status as LancamentoFin["status"],
    amount: Number(l.amount) || 0,
    competence_date: String(l.competence_date),
    due_date: (l.due_date as string | null) ?? null,
    paid_at: (l.paid_at as string | null) ?? null,
    description: String(l.description ?? ""),
    counterparty_ref: (l.counterparty_ref as string | null) ?? null,
  }));
  return {
    indicadores: calcularIndicadores(lancamentos, hojeEmBrasilia()),
    fonte,
    ultimaLeituraEm,
  };
}

/**
 * Resumo agregado para o chat da IA, ou null se o financeiro da empresa não
 * vem de integração ou ainda não há dados. Quem chama confere o acesso.
 */
export async function resumoFinanceiroDaEmpresa(
  orgId: string,
): Promise<string | null> {
  const modos = await modosDaEmpresa(orgId);
  if (modos.financeiro !== "integrado") return null;
  const { indicadores } = await carregarFinanceiroDoCliente(orgId);
  return indicadores ? resumoFinanceiroParaIA(indicadores) : null;
}
