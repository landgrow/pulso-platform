/**
 * Checklists nomeados dentro da atividade. Regras puras, sem banco.
 */

export interface ChecklistItem {
  id: string;
  texto: string;
  done: boolean;
}

export interface Checklist {
  id: string;
  titulo: string;
  itens: ChecklistItem[];
}

function novoId(): string {
  return globalThis.crypto.randomUUID();
}

/** Lê o que veio do banco. Qualquer item fora do formato é descartado. */
export function lerChecklists(bruto: unknown): Checklist[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((lista): Checklist[] => {
    if (!lista || typeof lista !== "object") return [];
    const l = lista as Record<string, unknown>;
    if (typeof l.id !== "string" || typeof l.titulo !== "string") return [];
    const itens = Array.isArray(l.itens)
      ? l.itens.flatMap((item): ChecklistItem[] => {
          if (!item || typeof item !== "object") return [];
          const i = item as Record<string, unknown>;
          if (typeof i.id !== "string" || typeof i.texto !== "string")
            return [];
          return [{ id: i.id, texto: i.texto, done: i.done === true }];
        })
      : [];
    return [{ id: l.id, titulo: l.titulo, itens }];
  });
}

export function criarChecklist(
  listas: readonly Checklist[],
  titulo = "Checklist",
): Checklist[] {
  const nome = titulo.trim() || "Checklist";
  return [...listas, { id: novoId(), titulo: nome, itens: [] }];
}

export function adicionarItem(
  listas: readonly Checklist[],
  checklistId: string,
  texto: string,
): Checklist[] {
  const limpo = texto.trim();
  if (!limpo) return [...listas];
  return listas.map((l) =>
    l.id === checklistId
      ? {
          ...l,
          itens: [...l.itens, { id: novoId(), texto: limpo, done: false }],
        }
      : l,
  );
}

export function alternarItem(
  listas: readonly Checklist[],
  checklistId: string,
  itemId: string,
): Checklist[] {
  return listas.map((l) =>
    l.id === checklistId
      ? {
          ...l,
          itens: l.itens.map((i) =>
            i.id === itemId ? { ...i, done: !i.done } : i,
          ),
        }
      : l,
  );
}

export function removerItem(
  listas: readonly Checklist[],
  checklistId: string,
  itemId: string,
): Checklist[] {
  return listas.map((l) =>
    l.id === checklistId
      ? { ...l, itens: l.itens.filter((i) => i.id !== itemId) }
      : l,
  );
}

export function renomearChecklist(
  listas: readonly Checklist[],
  checklistId: string,
  titulo: string,
): Checklist[] {
  const nome = titulo.trim();
  if (!nome) return [...listas];
  return listas.map((l) => (l.id === checklistId ? { ...l, titulo: nome } : l));
}

export function removerChecklist(
  listas: readonly Checklist[],
  checklistId: string,
): Checklist[] {
  return listas.filter((l) => l.id !== checklistId);
}

export function progressoChecklist(lista: Checklist): {
  feitos: number;
  total: number;
} {
  return {
    feitos: lista.itens.filter((i) => i.done).length,
    total: lista.itens.length,
  };
}
