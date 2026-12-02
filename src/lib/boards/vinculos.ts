/**
 * Dependências e itens relacionados entre atividades. Regras puras, sem banco.
 *  - "bloqueia": `de` bloqueia `para` (para só fecha depois de de).
 *  - "relacionado": ligação simples, sem ordem.
 */

export type VinculoTipo = "bloqueia" | "relacionado";

export interface Vinculo {
  id: string;
  deCardId: string;
  paraCardId: string;
  tipo: VinculoTipo;
}

/** O que a pessoa escolhe na tela, do ponto de vista da atividade aberta. */
export type VinculoPedido = "bloqueada_por" | "bloqueia" | "relacionada";

export function normalizarPedido(
  cardId: string,
  outroId: string,
  pedido: VinculoPedido,
): { deCardId: string; paraCardId: string; tipo: VinculoTipo } {
  if (pedido === "bloqueada_por") {
    return { deCardId: outroId, paraCardId: cardId, tipo: "bloqueia" };
  }
  if (pedido === "bloqueia") {
    return { deCardId: cardId, paraCardId: outroId, tipo: "bloqueia" };
  }
  // Relacionado não tem ordem: guarda sempre na mesma direção.
  const [a, b] = cardId < outroId ? [cardId, outroId] : [outroId, cardId];
  return { deCardId: a, paraCardId: b, tipo: "relacionado" };
}

/** Já existe o mesmo vínculo (relacionado vale nos dois sentidos)? */
export function vinculoDuplicado(
  vinculos: readonly Vinculo[],
  novo: { deCardId: string; paraCardId: string; tipo: VinculoTipo },
): boolean {
  return vinculos.some((v) => {
    if (v.tipo !== novo.tipo) return false;
    if (v.deCardId === novo.deCardId && v.paraCardId === novo.paraCardId) {
      return true;
    }
    return (
      novo.tipo === "relacionado" &&
      v.deCardId === novo.paraCardId &&
      v.paraCardId === novo.deCardId
    );
  });
}

/**
 * Adicionar "de bloqueia para" cria ciclo quando `para` já bloqueia `de`,
 * direta ou indiretamente (A bloqueia B, B bloqueia C, C bloqueia A).
 */
export function criaCicloDeBloqueio(
  vinculos: readonly Vinculo[],
  deCardId: string,
  paraCardId: string,
): boolean {
  if (deCardId === paraCardId) return true;
  const bloqueiaQuem = new Map<string, string[]>();
  for (const v of vinculos) {
    if (v.tipo !== "bloqueia") continue;
    const lista = bloqueiaQuem.get(v.deCardId) ?? [];
    lista.push(v.paraCardId);
    bloqueiaQuem.set(v.deCardId, lista);
  }
  const visitados = new Set<string>();
  const pilha = [paraCardId];
  while (pilha.length > 0) {
    const atual = pilha.pop()!;
    if (atual === deCardId) return true;
    if (visitados.has(atual)) continue;
    visitados.add(atual);
    for (const proximo of bloqueiaQuem.get(atual) ?? []) pilha.push(proximo);
  }
  return false;
}

/** Vínculo já com os dados da outra atividade, para a tela. */
export interface VinculoDoCard {
  linkId: string;
  cardId: string;
  titulo: string;
  concluido: boolean;
  colunaLabel: string;
  prazo: string | null;
  prioridade: string | null;
}

export interface VinculosResposta {
  bloqueadoPor: VinculoDoCard[];
  bloqueia: VinculoDoCard[];
  relacionados: VinculoDoCard[];
  /** Quantas das que bloqueiam esta ainda não foram concluídas. */
  bloqueadoresAbertos: number;
}

export const COLUNA_CONCLUIDO = "Concluído";

export interface VinculosDoCard {
  bloqueadoPor: Vinculo[];
  bloqueia: Vinculo[];
  relacionados: Vinculo[];
}

export function agruparVinculos(
  cardId: string,
  vinculos: readonly Vinculo[],
): VinculosDoCard {
  const saida: VinculosDoCard = {
    bloqueadoPor: [],
    bloqueia: [],
    relacionados: [],
  };
  for (const v of vinculos) {
    if (v.tipo === "bloqueia") {
      if (v.paraCardId === cardId) saida.bloqueadoPor.push(v);
      else if (v.deCardId === cardId) saida.bloqueia.push(v);
    } else if (v.deCardId === cardId || v.paraCardId === cardId) {
      saida.relacionados.push(v);
    }
  }
  return saida;
}

/** Atividades que bloqueiam `cardId` e ainda não foram concluídas. */
export function bloqueadoresAbertos(
  cardId: string,
  vinculos: readonly Vinculo[],
  concluidos: ReadonlySet<string>,
): string[] {
  return vinculos
    .filter((v) => v.tipo === "bloqueia" && v.paraCardId === cardId)
    .map((v) => v.deCardId)
    .filter((id) => !concluidos.has(id));
}
