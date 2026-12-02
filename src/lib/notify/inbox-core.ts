/**
 * Notificações do sino: regras puras (sem banco), para testar sem servidor.
 */

export type NotificacaoTipo =
  "mencao_card" | "mencao_sala" | "atribuicao_card" | "automacao";

export interface NovaNotificacao {
  userId: string;
  tipo: NotificacaoTipo;
  titulo: string;
  corpo?: string;
  href?: string;
  entidadeTipo?: string;
  entidadeId?: string;
  autorId?: string | null;
  /** Idempotência: a mesma chave por pessoa não notifica duas vezes. */
  chave: string;
}

export function previewCurto(texto: string, max = 140): string {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length <= max ? limpo : `${limpo.slice(0, max - 1)}…`;
}

/** Quem é notificado numa menção: sem repetidos e sem o próprio autor. */
export function destinatariosDeMencao(
  ids: readonly string[],
  autorId: string | null,
): string[] {
  const vistos = new Set<string>();
  for (const id of ids) {
    if (!id || id === autorId) continue;
    vistos.add(id);
  }
  return [...vistos];
}

export function notificacoesDeMencao(input: {
  ids: readonly string[];
  autorId: string | null;
  autorNome: string;
  tipo: "mencao_card" | "mencao_sala";
  /** Onde a pessoa foi marcada: título da atividade ou nome do canal. */
  onde: string;
  texto: string;
  href: string;
  entidadeTipo: string;
  entidadeId: string;
}): NovaNotificacao[] {
  return destinatariosDeMencao(input.ids, input.autorId).map((userId) => ({
    userId,
    tipo: input.tipo,
    titulo: `${input.autorNome} marcou você em ${input.onde}`,
    corpo: previewCurto(input.texto),
    href: input.href,
    entidadeTipo: input.entidadeTipo,
    entidadeId: input.entidadeId,
    autorId: input.autorId,
    chave: `${input.tipo}:${input.entidadeId}`,
  }));
}

export function notificacaoDeAtribuicao(input: {
  userId: string;
  autorId: string | null;
  autorNome: string;
  atividade: string;
  href: string;
  cardId: string;
}): NovaNotificacao | null {
  if (!input.userId || input.userId === input.autorId) return null;
  return {
    userId: input.userId,
    tipo: "atribuicao_card",
    titulo: `${input.autorNome} atribuiu uma atividade a você`,
    corpo: previewCurto(input.atividade),
    href: input.href,
    entidadeTipo: "card",
    entidadeId: input.cardId,
    autorId: input.autorId,
    chave: `atribuicao_card:${input.cardId}:${input.userId}`,
  };
}

/** Chave da preferência que liga ou desliga cada tipo de aviso do sino. */
export const PREFERENCIA_DO_TIPO: Record<
  NotificacaoTipo,
  "sinoMencao" | "sinoAtribuicao" | "sinoAutomacao"
> = {
  mencao_card: "sinoMencao",
  mencao_sala: "sinoMencao",
  atribuicao_card: "sinoAtribuicao",
  automacao: "sinoAutomacao",
};

/** Texto do contador no sino: vazio sem pendência, "9+" a partir de dez. */
export function rotuloDoContador(total: number): string {
  if (total <= 0) return "";
  return total > 9 ? "9+" : String(total);
}
