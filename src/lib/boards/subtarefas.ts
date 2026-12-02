import type { Prioridade, Subtarefa } from "@/types/boards";

/** Colunas que a tabela de subtarefas pode mostrar (além de status e nome). */
export const SUBTAREFA_COLUNAS = [
  { id: "responsavel", label: "Responsável" },
  { id: "vencimento", label: "Data de vencimento" },
  { id: "prioridade", label: "Prioridade" },
  { id: "data_inicial", label: "Data inicial" },
  { id: "data_criada", label: "Data criada" },
  { id: "data_concluida", label: "Data de conclusão" },
] as const;

export type SubtarefaColunaId = (typeof SUBTAREFA_COLUNAS)[number]["id"];

const IDS = new Set<string>(SUBTAREFA_COLUNAS.map((c) => c.id));

export const SUBTAREFA_COLUNAS_PADRAO: readonly SubtarefaColunaId[] = [
  "responsavel",
  "vencimento",
  "prioridade",
];

/** Lê a preferência guardada. Qualquer coisa fora do formato volta ao padrão. */
export function lerColunas(bruto: string | null): SubtarefaColunaId[] {
  if (!bruto) return [...SUBTAREFA_COLUNAS_PADRAO];
  try {
    const lista: unknown = JSON.parse(bruto);
    if (!Array.isArray(lista)) return [...SUBTAREFA_COLUNAS_PADRAO];
    const validas = lista.filter(
      (id): id is SubtarefaColunaId => typeof id === "string" && IDS.has(id),
    );
    return SUBTAREFA_COLUNAS.map((c) => c.id).filter((id) =>
      validas.includes(id),
    );
  } catch {
    return [...SUBTAREFA_COLUNAS_PADRAO];
  }
}

/** Liga ou desliga uma coluna, mantendo sempre a ordem do catálogo. */
export function alternarColuna(
  atuais: readonly SubtarefaColunaId[],
  id: SubtarefaColunaId,
): SubtarefaColunaId[] {
  const liga = !atuais.includes(id);
  return SUBTAREFA_COLUNAS.map((c) => c.id).filter((coluna) =>
    coluna === id ? liga : atuais.includes(coluna),
  );
}

export function progressoSubtarefas(subtarefas: readonly Subtarefa[]): {
  feitas: number;
  total: number;
  percentual: number;
} {
  const total = subtarefas.length;
  const feitas = subtarefas.filter((s) => s.done).length;
  return {
    feitas,
    total,
    percentual: total === 0 ? 0 : Math.round((feitas / total) * 100),
  };
}

export const PRIORIDADES_SUBTAREFA: readonly Prioridade[] = [
  "alta",
  "media",
  "baixa",
];

/** Data no formato AAAA-MM-DD, ou null quando vazia ou inválida. */
export function dataValida(valor: string | null | undefined): string | null {
  if (!valor) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null;
}

/** "27/11/2026" a partir de AAAA-MM-DD ou de uma data ISO completa. */
export function dataCurta(valor: string | null | undefined): string {
  if (!valor) return "";
  const dia = valor.slice(0, 10);
  const [ano, mes, d] = dia.split("-");
  return ano && mes && d ? `${d}/${mes}/${ano}` : "";
}
