/**
 * Contexto que a IA recebe para conversar com uma atividade ou com o quadro.
 * Texto puro, sem banco: quem chama busca os dados e entrega aqui.
 */

export interface ResumoDeCard {
  titulo: string;
  status: string;
  prioridade: string;
  responsavel: string | null;
  prazo: string | null;
  subtarefaDe?: string | null;
}

const MAX_CARDS_DO_QUADRO = 80;
const MAX_COMENTARIOS = 20;
const MAX_EVENTOS = 20;
const MAX_TEXTO = 600;

function curto(texto: string | null | undefined, max = MAX_TEXTO): string {
  const limpo = (texto ?? "").replace(/\s+/g, " ").trim();
  return limpo.length <= max ? limpo : `${limpo.slice(0, max - 1)}…`;
}

function linhaDoCard(c: ResumoDeCard): string {
  const partes = [
    c.titulo,
    `status: ${c.status || "—"}`,
    `prioridade: ${c.prioridade}`,
    `responsável: ${c.responsavel ?? "ninguém"}`,
    `prazo: ${c.prazo ?? "sem prazo"}`,
  ];
  if (c.subtarefaDe) partes.push(`subtarefa de: ${c.subtarefaDe}`);
  return `- ${partes.join(" | ")}`;
}

export function contextoDoQuadro(input: {
  nome: string;
  colunas: readonly string[];
  cards: readonly ResumoDeCard[];
}): string {
  const lista = input.cards.slice(0, MAX_CARDS_DO_QUADRO).map(linhaDoCard);
  const corte =
    input.cards.length > MAX_CARDS_DO_QUADRO
      ? `\n(mostrando ${MAX_CARDS_DO_QUADRO} de ${input.cards.length} atividades)`
      : "";
  return (
    [
      `Quadro: ${input.nome}`,
      `Colunas: ${input.colunas.join(", ")}`,
      `Atividades (${input.cards.length}):`,
      lista.join("\n") || "- nenhuma",
    ].join("\n") + corte
  );
}

export function contextoDoCard(input: {
  card: ResumoDeCard & {
    setor?: string | null;
    observacoes?: string | null;
    criadaEm?: string | null;
  };
  subtarefas: readonly ResumoDeCard[];
  checklists: readonly {
    titulo: string;
    itens: readonly { texto: string; done: boolean }[];
  }[];
  comentarios: readonly { autor: string; texto: string; em: string }[];
  historico: readonly string[];
  dependencias: readonly string[];
}): string {
  const { card } = input;
  const blocos: string[] = [
    "ATIVIDADE",
    linhaDoCard(card).slice(2),
    `setor: ${card.setor ?? "—"}`,
    `detalhe: ${curto(card.observacoes) || "sem descrição"}`,
  ];
  if (input.subtarefas.length > 0) {
    blocos.push("SUBTAREFAS", ...input.subtarefas.map(linhaDoCard));
  }
  if (input.checklists.length > 0) {
    blocos.push(
      "CHECKLISTS",
      ...input.checklists.map(
        (l) =>
          `- ${l.titulo}: ${l.itens.filter((i) => i.done).length}/${l.itens.length} (${l.itens
            .map((i) => `${i.done ? "[x]" : "[ ]"} ${i.texto}`)
            .join("; ")})`,
      ),
    );
  }
  if (input.dependencias.length > 0) {
    blocos.push("DEPENDÊNCIAS", ...input.dependencias.map((d) => `- ${d}`));
  }
  if (input.comentarios.length > 0) {
    blocos.push(
      "COMENTÁRIOS (mais antigos primeiro)",
      ...input.comentarios
        .slice(-MAX_COMENTARIOS)
        .map(
          (c) => `- ${c.autor} (${c.em.slice(0, 10)}): ${curto(c.texto, 300)}`,
        ),
    );
  }
  if (input.historico.length > 0) {
    blocos.push(
      "HISTÓRICO",
      ...input.historico.slice(-MAX_EVENTOS).map((h) => `- ${h}`),
    );
  }
  return blocos.join("\n");
}

export const INSTRUCAO_DA_IA = [
  "Você é a IA do PULSO, a plataforma de gestão da Land Grow, conversando sobre atividades de uma empresa.",
  "Responda em português, de forma curta e direta.",
  "Use só os dados fornecidos. Se a resposta não estiver neles, diga que não tem essa informação. Nunca invente prazo, responsável ou status.",
  "Ao citar uma atividade, use o título exato.",
  "Você apoia, e a decisão fica com o gestor.",
].join(" ");

export interface TurnoDaConversa {
  papel: "usuario" | "ia";
  texto: string;
}

export function montarPrompt(
  contexto: string,
  historico: readonly TurnoDaConversa[],
  pergunta: string,
): string {
  const conversa = historico
    .slice(-6)
    .map(
      (t) =>
        `${t.papel === "usuario" ? "Gestor" : "IA"}: ${curto(t.texto, 800)}`,
    )
    .join("\n");
  return [
    "DADOS:",
    contexto,
    conversa ? `\nCONVERSA ATÉ AQUI:\n${conversa}` : "",
    `\nPERGUNTA DO GESTOR: ${curto(pergunta, 1000)}`,
  ]
    .filter(Boolean)
    .join("\n");
}
