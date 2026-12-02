/**
 * Histórico do cartão ("Você alterou o status de X para Y"). Texto puro, sem banco.
 */

export type AtividadeTipo =
  | "criada"
  | "status"
  | "responsavel"
  | "prazo"
  | "prioridade"
  | "titulo"
  | "subtarefa"
  | "checklist"
  | "vinculo"
  | "anexo";

export interface AtividadeCard {
  id: string;
  tipo: AtividadeTipo;
  autorId: string | null;
  autorNome: string | null;
  de: string | null;
  para: string | null;
  detalhe: string | null;
  createdAt: string;
}

function vazio(valor: string | null): string {
  return valor && valor.trim() ? valor : "vazio";
}

/** Frase do histórico, na primeira pessoa quando quem fez é quem está lendo. */
export function textoDaAtividade(
  evento: Pick<
    AtividadeCard,
    "tipo" | "autorId" | "autorNome" | "de" | "para" | "detalhe"
  >,
  meuId: string | null,
): string {
  const euMesmo = Boolean(meuId) && evento.autorId === meuId;
  const quem = euMesmo ? "Você" : (evento.autorNome ?? "Alguém");
  switch (evento.tipo) {
    case "criada":
      return `${quem} criou esta atividade`;
    case "status":
      return `${quem} alterou o status de ${vazio(evento.de)} para ${vazio(evento.para)}`;
    case "responsavel":
      return evento.para
        ? `${quem} atribuiu esta atividade a ${evento.para}`
        : `${quem} tirou o responsável desta atividade`;
    case "prazo":
      return evento.para
        ? `${quem} definiu o vencimento como ${evento.para}`
        : `${quem} removeu o vencimento`;
    case "prioridade":
      return `${quem} alterou a prioridade de ${vazio(evento.de)} para ${vazio(evento.para)}`;
    case "titulo":
      return `${quem} renomeou a atividade para "${vazio(evento.para)}"`;
    case "subtarefa":
      return `${quem} ${evento.detalhe ?? "alterou uma subtarefa"}`;
    case "checklist":
      return `${quem} ${evento.detalhe ?? "alterou um checklist"}`;
    case "vinculo":
      return `${quem} ${evento.detalhe ?? "alterou um vínculo"}`;
    case "anexo":
      return `${quem} ${evento.detalhe ?? "alterou os anexos"}`;
  }
}
