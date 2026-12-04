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
import { lerTodos } from "@/lib/financeiro-cliente/ler-todos";
import { decifrar } from "@/lib/financeiro-cliente/cofre";
import {
  resumirPorMes,
  type ResumoMes,
} from "@/lib/financeiro-cliente/resumo-mes";

export interface RegistroDoCliente {
  id: string;
  data: string;
  tipo: "entrada" | "saida";
  status: "previsto" | "realizado" | "cancelado";
  valor: number;
  descricao: string;
  centro: string;
  integrado: boolean;
}

export interface LoteImportado {
  lote: string;
  quando: string;
  quantidade: number;
}

export interface FinanceiroDoCliente {
  indicadores: Indicadores | null;
  /** Do mês mais recente para o mais antigo. */
  meses: ResumoMes[];
  fonte: string | null;
  ultimaLeituraEm: string | null;
  /** Do mais recente para o mais antigo. */
  registros: RegistroDoCliente[];
  lotes: LoteImportado[];
}

/** Hoje no horário de Brasília, como AAAA-MM-DD. */
export function hojeEmBrasilia(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(agora);
}

/**
 * Tudo o que é desta empresa: integração, planilha importada e digitado. O
 * filtro por `org_id` mantém o livro interno da Land Grow fora.
 * Chamar SÓ depois de autorizar a pessoa no recurso financeiro.
 */
export async function carregarFinanceiroDoCliente(
  orgId: string,
  opts: { paraIA?: boolean } = {},
): Promise<FinanceiroDoCliente> {
  const admin = await createAdminClient();
  const [data, { data: conexao }] = await Promise.all([
    lerTodos((de, ate) =>
      admin
        .from("finance_entries")
        .select(
          "id, kind, status, amount, competence_date, due_date, paid_at, description, cost_center, counterparty_ref, source, external_provider, external_id, created_at",
        )
        .eq("org_id", orgId)
        .order("competence_date", { ascending: false })
        .order("id")
        .range(de, ate),
    ).catch(() => []),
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

  const lancamentos = data.map((l) => {
    const integrado = l.source === "integracao";
    return {
      kind: l.kind as LancamentoFin["kind"],
      status: l.status as LancamentoFin["status"],
      amount: Number(l.amount) || 0,
      competence_date: String(l.competence_date),
      due_date: (l.due_date as string | null) ?? null,
      // Planilha e digitação têm uma data só: não dá para medir prazo.
      paid_at: integrado ? ((l.paid_at as string | null) ?? null) : null,
      // Texto de extrato pode ter nome de pessoa: não vai para a IA.
      description:
        opts.paraIA && !integrado
          ? "Lançamento da empresa"
          : decifrar(orgId, String(l.description ?? "")),
      counterparty_ref: (l.counterparty_ref as string | null) ?? null,
    };
  });

  const lotes = new Map<string, LoteImportado>();
  for (const l of data) {
    if (l.external_provider !== "importacao") continue;
    const lote = String(l.external_id).split(":")[0] ?? "";
    const atual = lotes.get(lote);
    if (atual) atual.quantidade += 1;
    else lotes.set(lote, { lote, quando: String(l.created_at), quantidade: 1 });
  }

  return {
    indicadores:
      lancamentos.length > 0
        ? calcularIndicadores(lancamentos, hojeEmBrasilia())
        : null,
    meses: resumirPorMes(
      data.map((l) => ({
        tipo: l.kind as "entrada" | "saida",
        status: String(l.status),
        valor: Number(l.amount) || 0,
        data: String(l.competence_date),
        centro: (l.cost_center as string | null) ?? null,
      })),
    ),
    fonte,
    ultimaLeituraEm,
    registros: data.map((l) => ({
      id: String(l.id),
      data: String(l.competence_date),
      tipo: l.kind as RegistroDoCliente["tipo"],
      status: l.status as RegistroDoCliente["status"],
      valor: Number(l.amount) || 0,
      descricao: decifrar(orgId, String(l.description ?? "")),
      centro: String(l.cost_center ?? ""),
      integrado: l.source === "integracao",
    })),
    lotes: [...lotes.values()].sort((a, b) => b.quando.localeCompare(a.quando)),
  };
}

/**
 * Resumo agregado para o chat da IA, ou null se o financeiro está desligado ou
 * ainda não há dados. Quem chama confere o acesso.
 */
export async function resumoFinanceiroDaEmpresa(
  orgId: string,
): Promise<string | null> {
  const modos = await modosDaEmpresa(orgId);
  if (modos.financeiro === "desligado") return null;
  const { indicadores } = await carregarFinanceiroDoCliente(orgId, {
    paraIA: true,
  });
  return indicadores ? resumoFinanceiroParaIA(indicadores) : null;
}
