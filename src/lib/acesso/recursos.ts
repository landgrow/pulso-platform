/**
 * Recursos do portal do cliente que podem ser liberados ou bloqueados por
 * pessoa da equipe. Seguro para o navegador (sem acesso a banco).
 * Painel e Ajustes ficam sempre abertos.
 */
export const RECURSOS = [
  { id: "atividades", label: "Atividades", grupo: "Trabalho" },
  { id: "objetivos", label: "Objetivos", grupo: "Trabalho" },
  { id: "reunioes", label: "Reuniões", grupo: "Trabalho" },
  { id: "calendario", label: "Calendário", grupo: "Trabalho" },
  { id: "projeto", label: "Mapa mental", grupo: "Trabalho" },
  { id: "documentos", label: "Documentos", grupo: "Trabalho" },
  { id: "bin", label: "BIN", grupo: "Diagnóstico" },
  { id: "min", label: "MIN", grupo: "Diagnóstico" },
  { id: "metricas", label: "Métricas", grupo: "Diagnóstico" },
  { id: "central_ia", label: "Central IA", grupo: "Diagnóstico" },
  { id: "financeiro", label: "Financeiro", grupo: "Dados sensíveis" },
  { id: "crm", label: "CRM", grupo: "Dados sensíveis" },
] as const;

export type RecursoId = (typeof RECURSOS)[number]["id"];

export const RECURSO_IDS: RecursoId[] = RECURSOS.map((r) => r.id);

/** CRM ainda não tem tela no portal: a permissão já fica gravada. */
export const RECURSOS_SEM_TELA: RecursoId[] = ["crm"];

/** Quem entra na equipe começa sem ver dados sensíveis; o admin libera. */
export const RECURSOS_PADRAO_EQUIPE: RecursoId[] = RECURSO_IDS.filter(
  (id) => id !== "financeiro" && id !== "crm",
);

export function ehRecurso(valor: unknown): valor is RecursoId {
  return typeof valor === "string" && (RECURSO_IDS as string[]).includes(valor);
}

/** Mantém só ids válidos, sem repetir. */
export function limparRecursos(valor: unknown): RecursoId[] {
  if (!Array.isArray(valor)) return [];
  return [...new Set(valor.filter(ehRecurso))];
}

/** `null` significa sem restrição. */
export function podeVerRecurso(
  recursos: RecursoId[] | null,
  recurso: RecursoId,
): boolean {
  return recursos === null || recursos.includes(recurso);
}

/**
 * Financeiro de empresa cliente é só dela: a equipe Land Grow nunca vê, mesmo
 * podendo entrar na empresa. Vale para tela, ações, IA e resumos.
 */
export function podeVerFinanceiroDoCliente(acesso: {
  platformRole: string | null;
  memberRole: string | null;
  recursos: RecursoId[] | null;
}): boolean {
  return (
    acesso.platformRole === null &&
    (acesso.memberRole?.startsWith("client_") ?? false) &&
    podeVerRecurso(acesso.recursos, "financeiro")
  );
}

/** Recurso de um link do menu do portal; Painel e Ajustes não têm (sempre abertos). */
export function recursoDoLink(slug: string, href: string): RecursoId | null {
  const prefixo = `/clientes/${slug}/`;
  if (!href.startsWith(prefixo)) return null;
  const trecho = href.slice(prefixo.length).split("/")[0] ?? "";
  const id = trecho.replace(/-/g, "_");
  return ehRecurso(id) ? id : null;
}

export function filtrarMenuPorRecursos<T extends { href: string }>(
  itens: T[],
  slug: string,
  recursos: RecursoId[] | null,
): T[] {
  if (recursos === null) return itens;
  return itens.filter((item) => {
    const recurso = recursoDoLink(slug, item.href);
    return recurso === null || recursos.includes(recurso);
  });
}
