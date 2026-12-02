/**
 * Feed da atividade: comentários e eventos do histórico numa linha do tempo só,
 * com separador por dia. Regras puras, sem banco.
 */

export interface ComentarioDoFeed {
  id: string;
  autor_nome: string;
  texto: string;
  created_at: string;
}

export interface EventoDoFeed {
  id: string;
  texto: string;
  createdAt: string;
}

export type ItemDoFeed =
  | { tipo: "comentario"; id: string; em: string; autor: string; texto: string }
  | { tipo: "evento"; id: string; em: string; texto: string };

export type BlocoDoFeed =
  | { tipo: "dia"; chave: string; rotulo: string }
  | { tipo: "item"; item: ItemDoFeed };

export function montarFeed(
  comentarios: readonly ComentarioDoFeed[],
  eventos: readonly EventoDoFeed[],
): ItemDoFeed[] {
  const itens: ItemDoFeed[] = [
    ...comentarios.map((c): ItemDoFeed => ({
      tipo: "comentario",
      id: `c-${c.id}`,
      em: c.created_at,
      autor: c.autor_nome,
      texto: c.texto,
    })),
    ...eventos.map((e): ItemDoFeed => ({
      tipo: "evento",
      id: `e-${e.id}`,
      em: e.createdAt,
      texto: e.texto,
    })),
  ];
  return itens.sort((a, b) => a.em.localeCompare(b.em));
}

export function diaDe(iso: string): string {
  return iso.slice(0, 10);
}

/** "quarta-feira, 17 de setembro de 2025" */
export function rotuloDoDia(dia: string): string {
  const data = new Date(`${dia}T12:00:00`);
  if (Number.isNaN(data.getTime())) return dia;
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(data);
}

/** Intercala um separador de dia sempre que o dia muda. */
export function comSeparadores(itens: readonly ItemDoFeed[]): BlocoDoFeed[] {
  const blocos: BlocoDoFeed[] = [];
  let diaAtual = "";
  for (const item of itens) {
    const dia = diaDe(item.em);
    if (dia !== diaAtual) {
      diaAtual = dia;
      blocos.push({ tipo: "dia", chave: dia, rotulo: rotuloDoDia(dia) });
    }
    blocos.push({ tipo: "item", item });
  }
  return blocos;
}
