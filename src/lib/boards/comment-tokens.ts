/**
 * Menção de tarefa dentro do comentário: [[tarefa:ID|Título]].
 * O texto guardado continua sendo texto simples; a tela troca o token por um
 * botão que abre a atividade.
 */

export type TrechoDoComentario =
  | { tipo: "texto"; texto: string }
  | { tipo: "tarefa"; cardId: string; titulo: string };

const TOKEN =
  /\[\[tarefa:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\|([^\]\n]{1,120})\]\]/gi;

export function tokenDeTarefa(cardId: string, titulo: string): string {
  const limpo = titulo
    .replace(/[\]\[\n|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `[[tarefa:${cardId}|${limpo.slice(0, 120) || "Tarefa"}]]`;
}

export function segmentarTarefas(texto: string): TrechoDoComentario[] {
  const saida: TrechoDoComentario[] = [];
  let ultimo = 0;
  for (const achado of texto.matchAll(TOKEN)) {
    const inicio = achado.index ?? 0;
    if (inicio > ultimo) {
      saida.push({ tipo: "texto", texto: texto.slice(ultimo, inicio) });
    }
    saida.push({ tipo: "tarefa", cardId: achado[1]!, titulo: achado[2]! });
    ultimo = inicio + achado[0].length;
  }
  if (ultimo < texto.length) {
    saida.push({ tipo: "texto", texto: texto.slice(ultimo) });
  }
  return saida.length > 0 ? saida : [{ tipo: "texto", texto }];
}

/** Ids das tarefas citadas, sem repetir. */
export function tarefasCitadas(texto: string): string[] {
  return [
    ...new Set(
      segmentarTarefas(texto).flatMap((t) =>
        t.tipo === "tarefa" ? [t.cardId] : [],
      ),
    ),
  ];
}

/** Trecho "#algo" logo antes do cursor, para sugerir tarefas. */
export function consultaDeTarefa(
  texto: string,
  cursor: number,
): { inicio: number; consulta: string } | null {
  const ate = texto.slice(0, cursor);
  const achado = ate.match(/(?:^|\s)#([^\s#]{0,40})$/);
  if (!achado) return null;
  const consulta = achado[1] ?? "";
  return { inicio: cursor - consulta.length - 1, consulta };
}

export function inserirTarefa(
  texto: string,
  inicio: number,
  cursor: number,
  token: string,
): { texto: string; cursor: number } {
  const antes = texto.slice(0, inicio);
  const depois = texto.slice(cursor);
  const novo = `${antes}${token} ${depois}`;
  return { texto: novo, cursor: antes.length + token.length + 1 };
}
